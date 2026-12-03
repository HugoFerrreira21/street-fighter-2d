import { emptyInput } from './engine';
import type { EngineEvent, EngineSnapshot, InputState, PlayerSlot } from './types';

export const BIN_MAGIC_INPUT = 0x53;

const INPUT_BITS: ReadonlyArray<{ key: keyof InputState; bit: number }> = [
  { key: 'left', bit: 1 << 0 },
  { key: 'right', bit: 1 << 1 },
  { key: 'up', bit: 1 << 2 },
  { key: 'down', bit: 1 << 3 },
  { key: 'light', bit: 1 << 4 },
  { key: 'heavy', bit: 1 << 5 },
  { key: 'special', bit: 1 << 6 },
  { key: 'super', bit: 1 << 7 },
  { key: 'dodge', bit: 1 << 8 },
  { key: 'shield', bit: 1 << 9 },
  { key: 'attackA', bit: 1 << 10 },
  { key: 'jump', bit: 1 << 11 },
  { key: 'noUpJump', bit: 1 << 12 },
];

export function encodeInput(input?: Partial<InputState> | null): number {
  if (!input) return 0;
  let mask = 0;
  for (let i = 0; i < INPUT_BITS.length; i++) {
    const { key, bit } = INPUT_BITS[i];
    if (input[key]) mask |= bit;
  }
  return mask;
}

export function decodeInputInto(mask: number, target: InputState): InputState {
  const m = mask | 0;
  target.left = (m & (1 << 0)) !== 0;
  target.right = (m & (1 << 1)) !== 0;
  target.up = (m & (1 << 2)) !== 0;
  target.down = (m & (1 << 3)) !== 0;
  target.light = (m & (1 << 4)) !== 0;
  target.heavy = (m & (1 << 5)) !== 0;
  target.special = (m & (1 << 6)) !== 0;
  target.super = (m & (1 << 7)) !== 0;
  target.dodge = (m & (1 << 8)) !== 0;
  target.shield = (m & (1 << 9)) !== 0;
  target.attackA = (m & (1 << 10)) !== 0;
  target.jump = (m & (1 << 11)) !== 0;
  target.noUpJump = (m & (1 << 12)) !== 0;
  return target;
}

export function decodeInput(mask: number): InputState {
  return decodeInputInto(mask, emptyInput());
}

export interface InputNetworkPacket {
  t: 'in';
  f: number;
  m: number[];
  ack: number;
  lf: number;
}

export interface PingNetworkPacket {
  t: 'ping' | 'pong';
  ts: number;
}

export type NetPacket = InputNetworkPacket | PingNetworkPacket | Record<string, unknown>;

export function encodeInputPacketBinary(pkt: InputNetworkPacket | null | undefined): Uint8Array | null {
  if (!pkt || pkt.t !== 'in' || !Array.isArray(pkt.m)) return null;
  const count = Math.min(255, pkt.m.length);
  const buf = new ArrayBuffer(14 + count * 2);
  const dv = new DataView(buf);
  dv.setUint8(0, BIN_MAGIC_INPUT);
  dv.setUint8(1, count);
  dv.setInt32(2, pkt.f | 0, true);
  dv.setInt32(6, (pkt.ack ?? -1) | 0, true);
  dv.setInt32(10, (pkt.lf ?? 0) | 0, true);
  for (let i = 0; i < count; i++) {
    dv.setUint16(14 + i * 2, pkt.m[i] & 0xffff, true);
  }
  return new Uint8Array(buf);
}

export function decodeInputPacketBinary(
  raw: ArrayBuffer | ArrayBufferView | unknown
): InputNetworkPacket | null {
  let bytes: Uint8Array;
  if (raw instanceof ArrayBuffer) {
    bytes = new Uint8Array(raw);
  } else if (ArrayBuffer.isView(raw)) {
    bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  } else {
    return null;
  }
  if (bytes.byteLength < 14 || bytes[0] !== BIN_MAGIC_INPUT) return null;
  const count = bytes[1];
  if (bytes.byteLength < 14 + count * 2) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const masks = new Array<number>(count);
  for (let i = 0; i < count; i++) {
    masks[i] = dv.getUint16(14 + i * 2, true);
  }
  return {
    t: 'in',
    f: dv.getInt32(2, true),
    m: masks,
    ack: dv.getInt32(6, true),
    lf: dv.getInt32(10, true),
  };
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

export interface RollbackEngineAdapter {
  saveState(): EngineSnapshot;
  loadState(snap: EngineSnapshot): void;
  step(p1: Partial<InputState>, p2: Partial<InputState>): EngineEvent[];
  resetMatch?(): void;
}

export interface RollbackStats {
  pingMs: number;
  rollbackCount: number;
  lastRollbackFrames: number;
  frameAdvantage: number;
  connected: boolean;
  localFrame: number;
  remoteFrame: number;
}

export interface RollbackSessionOptions {
  engine: RollbackEngineAdapter;
  localPlayer?: PlayerSlot;
  inputDelay?: number;
  maxRollback?: number;
  sendPacket?: (packet: NetPacket) => void;
  redundancy?: number;
  autoPing?: boolean;
  onRollback?: ((fromFrame: number, toFrame: number, depth: number) => void) | null;
}

interface SnapshotRingEntry {
  frame: number;
  state: EngineSnapshot | null;
}

export class RollbackSession {
  engine: RollbackEngineAdapter;
  localPlayer: PlayerSlot;
  remotePlayer: PlayerSlot;
  inputDelay: number;
  maxRollback: number;
  sendPacket: (packet: NetPacket) => void;
  redundancy: number;
  autoPing: boolean;
  onRollback: ((fromFrame: number, toFrame: number, depth: number) => void) | null;

  localFrame = 0;
  remoteFrame = -1;
  stats: RollbackStats = {
    pingMs: 0,
    rollbackCount: 0,
    lastRollbackFrames: 0,
    frameAdvantage: 0,
    connected: false,
    localFrame: 0,
    remoteFrame: -1,
  };

  private _ringSize: number;
  private _p1InputBuf = emptyInput();
  private _p2InputBuf = emptyInput();
  private _contiguousRemoteFrame = -1;
  private _fallbackRemoteMask = 0;
  private _snapshots: SnapshotRingEntry[] = [];
  private _localInputs = new Map<number, number>();
  private _confirmedRemote = new Map<number, number>();
  private _usedRemote = new Map<number, number>();

  constructor(options: RollbackSessionOptions) {
    if (!options || !options.engine) {
      throw new Error('RollbackSession requires an engine instance');
    }
    this.engine = options.engine;
    this.localPlayer = options.localPlayer === 'p2' ? 'p2' : 'p1';
    this.remotePlayer = this.localPlayer === 'p1' ? 'p2' : 'p1';
    this.inputDelay = clampInt(options.inputDelay ?? 2, 0, 10);
    this.maxRollback = clampInt(options.maxRollback ?? 8, 1, 30);
    this.sendPacket = typeof options.sendPacket === 'function' ? options.sendPacket : () => {};
    this.redundancy = clampInt(options.redundancy ?? 6, 1, 16);
    this.autoPing = options.autoPing !== false;
    this.onRollback = typeof options.onRollback === 'function' ? options.onRollback : null;

    this._ringSize = Math.max(16, this.maxRollback + 6);
    this.reset(false);
  }

  reset(resetEngine = false): void {
    if (resetEngine && typeof this.engine.resetMatch === 'function') {
      this.engine.resetMatch();
    }
    this.localFrame = 0;
    this.remoteFrame = -1;
    this._contiguousRemoteFrame = -1;
    this._fallbackRemoteMask = 0;

    this._snapshots = new Array<SnapshotRingEntry>(this._ringSize);
    for (let i = 0; i < this._ringSize; i++) {
      this._snapshots[i] = { frame: -1, state: null };
    }

    this._localInputs = new Map();
    this._confirmedRemote = new Map();
    this._usedRemote = new Map();

    for (let f = 0; f < this.inputDelay; f++) {
      this._localInputs.set(f, 0);
    }

    this.stats = {
      pingMs: 0,
      rollbackCount: 0,
      lastRollbackFrames: 0,
      frameAdvantage: 0,
      connected: false,
      localFrame: 0,
      remoteFrame: -1,
    };
  }

  setInputDelay(frames: number): void {
    const next = clampInt(frames, 0, 10);
    if (next > this.inputDelay) {
      for (let f = this.localFrame; f < this.localFrame + next; f++) {
        if (!this._localInputs.has(f)) this._localInputs.set(f, 0);
      }
    }
    this.inputDelay = next;
  }

  setConnected(isConnected: boolean): void {
    this.stats.connected = Boolean(isConnected);
  }

  sendPing(): void {
    this.sendPacket({ t: 'ping', ts: Date.now() });
  }

  private _saveSnapshot(frame: number): void {
    const idx = frame % this._ringSize;
    this._snapshots[idx] = {
      frame,
      state: this.engine.saveState(),
    };
  }

  private _getSnapshot(frame: number): EngineSnapshot | null {
    if (frame < 0) return null;
    const slot = this._snapshots[frame % this._ringSize];
    return slot && slot.frame === frame ? slot.state : null;
  }

  private _predictRemoteMask(frame: number): number {
    const confirmed = this._confirmedRemote.get(frame);
    if (confirmed !== undefined) return confirmed;
    const floor = Math.max(0, frame - this._ringSize - 16);
    for (let f = frame - 1; f >= floor; f--) {
      const prev = this._confirmedRemote.get(f);
      if (prev !== undefined) return prev;
    }
    return this._fallbackRemoteMask;
  }

  private _stepFrame(frame: number): EngineEvent[] {
    const localMask = this._localInputs.get(frame) ?? 0;
    const remoteMask = this._predictRemoteMask(frame);
    this._usedRemote.set(frame, remoteMask);

    const p1Mask = this.localPlayer === 'p1' ? localMask : remoteMask;
    const p2Mask = this.localPlayer === 'p2' ? localMask : remoteMask;
    decodeInputInto(p1Mask, this._p1InputBuf);
    decodeInputInto(p2Mask, this._p2InputBuf);
    return this.engine.step(this._p1InputBuf, this._p2InputBuf);
  }

  private _pruneOldData(): void {
    const keepFrom = this.localFrame - this._ringSize - 8;
    if (keepFrom <= 0) return;

    for (const f of this._localInputs.keys()) {
      if (f < keepFrom) this._localInputs.delete(f);
    }
    for (const f of this._usedRemote.keys()) {
      if (f < keepFrom) this._usedRemote.delete(f);
    }

    let highestPruned = -1;
    let highestPrunedMask = this._fallbackRemoteMask;
    for (const [f, mask] of this._confirmedRemote.entries()) {
      if (f < keepFrom) {
        if (f > highestPruned) {
          highestPruned = f;
          highestPrunedMask = mask;
        }
        this._confirmedRemote.delete(f);
      }
    }
    if (highestPruned >= 0) {
      this._fallbackRemoteMask = highestPrunedMask;
    }
  }

  tick(rawLocalInput?: Partial<InputState> | null): EngineEvent[] {
    const targetFrame = this.localFrame + this.inputDelay;
    const localMask = encodeInput(rawLocalInput);
    this._localInputs.set(targetFrame, localMask);

    const masks: number[] = [];
    for (let i = 0; i < this.redundancy; i++) {
      const f = targetFrame - i;
      if (f < 0) break;
      masks.push(this._localInputs.get(f) ?? 0);
    }

    this.sendPacket({
      t: 'in',
      f: targetFrame,
      m: masks,
      ack: this._contiguousRemoteFrame,
      lf: this.localFrame,
    });

    if (this.autoPing && this.localFrame > 0 && this.localFrame % 60 === 0) {
      this.sendPing();
    }

    this._saveSnapshot(this.localFrame);
    const events = this._stepFrame(this.localFrame);

    this.localFrame++;
    this.stats.localFrame = this.localFrame;
    this.stats.remoteFrame = this.remoteFrame;
    this._pruneOldData();

    return events;
  }

  receivePacket(rawPacket: unknown): void {
    let pkt: Record<string, unknown> | null = null;
    if (rawPacket instanceof ArrayBuffer || ArrayBuffer.isView(rawPacket)) {
      pkt = decodeInputPacketBinary(rawPacket) as Record<string, unknown> | null;
    } else if (typeof rawPacket === 'string') {
      try {
        pkt = JSON.parse(rawPacket) as Record<string, unknown>;
      } catch {
        return;
      }
    } else if (rawPacket && typeof rawPacket === 'object') {
      pkt = rawPacket as Record<string, unknown>;
    }
    if (!pkt || typeof pkt !== 'object') return;

    this.stats.connected = true;

    if (pkt.t === 'ping') {
      this.sendPacket({ t: 'pong', ts: Number(pkt.ts || 0) });
      return;
    }

    if (pkt.t === 'pong') {
      const rtt = Math.max(0, Date.now() - Number(pkt.ts || 0));
      this.stats.pingMs =
        this.stats.pingMs === 0 ? Math.round(rtt) : Math.round(this.stats.pingMs * 0.7 + rtt * 0.3);
      return;
    }

    if (pkt.t !== 'in' || typeof pkt.f !== 'number' || !Array.isArray(pkt.m)) {
      return;
    }

    if (pkt.f > this.remoteFrame) {
      this.remoteFrame = pkt.f;
      this.stats.remoteFrame = this.remoteFrame;
    }

    if (typeof pkt.lf === 'number') {
      const halfRttFrames = Math.round(this.stats.pingMs / 2 / (1000 / 60));
      this.stats.frameAdvantage = this.localFrame - (pkt.lf + halfRttFrames);
    }

    let earliestMismatch = Infinity;
    const minSimFrame = Math.max(0, this.localFrame - this._ringSize);

    for (let i = 0; i < pkt.m.length; i++) {
      const f = pkt.f - i;
      if (f < 0) break;
      const mask = (Number(pkt.m[i]) | 0);

      this._confirmedRemote.set(f, mask);

      if (f < this.localFrame && f >= minSimFrame) {
        const used = this._usedRemote.get(f) ?? 0;
        if (used !== mask && f < earliestMismatch) {
          earliestMismatch = f;
        }
      }
    }

    while (this._confirmedRemote.has(this._contiguousRemoteFrame + 1)) {
      this._contiguousRemoteFrame++;
    }

    for (let f = minSimFrame; f < this.localFrame; f++) {
      if (f >= earliestMismatch) break;
      const expected = this._predictRemoteMask(f);
      const used = this._usedRemote.get(f) ?? 0;
      if (used !== expected) {
        earliestMismatch = f;
        break;
      }
    }

    if (earliestMismatch < this.localFrame) {
      this._performRollback(earliestMismatch);
    }
  }

  private _performRollback(earliestMismatch: number): number {
    const minAllowedFrame = Math.max(0, this.localFrame - this.maxRollback);
    let startFrame = Math.max(earliestMismatch, minAllowedFrame);

    let snap = this._getSnapshot(startFrame);
    while (!snap && startFrame < this.localFrame) {
      startFrame++;
      snap = this._getSnapshot(startFrame);
    }
    if (!snap || startFrame >= this.localFrame) {
      return 0;
    }

    this.engine.loadState(snap);

    for (let f = startFrame; f < this.localFrame; f++) {
      this._saveSnapshot(f);
      this._stepFrame(f);
    }

    const depth = this.localFrame - startFrame;
    this.stats.rollbackCount++;
    this.stats.lastRollbackFrames = depth;
    if (this.onRollback) {
      this.onRollback(startFrame, this.localFrame, depth);
    }
    return depth;
  }

  getStats(): RollbackStats {
    return { ...this.stats };
  }
}

function defaultServerUrl(): string {
  if (
    typeof location !== 'undefined' &&
    location.origin &&
    (location.origin.startsWith('http://') || location.origin.startsWith('https://'))
  ) {
    return location.origin;
  }
  return 'http://localhost:8080';
}

export interface SignalingMessage {
  type: string;
  payload?: unknown;
  from?: string;
}

export interface SignalingClientOptions {
  serverUrl?: string;
  onMessage?: (msg: SignalingMessage) => void;
  onStatus?: (status: string, detail?: unknown) => void;
}

export class SignalingClient {
  serverUrl: string;
  onMessage: (msg: SignalingMessage) => void;
  onStatus: (status: string, detail?: unknown) => void;
  roomCode: string | null = null;
  peerId: string | null = null;
  role: 'host' | 'guest' | null = null;
  private _es: EventSource | null = null;

  constructor(options: SignalingClientOptions = {}) {
    this.serverUrl = (options.serverUrl || defaultServerUrl()).replace(/\/+$/, '');
    this.onMessage = typeof options.onMessage === 'function' ? options.onMessage : () => {};
    this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : () => {};
  }

  private async _post<T extends Record<string, unknown>>(
    path: string,
    body?: Record<string, unknown>
  ): Promise<T> {
    const res = await fetch(`${this.serverUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Signaling error (${res.status})`);
    }
    return data;
  }

  private _openStream(): void {
    if (this._es) {
      this._es.close();
      this._es = null;
    }
    if (typeof EventSource === 'undefined') {
      throw new Error('EventSource is not available in this environment');
    }
    const url = `${this.serverUrl}/api/signal/events?room=${encodeURIComponent(this.roomCode || '')}&peerId=${encodeURIComponent(this.peerId || '')}`;
    const es = new EventSource(url);
    this._es = es;

    es.onopen = () => {
      this.onStatus('connected', { roomCode: this.roomCode, role: this.role });
    };

    es.onmessage = (ev: MessageEvent) => {
      try {
        const msg = JSON.parse(String(ev.data)) as SignalingMessage;
        this.onMessage(msg);
      } catch {
        // Ignore malformed SSE payload
      }
    };

    es.onerror = () => {
      this.onStatus('error', { roomCode: this.roomCode });
    };
  }

  async createRoom(optionalCode = ''): Promise<Record<string, unknown>> {
    const data = await this._post<{ roomCode: string; peerId: string }>('/api/signal/create', {
      roomCode: optionalCode ? String(optionalCode).trim().toUpperCase() : undefined,
    });
    this.roomCode = data.roomCode;
    this.peerId = data.peerId;
    this.role = 'host';
    this._openStream();
    this.onStatus('room_created', data);
    return data;
  }

  async joinRoom(roomCode: string): Promise<Record<string, unknown>> {
    const code = String(roomCode || '').trim().toUpperCase();
    if (!code) throw new Error('Room code is required');
    const data = await this._post<{ roomCode: string; peerId: string }>('/api/signal/join', {
      roomCode: code,
    });
    this.roomCode = data.roomCode;
    this.peerId = data.peerId;
    this.role = 'guest';
    this._openStream();
    this.onStatus('room_joined', data);
    return data;
  }

  async send(type: string, payload: unknown): Promise<Record<string, unknown>> {
    if (!this.roomCode || !this.peerId) {
      throw new Error('Not connected to a signaling room');
    }
    return this._post('/api/signal/send', {
      roomCode: this.roomCode,
      peerId: this.peerId,
      type,
      payload,
    });
  }

  close(): void {
    if (this._es) {
      this._es.close();
      this._es = null;
    }
    this.roomCode = null;
    this.peerId = null;
    this.role = null;
    this.onStatus('closed', {});
  }
}

function utf8ToBase64(str: string): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(str, 'utf8').toString('base64');
  }
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const clean = String(b64 || '').trim();
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(clean, 'base64').toString('utf8');
  }
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export interface WebRTCPeerTransportOptions {
  iceServers?: RTCIceServer[];
  onMessage?: (packet: unknown) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onStateChange?: (state: string, detail?: string) => void;
  onError?: (err: unknown) => void;
}

export class WebRTCPeerTransport {
  iceServers: RTCIceServer[];
  onMessage: (packet: unknown) => void;
  onOpen: () => void;
  onClose: () => void;
  onStateChange: (state: string, detail?: string) => void;
  onError: (err: unknown) => void;

  pc: RTCPeerConnection | null = null;
  channel: RTCDataChannel | null = null;
  signaling: SignalingClient | null = null;
  role: 'host' | 'guest' | null = null;
  state = 'idle';
  private _pendingIce: RTCIceCandidateInit[] = [];

  constructor(options: WebRTCPeerTransportOptions = {}) {
    this.iceServers = options.iceServers || [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
    ];
    this.onMessage = typeof options.onMessage === 'function' ? options.onMessage : () => {};
    this.onOpen = typeof options.onOpen === 'function' ? options.onOpen : () => {};
    this.onClose = typeof options.onClose === 'function' ? options.onClose : () => {};
    this.onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : () => {};
    this.onError = typeof options.onError === 'function' ? options.onError : () => {};
  }

  static encodeSDP(desc: RTCSessionDescriptionInit | RTCSessionDescription | null): string {
    if (!desc || !desc.type || !desc.sdp) {
      throw new Error('Invalid RTCSessionDescription');
    }
    return utf8ToBase64(JSON.stringify({ type: desc.type, sdp: desc.sdp }));
  }

  static decodeSDP(code: string): RTCSessionDescriptionInit {
    const parsed = JSON.parse(base64ToUtf8(code)) as RTCSessionDescriptionInit;
    if (!parsed || !parsed.type || !parsed.sdp) {
      throw new Error('Code SDP invalide');
    }
    return parsed;
  }

  private _setState(nextState: string, detail = ''): void {
    this.state = nextState;
    this.onStateChange(nextState, detail);
  }

  private _ensureWebRTC(): void {
    if (typeof RTCPeerConnection === 'undefined') {
      throw new Error('WebRTC RTCPeerConnection indisponible dans ce navigateur');
    }
  }

  private _createPeerConnection(trickleSignaling = false): RTCPeerConnection {
    this._ensureWebRTC();
    this._cleanupPC();

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this._pendingIce = [];

    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') this._setState('connected');
      else if (s === 'connecting') this._setState('connecting');
      else if (s === 'disconnected') this._setState('disconnected');
      else if (s === 'failed') {
        this._setState('failed');
        this.onError(new Error('Connexion P2P WebRTC echouee'));
      } else if (s === 'closed') {
        this._setState('disconnected');
      }
    };

    if (trickleSignaling) {
      pc.onicecandidate = (ev) => {
        if (ev.candidate && this.signaling && this.signaling.roomCode) {
          this.signaling
            .send('ice', ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate)
            .catch(() => {});
        }
      };
    }

    return pc;
  }

  private _bindDataChannel(channel: RTCDataChannel): void {
    this.channel = channel;
    try {
      channel.binaryType = 'arraybuffer';
    } catch {
      // Ignore unsupported binaryType setter
    }
    channel.onopen = () => {
      this._setState('connected');
      this.onOpen();
    };
    channel.onclose = () => {
      this._setState('disconnected');
      this.onClose();
    };
    channel.onerror = (err) => {
      this.onError(err);
    };
    channel.onmessage = (ev: MessageEvent) => {
      let data: unknown = ev.data;
      if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
        const decoded = decodeInputPacketBinary(data);
        if (decoded) data = decoded;
      } else if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          // Forward raw string
        }
      }
      this.onMessage(data);
    };
  }

  private _waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 3000): Promise<void> {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === 'complete') {
        resolve();
        return;
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        pc.removeEventListener('icecandidate', onCand);
        resolve();
      };
      const onState = () => {
        if (pc.iceGatheringState === 'complete') finish();
      };
      const onCand = (ev: RTCPeerConnectionIceEvent) => {
        if (!ev.candidate) finish();
      };
      const timer = setTimeout(finish, timeoutMs);
      pc.addEventListener('icegatheringstatechange', onState);
      pc.addEventListener('icecandidate', onCand);
    });
  }

  private async _flushPendingIce(): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    while (this._pendingIce.length > 0) {
      const cand = this._pendingIce.shift();
      if (!cand) continue;
      try {
        await this.pc.addIceCandidate(cand);
      } catch {
        // Ignore stale candidates
      }
    }
  }

  async createOfferCode(): Promise<string> {
    this.role = 'host';
    this._setState('creating', 'Generation du code Offer...');
    const pc = this._createPeerConnection(false);
    const ch = pc.createDataChannel('sf-rollback', {
      ordered: false,
      maxRetransmits: 0,
    });
    this._bindDataChannel(ch);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await this._waitForIceGathering(pc, 3000);

    this._setState('waiting', 'En attente du code Answer...');
    return WebRTCPeerTransport.encodeSDP(pc.localDescription);
  }

  async acceptAnswerCode(answerCode: string): Promise<void> {
    if (!this.pc) throw new Error('Creez d abord une Offer avant d accepter une Answer');
    const desc = WebRTCPeerTransport.decodeSDP(answerCode);
    this._setState('connecting', 'Connexion P2P...');
    await this.pc.setRemoteDescription(desc);
  }

  async acceptOfferAndCreateAnswerCode(offerCode: string): Promise<string> {
    this.role = 'guest';
    this._setState('creating', 'Lecture Offer & generation Answer...');
    const pc = this._createPeerConnection(false);
    pc.ondatachannel = (ev) => {
      this._bindDataChannel(ev.channel);
    };

    const offer = WebRTCPeerTransport.decodeSDP(offerCode);
    await pc.setRemoteDescription(offer);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this._waitForIceGathering(pc, 3000);

    this._setState('connecting', 'Envoyez le code Answer a l hote...');
    return WebRTCPeerTransport.encodeSDP(pc.localDescription);
  }

  async hostRoom(serverUrl: string, optionalCode = ''): Promise<Record<string, unknown>> {
    this.close();
    this.role = 'host';
    this._setState('creating', 'Creation du salon...');

    const signaling = new SignalingClient({
      serverUrl,
      onMessage: async (msg) => {
        try {
          if (msg.type === 'peer_joined') {
            this._setState('connecting', 'Adversaire rejoint — negociation P2P...');
            const pc = this._createPeerConnection(true);
            const ch = pc.createDataChannel('sf-rollback', {
              ordered: false,
              maxRetransmits: 0,
            });
            this._bindDataChannel(ch);
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            if (pc.localDescription) {
              await signaling.send('offer', {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              });
            }
          } else if (msg.type === 'answer' && this.pc) {
            await this.pc.setRemoteDescription(msg.payload as RTCSessionDescriptionInit);
            await this._flushPendingIce();
          } else if (msg.type === 'ice' && this.pc && msg.payload) {
            if (this.pc.remoteDescription) {
              await this.pc.addIceCandidate(msg.payload as RTCIceCandidateInit).catch(() => {});
            } else {
              this._pendingIce.push(msg.payload as RTCIceCandidateInit);
            }
          } else if (msg.type === 'peer_left') {
            this._setState('disconnected', 'Adversaire deconnecte');
            this.onClose();
          }
        } catch (err) {
          this.onError(err);
        }
      },
      onStatus: (st) => {
        if (st === 'error') {
          this._setState('failed', 'Erreur serveur de signalisation');
        }
      },
    });

    this.signaling = signaling;
    const room = await signaling.createRoom(optionalCode);
    this._setState('waiting', `Salon ${String(room.roomCode || '')} pret`);
    return room;
  }

  async joinRoom(serverUrl: string, roomCode: string): Promise<Record<string, unknown>> {
    this.close();
    this.role = 'guest';
    this._setState('connecting', `Connexion au salon ${roomCode}...`);

    const signaling = new SignalingClient({
      serverUrl,
      onMessage: async (msg) => {
        try {
          if (msg.type === 'offer') {
            const pc = this._createPeerConnection(true);
            pc.ondatachannel = (ev) => {
              this._bindDataChannel(ev.channel);
            };
            await pc.setRemoteDescription(msg.payload as RTCSessionDescriptionInit);
            await this._flushPendingIce();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (pc.localDescription) {
              await signaling.send('answer', {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              });
            }
          } else if (msg.type === 'ice' && this.pc && msg.payload) {
            if (this.pc.remoteDescription) {
              await this.pc.addIceCandidate(msg.payload as RTCIceCandidateInit).catch(() => {});
            } else {
              this._pendingIce.push(msg.payload as RTCIceCandidateInit);
            }
          } else if (msg.type === 'peer_left') {
            this._setState('disconnected', 'Hote deconnecte');
            this.onClose();
          }
        } catch (err) {
          this.onError(err);
        }
      },
      onStatus: (st) => {
        if (st === 'error') {
          this._setState('failed', 'Erreur serveur de signalisation');
        }
      },
    });

    this.signaling = signaling;
    return signaling.joinRoom(roomCode);
  }

  isOpen(): boolean {
    return Boolean(this.channel && this.channel.readyState === 'open');
  }

  send(packet: NetPacket | string): boolean {
    if (!this.isOpen() || !this.channel) return false;
    try {
      if (packet && typeof packet === 'object' && packet.t === 'in') {
        const bin = encodeInputPacketBinary(packet as InputNetworkPacket);
        if (bin) {
          this.channel.send(bin.buffer as ArrayBuffer);
          return true;
        }
      }
      const payload = typeof packet === 'string' ? packet : JSON.stringify(packet);
      this.channel.send(payload);
      return true;
    } catch {
      return false;
    }
  }

  private _cleanupPC(): void {
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // Ignore close error
      }
      this.channel = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore close error
      }
      this.pc = null;
    }
    this._pendingIce = [];
  }

  close(): void {
    this._cleanupPC();
    if (this.signaling) {
      this.signaling.close();
      this.signaling = null;
    }
    this.role = null;
    this._setState('idle');
  }
}
