import {
  GROUND_Y,
  STAGE_LEFT,
  STAGE_RIGHT,
  STATE,
  YU_EAGLE_MARK_DELAY_FRAMES,
  YU_FOX_CLONE_FRAMES,
  YU_FOX_DECOY_FRAMES,
  YU_FOX_GHOST_FRAMES,
  YU_FOX_GHOST_INTERVAL,
  YU_FOX_STUN_FRAMES,
  YU_HEAVY_ARROW_RECHARGE_FRAMES,
  YU_MASKS,
  YU_MASK_COLORS,
  YU_MASK_DURATION_FRAMES,
  YU_MASK_NAMES,
  YU_MASK_WHEEL_FRAMES,
  YU_MASK_WHEEL_HOLD_FRAME,
  YU_MASK_WHEEL_LOCK_FRAMES,
  YU_MASK_WHEEL_SLOTS,
  YU_SUPER_DURATION_FRAMES,
  YU_SUPER_INVULN_FRAMES,
  YU_SUPER_WAVES,
  type YuSuperWaveDef,
} from '../../core/constants';
import type {
  FighterRuntimeState,
  HitboxRect,
  InputState,
  MoveDef,
  ProjectileShotSpec,
  ProjectileState,
} from '../../core/types';
import type { EngineHookContext } from '../types';

export interface YuGhostState {
  x: number;
  y: number;
  facing: 1 | -1;
  framesLeft: number;
  shotIn: number;
}

export interface YuEagleMarkState {
  x: number;
  y: number;
  framesLeft: number;
  shots: number;
}

export interface YuDecoyState {
  x: number;
  y: number;
  framesLeft: number;
  facing: 1 | -1;
}

export interface YuCloneState {
  x: number;
  y: number;
  framesLeft: number;
  shotIn: number;
}

export interface YuExtraState {
  yuMask: number;
  yuMaskTimer: number;
  yuMaskBroken: [boolean, boolean, boolean, boolean];
  yuWheelHover: number;
  yuWheelHoldFrames: number;
  yuWheelDirKey: string;
  yuWheelLock: number;
  yuWheelRelease: string;
  yuHeavyCharge: number;
  yuSuperTimer: number;
  yuGhostTimer: number;
  yuGhostShot: number;
  yuGhostStunUsed: boolean;
  yuGhost: YuGhostState | null;
  yuEagleMark: YuEagleMarkState | null;
  yuDecoy: YuDecoyState | null;
  yuClone: YuCloneState | null;
  yuPassThrough: number;
}

export const YU_FOX_GHOST_SHOT_MOVE: MoveDef = {
  id: 'yu_fox_ghost_shot',
  name: 'Flèche Fantôme',
  category: 'special',
  hitLevel: 'mid',
  damage: 16,
  chipDamage: 2,
  hitstun: 14,
  blockstun: 8,
  hitstop: 4,
  knockdown: false,
  pushbackHit: 3,
  pushbackBlock: 3,
  meterGainHit: 0,
  meterGainBlock: 0,
  meterGainWhiff: 0,
  cancelable: false,
};

export const YU_FOX_DECOY_SHOT_MOVE: MoveDef = {
  id: 'yu_fox_decoy_shot',
  name: 'Riposte du Leurre',
  category: 'special',
  hitLevel: 'mid',
  damage: 38,
  chipDamage: 6,
  hitstun: 18,
  blockstun: 11,
  hitstop: 6,
  knockdown: false,
  pushbackHit: 5,
  pushbackBlock: 4,
  meterGainHit: 0,
  meterGainBlock: 0,
  meterGainWhiff: 0,
  cancelable: false,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function rectsOverlap(a: HitboxRect, b: HitboxRect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function hashMask(mask: string): number {
  if (mask === 'bear') return 1;
  if (mask === 'wolf') return 2;
  if (mask === 'eagle') return 3;
  if (mask === 'fox') return 4;
  return 1;
}

export function createYuExtraState(): YuExtraState {
  return {
    yuMask: -1,
    yuMaskTimer: 0,
    yuMaskBroken: [false, false, false, false],
    yuWheelHover: -1,
    yuWheelHoldFrames: 0,
    yuWheelDirKey: '',
    yuWheelLock: 0,
    yuWheelRelease: '',
    yuHeavyCharge: YU_HEAVY_ARROW_RECHARGE_FRAMES,
    yuSuperTimer: 0,
    yuGhostTimer: 0,
    yuGhostShot: 0,
    yuGhostStunUsed: false,
    yuGhost: null,
    yuEagleMark: null,
    yuDecoy: null,
    yuClone: null,
    yuPassThrough: 0,
  };
}

export function snapshotYuExtraState(state: YuExtraState): YuExtraState {
  return {
    yuMask: state.yuMask,
    yuMaskTimer: state.yuMaskTimer,
    yuMaskBroken: [
      Boolean(state.yuMaskBroken[0]),
      Boolean(state.yuMaskBroken[1]),
      Boolean(state.yuMaskBroken[2]),
      Boolean(state.yuMaskBroken[3]),
    ],
    yuWheelHover: state.yuWheelHover,
    yuWheelHoldFrames: state.yuWheelHoldFrames,
    yuWheelDirKey: state.yuWheelDirKey,
    yuWheelLock: state.yuWheelLock,
    yuWheelRelease: state.yuWheelRelease,
    yuHeavyCharge: state.yuHeavyCharge,
    yuSuperTimer: state.yuSuperTimer,
    yuGhostTimer: state.yuGhostTimer,
    yuGhostShot: state.yuGhostShot,
    yuGhostStunUsed: Boolean(state.yuGhostStunUsed),
    yuGhost: state.yuGhost ? { ...state.yuGhost } : null,
    yuEagleMark: state.yuEagleMark ? { ...state.yuEagleMark } : null,
    yuDecoy: state.yuDecoy ? { ...state.yuDecoy } : null,
    yuClone: state.yuClone ? { ...state.yuClone } : null,
    yuPassThrough: state.yuPassThrough,
  };
}

export function restoreYuExtraState(target: YuExtraState, snap: YuExtraState): void {
  target.yuMask = snap.yuMask === undefined ? -1 : snap.yuMask;
  target.yuMaskTimer = snap.yuMaskTimer || 0;
  target.yuMaskBroken = Array.isArray(snap.yuMaskBroken)
    ? [
        Boolean(snap.yuMaskBroken[0]),
        Boolean(snap.yuMaskBroken[1]),
        Boolean(snap.yuMaskBroken[2]),
        Boolean(snap.yuMaskBroken[3]),
      ]
    : [false, false, false, false];
  target.yuWheelHover = snap.yuWheelHover === undefined ? -1 : snap.yuWheelHover;
  target.yuWheelHoldFrames = snap.yuWheelHoldFrames || 0;
  target.yuWheelDirKey = snap.yuWheelDirKey || '';
  target.yuWheelLock = snap.yuWheelLock || 0;
  target.yuWheelRelease = snap.yuWheelRelease || '';
  target.yuHeavyCharge = snap.yuHeavyCharge || 0;
  target.yuSuperTimer = snap.yuSuperTimer || 0;
  target.yuGhostTimer = snap.yuGhostTimer || 0;
  target.yuGhostShot = snap.yuGhostShot || 0;
  target.yuGhostStunUsed = Boolean(snap.yuGhostStunUsed);
  target.yuGhost = snap.yuGhost ? { ...snap.yuGhost } : null;
  target.yuEagleMark = snap.yuEagleMark ? { ...snap.yuEagleMark } : null;
  target.yuDecoy = snap.yuDecoy ? { ...snap.yuDecoy } : null;
  target.yuClone = snap.yuClone ? { ...snap.yuClone } : null;
  target.yuPassThrough = snap.yuPassThrough || 0;
}

export function onYuRoundReset(fighter: FighterRuntimeState<YuExtraState>): void {
  fighter.extra.yuMask = -1;
  fighter.extra.yuMaskTimer = 0;
  fighter.extra.yuMaskBroken = [false, false, false, false];
  fighter.extra.yuWheelHover = -1;
  fighter.extra.yuWheelHoldFrames = 0;
  fighter.extra.yuWheelDirKey = '';
  fighter.extra.yuWheelLock = 0;
  fighter.extra.yuWheelRelease = '';
  fighter.extra.yuHeavyCharge = YU_HEAVY_ARROW_RECHARGE_FRAMES;
  fighter.extra.yuSuperTimer = 0;
  fighter.extra.yuGhostTimer = 0;
  fighter.extra.yuGhostShot = 0;
  fighter.extra.yuGhostStunUsed = false;
  fighter.extra.yuGhost = null;
  fighter.extra.yuEagleMark = null;
  fighter.extra.yuDecoy = null;
  fighter.extra.yuClone = null;
  fighter.extra.yuPassThrough = 0;
}

function equipYuMask(
  f: FighterRuntimeState<YuExtraState>,
  index: number,
  ctx: EngineHookContext
): boolean {
  if (index < 0 || index >= YU_MASKS.length) return false;
  if (f.extra.yuMaskBroken[index]) {
    ctx.emit({
      type: 'yu_mask_denied',
      ownerId: f.id,
      mask: YU_MASKS[index],
      index,
      x: f.x,
      y: f.y - 112,
    });
    return false;
  }
  f.extra.yuMask = index;
  f.extra.yuMaskTimer = YU_MASK_DURATION_FRAMES;
  f.extra.yuWheelHover = -1;
  const maskKey = YU_MASKS[index];
  ctx.emit({
    type: 'yu_mask_change',
    ownerId: f.id,
    mask: maskKey,
    maskName: YU_MASK_NAMES[maskKey] || maskKey,
    index,
    duration: f.extra.yuMaskTimer,
    x: f.x,
    y: f.y - 112,
  });
  return true;
}

function breakYuMask(f: FighterRuntimeState<YuExtraState>, ctx: EngineHookContext): void {
  const index = f.extra.yuMask;
  if (index < 0 || index >= YU_MASKS.length) return;
  f.extra.yuMaskBroken[index] = true;
  f.extra.yuMask = -1;
  f.extra.yuMaskTimer = 0;
  const maskKey = YU_MASKS[index];
  ctx.emit({
    type: 'yu_mask_break',
    ownerId: f.id,
    mask: maskKey,
    maskName: YU_MASK_NAMES[maskKey] || maskKey,
    index,
    x: f.x,
    y: f.y - 112,
  });
}

function spawnYuCloneShot(
  owner: FighterRuntimeState<YuExtraState>,
  from: YuCloneState,
  target: FighterRuntimeState,
  ctx: EngineHookContext
): void {
  const dir: 1 | -1 = target && target.x < from.x ? -1 : 1;
  const move = ctx.getMoveById('yu_fox_side') || ctx.getMoveById('yu_fox_neutral');
  ctx.spawnProjectile({
    id: `${owner.id}_${ctx.frame}_clone`,
    ownerId: owner.id,
    kind: 'arrow_mirage',
    x: from.x,
    y: from.y - 92,
    vx: dir * 17,
    vy: 0,
    width: 34,
    height: 8,
    facing: dir,
    move,
    hitsRemaining: 1,
    hitCooldown: 0,
    lifetime: 46,
    isSuper: false,
    unblockable: false,
    yuMask: 'fox',
    color: YU_MASK_COLORS.fox,
    accent: '#ffffff',
    phase: 'straight',
    phaseTimer: 0,
    originX: from.x,
    originY: from.y - 92,
    maxDist: 0,
    returnSpeed: 0,
    diveSpeed: 0,
    spinAngle: 0,
    returnedHitDone: false,
    duoBoosted: false,
    isIllusion: false,
    heavy: 1,
    gravity: 0,
    gravityDelay: 0,
    vanishOnGround: true,
    homing: null,
    knockbackCorner: false,
    launchVy: null,
    slamDown: false,
    groundBurst: null,
    groundBurstDone: false,
    antiair: false,
    appliesSlow: 0,
  });
  ctx.emit({
    type: 'arrow_shot',
    ownerId: owner.id,
    kind: 'arrow_mirage',
    yuMask: 'fox',
    count: 1,
    fromClone: true,
    x: from.x,
    y: from.y - 92,
  });
}

function spawnYuGhostShot(
  owner: FighterRuntimeState<YuExtraState>,
  target: FighterRuntimeState,
  ctx: EngineHookContext
): void {
  const ghost = owner.extra.yuGhost;
  const ghostX = ghost ? ghost.x : owner.x - owner.facing * 54;
  const ghostY = ghost ? ghost.y - 96 : owner.y - 150;
  const dir: 1 | -1 = target && target.x < ghostX ? -1 : 1;
  const dx = target ? target.x - ghostX : dir * 200;
  const dy = target ? target.y - 96 - ghostY : 0;
  const len = Math.hypot(dx, dy) || 1;
  const speed = 15;
  ctx.spawnProjectile({
    id: `${owner.id}_${ctx.frame}_ghost`,
    ownerId: owner.id,
    kind: 'arrow_mirage',
    x: ghostX,
    y: ghostY,
    vx: (dx / len) * speed,
    vy: (dy / len) * speed,
    width: 32,
    height: 8,
    facing: dx >= 0 ? 1 : -1,
    move: YU_FOX_GHOST_SHOT_MOVE,
    ghostShot: true,
    hitsRemaining: 1,
    hitCooldown: 0,
    lifetime: 90,
    isSuper: false,
    unblockable: false,
    yuMask: 'fox',
    color: YU_MASK_COLORS.fox,
    accent: '#ffffff',
    phase: 'straight',
    phaseTimer: 0,
    originX: ghostX,
    originY: ghostY,
    maxDist: 0,
    returnSpeed: 0,
    diveSpeed: 0,
    spinAngle: 0,
    returnedHitDone: false,
    duoBoosted: false,
    isIllusion: false,
    heavy: 1,
    gravity: 0,
    gravityDelay: 0,
    vanishOnGround: true,
    homing: null,
    knockbackCorner: false,
    launchVy: null,
    slamDown: false,
    groundBurst: null,
    groundBurstDone: false,
    antiair: false,
    appliesSlow: 0,
  });
  ctx.emit({
    type: 'arrow_shot',
    ownerId: owner.id,
    kind: 'arrow_mirage',
    yuMask: 'fox',
    count: 1,
    fromGhost: true,
    x: ghostX,
    y: ghostY,
  });
}

function spawnYuDecoyShot(
  owner: FighterRuntimeState<YuExtraState>,
  decoy: YuDecoyState,
  target: FighterRuntimeState,
  ctx: EngineHookContext
): void {
  const dir: 1 | -1 = target && target.x < decoy.x ? -1 : 1;
  const sx = decoy.x;
  const sy = decoy.y - 92;
  ctx.spawnProjectile({
    id: `${owner.id}_${ctx.frame}_decoy`,
    ownerId: owner.id,
    kind: 'arrow_mirage',
    x: sx,
    y: sy,
    vx: dir * 20,
    vy: 0,
    width: 48,
    height: 10,
    facing: dir,
    move: YU_FOX_DECOY_SHOT_MOVE,
    decoyShot: true,
    hitsRemaining: 1,
    hitCooldown: 0,
    lifetime: 60,
    isSuper: false,
    unblockable: false,
    yuMask: 'fox',
    color: YU_MASK_COLORS.fox,
    accent: '#ffffff',
    phase: 'straight',
    phaseTimer: 0,
    originX: sx,
    originY: sy,
    maxDist: 0,
    returnSpeed: 0,
    diveSpeed: 0,
    spinAngle: 0,
    returnedHitDone: false,
    duoBoosted: false,
    isIllusion: false,
    heavy: 1,
    gravity: 0,
    gravityDelay: 0,
    vanishOnGround: true,
    homing: null,
    knockbackCorner: false,
    launchVy: null,
    slamDown: false,
    groundBurst: null,
    groundBurstDone: false,
    antiair: false,
    appliesSlow: 0,
  });
  ctx.emit({
    type: 'arrow_shot',
    ownerId: owner.id,
    kind: 'arrow_mirage',
    yuMask: 'fox',
    count: 1,
    fromDecoy: true,
    x: sx,
    y: sy,
  });
}

function spawnYuEagleMarkStrike(
  owner: FighterRuntimeState<YuExtraState>,
  mark: YuEagleMarkState,
  ctx: EngineHookContext
): void {
  const move = ctx.getMoveById('yu_eagle_down');
  const shots = Math.max(1, mark.shots || 3);
  for (let s = 0; s < shots; s++) {
    const sx = mark.x + (s - (shots - 1) / 2) * 55;
    ctx.spawnProjectile({
      id: `${owner.id}_${ctx.frame}_eaglemark${s}`,
      ownerId: owner.id,
      kind: 'arrow_guided',
      x: sx,
      y: -60,
      vx: 0,
      vy: 11,
      width: 42,
      height: 10,
      facing: 1,
      move,
      eagleMarkShot: true,
      hitsRemaining: 1,
      hitCooldown: 0,
      lifetime: 200,
      isSuper: false,
      unblockable: false,
      yuMask: 'eagle',
      color: YU_MASK_COLORS.eagle,
      accent: '#ffffff',
      phase: 'straight',
      phaseTimer: 0,
      originX: sx,
      originY: -60,
      maxDist: 0,
      returnSpeed: 0,
      diveSpeed: 0,
      spinAngle: 0,
      returnedHitDone: false,
      duoBoosted: false,
      isIllusion: false,
      heavy: 1,
      gravity: 0,
      gravityDelay: 0,
      vanishOnGround: true,
      homing: { x: 0.22, y: 0.14, frames: 110 },
      knockbackCorner: false,
      launchVy: null,
      slamDown: false,
      groundBurst: null,
      groundBurstDone: false,
      antiair: false,
      appliesSlow: 0,
    });
  }
  ctx.emit({
    type: 'arrow_shot',
    ownerId: owner.id,
    kind: 'arrow_guided',
    yuMask: 'eagle',
    count: shots,
    fromEagleMark: true,
    x: mark.x,
    y: -60,
  });
}

function spawnYuSuperWave(
  owner: FighterRuntimeState<YuExtraState>,
  target: FighterRuntimeState,
  wave: YuSuperWaveDef,
  tick: number,
  ctx: EngineHookContext
): void {
  const mask = wave.mask;
  const move = ctx.getMoveById(`yu_super_wave_${mask}`) || ctx.getMoveById('yu_super_wave_fox');
  const span = STAGE_RIGHT - STAGE_LEFT - 120;
  const isBear = mask === 'bear';
  const isEagle = mask === 'eagle';
  const isWolf = mask === 'wolf';
  const shots = Math.max(1, wave.shots || 1);
  const aimOffsets = [0, -64, 64, -128, 128, -180, 180];
  const aimedCount = Math.max(1, Math.ceil(shots / 2));
  let firstX: number | null = null;

  for (let j = 0; j < shots; j++) {
    const seed = (ctx.frame * 137 + hashMask(mask) * 97 + j * 271) % 1000;
    let x: number;
    if (j < aimedCount && target) {
      const off = aimOffsets[(tick * 3 + j) % aimOffsets.length];
      x = clamp(target.x + off, STAGE_LEFT + 60, STAGE_RIGHT - 60);
    } else {
      x = STAGE_LEFT + 60 + (seed / 1000) * span;
    }
    if (firstX === null) firstX = x;

    ctx.spawnProjectile({
      id: `${owner.id}_${ctx.frame}_wave_${mask}${shots > 1 ? `_${j}` : ''}`,
      ownerId: owner.id,
      kind: 'arrow_super_wave',
      x,
      y: -70,
      vx: 0,
      vy: isBear ? 9.5 : 11.5,
      width: isBear ? 62 : 26,
      height: isBear ? 22 : 8,
      facing: target && target.x < x ? -1 : 1,
      move,
      hitsRemaining: 1,
      hitCooldown: 0,
      lifetime: 200,
      isSuper: true,
      unblockable: isWolf,
      yuMask: mask,
      color: YU_MASK_COLORS[mask] || '#ffffff',
      accent: '#ffffff',
      phase: 'straight',
      phaseTimer: 0,
      originX: x,
      originY: -70,
      maxDist: 0,
      returnSpeed: 0,
      diveSpeed: 0,
      spinAngle: 0,
      returnedHitDone: false,
      duoBoosted: false,
      isIllusion: false,
      heavy: isBear ? 1.7 : 1,
      gravity: 0.06,
      gravityDelay: 0,
      vanishOnGround: true,
      homing: isEagle ? { x: 0.18, y: 0.05, frames: 120 } : null,
      knockbackCorner: false,
      launchVy: isBear ? -7 : null,
      slamDown: isBear,
      groundBurst: null,
      groundBurstDone: false,
      antiair: false,
      appliesSlow: 0,
    });
  }

  if (wave.illusion) {
    const seed = (ctx.frame * 137 + hashMask(mask) * 97) % 1000;
    const ix = STAGE_LEFT + 40 + (((seed + 430) % 1000) / 1000) * span;
    ctx.spawnProjectile({
      id: `${owner.id}_${ctx.frame}_wave_${mask}_ill`,
      ownerId: owner.id,
      kind: 'arrow_super_wave',
      x: ix,
      y: -70,
      vx: 0,
      vy: 11.5,
      width: 24,
      height: 8,
      facing: 1,
      move,
      hitsRemaining: 999,
      hitCooldown: 0,
      lifetime: 200,
      isSuper: true,
      unblockable: false,
      yuMask: mask,
      color: YU_MASK_COLORS[mask] || '#ffffff',
      accent: '#ffffff',
      phase: 'straight',
      phaseTimer: 0,
      originX: ix,
      originY: -70,
      maxDist: 0,
      returnSpeed: 0,
      diveSpeed: 0,
      spinAngle: 0,
      returnedHitDone: false,
      duoBoosted: false,
      isIllusion: true,
      heavy: 1,
      gravity: 0.06,
      gravityDelay: 0,
      vanishOnGround: true,
      homing: null,
      knockbackCorner: false,
      launchVy: null,
      slamDown: false,
      groundBurst: null,
      groundBurstDone: false,
      antiair: false,
      appliesSlow: 0,
    });
  }

  ctx.emit({
    type: 'yu_super_wave',
    ownerId: owner.id,
    mask,
    x: firstX === null ? owner.x : firstX,
    y: 20,
  });
}

export function onYuStepFighter(
  fighter: FighterRuntimeState<YuExtraState>,
  opponent: FighterRuntimeState,
  _input: InputState,
  ctx: EngineHookContext
): void {
  const ex = fighter.extra;
  if (ex.yuHeavyCharge < YU_HEAVY_ARROW_RECHARGE_FRAMES) ex.yuHeavyCharge++;
  if (ex.yuMask >= 0) {
    ex.yuMaskTimer--;
    if (ex.yuMaskTimer <= 0) breakYuMask(fighter, ctx);
  }
  if (ex.yuSuperTimer > 0) ex.yuSuperTimer--;
  if (ex.yuPassThrough > 0) ex.yuPassThrough--;

  // Update entities (clone, decoy, eagle mark, ghost)
  if (ex.yuClone) {
    const clone = ex.yuClone;
    clone.framesLeft--;
    if (clone.shotIn > 0) {
      clone.shotIn--;
      if (clone.shotIn === 0) spawnYuCloneShot(fighter, clone, opponent, ctx);
    }
    if (clone.framesLeft <= 0) {
      ex.yuClone = null;
      ctx.emit({ type: 'yu_clone_end', ownerId: fighter.id, x: clone.x, y: clone.y - 90 });
    }
  }

  if (ex.yuDecoy) {
    const decoy = ex.yuDecoy;
    decoy.framesLeft--;
    const decoyBox: HitboxRect = { x: decoy.x - 22, y: decoy.y - 124, width: 44, height: 124 };
    const hitbox = opponent ? ctx.getActiveHitbox(opponent) : null;
    const meleeHit = Boolean(hitbox && rectsOverlap(hitbox, decoyBox));
    let projectileHit = false;
    if (opponent) {
      for (const proj of ctx.projectiles) {
        if (proj.ownerId !== opponent.id || proj.isIllusion) continue;
        const projBox: HitboxRect = {
          x: proj.x - proj.width / 2,
          y: proj.y - proj.height / 2,
          width: proj.width,
          height: proj.height,
        };
        if (rectsOverlap(projBox, decoyBox)) {
          projectileHit = true;
          break;
        }
      }
    }
    const hurtboxTouch = Boolean(opponent && rectsOverlap(ctx.getHurtbox(opponent), decoyBox));
    const expiredInRange =
      decoy.framesLeft <= 0 && Boolean(opponent && Math.abs(opponent.x - decoy.x) <= 420);

    if (meleeHit || projectileHit || hurtboxTouch || expiredInRange) {
      spawnYuDecoyShot(fighter, decoy, opponent, ctx);
      ex.yuDecoy = null;
      ctx.emit({
        type: 'yu_decoy_burst',
        ownerId: fighter.id,
        x: decoy.x,
        y: decoy.y - 60,
      });
    } else if (decoy.framesLeft <= 0) {
      ex.yuDecoy = null;
      ctx.emit({ type: 'yu_decoy_end', ownerId: fighter.id, x: decoy.x, y: decoy.y - 60 });
    }
  }

  if (ex.yuEagleMark) {
    const mark = ex.yuEagleMark;
    mark.framesLeft--;
    if (mark.framesLeft <= 0) {
      ctx.emit({
        type: 'yu_eagle_mark_strike',
        ownerId: fighter.id,
        x: mark.x,
        y: GROUND_Y,
        shots: mark.shots,
      });
      spawnYuEagleMarkStrike(fighter, mark, ctx);
      ex.yuEagleMark = null;
    }
  }

  if (ex.yuGhost) {
    const ghost = ex.yuGhost;
    ghost.framesLeft--;
    ghost.shotIn--;
    if (ghost.shotIn <= 0) {
      ghost.shotIn = YU_FOX_GHOST_INTERVAL;
      spawnYuGhostShot(fighter, opponent, ctx);
    }
    if (ghost.framesLeft <= 0) {
      ex.yuGhost = null;
      ctx.emit({ type: 'yu_ghost_end', ownerId: fighter.id, x: ghost.x, y: ghost.y - 96 });
    }
  }
  ex.yuGhostTimer = ex.yuGhost ? ex.yuGhost.framesLeft : 0;
  ex.yuGhostShot = ex.yuGhost ? ex.yuGhost.shotIn : 0;

  if (ex.yuSuperTimer > 0) {
    const total = YU_SUPER_DURATION_FRAMES;
    const elapsed = total - ex.yuSuperTimer;
    for (let i = 0; i < YU_SUPER_WAVES.length; i++) {
      const wave = YU_SUPER_WAVES[i];
      if (elapsed < wave.start || elapsed >= wave.end) continue;
      const every = wave.every || 8;
      const since = elapsed - wave.start;
      if (since % every !== 0) continue;
      spawnYuSuperWave(fighter, opponent, wave, Math.floor(since / every), ctx);
    }
    if (elapsed === total - 1) {
      ctx.emit({ type: 'yu_super_end', ownerId: fighter.id, x: fighter.x, y: fighter.y - 110 });
    }
  }
}

export function onYuStepState(
  fighter: FighterRuntimeState<YuExtraState>,
  _opponent: FighterRuntimeState,
  input: InputState,
  ctx: EngineHookContext
): boolean {
  if (fighter.state !== STATE.MASK_WHEEL) return false;
  // Le moteur ne fait pas stateFrame++ quand onStepState retourne true : on le fait ici,
  // sinon la fermeture auto de la roue (YU_MASK_WHEEL_FRAMES) ne serait jamais atteinte.
  fighter.stateFrame++;
  const ex = fighter.extra;
  const slots = YU_MASK_WHEEL_SLOTS;
  const holdFrame = YU_MASK_WHEEL_HOLD_FRAME;
  const heldFrames = ex.yuWheelHoldFrames || 0;

  if (input.up) ex.yuWheelHover = slots.up;
  else if (input.left) ex.yuWheelHover = slots.left;
  else if (input.right) ex.yuWheelHover = slots.right;
  else if (input.down) ex.yuWheelHover = slots.down;

  const edgeUp = input.up && !fighter.prevInput.up;
  const edgeLeft = input.left && !fighter.prevInput.left;
  const edgeRight = input.right && !fighter.prevInput.right;
  const edgeDown = input.down && !fighter.prevInput.down;
  const holdValid = heldFrames >= holdFrame;

  let picked = -1;
  if (edgeUp) picked = slots.up;
  else if (edgeRight) picked = slots.right;
  else if (edgeLeft) picked = slots.left;
  else if (edgeDown) picked = slots.down;
  else if (holdValid) {
    if (input.up) picked = slots.up;
    else if (input.right) picked = slots.right;
    else if (input.left) picked = slots.left;
    else if (input.down) picked = slots.down;
  }

  const dirKey = input.up
    ? 'up'
    : input.right
      ? 'right'
      : input.left
        ? 'left'
        : input.down
          ? 'down'
          : '';
  if (dirKey === ex.yuWheelDirKey) ex.yuWheelHoldFrames = heldFrames + 1;
  else {
    ex.yuWheelDirKey = dirKey;
    ex.yuWheelHoldFrames = 0;
  }

  if (picked >= 0) {
    ex.yuWheelHover = picked;
    const equipped = equipYuMask(fighter, picked, ctx);
    if (equipped) {
      ex.yuWheelLock = YU_MASK_WHEEL_LOCK_FRAMES;
      ex.yuWheelRelease = dirKey || '';
      ctx.consumeInputBuffer(fighter, ['light', 'heavy', 'special', 'super', 'jump', 'dodge', 'attackA']);
      fighter.state = STATE.IDLE;
      fighter.stateFrame = 0;
      fighter.currentMove = null;
      ex.yuWheelHover = -1;
      ex.yuWheelHoldFrames = 0;
      ex.yuWheelDirKey = '';
      return true;
    }
  }

  if (input.dodge || input.shield) {
    fighter.state = STATE.IDLE;
    fighter.stateFrame = 0;
    fighter.currentMove = null;
    ex.yuWheelHover = -1;
    ex.yuWheelHoldFrames = 0;
    ex.yuWheelDirKey = '';
    return true;
  }

  if (fighter.stateFrame >= YU_MASK_WHEEL_FRAMES) {
    fighter.state = STATE.IDLE;
    fighter.stateFrame = 0;
    fighter.currentMove = null;
    ex.yuWheelHover = -1;
    ex.yuWheelHoldFrames = 0;
    ex.yuWheelDirKey = '';
  }
  return true;
}

export function onYuSelectMove(
  fighter: FighterRuntimeState<YuExtraState>,
  slot: string
): string | null {
  const entry = fighter.moveMap[slot];
  if (entry && typeof entry === 'object' && !Array.isArray(entry) && 'byMask' in entry) {
    if (fighter.extra.yuMask < 0) return null;
    return entry.byMask[fighter.extra.yuMask] || null;
  }
  return null;
}

export function onYuSpecialMissingMove(
  fighter: FighterRuntimeState<YuExtraState>,
  ctx: EngineHookContext
): void {
  if (fighter.extra.yuMask < 0) {
    ctx.emit({
      type: 'yu_mask_needed',
      ownerId: fighter.id,
      x: fighter.x,
      y: fighter.y - 112,
    });
  }
}

export function onYuCanUseMove(
  fighter: FighterRuntimeState<YuExtraState>,
  move: MoveDef
): boolean {
  if (move.requiresHeavyArrow && fighter.extra.yuHeavyCharge < YU_HEAVY_ARROW_RECHARGE_FRAMES) {
    return false;
  }
  return true;
}

export function onYuMoveStart(
  fighter: FighterRuntimeState<YuExtraState>,
  move: MoveDef,
  _input: InputState,
  ctx: EngineHookContext
): boolean | void {
  if (move.maskWheel) {
    ctx.consumeInputBuffer(fighter, ['light', 'heavy', 'special', 'super', 'attackA']);
    fighter.state = STATE.MASK_WHEEL;
    fighter.currentMove = move;
    fighter.gatlingChain = 0;
    fighter.stateFrame = 0;
    fighter.extra.yuWheelHover = -1;
    fighter.lastMoveName = move.name;
    if (fighter.grounded) fighter.vx *= 0.2;
    ctx.emit({
      type: 'yu_wheel_open',
      ownerId: fighter.id,
      x: fighter.x,
      y: fighter.y - 112,
      masks: [...YU_MASKS],
      broken: [...fighter.extra.yuMaskBroken],
    });
    return true;
  }

  if (move.requiresHeavyArrow) {
    fighter.extra.yuHeavyCharge = 0;
    ctx.emit({ type: 'yu_heavy_fired', ownerId: fighter.id, x: fighter.x, y: fighter.y - 100 });
  }
  if (move.passThroughFrames) {
    fighter.extra.yuPassThrough = move.passThroughFrames;
  }
  return false;
}

export function onYuSpawnProjectile(
  f: FighterRuntimeState<YuExtraState>,
  m: MoveDef,
  ctx: EngineHookContext
): boolean | void {
  const cfg = m.spawnsProjectile;
  if (!cfg || !cfg.yu) return false;

  const mask: string =
    f.extra.yuMask >= 0
      ? YU_MASKS[f.extra.yuMask]
      : m.maskIndex !== undefined && m.maskIndex >= 0
        ? YU_MASKS[m.maskIndex]
        : 'normal';

  const mirageCount = cfg.miragePick || 0;
  const mirageReal = mirageCount > 0 ? (ctx.frame + f.stateFrame) % mirageCount : -1;
  const fan = cfg.mirageFan || null;
  let fanReal = -1;
  let shots: ProjectileShotSpec[] = Array.isArray(cfg.shots) && cfg.shots.length ? [...cfg.shots] : [{}];

  if (fan) {
    const count = Math.max(1, fan.count || 17);
    const fromDeg = fan.fromDeg !== undefined ? fan.fromDeg : -52;
    const toDeg = fan.toDeg !== undefined ? fan.toDeg : 52;
    const fanSpeed = cfg.speed || 17;
    shots = [];
    for (let i = 0; i < count; i++) {
      const deg = fromDeg + ((toDeg - fromDeg) * i) / Math.max(1, count - 1);
      const rad = (deg * Math.PI) / 180;
      shots.push({ fanVx: Math.cos(rad) * fanSpeed, fanVy: Math.sin(rad) * fanSpeed });
    }
    const range = Array.isArray(cfg.mirageRealRange) ? cfg.mirageRealRange : [0, count - 1];
    const lo = Math.min(range[0] || 0, range[1] || 0);
    const hi = Math.max(range[0] || 0, range[1] || 0);
    fanReal = lo + ((ctx.frame + f.stateFrame) % (hi - lo + 1));
  }

  let fired = 0;
  const colorMap = YU_MASK_COLORS as Record<string, string>;

  for (let s = 0; s < shots.length; s++) {
    const shot = shots[s];
    const width = shot.width || cfg.width || 36;
    const height = shot.height || cfg.height || 8;
    const speed = shot.speed !== undefined ? shot.speed : cfg.speed || 12;
    const offsetX = shot.offsetX !== undefined ? shot.offsetX : cfg.offsetX || 46;
    const offsetY = shot.offsetY !== undefined ? shot.offsetY : cfg.offsetY || -88;
    const spawnX = f.x + f.facing * offsetX;
    const spawnY = f.y + offsetY;
    const homing = shot.homing || (cfg.homing && typeof cfg.homing === 'object' ? cfg.homing : null);
    const isIllusion = fan
      ? s !== fanReal
      : mirageCount > 0
        ? s !== mirageReal
        : Boolean(shot.illusion);

    const projectile: ProjectileState = {
      id: `${f.id}_${ctx.frame}_yu${s}`,
      ownerId: f.id,
      kind: shot.kind || cfg.kind || 'arrow_simple',
      x: spawnX,
      y: spawnY,
      vx: fan ? f.facing * (shot.fanVx || 0) : f.facing * speed,
      vy: fan ? (shot.fanVy || 0) : shot.vy !== undefined ? shot.vy : cfg.vy || 0,
      width,
      height,
      facing: f.facing,
      move: m,
      hitsRemaining: shot.hits || cfg.hits || 1,
      hitCooldown: 0,
      lifetime: (shot.lifetime || cfg.lifetime || 140) | 0,
      isSuper: Boolean(cfg.isSuper),
      unblockable: Boolean(shot.unblockable || cfg.unblockable),
      yuMask: mask,
      color: colorMap[mask] || f.color,
      accent: '#ffffff',
      phase: 'straight',
      phaseTimer: 0,
      originX: spawnX,
      originY: spawnY,
      maxDist: 0,
      returnSpeed: 0,
      diveSpeed: 0,
      spinAngle: 0,
      returnedHitDone: false,
      duoBoosted: false,
      isIllusion,
      heavy: shot.heavy || cfg.heavy || 1,
      gravity: shot.gravity !== undefined ? shot.gravity : cfg.gravity || 0,
      gravityDelay: cfg.gravityDelay || 0,
      vanishOnGround: Boolean(cfg.vanishOnGround),
      homing: homing ? { x: homing.x || 0, y: homing.y || 0, frames: homing.frames || 0 } : null,
      knockbackCorner: Boolean(cfg.knockbackCorner),
      launchVy: cfg.launchVy ?? null,
      slamDown: Boolean(cfg.slamDown),
      groundBurst: cfg.groundBurst ? { ...cfg.groundBurst } : null,
      groundBurstDone: false,
      antiair: Boolean(cfg.antiair),
      appliesSlow: 0,
    };

    if (projectile.isIllusion) {
      projectile.hitsRemaining = 999;
      if (!fan) {
        projectile.width = Math.max(24, projectile.width - 4);
        projectile.height = Math.max(6, projectile.height - 2);
      }
    }

    ctx.spawnProjectile(projectile);
    fired++;
  }

  ctx.emit({
    type: 'arrow_shot',
    ownerId: f.id,
    kind: cfg.kind,
    yuMask: mask,
    count: fired,
    x: f.x + f.facing * 44,
    y: f.y - 88,
  });

  return true;
}

export function onYuMoveFrame(
  f: FighterRuntimeState<YuExtraState>,
  opp: FighterRuntimeState,
  m: MoveDef,
  _input: InputState,
  ctx: EngineHookContext
): boolean | void {
  if (f.stateFrame !== (m.startup ?? 0)) return false;

  if (m.spawnsClone) {
    f.extra.yuClone = {
      x: f.x,
      y: f.y,
      framesLeft: m.spawnsClone.frames || YU_FOX_CLONE_FRAMES,
      shotIn: m.spawnsClone.shotAt || 12,
    };
    ctx.emit({
      type: 'yu_clone_spawn',
      ownerId: f.id,
      x: f.x,
      y: f.y - 90,
      facing: f.facing,
    });
  }

  if (m.placesDecoy) {
    f.extra.yuDecoy = {
      x: clamp(f.x + f.facing * (m.placesDecoy.offsetX || 74), STAGE_LEFT, STAGE_RIGHT),
      y: GROUND_Y,
      framesLeft: m.placesDecoy.frames || YU_FOX_DECOY_FRAMES,
      facing: f.facing,
    };
    ctx.emit({
      type: 'yu_decoy_spawn',
      ownerId: f.id,
      x: f.extra.yuDecoy.x,
      y: f.extra.yuDecoy.y - 90,
      facing: f.facing,
    });
  }

  if (m.placesEagleMark) {
    const delay = m.placesEagleMark.delay || YU_EAGLE_MARK_DELAY_FRAMES;
    const markShots = m.placesEagleMark.shots || 3;
    const dir = f.facing;
    const near = f.x + dir * 100;
    const far = f.x + dir * 420;
    let markX = opp && typeof opp.x === 'number' ? opp.x : (Math.min(near, far) + Math.max(near, far)) / 2;
    markX = clamp(markX, Math.min(near, far), Math.max(near, far));
    markX = clamp(markX, STAGE_LEFT, STAGE_RIGHT);
    f.extra.yuEagleMark = { x: markX, y: GROUND_Y, framesLeft: delay, shots: markShots };
    ctx.emit({
      type: 'yu_eagle_mark_spawn',
      ownerId: f.id,
      x: markX,
      y: GROUND_Y,
      delay,
      shots: markShots,
    });
  }

  if (m.spawnsGhost) {
    const ghostFrames = m.spawnsGhost.frames || YU_FOX_GHOST_FRAMES;
    const ghostInterval = m.spawnsGhost.interval || YU_FOX_GHOST_INTERVAL;
    f.extra.yuGhost = {
      x: clamp(f.x - f.facing * 54, STAGE_LEFT + 40, STAGE_RIGHT - 40),
      y: f.y,
      facing: f.facing,
      framesLeft: ghostFrames,
      shotIn: ghostInterval,
    };
    f.extra.yuGhostTimer = ghostFrames;
    f.extra.yuGhostShot = ghostInterval;
    f.extra.yuGhostStunUsed = false;
    ctx.emit({
      type: 'yu_ghost_spawn',
      ownerId: f.id,
      x: f.extra.yuGhost.x,
      y: f.extra.yuGhost.y - 96,
      duration: ghostFrames,
    });
  }

  if (m.yuSuper) {
    f.extra.yuSuperTimer = m.yuSuper.duration || YU_SUPER_DURATION_FRAMES;
    f.invulnFrames = Math.max(f.invulnFrames, YU_SUPER_INVULN_FRAMES);
    ctx.emit({
      type: 'yu_super_masks',
      ownerId: f.id,
      duration: f.extra.yuSuperTimer,
      x: f.x,
      y: f.y - 120,
    });
  }

  return false;
}

export function onYuProjectileTick(
  p: ProjectileState,
  _owner: FighterRuntimeState<YuExtraState>,
  opp: FighterRuntimeState,
  ctx: EngineHookContext
): void {
  if (!p.kind.startsWith('arrow')) return;

  if (p.gravityDelay > 0) p.gravityDelay--;
  else if (p.gravity) p.vy += p.gravity;

  if (p.homing && p.homing.frames > 0 && opp) {
    p.homing.frames--;
    const tx = opp.x;
    const ty = opp.y - 92;
    const dx = tx - p.x;
    const dy = ty - p.y;
    const len = Math.hypot(dx, dy) || 1;
    const speed = Math.max(6, Math.hypot(p.vx, p.vy));
    p.vx += (dx / len) * speed * (p.homing.x || 0);
    p.vy += (dy / len) * speed * (p.homing.y || 0);
    const norm = Math.hypot(p.vx, p.vy) || 1;
    p.vx = (p.vx / norm) * speed;
    p.vy = (p.vy / norm) * speed;
  }

  p.x += p.vx;
  p.y += p.vy;

  if (p.groundBurst && !p.groundBurstDone && p.y >= GROUND_Y - 12) {
    p.groundBurstDone = true;
    p.kind = 'arrow_shockwave';
    p.y = GROUND_Y - 34;
    p.vx = 0;
    p.vy = 0;
    p.width = p.groundBurst.width || 156;
    p.height = p.groundBurst.height || 74;
    p.lifetime = p.groundBurst.life || 9;
    p.hitsRemaining = Math.max(1, p.hitsRemaining);
    ctx.addHitstop(4);
    ctx.emit({
      type: 'yu_ground_burst',
      ownerId: p.ownerId,
      x: p.x,
      y: GROUND_Y,
    });
    return;
  }

  if (p.vanishOnGround && p.y >= GROUND_Y - 2) {
    p.dead = true;
    ctx.emit({
      type: 'yu_arrow_ground',
      ownerId: p.ownerId,
      x: p.x,
      y: GROUND_Y,
    });
  }
}

export function filterYuInput(
  fighter: FighterRuntimeState<YuExtraState>,
  input: InputState
): InputState {
  const ex = fighter.extra;
  if (ex.yuWheelLock > 0) {
    const heldDir = ex.yuWheelRelease;
    if (heldDir && input[heldDir as keyof InputState]) ex.yuWheelLock = 1;
    else ex.yuWheelLock--;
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
  return input;
}

export function onYuShouldIgnorePushbox(fighter: FighterRuntimeState<YuExtraState>): boolean {
  return fighter.extra.yuPassThrough > 0;
}

export { YU_FOX_STUN_FRAMES };
