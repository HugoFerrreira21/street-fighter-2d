import * as THREE from 'three';
import type { MoveClipSpec } from './types';

export const CLIP_DURATION = 1;

// Exact mapping of the 52 Rigify bones in ual_combat.glb / ual_standard.gltf to VRM 1.0 Humanoid bones
export const UAL_TO_VRM_BONES: Record<string, string> = {
  'DEF-hips': 'hips',
  'DEF-spine.001': 'spine',
  'DEF-spine.002': 'chest',
  'DEF-spine.003': 'upperChest',
  'DEF-neck': 'neck',
  'DEF-head': 'head',

  'DEF-shoulder.L': 'leftShoulder',
  'DEF-upper_arm.L': 'leftUpperArm',
  'DEF-forearm.L': 'leftLowerArm',
  'DEF-hand.L': 'leftHand',
  'DEF-shoulder.R': 'rightShoulder',
  'DEF-upper_arm.R': 'rightUpperArm',
  'DEF-forearm.R': 'rightLowerArm',
  'DEF-hand.R': 'rightHand',

  'DEF-thigh.L': 'leftUpperLeg',
  'DEF-shin.L': 'leftLowerLeg',
  'DEF-foot.L': 'leftFoot',
  'DEF-toe.L': 'leftToes',
  'DEF-thigh.R': 'rightUpperLeg',
  'DEF-shin.R': 'rightLowerLeg',
  'DEF-foot.R': 'rightFoot',
  'DEF-toe.R': 'rightToes',

  // Left fingers
  'DEF-thumb.01.L': 'leftThumbMetacarpal',
  'DEF-thumb.02.L': 'leftThumbProximal',
  'DEF-thumb.03.L': 'leftThumbDistal',
  'DEF-f_index.01.L': 'leftIndexProximal',
  'DEF-f_index.02.L': 'leftIndexIntermediate',
  'DEF-f_index.03.L': 'leftIndexDistal',
  'DEF-f_middle.01.L': 'leftMiddleProximal',
  'DEF-f_middle.02.L': 'leftMiddleIntermediate',
  'DEF-f_middle.03.L': 'leftMiddleDistal',
  'DEF-f_ring.01.L': 'leftRingProximal',
  'DEF-f_ring.02.L': 'leftRingIntermediate',
  'DEF-f_ring.03.L': 'leftRingDistal',
  'DEF-f_pinky.01.L': 'leftLittleProximal',
  'DEF-f_pinky.02.L': 'leftLittleIntermediate',
  'DEF-f_pinky.03.L': 'leftLittleDistal',

  // Right fingers
  'DEF-thumb.01.R': 'rightThumbMetacarpal',
  'DEF-thumb.02.R': 'rightThumbProximal',
  'DEF-thumb.03.R': 'rightThumbDistal',
  'DEF-f_index.01.R': 'rightIndexProximal',
  'DEF-f_index.02.R': 'rightIndexIntermediate',
  'DEF-f_index.03.R': 'rightIndexDistal',
  'DEF-f_middle.01.R': 'rightMiddleProximal',
  'DEF-f_middle.02.R': 'rightMiddleIntermediate',
  'DEF-f_middle.03.R': 'rightMiddleDistal',
  'DEF-f_ring.01.R': 'rightRingProximal',
  'DEF-f_ring.02.R': 'rightRingIntermediate',
  'DEF-f_ring.03.R': 'rightRingDistal',
  'DEF-f_pinky.01.R': 'rightLittleProximal',
  'DEF-f_pinky.02.R': 'rightLittleIntermediate',
  'DEF-f_pinky.03.R': 'rightLittleDistal',
};

export const NEEDED_CLIPS: readonly string[] = [
  'Sword_Idle',
  'Idle_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Sprint_Loop',
  'Crouch_Idle_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
  'Roll',
  'Punch_Jab',
  'Punch_Cross',
  'Sword_Attack',
  'Spell_Simple_Shoot',
  'Push_Loop',
  'Hit_Chest',
  'Hit_Head',
  'Death01',
  'Dance_Loop',
];

export const IN_PLACE_CLIPS = new Set<string>([
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Sprint_Loop',
  'Roll',
  'Crouch_Idle_Loop',
]);

export type Vec3Tuple = readonly [number, number, number];
export type BoneRotationMap = Record<string, Vec3Tuple>;

export interface PoseDef {
  b: BoneRotationMap;
  hy: number;
  hz: number;
}

export interface ProceduralKeyframe {
  t: number;
  hipsOffsetY?: number;
  hipsOffsetZ?: number;
  bones?: BoneRotationMap;
}

export interface VrmHumanoidLike {
  getNormalizedBoneNode(boneName: string): THREE.Object3D | null | undefined;
}

export interface VrmLike {
  humanoid?: VrmHumanoidLike | null;
}

export type PoseRecipe = (params: Record<string, number | boolean | string>) => PoseDef[];

export function buildProceduralVRMClip(
  name: string,
  vrm: unknown,
  keyframes: readonly ProceduralKeyframe[]
): THREE.AnimationClip | null {
  const vrmObj = vrm as VrmLike | null | undefined;
  const vrmHipsNode = vrmObj?.humanoid?.getNormalizedBoneNode('hips');
  if (!vrmHipsNode || !keyframes || keyframes.length < 2) return null;

  const boneNames = new Set<string>();
  for (const kf of keyframes) {
    if (kf.bones) {
      for (const bn of Object.keys(kf.bones)) boneNames.add(bn);
    }
  }

  const times = keyframes.map((kf) => kf.t);
  const duration = times[times.length - 1];
  const tracks: THREE.KeyframeTrack[] = [];

  const hipsRest = vrmHipsNode.position;
  const hipsPosVals = new Float32Array(times.length * 3);
  for (let i = 0; i < keyframes.length; i++) {
    const offY = keyframes[i].hipsOffsetY || 0;
    const offZ = keyframes[i].hipsOffsetZ || 0;
    hipsPosVals[i * 3] = hipsRest.x;
    hipsPosVals[i * 3 + 1] = hipsRest.y + offY;
    hipsPosVals[i * 3 + 2] = hipsRest.z + offZ;
  }
  tracks.push(new THREE.VectorKeyframeTrack(`${vrmHipsNode.name}.position`, times, hipsPosVals));

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const q = new THREE.Quaternion();
  const prevQ = new THREE.Quaternion();

  for (const bn of boneNames) {
    const node = vrmObj?.humanoid?.getNormalizedBoneNode(bn);
    if (!node) continue;
    const vals = new Float32Array(times.length * 4);
    for (let i = 0; i < keyframes.length; i++) {
      const rot = (keyframes[i].bones && keyframes[i].bones![bn]) || [0, 0, 0];
      euler.set(rot[0], rot[1], rot[2], 'YXZ');
      q.setFromEuler(euler);
      if (i > 0 && q.dot(prevQ) < 0) {
        q.set(-q.x, -q.y, -q.z, -q.w);
      }
      prevQ.copy(q);
      vals[i * 4] = q.x;
      vals[i * 4 + 1] = q.y;
      vals[i * 4 + 2] = q.z;
      vals[i * 4 + 3] = q.w;
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, vals));
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

export function P(bones: BoneRotationMap, hy = 0, hz = 0): PoseDef {
  return { b: bones, hy, hz };
}

export function m(base: BoneRotationMap, over: BoneRotationMap): BoneRotationMap {
  return Object.assign({}, base, over);
}

export function add(base: BoneRotationMap, delta?: BoneRotationMap | null): BoneRotationMap {
  const out: BoneRotationMap = Object.assign({}, base);
  if (!delta) return out;
  for (const bn of Object.keys(delta)) {
    const a = out[bn] || [0, 0, 0];
    const d = delta[bn] || [0, 0, 0];
    out[bn] = [a[0] + d[0], a[1] + d[1], a[2] + d[2]];
  }
  return out;
}

export function blend(
  a: BoneRotationMap | undefined | null,
  b: BoneRotationMap | undefined | null,
  k: number
): BoneRotationMap {
  const out: BoneRotationMap = {};
  for (const bn of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const va = (a && a[bn]) || [0, 0, 0];
    const vb = (b && b[bn]) || [0, 0, 0];
    out[bn] = [
      va[0] + (vb[0] - va[0]) * k,
      va[1] + (vb[1] - va[1]) * k,
      va[2] + (vb[2] - va[2]) * k,
    ];
  }
  return out;
}

export function scalePose(base: BoneRotationMap, pose: BoneRotationMap, k: number): BoneRotationMap {
  return blend(base, pose, k);
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function attackTimes(impactStart = 0.26, impactEnd = 0.48): number[] {
  const s = clamp01(impactStart);
  const e = Math.max(s + 0.04, clamp01(impactEnd));
  const round = (v: number): number => Math.round(v * 1e4) / 1e4;
  return [
    0,
    round(s * 0.6),
    round(s),
    round(s + (e - s) * 0.45),
    round(e),
    round(Math.min(0.97, e + (1 - e) * 0.42)),
    1,
  ];
}

export function buildAttackClip(
  name: string,
  vrm: unknown,
  cfg: Pick<MoveClipSpec, 'impactStart' | 'impactEnd'>,
  poses: readonly PoseDef[]
): THREE.AnimationClip | null {
  if (!Array.isArray(poses) || poses.length !== 7) return null;
  const times = attackTimes(cfg.impactStart, cfg.impactEnd);
  const keyframes: ProceduralKeyframe[] = poses.map((p, i) => ({
    t: times[i],
    hipsOffsetY: p && p.hy ? p.hy : 0,
    hipsOffsetZ: p && p.hz ? p.hz : 0,
    bones: (p && p.b) || {},
  }));
  return buildProceduralVRMClip(name, vrm, keyframes);
}

export function buildCharacterClips(
  vrm: unknown,
  moveMap: Record<string, MoveClipSpec>,
  recipes: Record<string, PoseRecipe>
): THREE.AnimationClip[] {
  const clips: THREE.AnimationClip[] = [];
  const seen = new Set<string>();
  for (const cfg of Object.values(moveMap || {})) {
    if (!cfg || !cfg.clip || !cfg.recipe || seen.has(cfg.clip)) continue;
    seen.add(cfg.clip);
    const recipe = recipes[cfg.recipe];
    if (typeof recipe !== 'function') continue;
    const clip = buildAttackClip(cfg.clip, vrm, cfg, recipe(cfg.params || {}));
    if (clip) clips.push(clip);
  }
  return clips;
}

export function buildCharacterClipRecord(
  vrm: unknown,
  moveMap: Record<string, MoveClipSpec>,
  recipes: Record<string, PoseRecipe>
): Record<string, THREE.AnimationClip> {
  const record: Record<string, THREE.AnimationClip> = {};
  for (const clip of buildCharacterClips(vrm, moveMap, recipes)) {
    record[clip.name] = clip;
  }
  return record;
}
