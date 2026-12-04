import type * as THREE from 'three';
import type { CharacterPlugin } from '../types';
import { CHARLOTTE_META, CHARLOTTE_MOVES } from './data';
import {
  type CharlotteExtraState,
  createCharlotteExtraState,
  snapshotCharlotteExtraState,
  restoreCharlotteExtraState,
  onCharlotteRoundReset,
  onCharlotteStepFighter,
  onCharlotteCanUseMove,
  onCharlotteMoveStart,
  onCharlotteMoveFrame,
  onCharlotteModifySpawnedProjectile,
  onCharlotteProjectileTick,
  getCharlotteEffectiveStats,
  getCharlotteHitboxWidthBonus,
  onCharlotteIncomingHit,
  getCharlotteOutgoingHitModifier,
  onCharlotteApplyHit,
  getCharlotteExtraHurtboxes,
  onCharlotteExtraHurtboxHit,
  getCharlotteTargetFaceX,
} from './logic';
import { MOVE_CLIP_MAP, createCharlotteClips } from './clips';
import { CharlotteFX3DManager } from './fx3d';

export type { CharlotteExtraState };
export {
  CHARLOTTE_META,
  CHARLOTTE_MOVES,
  MOVE_CLIP_MAP,
  createCharlotteClips,
  CharlotteFX3DManager,
};

export const charlottePlugin: CharacterPlugin<CharlotteExtraState> = {
  id: 'charlotte',
  meta: CHARLOTTE_META,
  moves: CHARLOTTE_MOVES,
  moveClipMap: MOVE_CLIP_MAP,

  createExtraState: createCharlotteExtraState,
  snapshotExtraState: snapshotCharlotteExtraState,
  restoreExtraState: restoreCharlotteExtraState,

  onRoundReset: onCharlotteRoundReset,
  onStepFighter: onCharlotteStepFighter,
  onCanUseMove: onCharlotteCanUseMove,
  onMoveStart: onCharlotteMoveStart,
  onMoveFrame: onCharlotteMoveFrame,
  onModifySpawnedProjectile: onCharlotteModifySpawnedProjectile,
  onProjectileTick: onCharlotteProjectileTick,
  getEffectiveStats: getCharlotteEffectiveStats,
  getHitboxWidthBonus: getCharlotteHitboxWidthBonus,
  onIncomingHit: onCharlotteIncomingHit,
  getOutgoingHitModifier: getCharlotteOutgoingHitModifier,
  onApplyHit: onCharlotteApplyHit,
  getExtraHurtboxes: getCharlotteExtraHurtboxes,
  onExtraHurtboxHit: onCharlotteExtraHurtboxHit,
  getTargetFaceX: getCharlotteTargetFaceX,

  createClips: createCharlotteClips,
  createFXManager(scene: THREE.Scene, assets?: Record<string, unknown>) {
    return new CharlotteFX3DManager(scene, assets);
  },
};
