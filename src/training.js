(function (root) {
  'use strict';

  const C =
    typeof module !== 'undefined' && module.exports
      ? require('./constants')
      : root.SF.CONSTANTS;
  const { emptyInput } =
    typeof module !== 'undefined' && module.exports
      ? require('./engine')
      : root.SF.Engine;

  const { STATE, PHASE } = C;

  const DUMMY_MODES = [
    'stand',
    'crouch',
    'auto_block',
    'block_all',
    'jump',
    'counter_jab',
  ];

  const MAX_INPUT_HISTORY = 14;
  const REGEN_DELAY_FRAMES = 60;
  const REGEN_HP_PER_FRAME = 36;
  const AUTO_BLOCK_RESET_FRAMES = 45;

  function computeNumpadDir(input, facing) {
    const forward = facing === 1 ? Boolean(input.right) : Boolean(input.left);
    const back = facing === 1 ? Boolean(input.left) : Boolean(input.right);
    const up = Boolean(input.up || input.jump);
    const down = Boolean(input.down);
    const x = (forward ? 1 : 0) - (back ? 1 : 0);
    const y = (up ? 1 : 0) - (down ? 1 : 0);
    return 5 + x + y * 3;
  }

  function extractButtons(input) {
    const buttons = [];
    if (input.attackA) buttons.push('A');
    if (input.light) buttons.push('L');
    if (input.heavy) buttons.push('H');
    if (input.special) buttons.push('S');
    if (input.super) buttons.push('SP');
    if (input.dodge || input.shield) buttons.push('D');
    return buttons;
  }

  function createEmptyFrameData() {
    return {
      moveName: '',
      startup: 0,
      active: 0,
      recovery: 0,
      total: 0,
      currentFrame: 0,
      phase: 'idle',
      advantage: 0,
      hitLevel: '',
      comboHits: 0,
      comboDamage: 0,
      maxCombo: 0,
      maxDamage: 0,
      lastHitDamage: 0,
    };
  }

  class TrainingController {
    constructor(options = {}) {
      this.active = options.active !== undefined ? Boolean(options.active) : true;
      this.dummyMode = DUMMY_MODES.includes(options.dummyMode)
        ? options.dummyMode
        : 'stand';
      this.autoRegen = options.autoRegen !== undefined ? Boolean(options.autoRegen) : true;
      this.infiniteMeter =
        options.infiniteMeter !== undefined ? Boolean(options.infiniteMeter) : true;
      this.showFrameData =
        options.showFrameData !== undefined ? Boolean(options.showFrameData) : true;
      this.showInputHistory =
        options.showInputHistory !== undefined ? Boolean(options.showInputHistory) : true;

      this.inputHistory = [];
      this.frameData = createEmptyFrameData();

      this._lastInputSig = '5|';
      this._regenIdleFrames = 0;
      this._autoBlockArmed = false;
      this._autoBlockCooldown = 0;
      this._pendingCounterJab = false;
      this._comboActive = false;
    }

    setDummyMode(mode) {
      if (DUMMY_MODES.includes(mode)) {
        this.dummyMode = mode;
        this._autoBlockArmed = false;
        this._autoBlockCooldown = 0;
        this._pendingCounterJab = false;
      }
    }

    setOption(key, value) {
      if (key === 'dummyMode') {
        this.setDummyMode(value);
      } else if (
        key === 'active' ||
        key === 'autoRegen' ||
        key === 'infiniteMeter' ||
        key === 'showFrameData' ||
        key === 'showInputHistory'
      ) {
        this[key] = Boolean(value);
      }
    }

    reset(engine) {
      this.inputHistory = [];
      this.frameData = createEmptyFrameData();
      this._lastInputSig = '5|';
      this._regenIdleFrames = 0;
      this._autoBlockArmed = false;
      this._autoBlockCooldown = 0;
      this._pendingCounterJab = false;
      this._comboActive = false;

      if (!engine) return;

      engine.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;
      if (engine.phase !== PHASE.FIGHT) {
        engine.phase = PHASE.FIGHT;
        engine.phaseFrame = 0;
        engine.roundWinnerId = null;
        engine.winnerId = null;
        engine.endReason = '';
      }

      for (const f of [engine.p1, engine.p2]) {
        if (!f) continue;
        f.health = f.maxHealth;
        f.displayHealth = f.maxHealth;
        if (this.infiniteMeter) {
          f.meter = C.MAX_METER;
        }
      }
    }

    resetPositions(engine) {
      if (!engine) return;
      const p1 = engine.p1;
      const p2 = engine.p2;

      engine.phase = PHASE.FIGHT;
      engine.phaseFrame = 0;
      engine.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;
      engine.hitstopFrames = 0;
      engine.superFlashFrames = 0;
      engine.superFlashOwner = null;
      engine.roundWinnerId = null;
      engine.winnerId = null;
      engine.endReason = '';
      engine.projectiles = [];
      engine.pinkClouds = [];

      const defaults = [
        { f: p1, x: 280, facing: 1 },
        { f: p2, x: 680, facing: -1 },
      ];
      for (const { f, x, facing } of defaults) {
        if (!f) continue;
        f.x = x;
        f.y = C.GROUND_Y;
        f.vx = 0;
        f.vy = 0;
        f.facing = facing;
        f.grounded = true;
        f.state = STATE.IDLE;
        f.stateFrame = 0;
        f.stunFrames = 0;
        f.invulnFrames = 0;
        f.currentMove = null;
        f.gatlingChain = 0;
        f.moveHasHit = false;
        f.moveConnected = false;
        f.airDodgeUsed = false;
        f.airSpecialUpUsed = false;
        f.bewitchedFrames = 0;
        f.confusedFrames = 0;
        f.wrappedFrames = 0;
        f.charmStunActive = false;
        f.charmComboBonus = false;
        f.tripKnockdownTimer = 0;
        f.spotlightAnchor = null;
        f.doubleTimer = 0;
        f.doubleMaxTimer = C.CHARLOTTE_DOUBLE_DURATION;
        f.doubleX = x;
        f.doubleY = C.GROUND_Y;
        f.doubleFacing = facing;
        f.doubleAttacking = false;
        f.duoSyncHitDone = false;
        f.nextDuoHitFrame = 0;
        f.counterParriedThisMove = false;
        f.comboCount = 0;
        f.comboTimer = 0;
        f.health = f.maxHealth;
        f.displayHealth = f.maxHealth;
        if (this.infiniteMeter) {
          f.meter = C.MAX_METER;
        }
      }

      this._regenIdleFrames = 0;
      this._autoBlockArmed = false;
      this._autoBlockCooldown = 0;
      this._pendingCounterJab = false;
      this._comboActive = false;
      this.frameData.comboHits = 0;
      this.frameData.comboDamage = 0;
      this.frameData.phase = 'idle';
      this.frameData.currentFrame = 0;
    }

    _findIncomingThreat(engine) {
      const p1 = engine.p1;
      const p2 = engine.p2;
      const dist = Math.abs(p1.x - p2.x);

      if (p1.state === STATE.ATTACK && p1.currentMove) {
        const m = p1.currentMove;
        const activeOrStartup = p1.stateFrame < m.startup + m.active;
        const threatRange = m.hitbox ? Math.abs(m.hitbox.offsetX) + m.hitbox.width + 60 : 280;
        if (activeOrStartup && dist <= threatRange) {
          return { active: true, hitLevel: m.hitLevel || 'mid' };
        }
      }

      const projectiles = engine.projectiles || [];
      for (const proj of projectiles) {
        if (proj.ownerId !== 'p1') continue;
        const hitLevel = (proj.move && proj.move.hitLevel) || 'mid';
        if (proj.kind === 'blade_homing') {
          const dx = Math.abs(proj.x - p2.x);
          const dy = Math.abs(proj.y - (p2.y - 70));
          const dist2d = Math.hypot(dx, dy);
          if (
            (proj.phase === 'lock' && dx < 260) ||
            (proj.phase === 'dive' && dist2d < 260) ||
            (proj.phase === 'rise' && dx < 120 && dy < 160)
          ) {
            return { active: true, hitLevel };
          }
          continue;
        }
        if (proj.kind === 'blade_boomerang') {
          const movingTowardP2 =
            (proj.vx > 0 && proj.x <= p2.x + 40) ||
            (proj.vx < 0 && proj.x >= p2.x - 40);
          if (
            (movingTowardP2 && Math.abs(proj.x - p2.x) < 240 && Math.abs(proj.y - (p2.y - 70)) < 150) ||
            Math.abs(proj.x - p2.x) < 95
          ) {
            return { active: true, hitLevel };
          }
          continue;
        }
        const movingTowardP2 =
          (proj.vx > 0 && proj.x <= p2.x + 40) ||
          (proj.vx < 0 && proj.x >= p2.x - 40);
        if (movingTowardP2 && Math.abs(proj.x - p2.x) < 220) {
          return {
            active: true,
            hitLevel,
          };
        }
      }

      if (p2.state === STATE.BLOCKSTUN) {
        return { active: true, hitLevel: p2.prevInput && p2.prevInput.down ? 'low' : 'mid' };
      }

      return { active: false, hitLevel: 'mid' };
    }

    _applyGuardInput(input, p2, hitLevel) {
      const away = p2.facing === 1 ? 'left' : 'right';
      input[away] = true;
      if (hitLevel === 'low') {
        input.down = true;
      } else {
        input.down = false;
      }
    }

    getDummyInput(engine) {
      const input = emptyInput();
      if (!engine || engine.phase !== PHASE.FIGHT) return input;

      const p2 = engine.p2;
      const prev2 = p2.prevInput || emptyInput();

      if (this.dummyMode === 'stand') {
        return input;
      }

      if (this.dummyMode === 'crouch') {
        input.down = true;
        return input;
      }

      if (this.dummyMode === 'jump') {
        if (p2.grounded && !prev2.jump && !prev2.up) {
          input.up = true;
          input.jump = true;
        }
        return input;
      }

      if (this.dummyMode === 'block_all') {
        const threat = this._findIncomingThreat(engine);
        if (threat.active) {
          this._applyGuardInput(input, p2, threat.hitLevel);
        }
        return input;
      }

      if (this.dummyMode === 'auto_block') {
        if (
          p2.state === STATE.HITSTUN ||
          p2.state === STATE.KNOCKDOWN ||
          p2.state === STATE.WAKEUP
        ) {
          this._autoBlockArmed = true;
          this._autoBlockCooldown = AUTO_BLOCK_RESET_FRAMES;
        } else if (this._autoBlockArmed) {
          if (p2.state === STATE.BLOCKSTUN) {
            this._autoBlockCooldown = AUTO_BLOCK_RESET_FRAMES;
          } else {
            this._autoBlockCooldown--;
            if (this._autoBlockCooldown <= 0) {
              this._autoBlockArmed = false;
            }
          }
        }

        if (this._autoBlockArmed) {
          const threat = this._findIncomingThreat(engine);
          if (threat.active) {
            this._applyGuardInput(input, p2, threat.hitLevel);
          }
        }
        return input;
      }

      if (this.dummyMode === 'counter_jab') {
        const inStun =
          p2.state === STATE.BLOCKSTUN ||
          p2.state === STATE.HITSTUN ||
          p2.state === STATE.KNOCKDOWN ||
          p2.state === STATE.WAKEUP;

        if (inStun) {
          this._pendingCounterJab = true;
          // Pendant le blockstun, maintenir la garde au cas ou un multi-hit arrive
          if (p2.state === STATE.BLOCKSTUN) {
            const threat = this._findIncomingThreat(engine);
            if (threat.active) {
              this._applyGuardInput(input, p2, threat.hitLevel);
            }
          }
          return input;
        }

        // Premier instant de liberte apres blockstun / hitstun / wakeup -> contre-attaque Jab (4f) !
        const canAct =
          p2.grounded &&
          (p2.state === STATE.IDLE ||
            p2.state === STATE.CROUCH ||
            p2.state === STATE.WALK_BACK ||
            p2.state === STATE.WALK_FWD);

        if (this._pendingCounterJab && canAct) {
          if (prev2.light) {
            // Relacher 1 frame si necessaire pour garantir justPressed.light
            return input;
          }
          input.light = true;
          this._pendingCounterJab = false;
          return input;
        }

        // Hors contre-attaque : bloquer les attaques entrantes pour tester les frame traps
        const threat = this._findIncomingThreat(engine);
        if (threat.active) {
          this._applyGuardInput(input, p2, threat.hitLevel);
        }
        return input;
      }

      return input;
    }

    afterStep(engine, p1Input, events) {
      if (!engine) return;

      const p1 = engine.p1;
      const p2 = engine.p2;
      const in1 = p1Input || emptyInput();
      const evList = Array.isArray(events) ? events : [];

      // 1. Timer gele a 99s et prevention stricte du KO
      engine.roundTimerFrames = C.ROUND_TIME_SECONDS * C.FPS;

      if (
        engine.phase === PHASE.KO ||
        engine.phase === PHASE.ROUND_END ||
        engine.phase === PHASE.MATCH_END ||
        p1.health <= 0 ||
        p2.health <= 0
      ) {
        engine.phase = PHASE.FIGHT;
        engine.phaseFrame = 0;
        engine.roundWinnerId = null;
        engine.winnerId = null;
        engine.endReason = '';
        for (let i = evList.length - 1; i >= 0; i--) {
          if (evList[i] && (evList[i].type === 'ko' || evList[i].type === 'time_over')) {
            evList.splice(i, 1);
          }
        }
      }

      for (const f of [p1, p2]) {
        if (f.health < 1) {
          f.health = 1;
        }
        if (f.state === STATE.KO) {
          f.vy = 0;
          f.y = C.GROUND_Y;
          f.grounded = true;
          if (f.stunFrames > 0) {
            f.state = STATE.HITSTUN;
          } else {
            f.state = STATE.IDLE;
            f.stateFrame = 0;
          }
        } else if (f.state === STATE.VICTORY) {
          if (f.currentMove) {
            f.state = STATE.ATTACK;
          } else {
            f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
            f.stateFrame = 0;
          }
        }
      }

      // 2. Historique des inputs de P1 (14 derniers changements distincts)
      const dir = computeNumpadDir(in1, p1.facing);
      const buttons = extractButtons(in1);
      const sig = `${dir}|${buttons.join(',')}`;

      if (sig === this._lastInputSig) {
        if (this.inputHistory.length > 0 && sig !== '5|') {
          const latest = this.inputHistory[this.inputHistory.length - 1];
          if (latest.frames < 999) latest.frames++;
        }
      } else {
        this._lastInputSig = sig;
        if (dir !== 5 || buttons.length > 0) {
          this.inputHistory.push({
            dir,
            buttons,
            frames: 1,
          });
          if (this.inputHistory.length > MAX_INPUT_HISTORY) {
            this.inputHistory.shift();
          }
        }
      }

      // 3. Suivi des combos et degats depuis les evenements
      for (const ev of evList) {
        if (ev.type === 'hit' && ev.attackerId === 'p1') {
          const dmg = ev.damage || 0;
          this.frameData.lastHitDamage = dmg;
          if (!this._comboActive || ev.combo === 1) {
            this._comboActive = true;
            this.frameData.comboHits = ev.combo || 1;
            this.frameData.comboDamage = dmg;
          } else {
            this.frameData.comboHits = ev.combo || this.frameData.comboHits + 1;
            this.frameData.comboDamage += dmg;
          }
          if (this.frameData.comboHits > this.frameData.maxCombo) {
            this.frameData.maxCombo = this.frameData.comboHits;
          }
          if (this.frameData.comboDamage > this.frameData.maxDamage) {
            this.frameData.maxDamage = this.frameData.comboDamage;
          }
        }
      }

      const p2InComboState =
        p2.state === STATE.HITSTUN || p2.state === STATE.KNOCKDOWN;
      if (!p2InComboState && p1.comboCount === 0) {
        this._comboActive = false;
      }

      // 4. Frame Data temps reel pour P1
      if (p1.state === STATE.ATTACK && p1.currentMove) {
        const m = p1.currentMove;
        const startup = m.startup || 0;
        const active = m.active || 0;
        const recovery = m.recovery || 0;
        const total = startup + active + recovery;
        const cur = p1.stateFrame || 0;

        let phase = 'recovery';
        if (cur < startup) phase = 'startup';
        else if (cur < startup + active) phase = 'active';

        this.frameData.moveName = m.name || m.id || '';
        this.frameData.startup = startup;
        this.frameData.active = active;
        this.frameData.recovery = recovery;
        this.frameData.total = total;
        this.frameData.currentFrame = cur;
        this.frameData.phase = phase;
        this.frameData.hitLevel = m.hitLevel || '';
      } else {
        this.frameData.phase = 'idle';
        this.frameData.currentFrame = 0;
      }

      if (typeof p1.frameAdvantage === 'number') {
        this.frameData.advantage = p1.frameAdvantage;
      }

      // 5. Auto-Regen PV (60 frames apres sortie de hitstun/knockdown) & Jauge Infinie
      const p2Busy =
        p2.state === STATE.HITSTUN ||
        p2.state === STATE.BLOCKSTUN ||
        p2.state === STATE.KNOCKDOWN ||
        p2.state === STATE.WAKEUP;

      if (p2Busy) {
        this._regenIdleFrames = 0;
      } else {
        this._regenIdleFrames++;
        if (this.autoRegen && this._regenIdleFrames >= REGEN_DELAY_FRAMES) {
          if (p2.health < p2.maxHealth) {
            p2.health = Math.min(p2.maxHealth, p2.health + REGEN_HP_PER_FRAME);
            p2.displayHealth = p2.health;
          }
          if (p1.health < p1.maxHealth && p1.state !== STATE.HITSTUN) {
            p1.health = Math.min(p1.maxHealth, p1.health + REGEN_HP_PER_FRAME);
            p1.displayHealth = p1.health;
          }
        }
      }

      if (this.infiniteMeter && engine.superFlashFrames === 0) {
        if (
          !(p1.state === STATE.ATTACK && p1.currentMove && p1.currentMove.category === 'super')
        ) {
          p1.meter = C.MAX_METER;
        }
        if (
          !(p2.state === STATE.ATTACK && p2.currentMove && p2.currentMove.category === 'super')
        ) {
          p2.meter = C.MAX_METER;
        }
      }
    }

    getHudState() {
      return {
        active: this.active,
        dummyMode: this.dummyMode,
        autoRegen: this.autoRegen,
        infiniteMeter: this.infiniteMeter,
        showFrameData: this.showFrameData,
        showInputHistory: this.showInputHistory,
        inputHistory: this.inputHistory.map((entry) => ({
          dir: entry.dir,
          buttons: entry.buttons.slice(),
          frames: entry.frames,
        })),
        frameData: Object.assign({}, this.frameData),
      };
    }
  }

  const exported = { TrainingController, DUMMY_MODES };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.SF = root.SF || {};
    root.SF.Training = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
