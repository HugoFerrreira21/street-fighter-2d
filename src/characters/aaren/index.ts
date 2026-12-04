import type * as THREE from 'three';
import type { CharacterPlugin } from '../types';
import { AAREN_META, AAREN_MOVES } from './data';
import {
  type AarenExtraState,
  createAarenExtraState,
  snapshotAarenExtraState,
  restoreAarenExtraState,
  onAarenRoundReset,
  onAarenStepFighter,
  onAarenStepState,
  onAarenCanBlock,
  onAarenSelectMove,
  onAarenCanUseMove,
  onAarenMoveFrame,
  onAarenModifySpawnedProjectile,
  onAarenIncomingHit,
  onAarenApplyHit,
  onAarenDamaged,
  getAarenEffectiveStats,
  getAarenHurtboxExtension,
} from './logic';
import { MOVE_CLIP_MAP, createAarenClips } from './clips';
import { AarenFX3DManager } from './fx3d';

export type { AarenExtraState };
export { AAREN_META, AAREN_MOVES, MOVE_CLIP_MAP, createAarenClips, AarenFX3DManager };

export const aarenPlugin: CharacterPlugin<AarenExtraState> = {
  id: 'aaren',
  meta: AAREN_META,
  moves: AAREN_MOVES,
  moveClipMap: MOVE_CLIP_MAP,

  createExtraState: createAarenExtraState,
  snapshotExtraState: snapshotAarenExtraState,
  restoreExtraState: restoreAarenExtraState,

  onRoundReset: onAarenRoundReset,
  onStepFighter: onAarenStepFighter,
  onStepState: onAarenStepState,
  onCanBlock: onAarenCanBlock,
  onSelectMove: onAarenSelectMove,
  onCanUseMove: onAarenCanUseMove,
  onMoveFrame: onAarenMoveFrame,
  onModifySpawnedProjectile: onAarenModifySpawnedProjectile,
  onIncomingHit: onAarenIncomingHit,
  onApplyHit: onAarenApplyHit,
  onDamaged: onAarenDamaged,
  getEffectiveStats: getAarenEffectiveStats,
  getHurtboxExtension: getAarenHurtboxExtension,

  createClips: createAarenClips,
  createFXManager(scene: THREE.Scene, assets?: Record<string, unknown>) {
    return new AarenFX3DManager(scene, assets);
  },
};
