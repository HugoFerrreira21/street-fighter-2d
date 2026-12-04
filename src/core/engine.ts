import {
  AIR_DODGE_FRAMES,
  AIR_DODGE_INVULN_FRAMES,
  AIR_DODGE_SPEED,
  CROUCH_HEIGHT,
  FPS,
  GRAVITY,
  GROUND_ACCEL,
  GROUND_DECEL,
  GROUND_FRICTION,
  GROUND_Y,
  HURTBOX_WIDTH,
  INPUT_BUFFER_FRAMES,
  INTRO_FRAMES,
  KNOCKDOWN_FRAMES,
  KO_FRAMES,
  MAX_METER,
  PHASE,
  PUSHBOX_WIDTH,
  ROLL_FRAMES,
  ROLL_INVULN_FRAMES,
  ROLL_SPEED,
  ROUND_END_FRAMES,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  SKID_THRESHOLD,
  STAGE_LEFT,
  STAGE_RIGHT,
  STAND_HEIGHT,
  STATE,
  WAKEUP_INVULN_FRAMES,
} from './constants';

const AIR_CONTROL_ACCEL = 0.45;
const AIR_DODGE_SPEED_X = AIR_DODGE_SPEED;
const AIR_DODGE_SPEED_Y = AIR_DODGE_SPEED;
const BLOCK_CHIP_KILL = false;
const COMBO_SCALING = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4] as const;
const MIN_COMBO_SCALE = 0.35;
const HITSTOP_LIGHT = 4;
const HITSTOP_HEAVY = 8;
const HITSTOP_SUPER = 12;
const METER_GAIN_TAKE_HIT = 5;
const MOTION_WINDOW = 14;
const SUPER_FREEZE_FRAMES = 24;
const SKID_SPEED_THRESHOLD = SKID_THRESHOLD;
import type {
  EngineEvent,
  EngineSnapshot,
  FighterId,
  FighterRuntimeState,
  FighterSnapshot,
  HitLevel,
  HitboxRect,
  InputBuffer,
  InputState,
  MatchPhase,
  MoveDef,
  MoveMapEntry,
  NormalDir,
  PinkCloudZone,
  PlayerSlot,
  ProjectileSnapshot,
  ProjectileState,
} from './types';
import type { CharacterPlugin, EngineHookContext } from '../characters/types';
import { getCharacterPlugin, getMoveById, isValidFighterId } from '../characters/registry';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function rectsOverlap(a: HitboxRect | null, b: HitboxRect | null): boolean {
  if (!a || !b) return false;
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export function emptyInput(): InputState {
  return {
    left: false,
    right: false,
    up: false,
    jump: false,
    noUpJump: false,
    down: false,
    light: false,
    heavy: false,
    special: false,
    super: false,
    dodge: false,
    shield: false,
    attackA: false,
  };
}

export function createEmptyInputBuffer(): InputBuffer {
  return {
    light: 0,
    heavy: 0,
    special: 0,
    super: 0,
    attackA: 0,
    jump: 0,
    dodge: 0,
  };
}

const INPUT_KEYS: readonly (keyof InputBuffer)[] = [
  'light',
  'heavy',
  'special',
  'super',
  'attackA',
  'jump',
  'dodge',
];

function createFighter(
  id: PlayerSlot,
  x: number,
  facing: 1 | -1,
  charId: FighterId,
  isMirrorP2: boolean
): FighterRuntimeState {
  const plugin = getCharacterPlugin(charId);
  const def = plugin.meta;
  const color = isMirrorP2 ? '#c084fc' : def.color;
  const accent = isMirrorP2 ? '#f3e8ff' : def.accent;

  const fighter: FighterRuntimeState = {
    id,
    charId: def.id,
    name: `${id.toUpperCase()} · ${def.name}`,
    color,
    accent,
    secondary: def.secondary,
    hairColor: def.hairColor,
    skinColor: def.skinColor,
    hasNose: def.hasNose !== false,

    walkForwardSpeed: def.walkSpeed,
    walkBackwardSpeed: def.backWalkSpeed,
    jumpVelocity: def.jumpVel,
    jumpForwardSpeed: def.jumpForwardSpeed,
    jumpBackwardSpeed: def.jumpBackwardSpeed,
    moveMap: { ...(def.moveMap as Record<string, MoveMapEntry>) },

    x,
    y: GROUND_Y,
    vx: 0,
    vy: 0,
    facing,
    grounded: true,

    maxHealth: def.maxHp,
    health: def.maxHp,
    displayHealth: def.maxHp,
    meter: 0,
    roundsWon: 0,

    state: STATE.IDLE,
    stateFrame: 0,
    stunFrames: 0,
    invulnFrames: 0,

    airDodgeUsed: false,
    airSpecialUpUsed: false,
    rollDir: 0,

    bewitchedFrames: 0,
    confusedFrames: 0,
    wrappedFrames: 0,
    charmStunActive: false,
    charmComboBonus: false,
    tripKnockdownTimer: 0,
    slowFrames: 0,
    swallowFrames: 0,
    swallowOwnerId: null,
    counterParriedThisMove: false,

    currentMove: null,
    gatlingChain: 0,
    moveHasHit: false,
    moveConnected: false,
    moveHitsDone: 0,
    nextHitFrame: 0,
    projectileSpawned: false,
    pinkCloudSpawned: false,

    comboCount: 0,
    comboTimer: 0,
    lastMoveName: '',
    frameAdvantage: 0,

    prevInput: emptyInput(),
    dirHistory: [],
    inputBuffer: createEmptyInputBuffer(),
    extra: plugin.createExtraState(),
  };

  plugin.onRoundReset?.(fighter);
  return fighter;
}

export interface FightEngineOptions {
  p1Char?: string;
  p2Char?: string;
}

export class FightEngine {
  p1CharId: FighterId;
  p2CharId: FighterId;
  frame = 0;
  roundNumber = 1;
  phase: MatchPhase = PHASE.INTRO;
  phaseFrame = 0;
  roundTimerFrames = ROUND_TIME_SECONDS * FPS;

  hitstopFrames = 0;
  superFlashFrames = 0;
  superFlashOwner: PlayerSlot | null = null;
  shakeFrames = 0;
  shakeIntensity = 0;

  winnerId: PlayerSlot | 'draw' | null = null;
  roundWinnerId: PlayerSlot | 'draw' | null = null;
  endReason = '';

  p1!: FighterRuntimeState;
  p2!: FighterRuntimeState;
  projectiles: ProjectileState[] = [];
  pinkClouds: PinkCloudZone[] = [];
  events: EngineEvent[] = [];

  private _projSeq = 0;

  constructor(options: FightEngineOptions = {}) {
    this.p1CharId = options.p1Char && isValidFighterId(options.p1Char) ? options.p1Char : 'sonya';
    this.p2CharId = options.p2Char && isValidFighterId(options.p2Char) ? options.p2Char : 'charlotte';
    this.resetMatch();
  }

  setCharacters(p1CharId: string, p2CharId: string): void {
    this.p1CharId = isValidFighterId(p1CharId) ? p1CharId : 'sonya';
    this.p2CharId = isValidFighterId(p2CharId) ? p2CharId : 'charlotte';
    this.resetMatch();
  }

  hasActiveProjectile(ownerId: PlayerSlot): boolean {
    return this.projectiles.some((p) => p.ownerId === ownerId && !p.dead);
  }

  hasActiveProjectileKind(ownerId: PlayerSlot, kind: string): boolean {
    return this.projectiles.some((p) => p.ownerId === ownerId && p.kind === kind && !p.dead);
  }

  hasActiveBladeProjectile(ownerId: PlayerSlot): boolean {
    return this.projectiles.some(
      (p) =>
        p.ownerId === ownerId &&
        !p.dead &&
        (p.kind === 'blade_boomerang' || p.kind === 'blade_homing')
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _plugin(f: FighterRuntimeState<any>): CharacterPlugin<any> {
    return getCharacterPlugin(f.charId);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _opponent(f: FighterRuntimeState<any>): FighterRuntimeState {
    return f.id === 'p1' ? this.p2 : this.p1;
  }

  private _hookCtx(): EngineHookContext {
    return {
      frame: this.frame,
      emit: (evt) => {
        this.events.push({ ...evt, frame: this.frame } as EngineEvent);
      },
      projectiles: this.projectiles,
      spawnProjectile: (proj) => {
        this.projectiles.push(proj);
      },
      spawnPinkCloud: (zone) => {
        this.pinkClouds.push({
          ownerId: zone.ownerId,
          x: zone.x,
          y: zone.y,
          radiusX: zone.radiusX,
          height: zone.height,
          framesLeft: zone.duration,
          maxFrames: zone.duration,
          ripples: [
            { x: -zone.radiusX * 0.45, y: 12, radius: 18, life: 30, maxLife: 45 },
            { x: 0, y: 8, radius: 22, life: 15, maxLife: 45 },
            { x: zone.radiusX * 0.45, y: 14, radius: 16, life: 40, maxLife: 45 },
          ],
        });
      },
      addHitstop: (frames) => {
        this.hitstopFrames = Math.max(this.hitstopFrames, frames);
      },
      consumeInputBuffer: (f, keys) => {
        this._consumeInputBuffer(f, keys);
      },
      startMove: (f, move, gatlingStep = 0) => {
        this._startMove(f, move, emptyInput(), gatlingStep);
      },
      applyHit: (attacker, defender, move, defenderInput, impactX, impactY, isProjectile) => {
        this._applyHit(attacker, defender, move, defenderInput, impactX, impactY, isProjectile);
      },
      canBlock: (defender, defenderInput, hitLevel) => {
        return this._canBlock(defender, defenderInput, hitLevel);
      },
      getHurtbox: (f) => this.getHurtbox(f),
      getActiveHitbox: (f) => this.getActiveHitbox(f),
      hasActiveProjectile: (ownerId) =>
        this.projectiles.some((p) => p.ownerId === ownerId && !p.dead),
      hasActiveProjectileKind: (ownerId, kind) =>
        this.projectiles.some((p) => p.ownerId === ownerId && p.kind === kind && !p.dead),
      getMoveById: (id) => getMoveById(id),
    };
  }

  private _getMove(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    f: FighterRuntimeState<any>,
    slot: string,
    dir: NormalDir = 'neutral'
  ): MoveDef | null {
    const plugin = this._plugin(f);
    const overrideId = plugin.onSelectMove?.(f, slot, dir);
    if (overrideId) {
      return plugin.moves[overrideId] || getMoveById(overrideId);
    }

    const entry = f.moveMap[slot];
    if (!entry) return null;
    if (Array.isArray(entry)) {
      const id = entry[0];
      return id ? plugin.moves[id] || getMoveById(id) : null;
    }
    if (typeof entry === 'object' && 'byMask' in entry) {
      // Handled by plugin.onSelectMove when a mask is equipped; missing mask returns null.
      return null;
    }
    if (typeof entry === 'string') {
      return plugin.moves[entry] || getMoveById(entry);
    }
    return null;
  }

  private _getGatlingMove(f: FighterRuntimeState, dir: NormalDir, step: number): MoveDef | null {
    const plugin = this._plugin(f);
    const slot = `gatling_${dir}`;
    const overrideId = plugin.onSelectMove?.(f, slot, dir);
    if (overrideId) {
      const mv = plugin.moves[overrideId] || getMoveById(overrideId);
      if (mv) return mv;
    }
    const list = f.moveMap[`normal_${dir}`];
    if (!Array.isArray(list) || list.length === 0) return null;
    const idx = clamp(step - 1, 0, list.length - 1);
    const id = list[idx];
    return id ? plugin.moves[id] || getMoveById(id) : null;
  }

  private _resolveNormalDir(input: InputState): NormalDir {
    if (input.up) return 'up';
    if (input.down) return 'down';
    if (input.left || input.right) return 'side';
    return 'neutral';
  }

  isFighterInPinkCloud(f: FighterRuntimeState): boolean {
    if (!this.pinkClouds || this.pinkClouds.length === 0) return false;
    for (const cloud of this.pinkClouds) {
      if (Math.abs(f.x - cloud.x) <= cloud.radiusX && f.y >= GROUND_Y - cloud.height) {
        return true;
      }
    }
    return false;
  }

  resetMatch(): void {
    this.frame = 0;
    this.roundNumber = 1;
    this.phase = PHASE.INTRO;
    this.phaseFrame = 0;
    this.roundTimerFrames = ROUND_TIME_SECONDS * FPS;

    this.hitstopFrames = 0;
    this.superFlashFrames = 0;
    this.superFlashOwner = null;
    this.shakeFrames = 0;
    this.shakeIntensity = 0;

    this.winnerId = null;
    this.roundWinnerId = null;
    this.endReason = '';
    this._projSeq = 0;

    const isMirror = this.p1CharId === this.p2CharId;
    this.p1 = createFighter('p1', 280, 1, this.p1CharId, false);
    this.p2 = createFighter('p2', 680, -1, this.p2CharId, isMirror);

    this.projectiles = [];
    this.pinkClouds = [];
    this.events = [];
  }

  resetRound(): void {
    const p1Rounds = this.p1.roundsWon;
    const p2Rounds = this.p2.roundsWon;
    const p1Meter = Math.min(MAX_METER, this.p1.meter);
    const p2Meter = Math.min(MAX_METER, this.p2.meter);
    const p1Name = this.p1.name;
    const p2Name = this.p2.name;
    const isMirror = this.p1CharId === this.p2CharId;

    this.p1 = createFighter('p1', 280, 1, this.p1CharId, false);
    this.p2 = createFighter('p2', 680, -1, this.p2CharId, isMirror);

    this.p1.name = p1Name;
    this.p2.name = p2Name;
    this.p1.roundsWon = p1Rounds;
    this.p2.roundsWon = p2Rounds;
    this.p1.meter = p1Meter;
    this.p2.meter = p2Meter;

    this.phase = PHASE.INTRO;
    this.phaseFrame = 0;
    this.roundTimerFrames = ROUND_TIME_SECONDS * FPS;
    this.hitstopFrames = 0;
    this.superFlashFrames = 0;
    this.superFlashOwner = null;
    this.roundWinnerId = null;
    this.endReason = '';
    this.projectiles = [];
    this.pinkClouds = [];
  }

  private _snapshotFighter(f: FighterRuntimeState): FighterSnapshot {
    const plugin = this._plugin(f);
    const { currentMove, moveMap: _moveMap, extra, ...rest } = f;
    return {
      ...rest,
      prevInput: { ...f.prevInput },
      dirHistory: f.dirHistory.map((d) => ({ ...d })),
      inputBuffer: { ...f.inputBuffer },
      currentMoveId: currentMove ? currentMove.id : null,
      extra: plugin.snapshotExtraState(extra),
    };
  }

  private _restoreFighter(f: FighterRuntimeState, snap: FighterSnapshot): void {
    const plugin = getCharacterPlugin(snap.charId);
    const def = plugin.meta;
    const currentMove = snap.currentMoveId ? plugin.moves[snap.currentMoveId] || getMoveById(snap.currentMoveId) : null;
    const extraSnap = plugin.snapshotExtraState(snap.extra);

    Object.assign(f, {
      ...snap,
      moveMap: { ...(def.moveMap as Record<string, MoveMapEntry>) },
      prevInput: { ...snap.prevInput },
      dirHistory: snap.dirHistory.map((d) => ({ ...d })),
      inputBuffer: { ...snap.inputBuffer },
      currentMove,
      extra: f.charId === snap.charId ? f.extra : plugin.createExtraState(),
    });
    delete (f as unknown as Record<string, unknown>).currentMoveId;
    plugin.restoreExtraState(f.extra, extraSnap);
  }

  saveState(): EngineSnapshot {
    return {
      p1CharId: this.p1CharId,
      p2CharId: this.p2CharId,
      frame: this.frame,
      roundNumber: this.roundNumber,
      phase: this.phase,
      phaseFrame: this.phaseFrame,
      roundTimerFrames: this.roundTimerFrames,
      hitstopFrames: this.hitstopFrames,
      superFlashFrames: this.superFlashFrames,
      superFlashOwner: this.superFlashOwner,
      shakeFrames: this.shakeFrames,
      shakeIntensity: this.shakeIntensity,
      winnerId: this.winnerId,
      roundWinnerId: this.roundWinnerId,
      endReason: this.endReason,
      p1: this._snapshotFighter(this.p1),
      p2: this._snapshotFighter(this.p2),
      projectiles: this.projectiles.map((p): ProjectileSnapshot => {
        const { move, ...rest } = p;
        return {
          ...rest,
          homing: p.homing ? { ...p.homing } : null,
          groundBurst: p.groundBurst ? { ...p.groundBurst } : null,
          moveId: move ? move.id : null,
        };
      }),
      pinkClouds: this.pinkClouds.map((c) => ({
        ...c,
        ripples: c.ripples.map((r) => ({ ...r })),
      })),
    };
  }

  loadState(snap: EngineSnapshot): void {
    if (!snap) return;
    this.p1CharId = snap.p1CharId;
    this.p2CharId = snap.p2CharId;
    this.frame = snap.frame;
    this.roundNumber = snap.roundNumber;
    this.phase = snap.phase;
    this.phaseFrame = snap.phaseFrame;
    this.roundTimerFrames = snap.roundTimerFrames;
    this.hitstopFrames = snap.hitstopFrames;
    this.superFlashFrames = snap.superFlashFrames;
    this.superFlashOwner = snap.superFlashOwner;
    this.shakeFrames = snap.shakeFrames;
    this.shakeIntensity = snap.shakeIntensity;
    this.winnerId = snap.winnerId;
    this.roundWinnerId = snap.roundWinnerId;
    this.endReason = snap.endReason;

    this._restoreFighter(this.p1, snap.p1);
    this._restoreFighter(this.p2, snap.p2);

    this.projectiles = (snap.projectiles || []).map((p): ProjectileState => {
      const { moveId, ...rest } = p;
      return {
        ...rest,
        homing: p.homing ? { ...p.homing } : null,
        groundBurst: p.groundBurst ? { ...p.groundBurst } : null,
        move: moveId ? getMoveById(moveId) : null,
      };
    });

    this.pinkClouds = (snap.pinkClouds || []).map((c) => ({
      ...c,
      ripples: c.ripples.map((r) => ({ ...r })),
    }));
  }

  getEffectiveStats(f: FighterRuntimeState): {
    walkForwardSpeed: number;
    walkBackwardSpeed: number;
    jumpForwardSpeed: number;
    jumpBackwardSpeed: number;
    damageMultiplier: number;
  } {
    const pluginStats = this._plugin(f).getEffectiveStats?.(f);
    const slowMult = f.slowFrames > 0 ? 0.5 : 1;
    return {
      walkForwardSpeed: (pluginStats?.walkForwardSpeed ?? f.walkForwardSpeed) * slowMult,
      walkBackwardSpeed: (pluginStats?.walkBackwardSpeed ?? f.walkBackwardSpeed) * slowMult,
      jumpForwardSpeed: (pluginStats?.jumpForwardSpeed ?? f.jumpForwardSpeed) * slowMult,
      jumpBackwardSpeed: (pluginStats?.jumpBackwardSpeed ?? f.jumpBackwardSpeed) * slowMult,
      damageMultiplier: pluginStats?.damageMultiplier ?? 1,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getHurtbox(f: FighterRuntimeState<any>): HitboxRect {
    const crouching = f.state === STATE.CROUCH;
    const h = crouching ? CROUCH_HEIGHT : STAND_HEIGHT;
    const ext = this._plugin(f).getHurtboxExtension?.(f) ?? 0;
    const w = HURTBOX_WIDTH + ext;
    const x = f.facing === 1 ? f.x - HURTBOX_WIDTH / 2 : f.x - HURTBOX_WIDTH / 2 - ext;
    return {
      x,
      y: f.y - h,
      width: w,
      height: h,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getActiveHitbox(f: FighterRuntimeState<any>): HitboxRect | null {
    if (f.state !== STATE.ATTACK || !f.currentMove) return null;
    const m = f.currentMove;
    if (!m.hitbox) return null;
    const startup = m.startup ?? 0;
    const active = m.active ?? 0;
    if (f.stateFrame < startup || f.stateFrame >= startup + active) return null;

    if (m.multiHit && m.multiHit > 1) {
      if (f.moveHitsDone >= m.multiHit) return null;
      if (f.stateFrame < f.nextHitFrame) return null;
    } else if (f.moveHasHit) {
      return null;
    }

    const bonusW = this._plugin(f).getHitboxWidthBonus?.(f, m) ?? 0;
    const hb = m.hitbox;
    const totalW = hb.width + bonusW;
    const x =
      f.facing === 1 ? f.x + hb.offsetX : f.x - hb.offsetX - totalW;
    return {
      x,
      y: f.y + hb.offsetY,
      width: totalW,
      height: hb.height,
    };
  }

  step(rawInputP1?: Partial<InputState>, rawInputP2?: Partial<InputState>): EngineEvent[] {
    this.events = [];
    this.frame++;

    const in1 = Object.assign(emptyInput(), rawInputP1 || {});
    const in2 = Object.assign(emptyInput(), rawInputP2 || {});

    for (const f of [this.p1, this.p2]) {
      if (f.displayHealth > f.health) {
        f.displayHealth = Math.max(f.health, f.displayHealth - 4.5);
      } else {
        f.displayHealth = f.health;
      }
      if (f.comboTimer > 0) {
        f.comboTimer--;
        if (f.comboTimer === 0) f.comboCount = 0;
      }
    }

    if (this.shakeFrames > 0) this.shakeFrames--;

    if (this.superFlashFrames > 0) {
      this.superFlashFrames--;
      return this.events;
    }

    if (this.hitstopFrames > 0) {
      this.hitstopFrames--;
      return this.events;
    }

    if (this.phase === PHASE.INTRO) {
      this.phaseFrame++;
      if (this.phaseFrame === 1) {
        this.events.push({ type: 'round_intro', frame: this.frame, round: this.roundNumber });
      }
      if (this.phaseFrame >= INTRO_FRAMES) {
        this.phase = PHASE.FIGHT;
        this.phaseFrame = 0;
        this.events.push({ type: 'fight_start', frame: this.frame });
      }
      this.p1.prevInput = in1;
      this.p2.prevInput = in2;
      return this.events;
    }

    if (this.phase === PHASE.KO) {
      this.phaseFrame++;
      if (this.phaseFrame % 2 === 0) {
        this._updatePhysics(this.p1);
        this._updatePhysics(this.p2);
      }
      if (this.phaseFrame >= KO_FRAMES) {
        this._finishRound();
      }
      return this.events;
    }

    if (this.phase === PHASE.ROUND_END) {
      this.phaseFrame++;
      if (this.phaseFrame >= ROUND_END_FRAMES) {
        this.roundNumber++;
        this.resetRound();
      }
      return this.events;
    }

    if (this.phase === PHASE.MATCH_END) {
      this.phaseFrame++;
      return this.events;
    }

    // PHASE.FIGHT
    if (this.roundTimerFrames > 0) {
      this.roundTimerFrames--;
      if (this.roundTimerFrames === 0) {
        this._triggerTimeOver();
        return this.events;
      }
    }

    const effIn1 = this._applyConfusion(this.p1, in1);
    const effIn2 = this._applyConfusion(this.p2, in2);

    this._updateFighter(this.p1, this.p2, effIn1);
    this._updateFighter(this.p2, this.p1, effIn2);

    this._resolvePushboxes();
    this._updateProjectiles();
    this._updatePinkClouds();

    this._checkMeleeHit(this.p1, this.p2, effIn2);
    this._checkMeleeHit(this.p2, this.p1, effIn1);
    this._checkProjectileHits(effIn1, effIn2);

    if (this.p1.health <= 0 || this.p2.health <= 0) {
      this._triggerKO();
    }

    this.p1.prevInput = effIn1;
    this.p2.prevInput = effIn2;

    return this.events;
  }

  private _applyConfusion(f: FighterRuntimeState, rawInput: InputState): InputState {
    if (f.confusedFrames <= 0) return rawInput;
    return {
      ...rawInput,
      left: rawInput.right,
      right: rawInput.left,
    };
  }

  private _updateInputBuffer(
    f: FighterRuntimeState,
    justPressed: Record<keyof InputBuffer, boolean>
  ): Record<keyof InputBuffer, boolean> {
    const buf = f.inputBuffer;
    const windowFrames = INPUT_BUFFER_FRAMES || 6;
    for (const k of INPUT_KEYS) {
      if (buf[k] > 0) buf[k]--;
      if (justPressed[k]) {
        buf[k] = windowFrames;
      }
    }
    return {
      light: buf.light > 0,
      heavy: buf.heavy > 0,
      special: buf.special > 0,
      super: buf.super > 0,
      attackA: buf.attackA > 0,
      jump: buf.jump > 0,
      dodge: buf.dodge > 0,
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _consumeInputBuffer(f: FighterRuntimeState<any>, keys: readonly (keyof InputBuffer)[]): void {
    const buf = f.inputBuffer;
    for (const k of keys) {
      buf[k] = 0;
    }
  }

  private _updateDirHistory(f: FighterRuntimeState, input: InputState): void {
    const back = f.facing === 1 ? input.left : input.right;
    const fwd = f.facing === 1 ? input.right : input.left;
    const dir: NormalDir = input.down ? 'down' : fwd ? 'side' : input.up ? 'up' : 'neutral';
    // Track quarter-circle history concisely using forward/down-forward/down
    const last = f.dirHistory[f.dirHistory.length - 1];
    if (!last || last.dir !== dir) {
      f.dirHistory.push({ dir, frame: this.frame });
    } else if (back && last.dir !== 'neutral') {
      f.dirHistory.push({ dir: 'neutral', frame: this.frame });
    }
    const cutoff = this.frame - MOTION_WINDOW;
    while (f.dirHistory.length > 0 && f.dirHistory[0].frame < cutoff) {
      f.dirHistory.shift();
    }
  }

  private _detectQCF(f: FighterRuntimeState): boolean {
    const h = f.dirHistory;
    if (h.length < 2) return false;
    let sawDown = false;
    for (let i = 0; i < h.length; i++) {
      if (h[i].dir === 'down') sawDown = true;
      else if (sawDown && h[i].dir === 'side') return true;
    }
    return false;
  }

  private _updateFighter(f: FighterRuntimeState, opp: FighterRuntimeState, rawInput: InputState): void {
    const plugin = this._plugin(f);
    const ctx = this._hookCtx();

    // Status timers
    if (f.invulnFrames > 0) f.invulnFrames--;
    if (f.bewitchedFrames > 0) f.bewitchedFrames--;
    if (f.confusedFrames > 0) f.confusedFrames--;
    if (f.wrappedFrames > 0) f.wrappedFrames--;
    if (f.slowFrames > 0) f.slowFrames--;

    if (f.tripKnockdownTimer > 0) {
      f.tripKnockdownTimer--;
      if (f.tripKnockdownTimer === 0 && f.state !== STATE.KO) {
        f.state = STATE.KNOCKDOWN;
        f.stateFrame = 0;
        f.currentMove = null;
        f.gatlingChain = 0;
        f.vx = 0;
      }
    }

    // Swallowed state overrides fighter control
    if (f.state === STATE.SWALLOWED) {
      f.stateFrame++;
      if (f.swallowFrames > 0) f.swallowFrames--;
      const owner = f.swallowOwnerId === 'p1' ? this.p1 : f.swallowOwnerId === 'p2' ? this.p2 : opp;
      if (owner && f.swallowFrames > 0) {
        f.x = clamp(owner.x + owner.facing * 42, STAGE_LEFT, STAGE_RIGHT);
        f.y = owner.y;
        f.vx = 0;
        f.vy = 0;
        f.invulnFrames = Math.max(f.invulnFrames, 2);
      } else if (f.swallowFrames <= 0) {
        const spitDir: 1 | -1 = owner ? owner.facing : (f.facing === 1 ? -1 : 1);
        f.swallowOwnerId = null;
        f.invulnFrames = 0;
        f.state = STATE.KNOCKDOWN;
        f.stateFrame = 0;
        f.vx = spitDir * 9.5;
        f.vy = -6.5;
        f.grounded = false;
        ctx.emit({
          type: 'aaren_spit',
          ownerId: owner ? owner.id : opp.id,
          defenderId: f.id,
          x: f.x,
          y: f.y - 60,
        });
      }
      return;
    }

    // Character-specific per-frame step (entities, masks, timers, charges)
    plugin.onStepFighter?.(f, opp, rawInput, ctx);

    // Input filter (e.g. Yu mask wheel release lock)
    const input = plugin.filterInput ? plugin.filterInput(f, rawInput) : rawInput;

    const dodgeHeld = Boolean(input.dodge || input.shield);
    const prevDodgeHeld = Boolean(f.prevInput.dodge || f.prevInput.shield);
    const jumpRequested = Boolean(input.jump || (input.up && !input.noUpJump));
    const prevJumpRequested = Boolean(
      f.prevInput.jump || (f.prevInput.up && !f.prevInput.noUpJump)
    );

    const rawJustPressed: Record<keyof InputBuffer, boolean> = {
      light: Boolean(input.light && !f.prevInput.light),
      heavy: Boolean(input.heavy && !f.prevInput.heavy),
      special: Boolean(input.special && !f.prevInput.special),
      super: Boolean(input.super && !f.prevInput.super),
      attackA: Boolean(input.attackA && !f.prevInput.attackA),
      jump: Boolean(jumpRequested && !prevJumpRequested),
      dodge: Boolean(dodgeHeld && !prevDodgeHeld),
    };

    const buffered = this._updateInputBuffer(f, rawJustPressed);
    this._updateDirHistory(f, input);

    // Character-specific state machine override (e.g. Yu MASK_WHEEL, Aaren koglog exit vuln)
    if (plugin.onStepState?.(f, opp, input, ctx)) {
      this._updatePhysics(f);
      return;
    }

    // Auto-facing when idle / crouch / walk
    if (
      f.grounded &&
      (f.state === STATE.IDLE ||
        f.state === STATE.CROUCH ||
        f.state === STATE.WALK_FWD ||
        f.state === STATE.WALK_BACK)
    ) {
      const oppPlugin = this._plugin(opp);
      const overrideX = oppPlugin.getTargetFaceX?.(opp, f.x);
      const targetX = typeof overrideX === 'number' ? overrideX : opp.x;
      if (Math.abs(targetX - f.x) > 4) {
        f.facing = targetX > f.x ? 1 : -1;
      }
    }

    f.stateFrame++;

    // Hitstun / Blockstun
    if (f.state === STATE.HITSTUN || f.state === STATE.BLOCKSTUN) {
      if (f.stunFrames > 0) f.stunFrames--;
      if (f.stunFrames <= 0 && f.grounded) {
        f.charmStunActive = false;
        f.charmComboBonus = false;
        f.state = STATE.IDLE;
        f.stateFrame = 0;
      }
      this._updatePhysics(f);
      return;
    }

    // Knockdown
    if (f.state === STATE.KNOCKDOWN) {
      if (f.grounded && f.stateFrame >= KNOCKDOWN_FRAMES) {
        f.state = STATE.IDLE;
        f.stateFrame = 0;
        f.invulnFrames = WAKEUP_INVULN_FRAMES;
      }
      this._updatePhysics(f);
      return;
    }

    // Roll
    if (f.state === STATE.ROLL) {
      f.vx = f.rollDir * ROLL_SPEED;
      if (f.stateFrame >= ROLL_FRAMES) {
        f.rollDir = 0;
        f.vx *= 0.4;
        f.state = STATE.IDLE;
        f.stateFrame = 0;
      }
      this._updatePhysics(f);
      return;
    }

    // Air dodge
    if (f.state === STATE.AIR_DODGE) {
      if (f.grounded || f.stateFrame >= AIR_DODGE_FRAMES) {
        f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
        f.stateFrame = 0;
      }
      this._updatePhysics(f);
      return;
    }

    // Attack execution
    if (f.state === STATE.ATTACK && f.currentMove) {
      this._updateAttackState(f, opp, input, buffered, rawJustPressed);
      this._updatePhysics(f);
      return;
    }

    // Neutral states (IDLE, WALK, CROUCH, JUMP)
    if (this._tryStartAction(f, input, buffered, rawJustPressed)) {
      this._updatePhysics(f);
      return;
    }

    // Locomotion
    const stats = this.getEffectiveStats(f);
    if (!f.grounded) {
      f.state = STATE.JUMP;
      if (input.left && !input.right) {
        const cap = f.facing === -1 ? stats.jumpForwardSpeed : stats.jumpBackwardSpeed;
        f.vx = Math.max(-cap, f.vx - AIR_CONTROL_ACCEL);
      } else if (input.right && !input.left) {
        const cap = f.facing === 1 ? stats.jumpForwardSpeed : stats.jumpBackwardSpeed;
        f.vx = Math.min(cap, f.vx + AIR_CONTROL_ACCEL);
      }
    } else if (jumpRequested) {
      f.grounded = false;
      f.vy = f.jumpVelocity;
      f.airDodgeUsed = false;
      f.airSpecialUpUsed = false;
      if (input.left && !input.right) {
        f.vx = f.facing === -1 ? -stats.jumpForwardSpeed : -stats.jumpBackwardSpeed;
      } else if (input.right && !input.left) {
        f.vx = f.facing === 1 ? stats.jumpForwardSpeed : stats.jumpBackwardSpeed;
      } else {
        f.vx = 0;
      }
      f.state = STATE.JUMP;
      f.stateFrame = 0;
      this._consumeInputBuffer(f, ['jump']);
      ctx.emit({ type: 'jump', frame: this.frame, ownerId: f.id, x: f.x, y: f.y } as unknown as Omit<EngineEvent, 'frame'>);
    } else if (input.down && !input.left && !input.right) {
      f.state = STATE.CROUCH;
      f.vx *= 0.6;
      if (Math.abs(f.vx) < 0.2) f.vx = 0;
    } else if (input.left !== input.right) {
      const moveDir = input.right ? 1 : -1;
      const forward = moveDir === f.facing;
      const maxSpd = forward ? stats.walkForwardSpeed : stats.walkBackwardSpeed;
      if (
        f.vx !== 0 &&
        Math.sign(f.vx) !== moveDir &&
        Math.abs(f.vx) >= SKID_SPEED_THRESHOLD
      ) {
        ctx.emit({ type: 'skid', ownerId: f.id, x: f.x, y: f.y });
      }
      if (moveDir > 0) {
        f.vx = Math.min(maxSpd, f.vx + GROUND_ACCEL);
      } else {
        f.vx = Math.max(-maxSpd, f.vx - GROUND_ACCEL);
      }
      f.state = forward ? STATE.WALK_FWD : STATE.WALK_BACK;
    } else {
      f.state = input.down ? STATE.CROUCH : STATE.IDLE;
      if (Math.abs(f.vx) <= GROUND_DECEL) {
        f.vx = 0;
      } else {
        f.vx -= Math.sign(f.vx) * GROUND_DECEL;
      }
    }

    this._updatePhysics(f);
  }

  private _tryStartAction(
    f: FighterRuntimeState,
    input: InputState,
    buffered: Record<keyof InputBuffer, boolean>,
    rawJustPressed: Record<keyof InputBuffer, boolean>
  ): boolean {
    const ctx = this._hookCtx();
    const plugin = this._plugin(f);

    // 1. Dodge (Roll or Air Dodge)
    if (buffered.dodge || rawJustPressed.dodge) {
      if (!f.grounded && !f.airDodgeUsed) {
        f.airDodgeUsed = true;
        f.state = STATE.AIR_DODGE;
        f.stateFrame = 0;
        f.invulnFrames = Math.max(f.invulnFrames, AIR_DODGE_INVULN_FRAMES);
        const dirX = input.left && !input.right ? -1 : input.right && !input.left ? 1 : 0;
        f.vx = dirX * AIR_DODGE_SPEED_X;
        f.vy = input.down ? 3 : input.up ? -AIR_DODGE_SPEED_Y : -1.5;
        this._consumeInputBuffer(f, ['dodge']);
        ctx.emit({ type: 'dodge', ownerId: f.id, air: true, x: f.x, y: f.y });
        return true;
      }
      if (f.grounded && input.left !== input.right) {
        const dir: 1 | -1 = input.right ? 1 : -1;
        f.rollDir = dir;
        f.state = STATE.ROLL;
        f.stateFrame = 0;
        f.invulnFrames = Math.max(f.invulnFrames, ROLL_INVULN_FRAMES);
        f.vx = dir * ROLL_SPEED;
        this._consumeInputBuffer(f, ['dodge']);
        ctx.emit({ type: 'dodge', ownerId: f.id, air: false, x: f.x, y: f.y });
        return true;
      }
    }

    // 2. Super Art
    if (buffered.super) {
      const superMove = this._getMove(f, 'super');
      const cost = superMove?.meterCost ?? MAX_METER;
      if (
        superMove &&
        f.meter >= cost &&
        (!superMove.groundedOnly || f.grounded) &&
        (!plugin.onCanUseMove || plugin.onCanUseMove(f, superMove, ctx))
      ) {
        f.meter -= cost;
        this._startMove(f, superMove, input, 0);
        this._consumeInputBuffer(f, ['super']);
        return true;
      }
    }

    // 3. Specials (button or QCF motion + attack)
    const dir = this._resolveNormalDir(input);
    const qcfSpecial =
      this._detectQCF(f) && (rawJustPressed.light || rawJustPressed.heavy || rawJustPressed.attackA);

    if (buffered.special || qcfSpecial) {
      const specialSlot = qcfSpecial
        ? 'special_neutral'
        : input.up
          ? 'special_up'
          : input.down
            ? 'special_down'
            : input.left || input.right
              ? 'special_side'
              : 'special_neutral';

      let specMove = this._getMove(f, specialSlot, dir);
      if (!specMove && specialSlot === 'special_side') {
        specMove = this._getMove(f, 'special_neutral', dir);
      }

      if (!specMove) {
        if (buffered.special) {
          plugin.onSpecialMissingMove?.(f, ctx);
          this._consumeInputBuffer(f, ['special']);
        }
      } else if (
        (f.grounded || specMove.usableInAir) &&
        !(specMove.usableInAir && !f.grounded && f.airSpecialUpUsed && specialSlot === 'special_up') &&
        (!plugin.onCanUseMove || plugin.onCanUseMove(f, specMove, ctx))
      ) {
        if (!f.grounded && specialSlot === 'special_up' && specMove.usableInAir) {
          f.airSpecialUpUsed = true;
        }
        this._startMove(f, specMove, input, 0);
        this._consumeInputBuffer(f, ['special', 'light', 'heavy', 'attackA']);
        return true;
      }
    }

    // 4. Unified normal button (attackA) -> 4-dir gatling / air normals
    if (buffered.attackA) {
      if (!f.grounded) {
        const airMove = this._getMove(f, input.down || input.up ? 'jump_heavy' : 'jump_light');
        if (airMove) {
          this._startMove(f, airMove, input, 0);
          this._consumeInputBuffer(f, ['attackA']);
          return true;
        }
      } else {
        const gatling = this._getGatlingMove(f, dir, 1);
        if (gatling && (!plugin.onCanUseMove || plugin.onCanUseMove(f, gatling, ctx))) {
          this._startMove(f, gatling, input, 1);
          this._consumeInputBuffer(f, ['attackA']);
          return true;
        }
      }
    }

    // 5. Classic Light / Heavy buttons
    if (buffered.light) {
      const slot = !f.grounded ? 'jump_light' : input.down ? 'crouch_light' : 'stand_light';
      const mv = this._getMove(f, slot);
      if (mv) {
        this._startMove(f, mv, input, f.grounded ? 1 : 0);
        this._consumeInputBuffer(f, ['light']);
        return true;
      }
    }
    if (buffered.heavy) {
      const slot = !f.grounded ? 'jump_heavy' : input.down ? 'crouch_heavy' : 'stand_heavy';
      const mv = this._getMove(f, slot);
      if (mv) {
        this._startMove(f, mv, input, f.grounded ? 2 : 0);
        this._consumeInputBuffer(f, ['heavy']);
        return true;
      }
    }

    return false;
  }

  private _startMove(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    f: FighterRuntimeState<any>,
    move: MoveDef,
    input: InputState,
    gatlingStep = 0
  ): void {
    const plugin = this._plugin(f);
    const ctx = this._hookCtx();

    f.counterParriedThisMove = false;

    if (plugin.onMoveStart?.(f, move, input, ctx)) {
      return;
    }

    f.state = STATE.ATTACK;
    f.stateFrame = 0;
    f.currentMove = move;
    f.gatlingChain = gatlingStep;
    f.moveHasHit = false;
    f.moveConnected = false;
    f.moveHitsDone = 0;
    f.nextHitFrame = move.startup ?? 0;
    f.projectileSpawned = false;
    f.pinkCloudSpawned = false;
    f.lastMoveName = move.name;

    if (move.invulnFrames) {
      f.invulnFrames = Math.max(f.invulnFrames, move.invulnFrames);
    }

    if (move.category === 'super') {
      const flash = move.superFlashFrames ?? SUPER_FREEZE_FRAMES;
      this.superFlashFrames = flash;
      this.superFlashOwner = f.id;
      ctx.emit({
        type: 'super_flash',
        ownerId: f.id,
        moveId: move.id,
        x: f.x,
        y: f.y - 80,
      });
    }

    if (move.groundDash && f.grounded) {
      f.vx = f.facing * (move.moveVelX || 0);
    }

    if (move.selfVelX && !move.takeoffFrame) {
      f.vx = f.facing * (move.backTakeoff ? -move.selfVelX : move.selfVelX);
    }
    if (move.selfVelY && !move.takeoffFrame) {
      f.vy = move.selfVelY;
      if (move.selfVelY < 0) f.grounded = false;
    }

    if (move.meterGainWhiff) {
      f.meter = Math.min(MAX_METER, f.meter + move.meterGainWhiff);
    }
  }

  private _updateAttackState(
    f: FighterRuntimeState,
    opp: FighterRuntimeState,
    input: InputState,
    buffered: Record<keyof InputBuffer, boolean>,
    rawJustPressed: Record<keyof InputBuffer, boolean>
  ): void {
    const m = f.currentMove!;
    const plugin = this._plugin(f);
    const ctx = this._hookCtx();

    if (plugin.onMoveFrame?.(f, opp, m, input, ctx)) {
      return;
    }

    const startup = m.startup ?? 0;
    const active = m.active ?? 0;
    const recovery = m.recovery ?? 0;
    const total = m.totalFrames ?? startup + active + recovery;

    // Delayed aerial takeoff
    if (m.takeoffFrame && f.stateFrame === m.takeoffFrame && !m.spotlightGrapple) {
      f.vy = m.selfVelY ?? -11;
      f.vx = f.facing * (m.backTakeoff ? -(m.selfVelX ?? 0) : (m.selfVelX ?? 0));
      f.grounded = false;
    }

    // Forward lunge during early startup / active
    if (m.moveVelX && !m.groundDash && !m.takeoffFrame && f.stateFrame <= startup + 2) {
      f.vx = f.facing * m.moveVelX;
    }

    // Projectile spawn at end of startup
    if (m.spawnsProjectile && !f.projectileSpawned && f.stateFrame === startup) {
      f.projectileSpawned = true;
      this._spawnProjectile(f, m);
    }

    // Landing cancels air normals cleanly
    if (m.category === 'air' && f.grounded && f.stateFrame > 2) {
      f.state = STATE.IDLE;
      f.stateFrame = 0;
      f.currentMove = null;
      f.gatlingChain = 0;
      f.counterParriedThisMove = false;
      ctx.emit({ type: 'land_heavy', ownerId: f.id, x: f.x, y: f.y });
      return;
    }

    // Cancel checks (Super -> Special -> Gatling 1..3)
    if (buffered.super && m.category !== 'super') {
      const superMove = this._getMove(f, 'super');
      const cost = superMove?.meterCost ?? MAX_METER;
      if (
        superMove &&
        f.meter >= cost &&
        (f.moveConnected || m.cancelable) &&
        (!superMove.groundedOnly || f.grounded) &&
        (!plugin.onCanUseMove || plugin.onCanUseMove(f, superMove, ctx))
      ) {
        f.meter -= cost;
        this._startMove(f, superMove, input, 0);
        this._consumeInputBuffer(f, ['super']);
        return;
      }
    }

    if (m.cancelable && f.moveConnected && (buffered.special || rawJustPressed.special)) {
      const dir = this._resolveNormalDir(input);
      const specSlot = input.up
        ? 'special_up'
        : input.down
          ? 'special_down'
          : input.left || input.right
            ? 'special_side'
            : 'special_neutral';
      const specMove =
        this._getMove(f, specSlot, dir) ||
        (specSlot === 'special_side' ? this._getMove(f, 'special_neutral', dir) : null);
      if (
        specMove &&
        (f.grounded || specMove.usableInAir) &&
        (!plugin.onCanUseMove || plugin.onCanUseMove(f, specMove, ctx))
      ) {
        this._startMove(f, specMove, input, 0);
        this._consumeInputBuffer(f, ['special']);
        return;
      }
    }

    // 3-step normal gatling chain (free direction order, allowed on hit or recovery/active-end whiff)
    if (
      m.category === 'normal' &&
      f.gatlingChain >= 1 &&
      f.gatlingChain < 3 &&
      rawJustPressed.attackA &&
      (f.moveConnected || f.stateFrame >= startup + active)
    ) {
      const dir = this._resolveNormalDir(input);
      const nextStep = f.gatlingChain + 1;
      const nextMove = this._getGatlingMove(f, dir, nextStep);
      if (nextMove && (!plugin.onCanUseMove || plugin.onCanUseMove(f, nextMove, ctx))) {
        this._startMove(f, nextMove, input, nextStep);
        this._consumeInputBuffer(f, ['attackA']);
        return;
      }
    }

    if (f.stateFrame >= total) {
      if (!f.moveConnected && m.hitbox) {
        ctx.emit({ type: 'whiff', ownerId: f.id, moveId: m.id, x: f.x, y: f.y - 60 });
      }
      f.state = f.grounded ? STATE.IDLE : STATE.JUMP;
      f.stateFrame = 0;
      f.currentMove = null;
      f.gatlingChain = 0;
      f.counterParriedThisMove = false;
    }
  }

  private _spawnProjectile(f: FighterRuntimeState, m: MoveDef): void {
    const plugin = this._plugin(f);
    const ctx = this._hookCtx();

    if (plugin.onSpawnProjectile?.(f, m, ctx)) {
      return;
    }

    const cfg = m.spawnsProjectile;
    if (!cfg) return;

    this._projSeq++;
    const proj: ProjectileState = {
      id: `${f.id}_${m.id}_${this.frame}_${this._projSeq}`,
      ownerId: f.id,
      kind: cfg.kind,
      x: f.x + f.facing * (cfg.offsetX ?? 50),
      y: f.y + (cfg.offsetY ?? -74),
      vx: f.facing * (cfg.speed ?? 10),
      vy: cfg.vy ?? 0,
      width: cfg.width ?? 42,
      height: cfg.height ?? 32,
      facing: f.facing,
      move: m,
      hitsRemaining: cfg.hits ?? 1,
      hitCooldown: 0,
      lifetime: cfg.lifetime ?? 120,
      isSuper: Boolean(cfg.isSuper || m.category === 'super'),
      color: cfg.color || f.color,
      accent: cfg.accent || f.accent,
      phase: 'out',
      phaseTimer: 0,
      originX: f.x,
      originY: f.y,
      maxDist: cfg.maxDist ?? 0,
      returnSpeed: cfg.returnSpeed ?? 0,
      diveSpeed: cfg.diveSpeed ?? 0,
      spinAngle: 0,
      returnedHitDone: false,
      duoBoosted: false,
      yuMask: cfg.yuMask ?? null,
      unblockable: Boolean(cfg.unblockable || m.unblockable),
      isIllusion: Boolean(cfg.isIllusion),
      heavy: cfg.heavy ?? 0,
      gravity: cfg.gravity ?? 0,
      gravityDelay: cfg.gravityDelay ?? 0,
      vanishOnGround: Boolean(cfg.vanishOnGround),
      homing:
        cfg.homing && typeof cfg.homing === 'object'
          ? { x: cfg.homing.x ?? 0, y: cfg.homing.y ?? 0, frames: cfg.homing.frames ?? 0 }
          : null,
      knockbackCorner: Boolean(cfg.knockbackCorner || m.knockbackCorner),
      launchVy: cfg.launchVy ?? null,
      slamDown: Boolean(cfg.slamDown || m.slamDown),
      groundBurst: cfg.groundBurst ? { ...cfg.groundBurst } : null,
      groundBurstDone: false,
      antiair: Boolean(cfg.antiair || m.antiair),
      appliesSlow: cfg.appliesSlow ?? 0,
    };

    plugin.onModifySpawnedProjectile?.(proj, f, m);
    this.projectiles.push(proj);

    if (proj.kind === 'aaren_spit') {
      ctx.emit({
        type: 'aaren_spit_shot',
        ownerId: f.id,
        x: proj.x,
        y: proj.y,
      });
    } else if (proj.kind === 'blade_boomerang') {
      ctx.emit({
        type: 'blade_throw',
        ownerId: f.id,
        x: proj.x,
        y: proj.y,
        duoBoosted: proj.duoBoosted,
      });
    } else {
      ctx.emit({
        type: proj.isSuper ? 'super_fireball' : 'fireball',
        ownerId: f.id,
        kind: proj.kind,
        x: proj.x,
        y: proj.y,
      });
    }
  }

  private _updatePhysics(f: FighterRuntimeState): void {
    f.x += f.vx;
    f.y += f.vy;

    if (f.grounded && (f.state === STATE.ATTACK || f.state === STATE.HITSTUN || f.state === STATE.BLOCKSTUN)) {
      if (!f.currentMove?.groundDash && !f.currentMove?.aarenShield) {
        f.vx *= GROUND_FRICTION;
        if (Math.abs(f.vx) < 0.15) f.vx = 0;
      }
    }

    if (!f.grounded) {
      f.vy += GRAVITY;
      if (f.y >= GROUND_Y) {
        f.y = GROUND_Y;
        f.vy = 0;
        f.grounded = true;
        f.airDodgeUsed = false;
        f.airSpecialUpUsed = false;
        if (f.state === STATE.JUMP || f.state === STATE.AIR_DODGE) {
          f.vx *= 0.4;
          f.state = STATE.IDLE;
          f.stateFrame = 0;
        }
      }
    } else if (f.y > GROUND_Y) {
      f.y = GROUND_Y;
      f.vy = 0;
    }

    f.x = clamp(f.x, STAGE_LEFT, STAGE_RIGHT);
  }

  private _resolvePushboxes(): void {
    if (this._plugin(this.p1).shouldIgnorePushbox?.(this.p1)) return;
    if (this._plugin(this.p2).shouldIgnorePushbox?.(this.p2)) return;
    if (this.p1.state === STATE.ROLL || this.p2.state === STATE.ROLL) return;
    if (this.p1.state === STATE.AIR_DODGE || this.p2.state === STATE.AIR_DODGE) return;
    if (this.p1.state === STATE.SWALLOWED || this.p2.state === STATE.SWALLOWED) return;

    const verticalGap = Math.abs(this.p1.y - this.p2.y);
    if (verticalGap > 85) return;

    const dist = Math.abs(this.p1.x - this.p2.x);
    if (dist < PUSHBOX_WIDTH) {
      const overlap = (PUSHBOX_WIDTH - dist) / 2;
      const dir = this.p1.x <= this.p2.x ? 1 : -1;
      this.p1.x = clamp(this.p1.x - dir * overlap, STAGE_LEFT, STAGE_RIGHT);
      this.p2.x = clamp(this.p2.x + dir * overlap, STAGE_LEFT, STAGE_RIGHT);
    }
  }

  private _updateProjectiles(): void {
    const ctx = this._hookCtx();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.dead) {
        this.projectiles.splice(i, 1);
        continue;
      }
      if (p.hitCooldown > 0) p.hitCooldown--;
      p.lifetime--;
      if (p.lifetime <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const owner = p.ownerId === 'p1' ? this.p1 : this.p2;
      const opp = this._opponent(owner);
      const plugin = this._plugin(owner);

      const prevX = p.x;
      const prevY = p.y;
      plugin.onProjectileTick?.(p, owner, opp, ctx);
      // If plugin did not move projectile, perform default linear flight
      if (p.x === prevX && p.y === prevY && p.phase === 'out' && (p.vx !== 0 || p.vy !== 0)) {
        p.x += p.vx;
        p.y += p.vy;
      }

      if (p.dead || p.x < STAGE_LEFT - 140 || p.x > STAGE_RIGHT + 140) {
        this.projectiles.splice(i, 1);
      }
    }

    // Projectile vs Projectile clash
    for (let i = 0; i < this.projectiles.length; i++) {
      const a = this.projectiles[i];
      if (a.dead || a.hitsRemaining <= 0 || a.isIllusion) continue;
      const boxA: HitboxRect = {
        x: a.x - a.width / 2,
        y: a.y - a.height / 2,
        width: a.width,
        height: a.height,
      };
      for (let j = i + 1; j < this.projectiles.length; j++) {
        const b = this.projectiles[j];
        if (b.dead || b.ownerId === a.ownerId || b.hitsRemaining <= 0 || b.isIllusion) continue;
        const boxB: HitboxRect = {
          x: b.x - b.width / 2,
          y: b.y - b.height / 2,
          width: b.width,
          height: b.height,
        };
        if (rectsOverlap(boxA, boxB)) {
          const minHits = Math.min(a.hitsRemaining, b.hitsRemaining);
          a.hitsRemaining -= minHits;
          b.hitsRemaining -= minHits;
          if (a.hitsRemaining <= 0) a.dead = true;
          if (b.hitsRemaining <= 0) b.dead = true;
          ctx.emit({
            type: 'clash',
            x: (a.x + b.x) / 2,
            y: (a.y + b.y) / 2,
          });
        }
      }
    }

    this.projectiles = this.projectiles.filter((p) => !p.dead && p.hitsRemaining > 0);
  }

  private _updatePinkClouds(): void {
    const ctx = this._hookCtx();
    for (let i = this.pinkClouds.length - 1; i >= 0; i--) {
      const cloud = this.pinkClouds[i];
      cloud.framesLeft--;
      if (cloud.framesLeft <= 0) {
        this.pinkClouds.splice(i, 1);
        continue;
      }

      // Deterministic mist ticks every 45 frames
      if (cloud.framesLeft % 45 === 0) {
        for (const f of [this.p1, this.p2]) {
          if (f.id !== cloud.ownerId && Math.abs(f.x - cloud.x) <= cloud.radiusX) {
            ctx.emit({ type: 'pink_mist', ownerId: cloud.ownerId, x: f.x, y: f.y - 60 });
          }
        }
      }

      for (let r = 0; r < cloud.ripples.length; r++) {
        const rip = cloud.ripples[r];
        rip.life--;
        rip.radius += 0.45;
        if (rip.life <= 0) {
          const phaseOffset = ((this.frame + r * 17) % 100) / 100 - 0.5;
          rip.x = phaseOffset * cloud.radiusX * 1.4;
          rip.y = 8 + ((this.frame + r * 13) % 24);
          rip.radius = 12;
          rip.life = rip.maxLife;
        }
      }
    }
  }

  private _checkMeleeHit(
    attacker: FighterRuntimeState,
    defender: FighterRuntimeState,
    defenderInput: InputState
  ): void {
    const m = attacker.currentMove;
    if (!m) return;
    const hitbox = this.getActiveHitbox(attacker);
    if (!hitbox) return;

    // Extra defender hurtboxes (e.g. Charlotte Charles anchor)
    const defPlugin = this._plugin(defender);
    const extraBoxes = defPlugin.getExtraHurtboxes?.(defender) ?? [];
    for (const box of extraBoxes) {
      if (rectsOverlap(hitbox, box)) {
        const ix = (hitbox.x + hitbox.width / 2 + box.x + box.width / 2) / 2;
        const iy = Math.max(box.y, hitbox.y + hitbox.height / 2);
        attacker.moveHasHit = true;
        attacker.moveConnected = true;
        attacker.moveHitsDone++;
        if (m.multiHit && m.multiHit > 1) {
          attacker.nextHitFrame = attacker.stateFrame + (m.multiHitInterval || 6);
        }
        if (defPlugin.onExtraHurtboxHit?.(defender, attacker, m, ix, iy, box, this._hookCtx())) {
          return;
        }
      }
    }

    if (defender.invulnFrames > 0 || defender.state === STATE.SWALLOWED) return;
    const hurtbox = this.getHurtbox(defender);
    if (!rectsOverlap(hitbox, hurtbox)) return;

    const impactX = (Math.max(hitbox.x, hurtbox.x) + Math.min(hitbox.x + hitbox.width, hurtbox.x + hurtbox.width)) / 2;
    const impactY = (Math.max(hitbox.y, hurtbox.y) + Math.min(hitbox.y + hitbox.height, hurtbox.y + hurtbox.height)) / 2;

    attacker.moveHasHit = true;
    attacker.moveConnected = true;
    attacker.moveHitsDone++;
    if (m.multiHit && m.multiHit > 1) {
      attacker.nextHitFrame = attacker.stateFrame + (m.multiHitInterval || 6);
    }

    this._applyHit(attacker, defender, m, defenderInput, impactX, impactY, false);
  }

  private _checkProjectileHits(in1: InputState, in2: InputState): void {
    for (const p of this.projectiles) {
      if (p.dead || p.hitsRemaining <= 0 || p.hitCooldown > 0) continue;
      const attacker = p.ownerId === 'p1' ? this.p1 : this.p2;
      const defender = this._opponent(attacker);
      const defenderInput = defender.id === 'p1' ? in1 : in2;

      if (defender.invulnFrames > 0 || defender.state === STATE.SWALLOWED) continue;

      const projBox: HitboxRect = {
        x: p.x - p.width / 2,
        y: p.y - p.height / 2,
        width: p.width,
        height: p.height,
      };
      const hurtbox = this.getHurtbox(defender);
      if (!rectsOverlap(projBox, hurtbox)) continue;

      if (p.isIllusion) {
        p.hitsRemaining = 0;
        p.dead = true;
        continue;
      }

      const move: MoveDef = p.move
        ? p.appliesSlow && !p.move.slowFrames
          ? { ...p.move, slowFrames: p.appliesSlow }
          : p.move
        : {
            id: p.kind,
            name: p.kind,
            category: p.isSuper ? 'super' : 'special',
            hitLevel: 'mid',
            damage: 60,
            chipDamage: 10,
            hitstun: 14,
            blockstun: 10,
            hitstop: 6,
            pushbackHit: 6,
            pushbackBlock: 4,
            knockdown: false,
            meterGainHit: 8,
            meterGainBlock: 4,
            meterGainWhiff: 0,
            cancelable: false,
            unblockable: p.unblockable,
            knockbackCorner: p.knockbackCorner,
            launchVy: p.launchVy ?? undefined,
            slamDown: p.slamDown,
            slowFrames: p.appliesSlow || undefined,
          };

      this._applyHit(attacker, defender, move, defenderInput, p.x, p.y, true);
      p.hitsRemaining--;
      p.hitCooldown = 6;
      if (p.hitsRemaining <= 0) p.dead = true;
    }

    this.projectiles = this.projectiles.filter((p) => !p.dead && p.hitsRemaining > 0);
  }

  private _canBlock(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    defender: FighterRuntimeState<any>,
    defenderInput: InputState,
    hitLevel: HitLevel
  ): boolean {
    if (!defender.grounded) return false;
    if (
      defender.state !== STATE.IDLE &&
      defender.state !== STATE.WALK_FWD &&
      defender.state !== STATE.WALK_BACK &&
      defender.state !== STATE.CROUCH &&
      defender.state !== STATE.BLOCKSTUN
    ) {
      return false;
    }
    const plugin = this._plugin(defender);
    if (plugin.onCanBlock && !plugin.onCanBlock(defender)) {
      return false;
    }

    const holdingBack = defender.facing === 1 ? defenderInput.left : defenderInput.right;
    if (!holdingBack) return false;
    if (hitLevel === 'low' && !defenderInput.down) return false;
    if (hitLevel === 'high' && defenderInput.down) return false;
    return true;
  }

  private _applyHit(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    attacker: FighterRuntimeState<any>,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    defender: FighterRuntimeState<any>,
    move: MoveDef,
    defenderInput: InputState,
    impactX: number,
    impactY: number,
    isProjectile: boolean
  ): void {
    const ctx = this._hookCtx();
    const attackerPlugin = this._plugin(attacker);
    const defenderPlugin = this._plugin(defender);

    const incoming = defenderPlugin.onIncomingHit?.(
      defender,
      attacker,
      move,
      impactX,
      impactY,
      ctx
    );
    if (incoming?.intercepted) return;

    const blocked =
      !move.unblockable && this._canBlock(defender, defenderInput, move.hitLevel || 'mid');
    const pushDir = attacker.x <= defender.x ? 1 : -1;

    const outMod = attackerPlugin.getOutgoingHitModifier?.(attacker, defender, move, isProjectile);
    const isCharlesShockwave = Boolean(outMod?.isCharlesShockwave);

    if (blocked) {
      let chip = incoming?.chipZero ? 0 : move.chipDamage || 0;
      if (!BLOCK_CHIP_KILL && chip > 0) {
        chip = Math.min(chip, Math.max(0, defender.health - 1));
      }
      defender.health = Math.max(0, defender.health - chip);
      defender.state = STATE.BLOCKSTUN;
      defender.stateFrame = 0;
      defender.stunFrames = move.blockstun || 10;
      defender.vx = pushDir * (outMod?.pushbackBlock ?? move.pushbackBlock ?? 4);
      attacker.meter = Math.min(MAX_METER, attacker.meter + (move.meterGainBlock || 4));
      this.hitstopFrames = Math.max(this.hitstopFrames, Math.max(3, Math.floor((move.hitstop || 6) * 0.7)));

      attackerPlugin.onApplyHit?.(attacker, defender, move, true, impactX, impactY, isProjectile, ctx);
      defenderPlugin.onDamaged?.(defender, attacker, move, true);

      ctx.emit({
        type: 'block',
        x: impactX,
        y: impactY,
        attackerId: attacker.id,
        defenderId: defender.id,
        moveId: move.id,
      });
    } else {
      const brokeCharmStun = Boolean(defender.charmStunActive);
      if (brokeCharmStun) {
        defender.charmStunActive = false;
        defender.charmComboBonus = true;
      }

      if (defender.state === STATE.HITSTUN || defender.state === STATE.KNOCKDOWN) {
        attacker.comboCount++;
      } else {
        attacker.comboCount = 1;
        defender.charmComboBonus = brokeCharmStun;
      }
      attacker.comboTimer = 95;

      const scaleIdx = Math.min(attacker.comboCount - 1, COMBO_SCALING.length - 1);
      const comboScale = Math.max(MIN_COMBO_SCALE, COMBO_SCALING[scaleIdx] ?? 1);
      const stats = this.getEffectiveStats(attacker);
      const charmMult = brokeCharmStun ? 1.25 : 1.0;
      const outMult = outMod?.damageMultiplier ?? 1.0;

      let dmg = incoming?.zeroDamage
        ? 0
        : Math.round((move.damage || 0) * comboScale * stats.damageMultiplier * outMult * charmMult);

      defender.health = Math.max(0, defender.health - dmg);
      attacker.meter = Math.min(MAX_METER, attacker.meter + (move.meterGainHit || 8));
      defender.meter = Math.min(MAX_METER, defender.meter + METER_GAIN_TAKE_HIT);

      const hitstopVal =
        move.hitstop || (move.category === 'super' ? HITSTOP_SUPER : move.damage >= 80 ? HITSTOP_HEAVY : HITSTOP_LIGHT);
      this.hitstopFrames = Math.max(this.hitstopFrames, hitstopVal);

      attackerPlugin.onApplyHit?.(attacker, defender, move, false, impactX, impactY, isProjectile, ctx);
      defenderPlugin.onDamaged?.(defender, attacker, move, false);

      // Unless onApplyHit put defender into SWALLOWED, resolve hitstun / knockdown
      if (defender.state !== STATE.SWALLOWED) {
        const triggerKnockdown = Boolean(move.knockdown || outMod?.forceKnockdown);
        defender.vx = pushDir * (outMod?.pushbackHit ?? move.pushbackHit ?? 5);

        if (move.tripKnockdownDelay) {
          defender.state = STATE.HITSTUN;
          defender.stateFrame = 0;
          defender.stunFrames = Math.max(move.hitstun || 12, move.tripKnockdownDelay + 2);
          defender.tripKnockdownTimer = move.tripKnockdownDelay;
        } else if (triggerKnockdown) {
          defender.state = STATE.KNOCKDOWN;
          defender.stateFrame = 0;
          defender.vy = outMod?.launchVy ?? move.launchVy ?? -5.5;
          defender.grounded = false;
        } else {
          defender.state = STATE.HITSTUN;
          defender.stateFrame = 0;
          if (move.charmStunFrames) {
            defender.stunFrames = move.charmStunFrames;
          } else if (brokeCharmStun) {
            defender.stunFrames = (move.hitstun || 14) + 4;
          } else {
            defender.stunFrames =
              move.requiresNose && !defender.hasNose ? 14 : move.hitstun || 14;
          }
        }

        if (move.knockbackCorner) {
          defender.vx = pushDir * Math.max(24, move.pushbackHit || 0);
        }
        const effLaunchVy = outMod?.launchVy ?? move.launchVy;
        if (effLaunchVy && !triggerKnockdown) {
          defender.vy = effLaunchVy;
          defender.grounded = false;
          defender.state = STATE.HITSTUN;
          defender.stateFrame = 0;
          defender.stunFrames = Math.max(defender.stunFrames || 0, move.hitstun || 16);
        }
        if (move.slamDown) {
          defender.state = STATE.KNOCKDOWN;
          defender.stateFrame = 0;
          defender.vy = -4.5;
          defender.grounded = false;
          defender.tripKnockdownTimer = 0;
        }
      }

      if (move.damage >= 80 || isCharlesShockwave) {
        this.shakeFrames = move.category === 'super' ? 14 : 9;
        this.shakeIntensity = move.category === 'super' ? 10 : 6;
      }

      ctx.emit({
        type: 'hit',
        x: impactX,
        y: impactY,
        damage: dmg,
        combo: attacker.comboCount,
        heavy: move.damage >= 80 || isCharlesShockwave,
        attackerId: attacker.id,
        defenderId: defender.id,
        moveId: move.id,
      });
    }

    if (!isProjectile && attacker.currentMove) {
      const m = attacker.currentMove;
      const total = (m.startup ?? 0) + (m.active ?? 0) + (m.recovery ?? 0);
      const remainingRecovery = total - attacker.stateFrame;
      const stun = blocked ? move.blockstun : move.hitstun;
      attacker.frameAdvantage = stun - remainingRecovery;
    }
  }

  private _releaseSwallowedFighters(): void {
    for (const f of [this.p1, this.p2]) {
      if (f.state === STATE.SWALLOWED || f.swallowFrames > 0 || f.swallowOwnerId) {
        f.swallowFrames = 0;
        f.swallowOwnerId = null;
        if (f.state === STATE.SWALLOWED) {
          f.invulnFrames = 0;
          f.state = f.health <= 0 ? STATE.KO : f.grounded ? STATE.IDLE : STATE.JUMP;
          f.stateFrame = 0;
        }
      }
    }
  }

  private _triggerKO(): void {
    this._releaseSwallowedFighters();
    this.phase = PHASE.KO;
    this.phaseFrame = 0;
    this.shakeFrames = 14;
    this.shakeIntensity = 9;
    this.endReason = 'K.O.';

    if (this.p1.health <= 0 && this.p2.health <= 0) {
      this.roundWinnerId = 'draw';
      this.p1.state = STATE.KO;
      this.p2.state = STATE.KO;
    } else if (this.p1.health <= 0) {
      this.roundWinnerId = 'p2';
      this.p1.state = STATE.KO;
      this.p1.vy = -8;
      this.p1.grounded = false;
      this.p2.state = STATE.VICTORY;
    } else {
      this.roundWinnerId = 'p1';
      this.p2.state = STATE.KO;
      this.p2.vy = -8;
      this.p2.grounded = false;
      this.p1.state = STATE.VICTORY;
    }

    this.events.push({ type: 'ko', frame: this.frame, winnerId: this.roundWinnerId });
  }

  private _triggerTimeOver(): void {
    this._releaseSwallowedFighters();
    this.phase = PHASE.KO;
    this.phaseFrame = 0;
    this.endReason = 'TIME OVER';

    const p1Pct = this.p1.health / this.p1.maxHealth;
    const p2Pct = this.p2.health / this.p2.maxHealth;

    if (p1Pct === p2Pct) {
      this.roundWinnerId = 'draw';
    } else if (p1Pct > p2Pct) {
      this.roundWinnerId = 'p1';
      this.p1.state = STATE.VICTORY;
    } else {
      this.roundWinnerId = 'p2';
      this.p2.state = STATE.VICTORY;
    }

    this.events.push({ type: 'time_over', frame: this.frame, winnerId: this.roundWinnerId });
  }

  private _finishRound(): void {
    if (this.roundWinnerId === 'p1') this.p1.roundsWon++;
    else if (this.roundWinnerId === 'p2') this.p2.roundsWon++;

    if (this.p1.roundsWon >= ROUNDS_TO_WIN) {
      this.winnerId = 'p1';
      this.phase = PHASE.MATCH_END;
      this.phaseFrame = 0;
    } else if (this.p2.roundsWon >= ROUNDS_TO_WIN) {
      this.winnerId = 'p2';
      this.phase = PHASE.MATCH_END;
      this.phaseFrame = 0;
    } else {
      this.phase = PHASE.ROUND_END;
      this.phaseFrame = 0;
    }
  }
}
