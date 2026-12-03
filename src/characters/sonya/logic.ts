import {
  GROUND_Y,
  STAGE_LEFT,
  STAGE_RIGHT,
} from '../../core/constants';
import type {
  FighterRuntimeState,
  InputState,
  MoveDef,
} from '../../core/types';
import type { EngineHookContext } from '../types';

export interface SpotlightAnchorState {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

export interface SonyaExtraState {
  spotlightDir: 1 | -1;
  spotlightAnchor: SpotlightAnchorState | null;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createSonyaExtraState(): SonyaExtraState {
  return {
    spotlightDir: -1,
    spotlightAnchor: null,
  };
}

export function snapshotSonyaExtraState(state: SonyaExtraState): SonyaExtraState {
  const sa = state.spotlightAnchor;
  return {
    spotlightDir: state.spotlightDir,
    spotlightAnchor: sa ? { x: sa.x, y: sa.y, life: sa.life, maxLife: sa.maxLife } : null,
  };
}

export function restoreSonyaExtraState(target: SonyaExtraState, snap: SonyaExtraState): void {
  target.spotlightDir = snap.spotlightDir;
  const sa = snap.spotlightAnchor;
  target.spotlightAnchor = sa ? { x: sa.x, y: sa.y, life: sa.life, maxLife: sa.maxLife } : null;
}

export function onSonyaRoundReset(fighter: FighterRuntimeState<SonyaExtraState>): void {
  fighter.extra.spotlightDir = (fighter.facing === 1 ? -1 : 1) as 1 | -1;
  fighter.extra.spotlightAnchor = null;
}

export function onSonyaStepFighter(
  fighter: FighterRuntimeState<SonyaExtraState>
): void {
  if (fighter.extra.spotlightAnchor) {
    fighter.extra.spotlightAnchor.life--;
    if (fighter.extra.spotlightAnchor.life <= 0) {
      fighter.extra.spotlightAnchor = null;
    }
  }
}

export function onSonyaMoveStart(
  fighter: FighterRuntimeState<SonyaExtraState>,
  move: MoveDef,
  input: InputState
): void {
  if (move.spotlightGrapple) {
    fighter.extra.spotlightDir =
      input.left && !input.right
        ? -1
        : input.right && !input.left
          ? 1
          : ((fighter.facing === 1 ? -1 : 1) as 1 | -1);
  }
}

export function onSonyaMoveFrame(
  fighter: FighterRuntimeState<SonyaExtraState>,
  _opponent: FighterRuntimeState,
  move: MoveDef,
  _input: InputState,
  ctx: EngineHookContext
): boolean | void {
  if (move.spotlightGrapple && move.takeoffFrame && fighter.stateFrame === move.takeoffFrame) {
    const sg = move.spotlightGrapple;
    const escDir = fighter.extra.spotlightDir || (fighter.facing === 1 ? -1 : 1);
    fighter.vx = escDir * sg.launchSpeedX;
    fighter.vy = sg.launchSpeedY;
    fighter.grounded = false;
    const anchorX = clamp(fighter.x + escDir * 112, STAGE_LEFT + 40, STAGE_RIGHT - 40);
    const anchorY = Math.max(46, fighter.y + sg.anchorOffsetY);
    fighter.extra.spotlightAnchor = { x: anchorX, y: anchorY, life: 26, maxLife: 26 };
    ctx.emit({
      type: 'spotlight_grapple',
      ownerId: fighter.id,
      x: anchorX,
      y: anchorY,
    });
    return false;
  }

  if (move.spawnsPinkCloud && !fighter.pinkCloudSpawned && fighter.stateFrame === (move.startup ?? 0)) {
    fighter.pinkCloudSpawned = true;
    const pc = move.spawnsPinkCloud;
    ctx.spawnPinkCloud({
      ownerId: fighter.id,
      x: fighter.x,
      y: GROUND_Y,
      radiusX: pc.radiusX,
      height: pc.height,
      duration: pc.duration,
    });
    ctx.emit({
      type: 'pink_cloud_spawn',
      ownerId: fighter.id,
      x: fighter.x,
      y: GROUND_Y - 70,
    });
  }

  return false;
}

export function onSonyaApplyHit(
  attacker: FighterRuntimeState<SonyaExtraState>,
  defender: FighterRuntimeState,
  move: MoveDef,
  wasBlocked: boolean,
  _impactX: number,
  _impactY: number,
  _isProjectile: boolean,
  ctx: EngineHookContext
): void {
  if (wasBlocked) return;

  if (move.pullTarget) {
    const targetX = clamp(
      attacker.x + attacker.facing * (move.pullDistance || 82),
      STAGE_LEFT,
      STAGE_RIGHT
    );
    defender.x = targetX;
    defender.vx = 0;
    defender.wrappedFrames = 24;
    ctx.emit({
      type: 'lasso_pull',
      x: defender.x,
      y: defender.y - 68,
      attackerId: attacker.id,
      defenderId: defender.id,
    });
  }

  if (move.wrapTrip) {
    defender.wrappedFrames = Math.max(defender.wrappedFrames, 18);
  }

  if (move.charmStunFrames) {
    defender.charmStunActive = true;
    defender.charmComboBonus = false;
    defender.bewitchedFrames = Math.max(defender.bewitchedFrames, move.charmStunFrames);
    ctx.emit({
      type: 'love_song_stun',
      x: defender.x,
      y: defender.y - 118,
      attackerId: attacker.id,
      defenderId: defender.id,
      duration: move.charmStunFrames,
    });
  }

  if (move.bewitchFrames || move.confuseFrames) {
    if (!move.requiresNose || defender.hasNose) {
      defender.bewitchedFrames = Math.max(defender.bewitchedFrames, move.bewitchFrames || 0);
      defender.confusedFrames = Math.max(defender.confusedFrames, move.confuseFrames || 0);
      ctx.emit({
        type: 'bewitch',
        x: defender.x,
        y: defender.y - 115,
        defenderId: defender.id,
      });
    } else {
      ctx.emit({
        type: 'immune',
        x: defender.x,
        y: defender.y - 115,
        defenderId: defender.id,
      });
    }
  }

  if (move.blackMistExplosion) {
    ctx.emit({
      type: 'black_mist',
      x: defender.x,
      y: defender.y - 68,
      attackerId: attacker.id,
    });
  }
}
