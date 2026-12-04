import type * as THREE from 'three';
import type { CharacterPlugin } from '../types';
import { SONYA_META, SONYA_MOVES } from './data';
import {
  type SonyaExtraState,
  createSonyaExtraState,
  snapshotSonyaExtraState,
  restoreSonyaExtraState,
  onSonyaRoundReset,
  onSonyaStepFighter,
  onSonyaMoveStart,
  onSonyaMoveFrame,
  onSonyaApplyHit,
} from './logic';
import { MOVE_CLIP_MAP, createSonyaClips } from './clips';
import { SonyaFX3DManager } from './fx3d';

export type { SonyaExtraState };
export { SONYA_META, SONYA_MOVES, MOVE_CLIP_MAP, createSonyaClips, SonyaFX3DManager };

export const sonyaPlugin: CharacterPlugin<SonyaExtraState> = {
  id: 'sonya',
  meta: SONYA_META,
  moves: SONYA_MOVES,
  moveClipMap: MOVE_CLIP_MAP,

  createExtraState: createSonyaExtraState,
  snapshotExtraState: snapshotSonyaExtraState,
  restoreExtraState: restoreSonyaExtraState,

  onRoundReset: onSonyaRoundReset,
  onStepFighter: onSonyaStepFighter,
  onMoveStart: onSonyaMoveStart,
  onMoveFrame: onSonyaMoveFrame,
  onApplyHit: onSonyaApplyHit,

  createClips: createSonyaClips,
  createFXManager(scene: THREE.Scene, assets?: Record<string, unknown>) {
    return new SonyaFX3DManager(scene, assets);
  },
};
