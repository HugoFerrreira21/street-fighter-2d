import {
  CHARLOTTE_BACKLINE_OFFSET,
  CHARLOTTE_BUFF_DAMAGE_MULT,
  CHARLOTTE_BUFF_SPEED_MULT,
  CHARLOTTE_DOUBLE_DURATION,
  CHARLOTTE_DUO_RANGE_BONUS,
  CHARLOTTE_SHOCKWAVE_PUSHBACK,
  GROUND_Y,
  HURTBOX_WIDTH,
  STAGE_LEFT,
  STAGE_RIGHT,
  STAND_HEIGHT,
  STATE,
} from '../../core/constants';
import type {
  FighterRuntimeState,
  HitboxRect,
  InputState,
  MoveDef,
  ProjectileState,
} from '../../core/types';
import type {
  CharacterEffectiveStats,
  EngineHookContext,
  IncomingHitResult,
  OutgoingHitModifier,
} from '../types';

export interface CharlotteExtraState {
  doubleTimer: number;
  doubleMaxTimer: number;
  doubleX: number;
  doubleY: number;
  doubleFacing: 1 | -1;
  doubleAttacking: boolean;
  duoSyncHitDone: boolean;
  nextDuoHitFrame: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function createEmptyInput(): InputState {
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

export function createCharlotteExtraState(): CharlotteExtraState {
  return {
    doubleTimer: 0,
    doubleMaxTimer: CHARLOTTE_DOUBLE_DURATION,
    doubleX: 0,
    doubleY: GROUND_Y,
    doubleFacing: 1,
    doubleAttacking: false,
    duoSyncHitDone: false,
    nextDuoHitFrame: 0,
  };
}

export function snapshotCharlotteExtraState(state: CharlotteExtraState): CharlotteExtraState {
  return {
    doubleTimer: state.doubleTimer,
    doubleMaxTimer: state.doubleMaxTimer,
    doubleX: state.doubleX,
    doubleY: state.doubleY,
    doubleFacing: state.doubleFacing,
    doubleAttacking: state.doubleAttacking,
    duoSyncHitDone: state.duoSyncHitDone,
    nextDuoHitFrame: state.nextDuoHitFrame,
  };
}

export function restoreCharlotteExtraState(
  target: CharlotteExtraState,
  snap: CharlotteExtraState
): void {
  target.doubleTimer = snap.doubleTimer;
  target.doubleMaxTimer = snap.doubleMaxTimer;
  target.doubleX = snap.doubleX;
  target.doubleY = snap.doubleY;
  target.doubleFacing = snap.doubleFacing;
  target.doubleAttacking = snap.doubleAttacking;
  target.duoSyncHitDone = snap.duoSyncHitDone;
  target.nextDuoHitFrame = snap.nextDuoHitFrame;
}

export function returnControlToCharlotte(
  fighter: FighterRuntimeState<CharlotteExtraState>,
  broken: boolean,
  ctx: EngineHookContext
): void {
  const oldX = fighter.x;
  const oldY = fighter.y;
  const anchorX = clamp(
    fighter.extra.doubleX !== undefined ? fighter.extra.doubleX : fighter.x,
    STAGE_LEFT,
    STAGE_RIGHT
  );
  fighter.extra.doubleTimer = 0;
  fighter.extra.doubleAttacking = false;
  fighter.extra.duoSyncHitDone = false;
  fighter.extra.nextDuoHitFrame = 0;
  fighter.x = anchorX;
  fighter.y = GROUND_Y;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.grounded = true;
  fighter.facing = fighter.extra.doubleFacing || fighter.facing;
  fighter.currentMove = null;
  fighter.gatlingChain = 0;
  if (!broken) {
    fighter.state = STATE.IDLE;
    fighter.stateFrame = 0;
    fighter.stunFrames = 0;
    fighter.invulnFrames = Math.max(fighter.invulnFrames, 10);
    ctx.emit({
      type: 'duo_end',
      ownerId: fighter.id,
      x: fighter.x,
      y: fighter.y - 80,
      oldX,
      oldY,
    });
  }
}

export function onCharlotteRoundReset(fighter: FighterRuntimeState<CharlotteExtraState>): void {
  fighter.extra.doubleTimer = 0;
  fighter.extra.doubleMaxTimer = CHARLOTTE_DOUBLE_DURATION;
  fighter.extra.doubleX = fighter.x;
  fighter.extra.doubleY = GROUND_Y;
  fighter.extra.doubleFacing = fighter.facing;
  fighter.extra.doubleAttacking = false;
  fighter.extra.duoSyncHitDone = false;
  fighter.extra.nextDuoHitFrame = 0;
}

export function onCharlotteStepFighter(
  fighter: FighterRuntimeState<CharlotteExtraState>,
  opponent: FighterRuntimeState,
  _input: InputState,
  ctx: EngineHookContext
): void {
  if (fighter.extra.doubleTimer > 0) {
    fighter.extra.doubleTimer--;
    if (fighter.extra.doubleTimer === 0) {
      returnControlToCharlotte(fighter, false, ctx);
    }
  }
  if (fighter.extra.doubleTimer <= 0) {
    fighter.extra.doubleAttacking = false;
    return;
  }
  fighter.extra.doubleY = GROUND_Y;
  if (opponent && opponent.x !== fighter.extra.doubleX) {
    fighter.extra.doubleFacing = opponent.x > fighter.extra.doubleX ? 1 : -1;
  }
  fighter.extra.doubleAttacking = false;
}

export function onCharlotteCanUseMove(
  fighter: FighterRuntimeState<CharlotteExtraState>,
  move: MoveDef,
  ctx: EngineHookContext
): boolean {
  if (
    move.requiresBothBlades &&
    fighter.extra.doubleTimer <= 0 &&
    (ctx.hasActiveProjectileKind(fighter.id, 'blade_boomerang') ||
      ctx.hasActiveProjectileKind(fighter.id, 'blade_homing'))
  ) {
    return false;
  }
  return true;
}

export function onCharlotteMoveStart(
  fighter: FighterRuntimeState<CharlotteExtraState>
): void {
  fighter.extra.duoSyncHitDone = false;
  fighter.extra.nextDuoHitFrame = 0;
}

export function onCharlotteMoveFrame(
  fighter: FighterRuntimeState<CharlotteExtraState>,
  _opponent: FighterRuntimeState,
  move: MoveDef,
  _input: InputState,
  ctx: EngineHookContext
): boolean | void {
  if (move.spawnsDouble && fighter.stateFrame === (move.startup ?? 0)) {
    const dur = move.spawnsDouble.duration || CHARLOTTE_DOUBLE_DURATION;
    if (fighter.extra.doubleTimer <= 0) {
      const backOffset = CHARLOTTE_BACKLINE_OFFSET || 150;
      const anchorX = clamp(
        fighter.x - fighter.facing * backOffset,
        STAGE_LEFT + 36,
        STAGE_RIGHT - 36
      );
      let charlesX = fighter.x;
      if (Math.abs(charlesX - anchorX) < 135) {
        charlesX = clamp(anchorX + fighter.facing * 140, STAGE_LEFT + 36, STAGE_RIGHT - 36);
      }
      fighter.extra.doubleX = anchorX;
      fighter.extra.doubleY = GROUND_Y;
      fighter.extra.doubleFacing = fighter.facing;
      fighter.x = charlesX;
    }
    fighter.extra.doubleTimer = dur;
    fighter.extra.doubleMaxTimer = dur;
    fighter.extra.doubleAttacking = false;
    ctx.emit({
      type: 'duo_spawn',
      ownerId: fighter.id,
      x: fighter.x,
      y: fighter.y - 80,
      charlotteX: fighter.extra.doubleX,
    });
  }
  return false;
}

export function onCharlotteModifySpawnedProjectile(
  proj: ProjectileState,
  fighter: FighterRuntimeState<CharlotteExtraState>,
  move: MoveDef
): void {
  const isBlade = proj.kind === 'blade_boomerang' || proj.kind === 'blade_homing';
  if (!isBlade) return;

  const duoBoosted = fighter.extra.doubleTimer > 0;
  const speedMult = duoBoosted ? 1.18 : 1.0;
  proj.duoBoosted = duoBoosted;
  proj.returnSpeed = (move.spawnsProjectile?.returnSpeed || 13.5) * speedMult;
  proj.diveSpeed = (move.spawnsProjectile?.diveSpeed || 15.5) * speedMult;

  if (proj.kind === 'blade_boomerang') {
    proj.phase = 'out';
    proj.lifetime = 150;
    proj.vx *= speedMult;
  } else if (proj.kind === 'blade_homing') {
    proj.phase = 'rise';
    proj.phaseTimer = move.spawnsProjectile?.riseFrames || 14;
    proj.vx = fighter.facing * 1.2 * speedMult;
    proj.vy = (move.spawnsProjectile?.riseSpeedY || -13.5) * speedMult;
    proj.lifetime = 120;
  }
}

export function onCharlotteProjectileTick(
  p: ProjectileState,
  owner: FighterRuntimeState<CharlotteExtraState>,
  opp: FighterRuntimeState
): void {
  if (p.kind === 'blade_boomerang') {
    p.spinAngle = (p.spinAngle || 0) + 0.45 * p.facing;
    if (p.phase === 'out') {
      p.x += p.vx;
      p.y += p.vy || 0;
      const distTraveled = Math.abs(p.x - p.originX);
      if (
        distTraveled >= (p.maxDist || 340) ||
        p.x <= STAGE_LEFT + 16 ||
        p.x >= STAGE_RIGHT - 16
      ) {
        p.phase = 'return';
        p.hitCooldown = 0;
        p.x = clamp(p.x, STAGE_LEFT + 16, STAGE_RIGHT - 16);
      }
    } else {
      const tx = owner.x;
      const ty = owner.y - 84;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 26) {
        p.dead = true;
        return;
      }
      const spd = p.returnSpeed || 13.5;
      p.vx = (dx / dist) * spd;
      p.vy = (dy / dist) * spd;
      p.x += p.vx;
      p.y += p.vy;
    }
  } else if (p.kind === 'blade_homing') {
    p.spinAngle = (p.spinAngle || 0) + 0.55 * p.facing;
    if (p.phase === 'rise') {
      p.x += p.vx;
      p.y += p.vy || 0;
      p.phaseTimer--;
      if (p.phaseTimer <= 0) {
        p.phase = 'lock';
        p.phaseTimer = p.move?.spawnsProjectile?.pauseFrames || 5;
        p.vx = 0;
        p.vy = 0;
      }
    } else if (p.phase === 'lock') {
      p.phaseTimer--;
      if (p.phaseTimer <= 0) {
        const tx = opp.x;
        const ty = opp.y - 74;
        const dx = tx - p.x;
        const dy = ty - p.y;
        const dist = Math.hypot(dx, dy) || 1;
        const spd = p.diveSpeed || 15.5;
        p.vx = (dx / dist) * spd;
        p.vy = (dy / dist) * spd;
        p.phase = 'dive';
      }
    } else {
      p.x += p.vx;
      p.y += p.vy || 0;
      if (p.y >= GROUND_Y) {
        p.dead = true;
      }
    }
  }
}

export function getCharlotteEffectiveStats(
  fighter: FighterRuntimeState<CharlotteExtraState>
): CharacterEffectiveStats {
  const active = fighter.extra.doubleTimer > 0;
  const speedMult = active ? CHARLOTTE_BUFF_SPEED_MULT : 1;
  return {
    walkForwardSpeed: fighter.walkForwardSpeed * speedMult,
    walkBackwardSpeed: fighter.walkBackwardSpeed * speedMult,
    jumpForwardSpeed: fighter.jumpForwardSpeed * speedMult,
    jumpBackwardSpeed: fighter.jumpBackwardSpeed * speedMult,
    damageMultiplier: active ? CHARLOTTE_BUFF_DAMAGE_MULT : 1,
  };
}

export function getCharlotteHitboxWidthBonus(
  fighter: FighterRuntimeState<CharlotteExtraState>,
  move: MoveDef
): number {
  return fighter.extra.doubleTimer > 0 && move.id !== 'charlotte_super_duo'
    ? CHARLOTTE_DUO_RANGE_BONUS
    : 0;
}

export function onCharlotteIncomingHit(
  defender: FighterRuntimeState<CharlotteExtraState>
): IncomingHitResult | void {
  if (defender.extra.doubleTimer > 0) {
    return { zeroDamage: true, chipZero: true };
  }
}

export function getCharlotteOutgoingHitModifier(
  attacker: FighterRuntimeState<CharlotteExtraState>,
  _defender: FighterRuntimeState,
  move: MoveDef,
  isProjectile: boolean
): OutgoingHitModifier | void {
  if (attacker.extra.doubleTimer <= 0) return;
  const isCharlesShockwave = !isProjectile && move.gatlingStep === 3;
  const damageMultiplier =
    !isProjectile && move.id !== 'charlotte_super_duo'
      ? CHARLOTTE_BUFF_DAMAGE_MULT * (isCharlesShockwave ? 1.15 : 1.0)
      : 1.0;
  return {
    damageMultiplier,
    pushbackHit: isCharlesShockwave
      ? Math.max(move.pushbackHit, CHARLOTTE_SHOCKWAVE_PUSHBACK)
      : undefined,
    pushbackBlock: isCharlesShockwave ? Math.max(move.pushbackBlock, 12.5) : undefined,
    forceKnockdown: isCharlesShockwave,
    launchVy: isCharlesShockwave ? -9.4 : undefined,
    isCharlesShockwave,
  };
}

export function onCharlotteApplyHit(
  attacker: FighterRuntimeState<CharlotteExtraState>,
  defender: FighterRuntimeState,
  move: MoveDef,
  _wasBlocked: boolean,
  impactX: number,
  impactY: number,
  isProjectile: boolean,
  ctx: EngineHookContext
): void {
  if (!isProjectile && attacker.extra.doubleTimer > 0 && move.gatlingStep === 3) {
    ctx.emit({
      type: 'charles_shockwave',
      ownerId: attacker.id,
      defenderId: defender.id,
      x: impactX,
      y: impactY,
      facing: attacker.facing,
    });
  }
}

export function getCharlotteExtraHurtboxes(
  fighter: FighterRuntimeState<CharlotteExtraState>
): HitboxRect[] {
  if (fighter.extra.doubleTimer <= 0) return [];
  const ax = fighter.extra.doubleX !== undefined ? fighter.extra.doubleX : fighter.x;
  return [
    {
      x: ax - HURTBOX_WIDTH / 2,
      y: GROUND_Y - STAND_HEIGHT,
      width: HURTBOX_WIDTH,
      height: STAND_HEIGHT,
      tag: 'charlotte_anchor',
    },
  ];
}

export function onCharlotteExtraHurtboxHit(
  defender: FighterRuntimeState<CharlotteExtraState>,
  attacker: FighterRuntimeState,
  move: MoveDef,
  impactX: number,
  impactY: number,
  box: HitboxRect,
  ctx: EngineHookContext
): boolean {
  if (box.tag !== 'charlotte_anchor') return false;
  returnControlToCharlotte(defender, true, ctx);
  ctx.emit({
    type: 'charlotte_buff_broken',
    ownerId: defender.id,
    attackerId: attacker.id,
    x: impactX,
    y: impactY,
  });
  ctx.applyHit(attacker, defender, move, createEmptyInput(), impactX, impactY, move.category !== 'normal' && Boolean(move.spawnsProjectile));
  return true;
}

export function getCharlotteTargetFaceX(
  fighter: FighterRuntimeState<CharlotteExtraState>,
  selfX: number
): number | null {
  if (
    fighter.extra.doubleTimer > 0 &&
    typeof fighter.extra.doubleX === 'number' &&
    Math.abs(fighter.extra.doubleX - selfX) < Math.abs(fighter.x - selfX) &&
    Math.abs(fighter.extra.doubleX - selfX) <= 220
  ) {
    return fighter.extra.doubleX;
  }
  return null;
}
