(function (root) {
  'use strict';

  const EngineMod =
    typeof module !== 'undefined' && module.exports
      ? require('./engine')
      : root.SF.Engine;

  const { emptyInput } = EngineMod;

  // =========================================================================
  // 1. COMPACT BITMASK INPUT ENCODING (13 bits -> low-bandwidth packets)
  // =========================================================================

  const INPUT_BITS = [
    ['left', 1 << 0],
    ['right', 1 << 1],
    ['up', 1 << 2],
    ['jump', 1 << 3],
    ['noUpJump', 1 << 4],
    ['down', 1 << 5],
    ['light', 1 << 6],
    ['heavy', 1 << 7],
    ['special', 1 << 8],
    ['super', 1 << 9],
    ['dodge', 1 << 10],
    ['shield', 1 << 11],
    ['attackA', 1 << 12],
  ];

  function encodeInput(input) {
    if (!input) return 0;
    let mask = 0;
    for (let i = 0; i < INPUT_BITS.length; i++) {
      if (input[INPUT_BITS[i][0]]) mask |= INPUT_BITS[i][1];
    }
    return mask;
  }

  function decodeInputInto(mask, out) {
    const m = mask | 0;
    for (let i = 0; i < INPUT_BITS.length; i++) {
      out[INPUT_BITS[i][0]] = Boolean(m & INPUT_BITS[i][1]);
    }
    return out;
  }

  function decodeInput(mask) {
    return decodeInputInto(mask, emptyInput());
  }

  // Encodage binaire ultra-compact des paquets d'inputs 'in' (~26 octets vs ~100 octets JSON)
  // Layout: [0]=0x53 ('S'), [1]=count (uint8), [2..5]=f (int32 LE), [6..9]=ack (int32 LE),
  //         [10..13]=lf (int32 LE), [14..]=masks (uint16 LE * count)
  const BIN_MAGIC_INPUT = 0x53;

  function encodeInputPacketBinary(pkt) {
    if (!pkt || pkt.t !== 'in' || !Array.isArray(pkt.m)) return null;
    const count = Math.min(32, pkt.m.length);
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

  function decodeInputPacketBinary(raw) {
    let bytes;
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
    const masks = new Array(count);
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

  function clampInt(val, min, max) {
    const n = Math.floor(Number(val));
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  // =========================================================================
  // 2. GGPO-STYLE DETERMINISTIC ROLLBACK SESSION
  // =========================================================================

  class RollbackSession {
    /**
     * @param {object} options
     * @param {object} options.engine - FightEngine instance (must expose saveState/loadState/step)
     * @param {'p1'|'p2'} [options.localPlayer='p1']
     * @param {number} [options.inputDelay=2]
     * @param {number} [options.maxRollback=8]
     * @param {function} [options.sendPacket] - (packetObject) => void
     * @param {number} [options.redundancy=6] - Number of recent local frames packed per packet
     * @param {boolean} [options.autoPing=true]
     * @param {function|null} [options.onRollback=null] - (fromFrame, toFrame, depth) => void
     */
    constructor(options = {}) {
      if (!options.engine) {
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
      this._p1InputBuf = emptyInput();
      this._p2InputBuf = emptyInput();
      this.reset(false);
    }

    reset(resetEngine = false) {
      if (resetEngine && typeof this.engine.resetMatch === 'function') {
        this.engine.resetMatch();
      }
      this.localFrame = 0;
      this.remoteFrame = -1;
      this._contiguousRemoteFrame = -1;
      this._fallbackRemoteMask = 0;

      this._snapshots = new Array(this._ringSize);
      for (let i = 0; i < this._ringSize; i++) {
        this._snapshots[i] = { frame: -1, state: null };
      }

      this._localInputs = new Map();
      this._confirmedRemote = new Map();
      this._usedRemote = new Map();

      // Pre-seed initial delay window with neutral inputs so frames 0..delay-1 are deterministic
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

    setInputDelay(frames) {
      const next = clampInt(frames, 0, 10);
      if (next > this.inputDelay) {
        for (let f = this.localFrame; f < this.localFrame + next; f++) {
          if (!this._localInputs.has(f)) this._localInputs.set(f, 0);
        }
      }
      this.inputDelay = next;
    }

    setConnected(isConnected) {
      this.stats.connected = Boolean(isConnected);
    }

    sendPing() {
      this.sendPacket({ t: 'ping', ts: Date.now() });
    }

    _saveSnapshot(frame) {
      const idx = frame % this._ringSize;
      this._snapshots[idx] = {
        frame,
        state: this.engine.saveState(),
      };
    }

    _getSnapshot(frame) {
      if (frame < 0) return null;
      const slot = this._snapshots[frame % this._ringSize];
      return slot && slot.frame === frame ? slot.state : null;
    }

    _predictRemoteMask(frame) {
      if (this._confirmedRemote.has(frame)) {
        return this._confirmedRemote.get(frame);
      }
      // Repeat the most recent confirmed remote input strictly before `frame`
      const floor = Math.max(0, frame - this._ringSize - 16);
      for (let f = frame - 1; f >= floor; f--) {
        if (this._confirmedRemote.has(f)) {
          return this._confirmedRemote.get(f);
        }
      }
      return this._fallbackRemoteMask;
    }

    _stepFrame(frame) {
      const localMask = this._localInputs.has(frame) ? this._localInputs.get(frame) : 0;
      const remoteMask = this._predictRemoteMask(frame);
      this._usedRemote.set(frame, remoteMask);

      const p1Mask = this.localPlayer === 'p1' ? localMask : remoteMask;
      const p2Mask = this.localPlayer === 'p2' ? localMask : remoteMask;
      decodeInputInto(p1Mask, this._p1InputBuf);
      decodeInputInto(p2Mask, this._p2InputBuf);
      return this.engine.step(this._p1InputBuf, this._p2InputBuf);
    }

    _pruneOldData() {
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

    /**
     * Advance local simulation by 1 frame using local player's current raw input.
     * Returns engine events emitted for this frame.
     */
    tick(rawLocalInput) {
      const targetFrame = this.localFrame + this.inputDelay;
      const localMask = encodeInput(rawLocalInput);
      this._localInputs.set(targetFrame, localMask);

      // Build redundant input packet (latest `redundancy` local inputs)
      const masks = [];
      for (let i = 0; i < this.redundancy; i++) {
        const f = targetFrame - i;
        if (f < 0) break;
        masks.push(this._localInputs.has(f) ? this._localInputs.get(f) : 0);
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

      // Save snapshot BEFORE stepping `this.localFrame`
      this._saveSnapshot(this.localFrame);
      const events = this._stepFrame(this.localFrame);

      this.localFrame++;
      this.stats.localFrame = this.localFrame;
      this.stats.remoteFrame = this.remoteFrame;
      this._pruneOldData();

      return events;
    }

    /**
     * Ingest an incoming network packet (object or JSON string).
     * Triggers deterministic rollback & resimulation if any past frame was mispredicted.
     */
    receivePacket(rawPacket) {
      let pkt = rawPacket;
      if (pkt instanceof ArrayBuffer || ArrayBuffer.isView(pkt)) {
        pkt = decodeInputPacketBinary(pkt);
      } else if (typeof pkt === 'string') {
        try {
          pkt = JSON.parse(pkt);
        } catch (_) {
          return;
        }
      }
      if (!pkt || typeof pkt !== 'object') return;

      this.stats.connected = true;

      if (pkt.t === 'ping') {
        this.sendPacket({ t: 'pong', ts: pkt.ts });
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
        const mask = pkt.m[i] | 0;

        this._confirmedRemote.set(f, mask);

        if (f < this.localFrame && f >= minSimFrame) {
          const used = this._usedRemote.has(f) ? this._usedRemote.get(f) : 0;
          if (used !== mask && f < earliestMismatch) {
            earliestMismatch = f;
          }
        }
      }

      while (this._confirmedRemote.has(this._contiguousRemoteFrame + 1)) {
        this._contiguousRemoteFrame++;
      }

      // Also detect if any already-simulated unconfirmed frame after a newly confirmed frame
      // now has a different predicted remote mask (handles out-of-order arrivals cleanly).
      for (let f = minSimFrame; f < this.localFrame; f++) {
        if (f >= earliestMismatch) break;
        const expected = this._predictRemoteMask(f);
        const used = this._usedRemote.has(f) ? this._usedRemote.get(f) : 0;
        if (used !== expected) {
          earliestMismatch = f;
          break;
        }
      }

      if (earliestMismatch < this.localFrame) {
        this._performRollback(earliestMismatch);
      }
    }

    _performRollback(earliestMismatch) {
      // Strictly cap rollback depth to `this.maxRollback` frames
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

    getStats() {
      return {
        pingMs: this.stats.pingMs,
        rollbackCount: this.stats.rollbackCount,
        lastRollbackFrames: this.stats.lastRollbackFrames,
        frameAdvantage: this.stats.frameAdvantage,
        connected: this.stats.connected,
        localFrame: this.localFrame,
        remoteFrame: this.remoteFrame,
      };
    }
  }

  // =========================================================================
  // 3. ZERO-DEPENDENCY HTTP + SSE SIGNALING CLIENT (LOCAL / LAN ROOM CODES)
  // =========================================================================

  function defaultServerUrl() {
    if (
      typeof location !== 'undefined' &&
      location.origin &&
      (location.origin.startsWith('http://') || location.origin.startsWith('https://'))
    ) {
      return location.origin;
    }
    return 'http://localhost:8080';
  }

  class SignalingClient {
    /**
     * @param {object} [options]
     * @param {string} [options.serverUrl] - Base URL of tools/signaling_server.js (defaults to same origin or http://localhost:8080)
     * @param {function} [options.onMessage] - ({ type, payload, from }) => void
     * @param {function} [options.onStatus] - (statusString, detail) => void
     */
    constructor(options = {}) {
      this.serverUrl = (options.serverUrl || defaultServerUrl()).replace(/\/+$/, '');
      this.onMessage = typeof options.onMessage === 'function' ? options.onMessage : () => {};
      this.onStatus = typeof options.onStatus === 'function' ? options.onStatus : () => {};
      this.roomCode = null;
      this.peerId = null;
      this.role = null;
      this._es = null;
    }

    async _post(path, body) {
      const res = await fetch(`${this.serverUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `Signaling error (${res.status})`);
      }
      return data;
    }

    _openStream() {
      if (this._es) {
        this._es.close();
        this._es = null;
      }
      if (typeof EventSource === 'undefined') {
        throw new Error('EventSource is not available in this environment');
      }
      const url = `${this.serverUrl}/api/signal/events?room=${encodeURIComponent(this.roomCode)}&peerId=${encodeURIComponent(this.peerId)}`;
      const es = new EventSource(url);
      this._es = es;

      es.onopen = () => {
        this.onStatus('connected', { roomCode: this.roomCode, role: this.role });
      };

      es.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          this.onMessage(msg);
        } catch (_) {
          // Ignore malformed SSE payload
        }
      };

      es.onerror = () => {
        this.onStatus('error', { roomCode: this.roomCode });
      };
    }

    async createRoom(optionalCode = '') {
      const data = await this._post('/api/signal/create', {
        roomCode: optionalCode ? String(optionalCode).trim().toUpperCase() : undefined,
      });
      this.roomCode = data.roomCode;
      this.peerId = data.peerId;
      this.role = 'host';
      this._openStream();
      this.onStatus('room_created', data);
      return data;
    }

    async joinRoom(roomCode) {
      const code = String(roomCode || '').trim().toUpperCase();
      if (!code) throw new Error('Room code is required');
      const data = await this._post('/api/signal/join', { roomCode: code });
      this.roomCode = data.roomCode;
      this.peerId = data.peerId;
      this.role = 'guest';
      this._openStream();
      this.onStatus('room_joined', data);
      return data;
    }

    async send(type, payload) {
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

    close() {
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

  // =========================================================================
  // 4. WEBRTC P2P DATACHANNEL TRANSPORT (MANUAL BASE64 SDP + SIGNALING SERVER)
  // =========================================================================

  function utf8ToBase64(str) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str, 'utf8').toString('base64');
    }
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const clean = String(b64 || '').trim();
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(clean, 'base64').toString('utf8');
    }
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  class WebRTCPeerTransport {
    /**
     * @param {object} [options]
     * @param {Array} [options.iceServers]
     * @param {function} [options.onMessage] - (parsedPacket) => void
     * @param {function} [options.onOpen] - () => void
     * @param {function} [options.onClose] - () => void
     * @param {function} [options.onStateChange] - (state, detail) => void
     * @param {function} [options.onError] - (error) => void
     */
    constructor(options = {}) {
      this.iceServers = options.iceServers || [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
      ];
      this.onMessage = typeof options.onMessage === 'function' ? options.onMessage : () => {};
      this.onOpen = typeof options.onOpen === 'function' ? options.onOpen : () => {};
      this.onClose = typeof options.onClose === 'function' ? options.onClose : () => {};
      this.onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : () => {};
      this.onError = typeof options.onError === 'function' ? options.onError : () => {};

      this.pc = null;
      this.channel = null;
      this.signaling = null;
      this.role = null;
      this.state = 'idle';
      this._pendingIce = [];
    }

    static encodeSDP(desc) {
      if (!desc || !desc.type || !desc.sdp) {
        throw new Error('Invalid RTCSessionDescription');
      }
      return utf8ToBase64(JSON.stringify({ type: desc.type, sdp: desc.sdp }));
    }

    static decodeSDP(code) {
      const parsed = JSON.parse(base64ToUtf8(code));
      if (!parsed || !parsed.type || !parsed.sdp) {
        throw new Error('Code SDP invalide');
      }
      return parsed;
    }

    _setState(nextState, detail = '') {
      this.state = nextState;
      this.onStateChange(nextState, detail);
    }

    _ensureWebRTC() {
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('WebRTC RTCPeerConnection indisponible dans ce navigateur');
      }
    }

    _createPeerConnection(trickleSignaling = false) {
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
            this.signaling.send('ice', ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate).catch(() => {});
          }
        };
      }

      return pc;
    }

    _bindDataChannel(channel) {
      this.channel = channel;
      try {
        channel.binaryType = 'arraybuffer';
      } catch (_) {}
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
      channel.onmessage = (ev) => {
        let data = ev.data;
        if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
          const decoded = decodeInputPacketBinary(data);
          if (decoded) data = decoded;
        } else if (typeof data === 'string') {
          try {
            data = JSON.parse(data);
          } catch (_) {
            // Forward raw string if non-JSON
          }
        }
        this.onMessage(data);
      };
    }

    _waitForIceGathering(pc, timeoutMs = 3000) {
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
        const onCand = (ev) => {
          if (!ev.candidate) finish();
        };
        const timer = setTimeout(finish, timeoutMs);
        pc.addEventListener('icegatheringstatechange', onState);
        pc.addEventListener('icecandidate', onCand);
      });
    }

    async _flushPendingIce() {
      if (!this.pc || !this.pc.remoteDescription) return;
      while (this._pendingIce.length > 0) {
        const cand = this._pendingIce.shift();
        try {
          await this.pc.addIceCandidate(cand);
        } catch (_) {
          // Ignore stale candidates
        }
      }
    }

    // --- OPTION A: ZERO-SERVER COPY/PASTE BASE64 SDP ---

    /** Host (P1): generate base64 offer code to send to opponent. */
    async createOfferCode() {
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

    /** Host (P1): accept opponent's base64 answer code to complete connection. */
    async acceptAnswerCode(answerCode) {
      if (!this.pc) throw new Error('Creez d abord une Offer avant d accepter une Answer');
      const desc = WebRTCPeerTransport.decodeSDP(answerCode);
      this._setState('connecting', 'Connexion P2P...');
      await this.pc.setRemoteDescription(desc);
    }

    /** Guest (P2): paste host's base64 offer code and get base64 answer code to send back. */
    async acceptOfferAndCreateAnswerCode(offerCode) {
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

    // --- OPTION B: LOCAL / LAN SIGNALING SERVER (4-LETTER ROOM CODE) ---

    /** Host (P1): create a room on the signaling server and wait for guest to connect. */
    async hostRoom(serverUrl, optionalCode = '') {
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
              await signaling.send('offer', {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              });
            } else if (msg.type === 'answer' && this.pc) {
              await this.pc.setRemoteDescription(msg.payload);
              await this._flushPendingIce();
            } else if (msg.type === 'ice' && this.pc && msg.payload) {
              if (this.pc.remoteDescription) {
                await this.pc.addIceCandidate(msg.payload).catch(() => {});
              } else {
                this._pendingIce.push(msg.payload);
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
      this._setState('waiting', `Salon ${room.roomCode} pret`);
      return room;
    }

    /** Guest (P2): join an existing room on the signaling server and auto-connect P2P. */
    async joinRoom(serverUrl, roomCode) {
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
              await pc.setRemoteDescription(msg.payload);
              await this._flushPendingIce();
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await signaling.send('answer', {
                type: pc.localDescription.type,
                sdp: pc.localDescription.sdp,
              });
            } else if (msg.type === 'ice' && this.pc && msg.payload) {
              if (this.pc.remoteDescription) {
                await this.pc.addIceCandidate(msg.payload).catch(() => {});
              } else {
                this._pendingIce.push(msg.payload);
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
      const room = await signaling.joinRoom(roomCode);
      return room;
    }

    isOpen() {
      return Boolean(this.channel && this.channel.readyState === 'open');
    }

    send(packet) {
      if (!this.isOpen()) return false;
      try {
        if (packet && typeof packet === 'object' && packet.t === 'in') {
          const bin = encodeInputPacketBinary(packet);
          if (bin) {
            this.channel.send(bin);
            return true;
          }
        }
        const payload = typeof packet === 'string' ? packet : JSON.stringify(packet);
        this.channel.send(payload);
        return true;
      } catch (_) {
        return false;
      }
    }

    _cleanupPC() {
      if (this.channel) {
        try {
          this.channel.close();
        } catch (_) {}
        this.channel = null;
      }
      if (this.pc) {
        try {
          this.pc.close();
        } catch (_) {}
        this.pc = null;
      }
      this._pendingIce = [];
    }

    close() {
      this._cleanupPC();
      if (this.signaling) {
        this.signaling.close();
        this.signaling = null;
      }
      this.role = null;
      this._setState('idle');
    }
  }

  const exported = {
    RollbackSession,
    WebRTCPeerTransport,
    SignalingClient,
    encodeInput,
    decodeInput,
    decodeInputInto,
    encodeInputPacketBinary,
    decodeInputPacketBinary,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.SF = root.SF || {};
    root.SF.Netcode = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
