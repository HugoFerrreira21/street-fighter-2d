(function (root) {
  'use strict';

  /**
   * Effets sonores proceduraux via Web Audio API (aucun fichier audio externe requis).
   */
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    _ensureContext() {
      if (this.muted) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    playEvents(events) {
      if (this.muted || !events || events.length === 0) return;
      for (const ev of events) {
        switch (ev.type) {
          case 'hit':
            this._playHit(ev.heavy);
            break;
          case 'block':
            this._playBlock();
            break;
          case 'whiff':
            this._playWhiff();
            break;
          case 'fireball':
            this._playFireball(false);
            break;
          case 'pink_mist':
          case 'bewitch':
            this._playTone(580, 920, 0.22, 'sine', 0.11);
            break;
          case 'lasso_pull':
            this._playTone(420, 160, 0.12, 'triangle', 0.14);
            break;
          case 'black_mist':
            this._playTone(150, 38, 0.36, 'sawtooth', 0.2);
            break;
          case 'super_fireball':
          case 'super_flash':
            this._playFireball(true);
            break;
          case 'clash':
            this._playBlock();
            break;
          case 'ko':
            this._playKO();
            break;
          case 'fight_start':
            this._playTone(520, 780, 0.14, 'square', 0.08);
            break;
        }
      }
    }

    _playTone(startFreq, endFreq, duration, type, volume) {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    _playHit(heavy) {
      this._playTone(heavy ? 180 : 260, 42, heavy ? 0.14 : 0.08, 'sawtooth', heavy ? 0.18 : 0.12);
    }

    _playBlock() {
      this._playTone(640, 220, 0.07, 'triangle', 0.12);
    }

    _playWhiff() {
      this._playTone(320, 140, 0.05, 'sine', 0.04);
    }

    _playFireball(isSuper) {
      this._playTone(isSuper ? 220 : 280, isSuper ? 880 : 540, isSuper ? 0.28 : 0.16, 'sawtooth', isSuper ? 0.16 : 0.1);
    }

    _playKO() {
      this._playTone(220, 55, 0.45, 'sawtooth', 0.2);
    }
  }

  root.SF = root.SF || {};
  root.SF.Audio = { SoundFX };
})(window);
