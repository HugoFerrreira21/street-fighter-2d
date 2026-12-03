import {
  CHARLOTTE_DOUBLE_DURATION,
  FPS,
  GROUND_Y,
  MAX_METER,
  PHASE,
  ROUND_TIME_SECONDS,
  STATE,
} from './constants';
import { emptyInput, type FightEngine } from './engine';
import type { EngineEvent, FighterRuntimeState, HitLevel, InputState } from './types';
import { getCharacterPlugin } from '../characters/registry';

export type DummyModeId =
  | 'stand'
  | 'crouch'
  | 'jump'
  | 'block_all'
  | 'auto_block'
  | 'counter_jab';

export interface DummyModeOption {
  id: DummyModeId;
  label: string;
}

export const DUMMY_MODES: readonly DummyModeOption[] = [
  { id: 'stand', label: 'Debout' },
  { id: 'crouch', label: 'Accroupi' },
  { id: 'jump', label: 'Saut continu' },
  { id: 'block_all', label: 'Garde auto (tout)' },
  { id: 'auto_block', label: 'Garde après hit' },
  { id: 'counter_jab', label: 'Contre-attaque Jab' },
];

const MAX_INPUT_HISTORY = 14;
const AUTO_BLOCK_RESET_FRAMES = 40;
const REGEN_DELAY_FRAMES = 60;
const REGEN_HP_PER_FRAME = 14;

export interface InputHistoryEntry {
  dir: number;
  buttons: string[];
  frames: number;
}

export interface TrainingFrameData {
  moveName: string;
  startup: number;
  active: number;
  recovery: number;
  total: number;
  currentFrame: number;
  phase: 'idle' | 'startup' | 'active' | 'recovery';
  advantage: number;
  hitLevel: string;
  lastHitDamage: number;
  comboHits: number;
  comboDamage: number;
  maxCombo: number;
  maxDamage: number;
}

export interface TrainingHudState {
  active: boolean;
  dummyMode: DummyModeId;
  autoRegen: boolean;
  infiniteMeter: boolean;
  showFrameData: boolean;
  showInputHistory: boolean;
  inputHistory: InputHistoryEntry[];
  frameData: TrainingFrameData;
}

function computeNumpadDir(input: InputState, facing: 1 | -1): number {
  const horiz = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const relH = horiz * facing;
  const vert = input.down ? -1 : input.up || input.jump ? 1 : 0;

  if (vert === -1) {
    if (relH < 0) return 1;
    if (relH > 0) return 3;
    return 2;
  }
  if (vert === 1) {
    if (relH < 0) return 7;
    if (relH > 0) return 9;
    return 8;
  }
  if (relH < 0) return 4;
  if (relH > 0) return 6;
  return 5;
}

function extractButtons(input: InputState): string[] {
  const out: string[] = [];
  if (input.attackA) out.push('A');
  if (input.light) out.push('LP');
  if (input.heavy) out.push('HP');
  if (input.special) out.push('SP');
  if (input.super) out.push('SU');
  if (input.dodge || input.shield) out.push('SH');
  if (input.jump) out.push('JMP');
  return out;
}

function isBlockingState(state: string): boolean {
  return state === STATE.BLOCKSTUN;
}

export class TrainingController {
  active = false;
  dummyMode: DummyModeId = 'stand';
  autoRegen = true;
  infiniteMeter = true;
  showFrameData = true;
  showInputHistory = true;

  inputHistory: InputHistoryEntry[] = [];
  private _lastInputSig = '';
  private _regenIdleFrames = 0;
  private _autoBlockArmed = false;
  private _autoBlockCooldown = 0;
  private _pendingCounterJab = false;
  private _comboActive = false;

  frameData: TrainingFrameData = {
    moveName: '—',
    startup: 0,
    active: 0,
    recovery: 0,
    total: 0,
    currentFrame: 0,
    phase: 'idle',
    advantage: 0,
    hitLevel: '',
    lastHitDamage: 0,
    comboHits: 0,
    comboDamage: 0,
    maxCombo: 0,
    maxDamage: 0,
  };

  setDummyMode(mode: string): boolean {
    if (DUMMY_MODES.some((m) => m.id === mode)) {
      this.dummyMode = mode as DummyModeId;
      this._autoBlockArmed = false;
      this._autoBlockCooldown = 0;
      this._pendingCounterJab = false;
      return true;
    }
    return false;
  }

  enter(engine: FightEngine | null): void {
    this.active = true;
    this.inputHistory = [];
    this._lastInputSig = '';
    this._regenIdleFrames = 0;
    this._autoBlockArmed = false;
    this._autoBlockCooldown = 0;
    this._pendingCounterJab = false;
    this._comboActive = false;

    if (!engine) return;

    engine.roundTimerFrames = ROUND_TIME_SECONDS * FPS;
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
        f.meter = MAX_METER;
      }
    }
  }

  resetPositions(engine: FightEngine | null): void {
    if (!engine) return;
    const p1 = engine.p1;
    const p2 = engine.p2;

    engine.phase = PHASE.FIGHT;
    engine.phaseFrame = 0;
    engine.roundTimerFrames = ROUND_TIME_SECONDS * FPS;
    engine.hitstopFrames = 0;
    engine.superFlashFrames = 0;
    engine.superFlashOwner = null;
    engine.roundWinnerId = null;
    engine.winnerId = null;
    engine.endReason = '';
    engine.projectiles = [];
    engine.pinkClouds = [];

    const defaults: ReadonlyArray<{ f: FighterRuntimeState; x: number; facing: 1 | -1 }> = [
      { f: p1, x: 280, facing: 1 },
      { f: p2, x: 680, facing: -1 },
    ];

    for (const { f, x, facing } of defaults) {
      if (!f) continue;
      f.x = x;
      f.y = GROUND_Y;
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
      f.slowFrames = 0;
      f.swallowFrames = 0;
      f.swallowOwnerId = null;
      f.counterParriedThisMove = false;
      f.comboCount = 0;
      f.comboTimer = 0;
      f.health = f.maxHealth;
      f.displayHealth = f.maxHealth;
      const plugin = getCharacterPlugin(f.charId);
      plugin.restoreExtraState(f.extra, plugin.createExtraState());
      plugin.onRoundReset?.(f);
      if (this.infiniteMeter) {
        f.meter = MAX_METER;
      }
    }
    void CHARLOTTE_DOUBLE_DURATION;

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

  private _findIncomingThreat(engine: FightEngine): { active: boolean; hitLevel: HitLevel } {
    const p1 = engine.p1;
    const p2 = engine.p2;
    const dist = Math.abs(p1.x - p2.x);

    if (p1.state === STATE.ATTACK && p1.currentMove) {
      const m = p1.currentMove;
      const activeOrStartup = p1.stateFrame < (m.startup ?? 0) + (m.active ?? 0);
      const threatRange = m.hitbox ? Math.abs(m.hitbox.offsetX) + m.hitbox.width + 60 : 280;
      if (activeOrStartup && dist <= threatRange) {
        return { active: true, hitLevel: m.hitLevel || 'mid' };
      }
    }

    const projectiles = engine.projectiles || [];
    for (const proj of projectiles) {
      if (proj.ownerId !== 'p1') continue;
      const hitLevel: HitLevel = (proj.move && proj.move.hitLevel) || 'mid';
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
          (proj.vx > 0 && proj.x <= p2.x + 40) || (proj.vx < 0 && proj.x >= p2.x - 40);
        if (
          (movingTowardP2 &&
            Math.abs(proj.x - p2.x) < 240 &&
            Math.abs(proj.y - (p2.y - 70)) < 150) ||
          Math.abs(proj.x - p2.x) < 95
        ) {
          return { active: true, hitLevel };
        }
        continue;
      }
      const movingTowardP2 =
        (proj.vx > 0 && proj.x <= p2.x + 40) || (proj.vx < 0 && proj.x >= p2.x - 40);
      if (movingTowardP2 && Math.abs(proj.x - p2.x) < 220) {
        return { active: true, hitLevel };
      }
    }

    if (isBlockingState(p2.state)) {
      return { active: true, hitLevel: p2.prevInput && p2.prevInput.down ? 'low' : 'mid' };
    }

    return { active: false, hitLevel: 'mid' };
  }

  private _applyGuardInput(
    input: InputState,
    p2: FighterRuntimeState,
    hitLevel: HitLevel
  ): void {
    const away = p2.facing === 1 ? 'left' : 'right';
    input[away] = true;
    input.down = hitLevel === 'low';
  }

  getDummyInput(engine: FightEngine | null): InputState {
    const input = emptyInput();
    if (!engine || engine.phase !== PHASE.FIGHT) return input;

    const p2 = engine.p2;
    const prev2 = p2.prevInput || emptyInput();

    if (this.dummyMode === 'stand') return input;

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
        if (isBlockingState(p2.state)) {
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
        isBlockingState(p2.state) ||
        p2.state === STATE.HITSTUN ||
        p2.state === STATE.KNOCKDOWN ||
        p2.state === STATE.WAKEUP;

      if (inStun) {
        this._pendingCounterJab = true;
        if (isBlockingState(p2.state)) {
          const threat = this._findIncomingThreat(engine);
          if (threat.active) {
            this._applyGuardInput(input, p2, threat.hitLevel);
          }
        }
        return input;
      }

      const canAct =
        p2.grounded &&
        (p2.state === STATE.IDLE ||
          p2.state === STATE.CROUCH ||
          p2.state === STATE.WALK_FWD ||
          p2.state === STATE.WALK_BACK);

      if (this._pendingCounterJab && canAct) {
        if (prev2.light) return input;
        input.light = true;
        this._pendingCounterJab = false;
        return input;
      }

      const threat = this._findIncomingThreat(engine);
      if (threat.active) {
        this._applyGuardInput(input, p2, threat.hitLevel);
      }
      return input;
    }

    return input;
  }

  afterStep(engine: FightEngine | null, p1Input?: InputState | null, events?: EngineEvent[]): void {
    if (!engine) return;

    const p1 = engine.p1;
    const p2 = engine.p2;
    const in1 = p1Input || emptyInput();
    const evList = Array.isArray(events) ? events : [];

    engine.roundTimerFrames = ROUND_TIME_SECONDS * FPS;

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
        f.y = GROUND_Y;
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
        this.inputHistory.push({ dir, buttons, frames: 1 });
        if (this.inputHistory.length > MAX_INPUT_HISTORY) {
          this.inputHistory.shift();
        }
      }
    }

    for (const ev of evList) {
      if (ev.type === 'hit' && ev.attackerId === 'p1') {
        const dmg = typeof ev.damage === 'number' ? ev.damage : 0;
        const combo = typeof ev.combo === 'number' ? ev.combo : 1;
        this.frameData.lastHitDamage = dmg;
        if (!this._comboActive || combo === 1) {
          this._comboActive = true;
          this.frameData.comboHits = combo;
          this.frameData.comboDamage = dmg;
        } else {
          this.frameData.comboHits = combo || this.frameData.comboHits + 1;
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

    const p2InComboState = p2.state === STATE.HITSTUN || p2.state === STATE.KNOCKDOWN;
    if (!p2InComboState && p1.comboCount === 0) {
      this._comboActive = false;
    }

    if (p1.state === STATE.ATTACK && p1.currentMove) {
      const m = p1.currentMove;
      const startup = m.startup || 0;
      const active = m.active || 0;
      const recovery = m.recovery || 0;
      const total = startup + active + recovery;
      const cur = p1.stateFrame || 0;

      let phase: TrainingFrameData['phase'] = 'recovery';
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

    const p2Busy =
      p2.state === STATE.HITSTUN ||
      isBlockingState(p2.state) ||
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
      if (!(p1.state === STATE.ATTACK && p1.currentMove && p1.currentMove.category === 'super')) {
        p1.meter = MAX_METER;
      }
      if (!(p2.state === STATE.ATTACK && p2.currentMove && p2.currentMove.category === 'super')) {
        p2.meter = MAX_METER;
      }
    }
  }

  getHudState(): TrainingHudState {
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
