import {
  AAREN_BIMI_EXTEND_HURTBOX_BONUS,
  AAREN_KOGLOG_DURATION_FRAMES,
  AAREN_KOGLOG_EXIT_VULN_FRAMES,
  AAREN_KOGLOG_SPEED_MULT,
  AAREN_SHIELD_ADVANCE_SPEED,
  AAREN_SHIELD_DURATION_FRAMES,
  AAREN_SHIELD_MAX_HP,
  AAREN_TRAMPOLINE_VY,
  GROUND_Y,
  MAX_METER,
  STAGE_LEFT,
  STAGE_RIGHT,
  STATE,
} from '../../core/constants';
import type {
  FighterRuntimeState,
  InputState,
  MoveDef,
  NormalDir,
  ProjectileState,
} from '../../core/types';
import type {
  CharacterEffectiveStats,
  EngineHookContext,
  IncomingHitResult,
} from '../types';

export interface AarenExtraState {
  aarenShieldFrames: number;
  aarenShieldHp: number;
  aarenKoglogTimer: number;
  aarenKoglogExitVuln: number;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createAarenExtraState(): AarenExtraState {
  return {
    aarenShieldFrames: 0,
    aarenShieldHp: 0,
    aarenKoglogTimer: 0,
    aarenKoglogExitVuln: 0,
  };
}

export function snapshotAarenExtraState(state: AarenExtraState): AarenExtraState {
  return {
    aarenShieldFrames: state.aarenShieldFrames || 0,
    aarenShieldHp: state.aarenShieldHp || 0,
    aarenKoglogTimer: state.aarenKoglogTimer || 0,
    aarenKoglogExitVuln: state.aarenKoglogExitVuln || 0,
  };
}

export function restoreAarenExtraState(target: AarenExtraState, snap: AarenExtraState): void {
  target.aarenShieldFrames = snap.aarenShieldFrames || 0;
  target.aarenShieldHp = snap.aarenShieldHp || 0;
  target.aarenKoglogTimer = snap.aarenKoglogTimer || 0;
  target.aarenKoglogExitVuln = snap.aarenKoglogExitVuln || 0;
}

export function onAarenRoundReset(fighter: FighterRuntimeState<AarenExtraState>): void {
  fighter.extra.aarenShieldFrames = 0;
  fighter.extra.aarenShieldHp = 0;
  fighter.extra.aarenKoglogTimer = 0;
  fighter.extra.aarenKoglogExitVuln = 0;
}

export function onAarenStepFighter(
  fighter: FighterRuntimeState<AarenExtraState>,
  _opponent: FighterRuntimeState,
  _input: InputState,
  ctx: EngineHookContext
): void {
  const ex = fighter.extra;
  if (ex.aarenShieldFrames > 0) {
    ex.aarenShieldFrames--;
    if (ex.aarenShieldFrames === 0) {
      ex.aarenShieldHp = 0;
    }
  }
  if (ex.aarenKoglogExitVuln > 0) {
    ex.aarenKoglogExitVuln--;
  }
  if (ex.aarenKoglogTimer > 0) {
    ex.aarenKoglogTimer--;
    if (ex.aarenKoglogTimer === 0) {
      ex.aarenKoglogExitVuln = AAREN_KOGLOG_EXIT_VULN_FRAMES;
      if (fighter.state === STATE.ATTACK && fighter.currentMove && fighter.currentMove.koglogMove) {
        fighter.state = STATE.IDLE;
        fighter.stateFrame = 0;
        fighter.currentMove = null;
        fighter.gatlingChain = 0;
      }
      ctx.emit({
        type: 'aaren_koglog_end',
        ownerId: fighter.id,
        x: fighter.x,
        y: fighter.y - 90,
      });
    }
  }
}

export function onAarenStepState(fighter: FighterRuntimeState<AarenExtraState>): boolean {
  if (fighter.extra.aarenKoglogExitVuln > 0) {
    fighter.vx *= 0.72;
    if (
      fighter.state !== STATE.HITSTUN &&
      fighter.state !== STATE.KNOCKDOWN &&
      fighter.state !== STATE.KO &&
      fighter.state !== STATE.SWALLOWED
    ) {
      fighter.state = fighter.grounded ? STATE.IDLE : STATE.JUMP;
      fighter.currentMove = null;
      fighter.gatlingChain = 0;
    }
    return true;
  }
  return false;
}

export function onAarenCanBlock(defender: FighterRuntimeState<AarenExtraState>): boolean {
  return defender.extra.aarenKoglogExitVuln <= 0;
}

export function onAarenSelectMove(
  fighter: FighterRuntimeState<AarenExtraState>,
  slot: string,
  dir: NormalDir
): string | null {
  if (slot.startsWith('gatling_') && fighter.extra.aarenKoglogTimer > 0) {
    const entry = fighter.moveMap[`koglog_${dir}`];
    if (typeof entry === 'string') return entry;
  }
  return null;
}

export function onAarenCanUseMove(
  fighter: FighterRuntimeState<AarenExtraState>,
  move: MoveDef
): boolean {
  if (move.aarenTrampoline && !fighter.grounded) return false;
  return true;
}

export function onAarenMoveFrame(
  fighter: FighterRuntimeState<AarenExtraState>,
  _opponent: FighterRuntimeState,
  move: MoveDef,
  input: InputState,
  ctx: EngineHookContext
): boolean | void {
  const startup = move.startup ?? 0;
  const active = move.active ?? 0;
  const ex = fighter.extra;

  if (move.aarenShield) {
    if (fighter.stateFrame === startup) {
      ex.aarenShieldFrames = move.aarenShield.duration || AAREN_SHIELD_DURATION_FRAMES;
      ex.aarenShieldHp = move.aarenShield.hp || AAREN_SHIELD_MAX_HP;
      ctx.emit({
        type: 'aaren_shield_start',
        ownerId: fighter.id,
        x: fighter.x + fighter.facing * 24,
        y: fighter.y - 84,
      });
    }
    if (ex.aarenShieldFrames > 0) {
      fighter.vx = fighter.facing * (move.aarenShield.advanceSpeed || AAREN_SHIELD_ADVANCE_SPEED);
    } else if (fighter.stateFrame > startup && fighter.stateFrame < startup + active) {
      fighter.state = fighter.grounded ? STATE.IDLE : STATE.JUMP;
      fighter.stateFrame = 0;
      fighter.currentMove = null;
      fighter.gatlingChain = 0;
      return true;
    }
  }

  if (move.aarenTrampoline && fighter.stateFrame === startup) {
    fighter.vy = move.aarenTrampoline.vy || AAREN_TRAMPOLINE_VY;
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0) fighter.vx = moveDir * fighter.jumpForwardSpeed;
    fighter.grounded = false;
    fighter.state = STATE.JUMP;
    fighter.stateFrame = 0;
    fighter.currentMove = null;
    fighter.gatlingChain = 0;
    ctx.emit({
      type: 'aaren_trampoline',
      ownerId: fighter.id,
      x: fighter.x,
      y: GROUND_Y,
    });
    return true;
  }

  if (move.aarenKoglogInstall && fighter.stateFrame === startup) {
    ex.aarenKoglogTimer = move.aarenKoglogInstall.duration || AAREN_KOGLOG_DURATION_FRAMES;
    ctx.emit({
      type: 'aaren_koglog_start',
      ownerId: fighter.id,
      duration: ex.aarenKoglogTimer,
      x: fighter.x,
      y: fighter.y - 90,
    });
  }

  return false;
}

export function onAarenModifySpawnedProjectile(proj: ProjectileState): void {
  if (proj.kind === 'aaren_spit') {
    proj.color = '#2a144a';
    proj.accent = '#a855f7';
  }
}

export function onAarenIncomingHit(
  defender: FighterRuntimeState<AarenExtraState>,
  attacker: FighterRuntimeState,
  move: MoveDef,
  impactX: number,
  impactY: number,
  ctx: EngineHookContext
): IncomingHitResult | void {
  const ex = defender.extra;
  if (ex.aarenShieldFrames > 0 && ex.aarenShieldHp > 0) {
    if (move.unblockable) {
      ex.aarenShieldHp = 0;
      ex.aarenShieldFrames = 0;
      defender.currentMove = null;
      ctx.emit({
        type: 'aaren_shield_shatter',
        ownerId: defender.id,
        attackerId: attacker.id,
        x: impactX,
        y: impactY,
        moveId: move.id,
      });
      return;
    }

    ex.aarenShieldHp--;
    defender.meter = clamp(defender.meter + 5, 0, MAX_METER);
    ctx.addHitstop(Math.min(6, move.hitstop || 5));
    ctx.emit({
      type: 'aaren_shield_block',
      ownerId: defender.id,
      attackerId: attacker.id,
      hpLeft: ex.aarenShieldHp,
      x: impactX,
      y: impactY,
      moveId: move.id,
    });
    if (ex.aarenShieldHp <= 0) {
      ex.aarenShieldFrames = 0;
      defender.currentMove = null;
      defender.state = STATE.IDLE;
      defender.stateFrame = 0;
      ctx.emit({
        type: 'aaren_shield_break',
        ownerId: defender.id,
        x: impactX,
        y: impactY,
      });
    }
    return { intercepted: true };
  }
}

export function onAarenApplyHit(
  attacker: FighterRuntimeState<AarenExtraState>,
  defender: FighterRuntimeState,
  move: MoveDef,
  wasBlocked: boolean,
  _impactX: number,
  _impactY: number,
  _isProjectile: boolean,
  ctx: EngineHookContext
): void {
  if (wasBlocked) return;
  if (move.slowFrames) {
    defender.slowFrames = Math.max(defender.slowFrames || 0, move.slowFrames);
    ctx.emit({
      type: 'aaren_slow',
      ownerId: attacker.id,
      defenderId: defender.id,
      x: defender.x,
      y: defender.y - 90,
      duration: move.slowFrames,
    });
  }
  if (move.swallowFrames) {
    defender.state = STATE.SWALLOWED;
    defender.stateFrame = 0;
    defender.swallowFrames = move.swallowFrames;
    defender.swallowOwnerId = attacker.id;
    defender.x = clamp(attacker.x + attacker.facing * 42, STAGE_LEFT, STAGE_RIGHT);
    defender.y = attacker.y;
    defender.vx = 0;
    defender.vy = 0;
    defender.grounded = true;
    defender.invulnFrames = Math.max(defender.invulnFrames, 2);
    defender.charmStunActive = false;
    defender.charmComboBonus = false;
    defender.tripKnockdownTimer = 0;
    ctx.emit({
      type: 'aaren_swallow',
      ownerId: attacker.id,
      defenderId: defender.id,
      x: defender.x,
      y: defender.y - 80,
      duration: move.swallowFrames,
    });
  }
}

export function onAarenDamaged(
  defender: FighterRuntimeState<AarenExtraState>,
  _attacker: FighterRuntimeState,
  _move: MoveDef,
  wasBlocked: boolean
): void {
  if (!wasBlocked) {
    defender.extra.aarenKoglogExitVuln = 0;
  }
}

export function getAarenEffectiveStats(
  fighter: FighterRuntimeState<AarenExtraState>
): CharacterEffectiveStats {
  const speedMult = fighter.extra.aarenKoglogTimer > 0 ? AAREN_KOGLOG_SPEED_MULT : 1;
  return {
    walkForwardSpeed: fighter.walkForwardSpeed * speedMult,
    walkBackwardSpeed: fighter.walkBackwardSpeed * speedMult,
    jumpForwardSpeed: fighter.jumpForwardSpeed * speedMult,
    jumpBackwardSpeed: fighter.jumpBackwardSpeed * speedMult,
    damageMultiplier: 1,
  };
}

export function getAarenHurtboxExtension(fighter: FighterRuntimeState<AarenExtraState>): number {
  if (
    fighter.state === STATE.ATTACK &&
    fighter.currentMove &&
    fighter.currentMove.bimiExtendHurtbox
  ) {
    return AAREN_BIMI_EXTEND_HURTBOX_BONUS;
  }
  return 0;
}
