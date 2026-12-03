import type * as THREE from 'three';
import type { CharacterPlugin } from '../types';
import { YU_META, YU_MOVES } from './data';
import {
  type YuExtraState,
  YU_FOX_GHOST_SHOT_MOVE,
  YU_FOX_DECOY_SHOT_MOVE,
  createYuExtraState,
  snapshotYuExtraState,
  restoreYuExtraState,
  onYuRoundReset,
  filterYuInput,
  onYuStepFighter,
  onYuStepState,
  onYuSelectMove,
  onYuSpecialMissingMove,
  onYuCanUseMove,
  onYuMoveStart,
  onYuSpawnProjectile,
  onYuMoveFrame,
  onYuProjectileTick,
  onYuShouldIgnorePushbox,
} from './logic';
import { MOVE_CLIP_MAP, createYuClips } from './clips';
import { YuFX3DManager } from './fx3d';

export type { YuExtraState };
export {
  YU_META,
  YU_MOVES,
  YU_FOX_GHOST_SHOT_MOVE,
  YU_FOX_DECOY_SHOT_MOVE,
  MOVE_CLIP_MAP,
  createYuClips,
  YuFX3DManager,
};

export const yuPlugin: CharacterPlugin<YuExtraState> = {
  id: 'yu',
  meta: YU_META,
  moves: YU_MOVES,
  moveClipMap: MOVE_CLIP_MAP,

  createExtraState: createYuExtraState,
  snapshotExtraState: snapshotYuExtraState,
  restoreExtraState: restoreYuExtraState,

  onRoundReset: onYuRoundReset,
  filterInput: filterYuInput,
  onStepFighter: onYuStepFighter,
  onStepState: onYuStepState,
  onSelectMove: onYuSelectMove,
  onSpecialMissingMove: onYuSpecialMissingMove,
  onCanUseMove: onYuCanUseMove,
  onMoveStart: onYuMoveStart,
  onSpawnProjectile: onYuSpawnProjectile,
  onMoveFrame: onYuMoveFrame,
  onProjectileTick: onYuProjectileTick,
  shouldIgnorePushbox: onYuShouldIgnorePushbox,

  createClips: createYuClips,
  createFXManager(scene: THREE.Scene, assets?: Record<string, unknown>) {
    return new YuFX3DManager(scene, assets);
  },
};
