import type { EngineEvent } from './types';

/**
 * Moteur audio procedural complet via Web Audio API (aucun fichier externe) :
 * - Sonorisation riche de tous les evenements du moteur (coups, garde, fouet, micro,
 *   projectiles, super flash, nuage rose, grappin projecteur, Love Song Finale, KO, etc.)
 * - Sequenceur BGM Pop-Rock / Arcade dynamique (~136 BPM) avec filtrage menu/pause
 *   et acceleration/intensification en round decisif ou PV faibles (< 25%).
 */

export type MusicMode = 'menu' | 'fight' | 'intense';
export type UiClickKind = 'select' | 'confirm' | 'cancel';

export interface MusicStateEngineView {
  p1?: { health?: number; maxHealth?: number; roundsWon?: number } | null;
  p2?: { health?: number; maxHealth?: number; roundsWon?: number } | null;
  roundNumber?: number;
  roundTimerFrames?: number;
  phase?: string;
}

const NOTE_FREQ: Record<string, number> = {
  A2: 110.0,
  Bb2: 116.54,
  C3: 130.81,
  D3: 146.83,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  C4: 261.63,
  Cs4: 277.18,
  D4: 293.66,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  C5: 523.25,
  Cs5: 554.37,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
  Bb5: 932.33,
  C6: 1046.5,
  D6: 1174.66,
  E6: 1318.51,
  G6: 1567.98,
  A6: 1760.0,
};

// Progression 4 mesures (64 doubles-croches) en Re mineur Pop-Rock / Arcade :
// Mesure 1: Dm | Mesure 2: Bb | Mesure 3: C | Mesure 4: A7 -> Dm
const BGM_BASS: readonly (string | null)[] = [
  // Bar 1 (Dm)
  'D3', null, 'D3', null, 'D3', null, 'A2', 'C3', 'D3', null, 'D3', 'F3', 'D3', null, 'C3', null,
  // Bar 2 (Bb)
  'Bb2', null, 'Bb2', null, 'Bb2', null, 'F3', null, 'Bb2', null, 'Bb2', 'C3', 'D3', null, 'Bb2', null,
  // Bar 3 (C)
  'C3', null, 'C3', null, 'C3', null, 'G3', null, 'C3', null, 'C3', 'D3', 'E3', null, 'C3', null,
  // Bar 4 (A7)
  'A2', null, 'A2', null, 'A2', 'C3', 'E3', null, 'A2', null, 'G3', null, 'E3', 'D3', 'Cs4', null,
];

const BGM_LEAD: readonly (string | null)[] = [
  // Bar 1 (Dm - hook energique)
  'D5', null, 'F5', null, 'A5', null, 'G5', 'F5', 'E5', null, 'D5', null, 'C5', null, 'D5', null,
  // Bar 2 (Bb - montee pop-rock)
  'F5', null, 'D5', null, 'Bb4', null, 'D5', 'F5', 'G5', null, 'F5', null, 'D5', null, null, null,
  // Bar 3 (C - refrain brillant)
  'G5', null, 'E5', null, 'C5', null, 'E5', 'G5', 'A5', null, 'G5', 'E5', 'C5', null, 'D5', null,
  // Bar 4 (A7 - tension arcade)
  'E5', null, 'A5', null, 'G5', null, 'F5', null, 'E5', 'F5', 'E5', 'D5', 'Cs5', null, 'A4', null,
];

const BGM_CHORDS: Record<number, readonly string[]> = {
  0: ['D4', 'F4', 'A4'],
  8: ['D4', 'F4', 'A4'],
  16: ['Bb3', 'D4', 'F4'],
  24: ['Bb3', 'D4', 'F4'],
  32: ['C4', 'E4', 'G4'],
  40: ['C4', 'E4', 'G4'],
  48: ['A3', 'Cs4', 'E4'],
  56: ['A3', 'Cs4', 'E4', 'G4'],
};

function isWhipMove(moveId: string): boolean {
  if (!moveId) return false;
  return (
    moveId.indexOf('sonya_side_') === 0 ||
    moveId.indexOf('sonya_up_') === 0 ||
    moveId.indexOf('sonya_down_') === 0 ||
    moveId === 'sonya_jump_heavy' ||
    moveId === 'sonya_special_lasso'
  );
}

function isMicMove(moveId: string): boolean {
  if (!moveId) return false;
  return (
    moveId.indexOf('sonya_neutral_') === 0 ||
    moveId === 'sonya_jump_light' ||
    moveId === 'sonya_special_vocal_wave' ||
    moveId === 'sonya_super_love_song'
  );
}

function isBladeMove(moveId: string): boolean {
  if (!moveId) return false;
  return moveId.indexOf('charlotte_') === 0;
}

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as Record<string, unknown>;
  const ctor = (win.AudioContext ?? win.webkitAudioContext) as AudioContextConstructor | undefined;
  return ctor ?? null;
}

export class SoundFX {
  ctx: AudioContext | null = null;
  masterGain: GainNode | null = null;
  sfxGain: GainNode | null = null;
  bgmGain: GainNode | null = null;
  bgmFilter: BiquadFilterNode | null = null;
  compressor: DynamicsCompressorNode | null = null;
  private _bgmSnareFilter: BiquadFilterNode | null = null;
  private _bgmHatFilter: BiquadFilterNode | null = null;
  private _noiseBuffer: AudioBuffer | null = null;

  muted = false;
  musicMuted = false;
  sfxVolume = 0.9;
  musicLevel = 0.68; // 0..1 utilisateur
  musicVolume = 0.36 * 0.68;

  // Etat BGM dynamique
  bgmMode: MusicMode = 'menu';
  bgmBpm = 136;
  bgmPlaying = false;
  private _bgmTimer: ReturnType<typeof setInterval> | null = null;
  private _bgmStep = 0;
  private _bgmNextNoteTime = 0;
  private _hasUserInteracted = false;
  private _lastSkidByOwner: Record<string, number> = Object.create(null) as Record<string, number>;

  constructor() {
    this._onUserInteract = this._onUserInteract.bind(this);
    this._onVisibilityChange = this._onVisibilityChange.bind(this);
    this._bindUnlockListeners();
  }

  private _bindUnlockListeners(): void {
    if (typeof window === 'undefined') return;
    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener('pointerdown', this._onUserInteract, opts);
    window.addEventListener('keydown', this._onUserInteract, opts);
    window.addEventListener('touchstart', this._onUserInteract, opts);
    window.addEventListener('gamepadconnected', this._onUserInteract, opts);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  private _unbindUnlockListeners(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', this._onUserInteract);
    window.removeEventListener('keydown', this._onUserInteract);
    window.removeEventListener('touchstart', this._onUserInteract);
    window.removeEventListener('gamepadconnected', this._onUserInteract);
  }

  private _onUserInteract(): void {
    this._hasUserInteracted = true;
    this.unlock();
    if (this.ctx && this.ctx.state === 'running') {
      this._unbindUnlockListeners();
    }
  }

  private _onVisibilityChange(): void {
    if (!this.ctx) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this._stopBgmLoop();
    } else if (this._hasUserInteracted && !this.muted && !this.musicMuted) {
      this._startBgmLoop();
    }
  }

  unlock(): void {
    const ctx = this._ensureContext(true);
    if (!ctx) return;
    if (!this.muted && !this.musicMuted) {
      this._startBgmLoop();
    }
  }

  private _ensureContext(allowWhileMuted = false): AudioContext | null {
    if (this.muted && !allowWhileMuted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx = getAudioContextConstructor();
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(16, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.14, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 1, this.ctx.currentTime);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.setValueAtTime(this.sfxVolume, this.ctx.currentTime);

      this.bgmFilter = this.ctx.createBiquadFilter();
      this.bgmFilter.type = 'lowpass';
      this.bgmFilter.Q.setValueAtTime(0.9, this.ctx.currentTime);
      this.bgmFilter.frequency.setValueAtTime(
        this.bgmMode === 'menu' ? 920 : 18500,
        this.ctx.currentTime
      );

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.setValueAtTime(this._targetBgmGain(), this.ctx.currentTime);

      // Filtres BGM partages par piste (evite de creer un BiquadFilterNode a chaque snare / hi-hat)
      this._bgmSnareFilter = this.ctx.createBiquadFilter();
      this._bgmSnareFilter.type = 'bandpass';
      this._bgmSnareFilter.frequency.setValueAtTime(1900, this.ctx.currentTime);
      this._bgmSnareFilter.Q.setValueAtTime(0.8, this.ctx.currentTime);
      this._bgmSnareFilter.connect(this.bgmFilter);

      this._bgmHatFilter = this.ctx.createBiquadFilter();
      this._bgmHatFilter.type = 'highpass';
      this._bgmHatFilter.frequency.setValueAtTime(7400, this.ctx.currentTime);
      this._bgmHatFilter.connect(this.bgmFilter);

      this.sfxGain.connect(this.masterGain);
      this.bgmFilter.connect(this.bgmGain);
      this.bgmGain.connect(this.masterGain);
      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      this._noiseBuffer = this._createNoiseBuffer(this.ctx, 1.5);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private _createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 0x13579bdf;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed / 0x80000000 - 1;
    }
    return buffer;
  }

  private _targetBgmGain(): number {
    if (this.muted || this.musicMuted) return 0;
    if (this.bgmMode === 'menu') return this.musicVolume * 0.45;
    if (this.bgmMode === 'intense') return this.musicVolume * 1.15;
    return this.musicVolume;
  }

  private _targetBgmCutoff(): number {
    if (this.bgmMode === 'menu') return 920;
    if (this.bgmMode === 'intense') return 20000;
    return 18500;
  }

  private _applyMixGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 1, now, 0.025);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.03);
    }
    if (this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(this._targetBgmGain(), now, 0.08);
    }
    if (this.bgmFilter) {
      this.bgmFilter.frequency.setTargetAtTime(this._targetBgmCutoff(), now, 0.12);
    }
  }

  setSfxVolume(level01: number): number {
    const v = Math.max(0, Math.min(1, Number(level01)));
    this.sfxVolume = Number.isFinite(v) ? v : 0.9;
    this._applyMixGains();
    return this.sfxVolume;
  }

  setMusicVolume(level01: number): number {
    const v = Math.max(0, Math.min(1, Number(level01)));
    this.musicLevel = Number.isFinite(v) ? v : 0.68;
    this.musicVolume = 0.36 * this.musicLevel;
    this._applyMixGains();
    return this.musicLevel;
  }

  setMuted(muted: boolean): boolean {
    this.muted = Boolean(muted);
    this._applyMixGains();
    if (!this.muted && !this.musicMuted && this._hasUserInteracted) {
      this._startBgmLoop();
    }
    return this.muted;
  }

  setMusicMuted(muted: boolean): boolean {
    this.musicMuted = Boolean(muted);
    if (!this.musicMuted && !this.muted && this._hasUserInteracted) {
      this.unlock();
    }
    this._applyMixGains();
    if (this.musicMuted) {
      this._stopBgmLoop();
    }
    return this.musicMuted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this._applyMixGains();
    if (!this.muted && !this.musicMuted && this._hasUserInteracted) {
      this._startBgmLoop();
    }
    return this.muted;
  }

  toggleMusic(): boolean {
    this.musicMuted = !this.musicMuted;
    if (!this.musicMuted && !this.muted) {
      this._hasUserInteracted = true;
      this.unlock();
    }
    this._applyMixGains();
    if (this.musicMuted) {
      this._stopBgmLoop();
    }
    return this.musicMuted;
  }

  /**
   * Met a jour dynamiquement la BGM selon l'etat du combat et des menus :
   * - inMenu / pause : filtrage passe-bas doux, volume reduit, tempo detendu (128 BPM)
   * - combat normal : 136 BPM, filtre ouvert
   * - round decisif (1-1 / round >= 3) ou PV < 25% ou timer < 15s : 150 BPM + arrangement intensifie !
   */
  setMusicState(
    engine: MusicStateEngineView | null | undefined,
    inMenu = false,
    paused = false
  ): void {
    let nextMode: MusicMode = 'fight';
    let nextBpm = 136;

    if (inMenu || paused || !engine) {
      nextMode = 'menu';
      nextBpm = 128;
    } else {
      const p1 = engine.p1;
      const p2 = engine.p2;
      const p1Ratio = p1 && p1.maxHealth ? (p1.health ?? 0) / p1.maxHealth : 1;
      const p2Ratio = p2 && p2.maxHealth ? (p2.health ?? 0) / p2.maxHealth : 1;
      const lowHp = p1Ratio < 0.25 || p2Ratio < 0.25;
      const finalRound =
        Boolean(p1 && p2 && (p1.roundsWon ?? 0) >= 1 && (p2.roundsWon ?? 0) >= 1) ||
        Boolean(engine.roundNumber && engine.roundNumber >= 3);
      const lowTimer =
        typeof engine.roundTimerFrames === 'number' &&
        engine.roundTimerFrames > 0 &&
        engine.roundTimerFrames < 15 * 60;

      if (engine.phase === 'MATCH_END' || engine.phase === 'match_end') {
        nextMode = 'menu';
        nextBpm = 130;
      } else if (lowHp || finalRound || lowTimer) {
        nextMode = 'intense';
        nextBpm = lowHp ? 152 : 146;
      } else {
        nextMode = 'fight';
        nextBpm = 136;
      }
    }

    const modeChanged = nextMode !== this.bgmMode;
    this.bgmMode = nextMode;
    this.bgmBpm = nextBpm;

    if (modeChanged) {
      this._applyMixGains();
    }
    if (this._hasUserInteracted && !this.muted && !this.musicMuted && !this.bgmPlaying) {
      if (this.ctx && this.ctx.state === 'running') {
        this._startBgmLoop();
      }
    }
  }

  // =========================================================================
  // SEQUENCEUR BGM PROCEDURAL (Lookahead scheduler Web Audio)
  // =========================================================================

  private _startBgmLoop(): void {
    if (this.bgmPlaying || this.muted || this.musicMuted) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    this.bgmPlaying = true;
    this._bgmNextNoteTime = ctx.currentTime + 0.05;
    this._applyMixGains();

    if (this._bgmTimer !== null) {
      clearInterval(this._bgmTimer);
    }
    this._bgmTimer = setInterval(() => this._scheduleBgmAhead(), 25);
  }

  private _stopBgmLoop(): void {
    this.bgmPlaying = false;
    if (this._bgmTimer !== null) {
      clearInterval(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  private _scheduleBgmAhead(): void {
    if (!this.bgmPlaying || !this.ctx || this.ctx.state !== 'running') return;
    if (this.muted || this.musicMuted) return;

    const lookahead = 0.12;
    const now = this.ctx.currentTime;
    if (this._bgmNextNoteTime < now - 0.15) {
      this._bgmNextNoteTime = now + 0.03;
    }

    while (this._bgmNextNoteTime < now + lookahead) {
      this._scheduleBgmStep(this._bgmStep, this._bgmNextNoteTime);
      const secondsPer16th = 60.0 / this.bgmBpm / 4.0;
      this._bgmNextNoteTime += secondsPer16th;
      this._bgmStep = (this._bgmStep + 1) % 64;
    }
  }

  private _scheduleBgmStep(step: number, time: number): void {
    const ctx = this.ctx;
    const dest = this.bgmFilter;
    if (!ctx || !dest) return;

    const stepInBar = step % 16;
    const isMenu = this.bgmMode === 'menu';
    const isIntense = this.bgmMode === 'intense';

    // 1. Kick (Pop-Rock / Arcade 4-on-the-floor + syncope)
    const kickHit =
      stepInBar === 0 ||
      stepInBar === 6 ||
      stepInBar === 8 ||
      (stepInBar === 14 && (step >= 32 || isIntense));
    if (kickHit) {
      this._bgmKick(time, isMenu ? 0.34 : isIntense ? 0.62 : 0.54);
    }

    // 2. Snare (temps 2 & 4 + break mesure 4)
    const snareHit =
      stepInBar === 4 ||
      stepInBar === 12 ||
      (step === 62 && !isMenu) ||
      (isIntense && step === 63);
    if (snareHit && (!isMenu || stepInBar === 4 || stepInBar === 12)) {
      this._bgmSnare(time, isMenu ? 0.16 : isIntense ? 0.38 : 0.32);
    }

    // 3. Hi-Hat (croches en normal, doubles-croches en mode intense)
    if (!isMenu) {
      const hatOpen = stepInBar === 10 || stepInBar === 14;
      const hatHit = isIntense ? true : stepInBar % 2 === 0;
      if (hatHit) {
        const accent = stepInBar % 4 === 2 ? 0.16 : 0.095;
        this._bgmHat(time, hatOpen, isIntense ? accent * 1.15 : accent);
      }
    } else if (stepInBar % 4 === 2) {
      this._bgmHat(time, false, 0.05);
    }

    // 4. Basse syncopee
    const bassNote = BGM_BASS[step];
    if (bassNote && NOTE_FREQ[bassNote]) {
      const bassDur = isIntense ? 0.11 : 0.13;
      this._bgmBass(time, NOTE_FREQ[bassNote], bassDur, isMenu ? 0.2 : 0.34);
    }

    // 5. Accords Pop-Synth / Power chords
    const chord = BGM_CHORDS[step];
    if (chord) {
      this._bgmChord(time, chord, isMenu ? 0.36 : 0.24, isMenu ? 0.08 : 0.12);
    }

    // 6. Lead melody (synthe pop-arcade brillant)
    const leadNote = BGM_LEAD[step];
    if (leadNote && NOTE_FREQ[leadNote]) {
      const freq = NOTE_FREQ[leadNote];
      const dur = isIntense ? 0.14 : 0.18;
      this._bgmLead(time, freq, dur, isMenu ? 0.09 : isIntense ? 0.22 : 0.18);
      if (isIntense && stepInBar % 4 === 0) {
        // Octave sparkle sur les temps forts en mode intense
        this._bgmLead(time, freq * 2, 0.09, 0.07);
      }
    }
  }

  private _bgmKick(time: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmFilter) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.085);

    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    osc.connect(gain);
    gain.connect(this.bgmFilter);
    osc.start(time);
    osc.stop(time + 0.15);
  }

  private _bgmSnare(time: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmFilter) return;
    if (this._noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this._noiseBuffer;

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol, time);
      nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);

      noise.connect(nGain);
      nGain.connect(this._bgmSnareFilter || this.bgmFilter);
      noise.start(time);
      noise.stop(time + 0.12);
    }

    const body = ctx.createOscillator();
    const bGain = ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, time);
    body.frequency.exponentialRampToValueAtTime(115, time + 0.055);
    bGain.gain.setValueAtTime(vol * 0.65, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.075);

    body.connect(bGain);
    bGain.connect(this.bgmFilter);
    body.start(time);
    body.stop(time + 0.08);
  }

  private _bgmHat(time: number, isOpen: boolean, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this._noiseBuffer || !this.bgmFilter) return;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const dur = isOpen ? 0.095 : 0.028;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(gain);
    gain.connect(this._bgmHatFilter || this.bgmFilter);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private _bgmBass(time: number, freq: number, duration: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmFilter) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.5, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 1.4), time + duration);

    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmFilter);
    osc.start(time);
    osc.stop(time + duration + 0.01);
  }

  private _bgmChord(time: number, notes: readonly string[], duration: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmFilter) return;
    const perNote = vol / Math.max(1, notes.length);
    for (const n of notes) {
      const f = NOTE_FREQ[n];
      if (!f) continue;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, time);

      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(perNote, time + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

      osc.connect(gain);
      gain.connect(this.bgmFilter);
      osc.start(time);
      osc.stop(time + duration + 0.01);
    }
  }

  private _bgmLead(time: number, freq: number, duration: number, vol: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.bgmFilter) return;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'square';
    osc2.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.004, time); // leger detune pop-synth

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, time);
    lp.frequency.exponentialRampToValueAtTime(1400, time + duration);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(gain);
    gain.connect(this.bgmFilter);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + duration + 0.01);
    osc2.stop(time + duration + 0.01);
  }

  // =========================================================================
  // ROUTAGE DES EVENEMENTS MOTEUR -> EFFETS SONORES PROCEDURAUX
  // =========================================================================

  playEvents(events: readonly EngineEvent[] | null | undefined): void {
    if (this.muted || !events || events.length === 0) return;
    for (const ev of events) {
      switch (ev.type) {
        case 'hit':
          this._playHit(ev);
          break;
        case 'block':
          this._playBlock();
          break;
        case 'whiff':
          this._playWhiff(ev);
          break;
        case 'fireball':
          this._playFireball(false);
          break;
        case 'super_fireball':
          this._playFireball(true);
          break;
        case 'super_flash':
          this._playSuperFlash();
          break;
        case 'clash':
          this._playClash();
          break;
        case 'guard_break':
          this._playGuardBreak();
          break;
        case 'counter_parry':
          this._playCounterParry(false);
          break;
        case 'projectile_parry':
          this._playCounterParry(true);
          break;
        case 'blade_throw':
          this._playBladeThrow();
          break;
        case 'duo_spawn':
          this._playDuoSpawn();
          break;
        case 'duo_sync_hit':
          this._playDuoSyncHit();
          break;
        case 'charles_shockwave':
          this._playCharlesShockwave();
          break;
        case 'charlotte_buff_broken':
          this._playGuardBreak();
          break;
        case 'duo_end':
          this._playDuoEnd();
          break;
        case 'lasso_pull':
          this._playLassoPull();
          break;
        case 'pink_cloud_spawn':
        case 'pink_mist':
        case 'bewitch':
          this._playPinkCloudSpawn();
          break;
        case 'spotlight_grapple':
          this._playSpotlightGrapple();
          break;
        case 'love_song_stun':
          this._playLoveSongStun();
          break;
        case 'black_mist':
          this._playBlackMist();
          break;
        case 'immune':
          this._playImmune();
          break;
        // --- Yù (Artemis · The Huntress) : roue des masques, fleche lourde, illusions ---
        case 'yu_wheel_open':
          this._playYuWheel();
          break;
        case 'yu_mask_change':
          this._playYuMaskChange();
          break;
        case 'yu_mask_denied':
          this._playYuMaskDenied();
          break;
        case 'yu_mask_break':
          this._playYuMaskBreak();
          break;
        case 'yu_heavy_fired':
          this._playYuHeavyShot();
          break;
        case 'yu_ground_burst':
          this._playYuGroundBurst();
          break;
        case 'yu_clone_spawn':
        case 'yu_decoy_spawn':
        case 'yu_decoy_burst':
          this._playYuClone();
          break;
        case 'yu_ghost_spawn':
          this._playYuGhost();
          break;
        case 'yu_super_masks':
          this._playYuSuperMasks();
          break;
        // --- Aaren X Bimi (Koglog) ---
        case 'aaren_shield_start':
        case 'aaren_shield_block':
          this._playAarenShield(ev.type === 'aaren_shield_block');
          break;
        case 'aaren_shield_break':
        case 'aaren_shield_shatter':
          this._playGuardBreak();
          break;
        case 'aaren_swallow':
        case 'aaren_spit':
          this._playAarenBite(ev.type === 'aaren_spit');
          break;
        case 'aaren_spit_shot':
          this._playAarenBite(true);
          break;
        case 'aaren_trampoline':
          this._playAarenTrampoline();
          break;
        case 'aaren_koglog_start':
        case 'aaren_koglog_end':
          this._playAarenKoglog(ev.type === 'aaren_koglog_start');
          break;
        case 'aaren_slow':
          this._playAarenSlow();
          break;
        case 'dodge':
          this._playDodge();
          break;
        case 'skid':
          this._playSkid(typeof ev.ownerId === 'string' ? ev.ownerId : 'any');
          break;
        case 'jump':
          this._playJump();
          break;
        case 'land_heavy':
          this._playLandHeavy();
          break;
        case 'round_intro':
          this._playRoundIntro(typeof ev.round === 'number' ? ev.round : 1);
          break;
        case 'fight_start':
          this._playFightStart();
          break;
        case 'ko':
          this._playKO();
          break;
        case 'time_over':
          this._playTimeOver();
          break;
      }
    }
  }

  /**
   * Petit feedback sonore optionnel pour l'interface (selection, confirmation, retour).
   */
  playUiClick(kind: UiClickKind = 'select'): void {
    if (this.muted) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === 'confirm') {
      this._tone(587.33, 880, 0.08, 'triangle', 0.1, now);
      this._tone(880, 1174.66, 0.11, 'sine', 0.09, now + 0.055);
    } else if (kind === 'cancel') {
      this._tone(420, 240, 0.09, 'triangle', 0.08, now);
    } else {
      this._tone(680, 820, 0.045, 'sine', 0.07, now);
    }
  }

  // =========================================================================
  // PRIMITIVES DE SYNTHESE SFX
  // =========================================================================

  private _tone(
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    startTime?: number,
    detune = 0
  ): void {
    const ctx = this._ensureContext();
    if (!ctx || !this.sfxGain) return;
    const t0 = startTime != null ? startTime : ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), t0);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    if (detune) osc.detune.setValueAtTime(detune, t0);

    gain.gain.setValueAtTime(Math.max(0.001, volume), t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.01);
  }

  private _noiseBurst(
    duration: number,
    volume: number,
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    q = 1.0,
    startTime?: number
  ): void {
    const ctx = this._ensureContext();
    if (!ctx || !this._noiseBuffer || !this.sfxGain) return;
    const t0 = startTime != null ? startTime : ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType || 'bandpass';
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(Math.max(40, startFreq), t0);
    if (endFreq && endFreq !== startFreq) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Math.max(0.001, volume), t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + duration + 0.01);
  }

  // =========================================================================
  // EFFETS SONORES DEDIES
  // =========================================================================

  private _playHit(ev: EngineEvent): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dmg = typeof ev.damage === 'number' ? ev.damage : 0;
    const combo = typeof ev.combo === 'number' ? ev.combo : 1;
    const heavy = Boolean(ev.heavy || dmg >= 80);
    const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
    const comboBoost = 1 + Math.min(8, Math.max(0, combo - 1)) * 0.032;

    if (isBladeMove(moveId)) {
      // Tranchant metallique vif + eclat cristallin de double-lame (Charlotte)
      this._noiseBurst(heavy ? 0.09 : 0.06, heavy ? 0.26 : 0.2, 'highpass', 3800, 1700, 1.4, now);
      this._tone(2150 * comboBoost, 1280, heavy ? 0.095 : 0.065, 'triangle', heavy ? 0.13 : 0.095, now);
      this._tone(3420 * comboBoost, 2450, 0.055, 'sine', heavy ? 0.08 : 0.06, now + 0.008);
      this._tone(heavy ? 175 : 230, 48, heavy ? 0.13 : 0.08, 'triangle', heavy ? 0.24 : 0.16, now);
      return;
    }

    if (isWhipMove(moveId)) {
      // Claquement de fouet (crack aigu + impact sec)
      this._noiseBurst(0.07, heavy ? 0.28 : 0.22, 'highpass', 3200, 1400, 1.2, now);
      this._tone(2400 * comboBoost, 340, 0.065, 'sawtooth', heavy ? 0.14 : 0.11, now);
      this._tone(heavy ? 165 : 220, 44, heavy ? 0.14 : 0.09, 'triangle', heavy ? 0.24 : 0.17, now);
      return;
    }

    if (isMicMove(moveId)) {
      // Impact de micro / onde vocale (pop metallique + ping harmonique + punch)
      this._tone(190 * comboBoost, 52, heavy ? 0.13 : 0.085, 'triangle', heavy ? 0.22 : 0.16, now);
      this._tone(780 * comboBoost, 520, 0.065, 'sine', 0.12, now);
      this._tone(1320 * comboBoost, 960, 0.05, 'triangle', 0.07, now);
      this._noiseBurst(0.055, 0.16, 'bandpass', 2100, 900, 1.6, now);
      return;
    }

    if (moveId.indexOf('aaren_') === 0) {
      // Griffe / morsure d'ombre Bimi (claquement organique grave + sifflage spectral)
      this._tone(
        heavy ? 145 : 195 * comboBoost,
        40,
        heavy ? 0.16 : 0.095,
        'sawtooth',
        heavy ? 0.22 : 0.16,
        now
      );
      this._tone(880 * comboBoost, 310, 0.075, 'triangle', 0.12, now);
      this._noiseBurst(heavy ? 0.09 : 0.06, 0.2, 'bandpass', 2400, 750, 1.3, now);
      return;
    }

    if (heavy) {
      // Impact lourd arcade : sub-punch + crunch sawtooth + claque bruit filtree
      this._tone(160, 34, 0.18, 'sine', 0.3, now);
      this._tone(240 * comboBoost, 54, 0.15, 'sawtooth', 0.17, now);
      this._noiseBurst(0.11, 0.26, 'bandpass', 1400, 360, 0.9, now);
      this._noiseBurst(0.045, 0.18, 'highpass', 2600, 1800, 0.8, now);
    } else {
      // Impact leger sec et percussif
      this._tone(270 * comboBoost, 64, 0.085, 'triangle', 0.2, now);
      this._tone(420 * comboBoost, 110, 0.06, 'sawtooth', 0.09, now);
      this._noiseBurst(0.055, 0.17, 'bandpass', 1900, 700, 1.1, now);
    }
  }

  private _playBlock(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Garde metallique / nette facon Street Fighter
    this._tone(920, 620, 0.07, 'triangle', 0.15, now);
    this._tone(1480, 980, 0.06, 'square', 0.065, now);
    this._tone(190, 95, 0.06, 'sine', 0.16, now);
    this._noiseBurst(0.055, 0.18, 'highpass', 2800, 1600, 1.4, now);
  }

  private _playWhiff(ev: EngineEvent): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';

    if (moveId === 'sonya_special_vocal_wave') {
      this._tone(520, 880, 0.16, 'sine', 0.09, now);
      this._tone(780, 1170, 0.14, 'triangle', 0.06, now + 0.02);
      this._noiseBurst(0.14, 0.07, 'bandpass', 1200, 2600, 1.8, now);
      return;
    }

    if (isBladeMove(moveId)) {
      if (moveId === 'charlotte_special_counter') {
        // Cliquetis metallique de posture defensive croisee
        this._tone(1480, 1860, 0.08, 'sine', 0.075, now);
        this._tone(2220, 2640, 0.07, 'triangle', 0.055, now + 0.015);
        this._noiseBurst(0.06, 0.07, 'highpass', 3200, 4600, 1.6, now);
        return;
      }
      const heavyBlade =
        moveId === 'charlotte_special_pierce' ||
        moveId === 'charlotte_counter_riposte' ||
        moveId === 'charlotte_jump_heavy' ||
        moveId.indexOf('_3') !== -1;
      // Sifflement de lame tranchante dans l'air
      this._noiseBurst(
        heavyBlade ? 0.11 : 0.075,
        heavyBlade ? 0.12 : 0.09,
        'bandpass',
        heavyBlade ? 1400 : 1900,
        heavyBlade ? 4200 : 4600,
        2.1,
        now
      );
      this._tone(
        heavyBlade ? 1680 : 2100,
        heavyBlade ? 740 : 1180,
        heavyBlade ? 0.085 : 0.06,
        heavyBlade ? 'triangle' : 'sine',
        heavyBlade ? 0.055 : 0.045,
        now
      );
      return;
    }

    if (isWhipMove(moveId)) {
      // Sifflement agile du fouet
      this._noiseBurst(0.1, 0.11, 'bandpass', 900, 3200, 2.2, now);
      this._tone(1100, 420, 0.08, 'sine', 0.045, now);
      return;
    }

    if (moveId.indexOf('aaren_') === 0) {
      // Sifflement spectral / fouet d'ombre de Bimi
      this._noiseBurst(0.095, 0.1, 'bandpass', 720, 2400, 1.9, now);
      this._tone(580, 240, 0.08, 'triangle', 0.05, now);
      return;
    }

    const isHeavy = moveId.indexOf('heavy') !== -1 || moveId.indexOf('special') !== -1;
    const dur = isHeavy ? 0.12 : 0.07;
    this._noiseBurst(
      dur,
      isHeavy ? 0.1 : 0.075,
      'bandpass',
      isHeavy ? 720 : 1200,
      isHeavy ? 220 : 420,
      1.4,
      now
    );
  }

  private _playFireball(isSuper: boolean): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (isSuper) {
      // Super Hadouken : grondement massif + energie plasma
      this._tone(120, 36, 0.4, 'sine', 0.28, now);
      this._tone(180, 920, 0.32, 'sawtooth', 0.15, now);
      this._tone(270, 1140, 0.3, 'sawtooth', 0.1, now, 12);
      this._noiseBurst(0.38, 0.24, 'bandpass', 420, 2200, 1.1, now);
    } else {
      // Hadouken classique : souffle energetique + harmonique montante
      this._tone(210, 620, 0.18, 'sawtooth', 0.11, now);
      this._tone(315, 760, 0.16, 'triangle', 0.09, now, 8);
      this._noiseBurst(0.2, 0.16, 'bandpass', 540, 1900, 1.4, now);
    }
  }

  private _playSuperFlash(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Freeze anime dramatique : carillon cristallin + sub-bass drop
    this._tone(145, 30, 0.46, 'sine', 0.34, now);
    this._tone(210, 46, 0.36, 'sawtooth', 0.12, now);
    this._tone(1046.5, 1046.5, 0.35, 'sine', 0.14, now);
    this._tone(1567.98, 1567.98, 0.38, 'triangle', 0.11, now + 0.03);
    this._tone(2093.0, 2637.02, 0.42, 'sine', 0.1, now + 0.06);
    this._noiseBurst(0.26, 0.16, 'highpass', 3600, 1200, 1.0, now);
  }

  private _playClash(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Choc d'energie / etincelle metallique
    this._tone(1240, 720, 0.12, 'square', 0.11, now);
    this._tone(1820, 2400, 0.11, 'triangle', 0.12, now);
    this._tone(240, 80, 0.12, 'sawtooth', 0.14, now);
    this._noiseBurst(0.13, 0.2, 'highpass', 3400, 1800, 1.1, now);
  }

  private _playGuardBreak(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Bris de cristal lourd + sub-impact Brise-Garde (Charlotte Double Estoc)
    this._tone(150, 30, 0.3, 'sine', 0.34, now);
    this._tone(240, 52, 0.22, 'sawtooth', 0.18, now);
    this._noiseBurst(0.22, 0.26, 'highpass', 3400, 1300, 1.0, now);
    const shards = [2637.02, 3520.0, 2959.96, 4186.01];
    shards.forEach((f, idx) => {
      this._tone(f, f * 0.72, 0.11, 'triangle', 0.095, now + idx * 0.022);
    });
  }

  private _playAarenShield(isBlock: boolean): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(isBlock ? 420 : 280, isBlock ? 680 : 460, 0.14, 'triangle', 0.16, now);
    this._tone(140, 80, 0.12, 'sine', 0.18, now);
  }

  private _playAarenBite(isSpit: boolean): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(isSpit ? 260 : 120, isSpit ? 90 : 52, 0.18, 'sawtooth', 0.22, now);
    this._noiseBurst(0.12, 0.18, 'bandpass', isSpit ? 1800 : 900, 420, 1.2, now);
  }

  private _playAarenTrampoline(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(180, 680, 0.22, 'sine', 0.2, now);
    this._tone(360, 960, 0.16, 'triangle', 0.1, now + 0.03);
  }

  private _playAarenKoglog(isStart: boolean): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (isStart) {
      this._tone(110, 45, 0.45, 'sawtooth', 0.24, now);
      this._tone(330, 880, 0.36, 'triangle', 0.16, now + 0.04);
      this._noiseBurst(0.28, 0.18, 'bandpass', 1200, 3200, 1.1, now);
    } else {
      this._tone(360, 110, 0.22, 'triangle', 0.14, now);
    }
  }

  private _playAarenSlow(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(420, 130, 0.25, 'sine', 0.15, now);
    this._noiseBurst(0.14, 0.1, 'lowpass', 900, 240, 1.5, now);
  }

  private _playCounterParry(isProjectile = false): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Clang metallique brillant double-lame (Contre / Parade projectile)
    const shift = isProjectile ? 1.18 : 1.0;
    this._tone(1860 * shift, 1420 * shift, 0.11, 'triangle', 0.16, now);
    this._tone(2790 * shift, 2380 * shift, 0.12, 'square', 0.075, now);
    this._tone(3720 * shift, 3100 * shift, 0.14, 'sine', 0.1, now + 0.024);
    this._tone(260, 95, 0.09, 'triangle', 0.16, now);
    this._noiseBurst(0.085, 0.22, 'bandpass', 3600, 2400, 2.4, now);
    if (isProjectile) {
      this._tone(2200, 3120, 0.12, 'sine', 0.11, now + 0.032);
    }
  }

  /** Roue crantee des masques : cliquetis mecanique (Normal Bas de Yu). */
  private _playYuWheel(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      this._noiseBurst(0.035, 0.06, 'bandpass', 2600 + i * 240, 1400, 3.2, now + i * 0.045);
      this._tone(520 + i * 90, 420 + i * 70, 0.05, 'square', 0.03, now + i * 0.045);
    }
  }

  /** Masque enfile : claquement de bois + scintillement du masque animal. */
  private _playYuMaskChange(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._noiseBurst(0.09, 0.12, 'bandpass', 1500, 620, 1.6, now);
    this._tone(360, 300, 0.1, 'triangle', 0.07, now);
    this._tone(880, 1320, 0.18, 'sine', 0.05, now + 0.05);
  }

  /** Masque brise : bois qui craque puis tombee de plumes. */
  private _playYuMaskBreak(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._noiseBurst(0.16, 0.16, 'highpass', 3400, 900, 0.9, now);
    this._noiseBurst(0.1, 0.1, 'bandpass', 1200, 500, 2.4, now + 0.03);
    this._tone(220, 120, 0.16, 'sine', 0.07, now);
  }

  /** Masque deja brise : refus sourd de la roue. */
  private _playYuMaskDenied(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(180, 140, 0.14, 'sine', 0.07, now);
    this._noiseBurst(0.07, 0.05, 'lowpass', 700, 380, 1.2, now);
  }

  /** Fleche lourde de l'Ours : depart grave et puissant. */
  private _playYuHeavyShot(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._noiseBurst(0.2, 0.14, 'lowpass', 900, 260, 1.1, now);
    this._tone(220, 90, 0.24, 'triangle', 0.12, now);
    this._noiseBurst(0.12, 0.08, 'bandpass', 2200, 900, 2.0, now + 0.05);
  }

  /** Onde d'impact au sol (tir au sol de l'Ours). */
  private _playYuGroundBurst(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._noiseBurst(0.22, 0.13, 'lowpass', 700, 180, 1.0, now);
    this._tone(110, 62, 0.26, 'sine', 0.13, now);
  }

  /** Illusions du Renard : clone / leurre qui apparait ou se dissipe. */
  private _playYuClone(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._noiseBurst(0.14, 0.06, 'highpass', 3200, 6200, 0.8, now);
    this._tone(1180, 1560, 0.12, 'sine', 0.045, now);
    this._tone(1560, 1040, 0.14, 'sine', 0.035, now + 0.06);
  }

  /** Double fantomatique du Renard : montee spectrale + stun. */
  private _playYuGhost(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(330, 990, 0.42, 'sine', 0.07, now);
    this._tone(660, 1980, 0.3, 'triangle', 0.04, now + 0.04);
    this._noiseBurst(0.3, 0.05, 'bandpass', 1800, 5200, 2.6, now + 0.06);
  }

  /** Pluie des 4 Masques : montee orchestrale puis cloche des 4 masques. */
  private _playYuSuperMasks(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._playSuperFlash();
    const chord = [196.0, 261.63, 329.63, 392.0, 523.25];
    chord.forEach((f, i) => {
      this._tone(f, f * 1.01, 0.8, 'triangle', 0.075, now + 0.03 + i * 0.035);
    });
    this._noiseBurst(0.5, 0.07, 'bandpass', 2400, 5200, 1.8, now + 0.12);
    this._tone(1318.5, 1046.5, 0.5, 'sine', 0.05, now + 0.4);
  }

  private _playBladeThrow(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Sifflement tournoyant de demi-lame lancee (Boomerang / Lame Celeste)
    this._noiseBurst(0.16, 0.14, 'bandpass', 1100, 3400, 2.0, now);
    this._noiseBurst(0.12, 0.1, 'bandpass', 2800, 1400, 2.2, now + 0.07);
    this._tone(980, 1860, 0.12, 'triangle', 0.085, now);
    this._tone(1640, 1180, 0.1, 'sine', 0.065, now + 0.06);
  }

  private _playDuoSpawn(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Arpege K-Pop cristallin lumineux (Sync Duo: Charles 10s)
    const arp = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
    arp.forEach((f, idx) => {
      const t = now + idx * 0.048;
      this._tone(f, f * 1.004, 0.3, 'triangle', 0.11, t);
      this._tone(f * 2, f * 2, 0.18, 'sine', 0.055, t + 0.012);
    });
    this._tone(261.63, 261.63, 0.48, 'sine', 0.11, now);
    this._tone(392.0, 392.0, 0.48, 'sine', 0.08, now);
    this._noiseBurst(0.24, 0.08, 'highpass', 4600, 2400, 1.0, now + 0.08);
  }

  private _playDuoSyncHit(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Echo slash metallique vif et cristallin
    this._noiseBurst(0.055, 0.17, 'highpass', 4200, 2200, 1.6, now);
    this._tone(2480, 1760, 0.07, 'triangle', 0.11, now);
    this._tone(3720, 2960, 0.06, 'sine', 0.075, now + 0.014);
    this._tone(240, 72, 0.075, 'triangle', 0.13, now);
  }

  private _playCharlesShockwave(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Onde de choc puissante (3e coup de Gatling de Charles)
    this._tone(165, 38, 0.28, 'sine', 0.34, now);
    this._tone(420, 120, 0.2, 'sawtooth', 0.16, now);
    this._tone(1640, 880, 0.14, 'triangle', 0.12, now);
    this._noiseBurst(0.22, 0.24, 'bandpass', 1800, 420, 1.0, now);
  }

  private _playDuoEnd(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Carillon doux de retour a Charlotte
    this._tone(1046.5, 783.99, 0.14, 'sine', 0.09, now);
    this._tone(783.99, 523.25, 0.18, 'triangle', 0.08, now + 0.06);
  }

  private _playLassoPull(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Claquement du lasso + traction zip
    this._noiseBurst(0.055, 0.24, 'highpass', 3000, 1200, 1.2, now);
    this._tone(2600, 480, 0.055, 'sawtooth', 0.13, now);
    this._tone(340, 980, 0.09, 'triangle', 0.14, now + 0.04);
    this._tone(980, 260, 0.1, 'triangle', 0.12, now + 0.11);
  }

  private _playPinkCloudSpawn(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Nuage rose vaporeux + scintillement pop-synth
    this._noiseBurst(0.36, 0.12, 'bandpass', 650, 2800, 1.3, now);
    const notes = [523.25, 659.25, 783.99, 987.77, 1318.51];
    notes.forEach((f, idx) => {
      this._tone(f, f * 1.01, 0.22, 'sine', 0.075, now + idx * 0.042);
    });
  }

  private _playSpotlightGrapple(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Cliquetis metallique du crochet + zip ascendant rapide
    this._tone(1980, 1980, 0.05, 'triangle', 0.15, now);
    this._tone(2940, 2620, 0.06, 'sine', 0.11, now + 0.01);
    this._tone(310, 1520, 0.2, 'sawtooth', 0.1, now + 0.045);
    this._tone(465, 1980, 0.18, 'triangle', 0.09, now + 0.05);
    this._noiseBurst(0.18, 0.12, 'bandpass', 900, 3200, 1.8, now + 0.045);
  }

  private _playLoveSongStun(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Arpege Pop-Synth Maj7 brillant + sparkle stellaire ! (Fmaj7 -> C6)
    const arp = [698.46, 880.0, 1046.5, 1318.51, 1567.98, 1760.0];
    arp.forEach((f, idx) => {
      const t = now + idx * 0.055;
      this._tone(f, f * 1.005, 0.34, 'triangle', 0.12, t);
      this._tone(f * 2, f * 2, 0.2, 'sine', 0.055, t + 0.015);
    });
    // Pad chaleureux en soutien
    this._tone(349.23, 349.23, 0.52, 'sine', 0.11, now);
    this._tone(523.25, 523.25, 0.52, 'sine', 0.08, now);
    this._noiseBurst(0.28, 0.07, 'highpass', 4800, 2600, 1.0, now + 0.12);
  }

  private _playBlackMist(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(155, 34, 0.38, 'sawtooth', 0.2, now);
    this._noiseBurst(0.32, 0.2, 'lowpass', 620, 140, 1.0, now);
  }

  private _playImmune(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this._tone(460, 380, 0.06, 'triangle', 0.09, now);
    this._tone(360, 290, 0.07, 'triangle', 0.08, now + 0.065);
  }

  private _playDodge(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Swoosh rapide d'esquive / roulade
    this._noiseBurst(0.11, 0.14, 'bandpass', 520, 2100, 1.6, now);
    this._tone(240, 520, 0.09, 'sine', 0.085, now);
  }

  private _playSkid(ownerId: string): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const nowMs = Date.now();
    const prev = this._lastSkidByOwner[ownerId] || 0;
    if (nowMs - prev < 190) return;
    this._lastSkidByOwner[ownerId] = nowMs;

    const now = ctx.currentTime;
    // Subtil crissement de semelle
    this._noiseBurst(0.065, 0.055, 'bandpass', 2400, 1750, 3.2, now);
    this._tone(1920, 1420, 0.055, 'sine', 0.025, now);
  }

  private _playJump(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Saut leger aerien
    this._tone(185, 460, 0.11, 'sine', 0.095, now);
    this._noiseBurst(0.085, 0.07, 'bandpass', 640, 1700, 1.5, now);
  }

  private _playLandHeavy(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Chute lourde / knockdown au sol
    this._tone(118, 32, 0.18, 'sine', 0.26, now);
    this._noiseBurst(0.14, 0.18, 'lowpass', 320, 90, 0.9, now);
  }

  private _playRoundIntro(roundNum: number): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Carillon arcade "ROUND X - READY"
    const base = roundNum >= 3 ? 1.12 : 1.0;
    this._tone(523.25 * base, 523.25 * base, 0.11, 'triangle', 0.13, now);
    this._tone(659.25 * base, 659.25 * base, 0.11, 'triangle', 0.13, now + 0.1);
    this._tone(783.99 * base, 783.99 * base, 0.22, 'triangle', 0.15, now + 0.2);
    this._tone(1046.5 * base, 1046.5 * base, 0.22, 'sine', 0.08, now + 0.2);
  }

  private _playFightStart(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Gong / cloche arcade energique 2 tons "FIGHT!"
    this._tone(783.99, 783.99, 0.12, 'square', 0.09, now);
    this._tone(1046.5, 1046.5, 0.34, 'triangle', 0.18, now + 0.07);
    this._tone(1567.98, 1567.98, 0.32, 'sine', 0.12, now + 0.07);
    this._tone(140, 62, 0.3, 'sine', 0.24, now + 0.06);
    this._noiseBurst(0.12, 0.14, 'bandpass', 1800, 900, 1.2, now + 0.07);
  }

  private _playKO(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Impact KO dramatique + resonance descendante + echo
    this._tone(190, 32, 0.56, 'sine', 0.34, now);
    this._tone(260, 48, 0.5, 'sawtooth', 0.2, now);
    this._noiseBurst(0.32, 0.28, 'lowpass', 1400, 180, 0.9, now);
    this._tone(587.33, 293.66, 0.45, 'triangle', 0.12, now + 0.12);
    this._tone(440.0, 220.0, 0.52, 'sine', 0.1, now + 0.22);
  }

  private _playTimeOver(): void {
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Double buzzer arcade TIME OVER
    const pulse = (t: number, dur: number): void => {
      this._tone(220, 212, dur, 'sawtooth', 0.15, t);
      this._tone(233, 224, dur, 'square', 0.09, t);
    };
    pulse(now, 0.16);
    pulse(now + 0.21, 0.38);
  }

  destroy(): void {
    this._stopBgmLoop();
    this._unbindUnlockListeners();
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibilityChange);
    }
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
    }
  }
}
