/**
 * Rendu 3D temps reel 2.5D multi-personnages (Three.js + @pixiv/three-vrm).
 *
 * - Supporte simultanement Sonya (SonyaV2.vrm + SonyaFX3DManager) et Charlotte
 *   (CharlotteV1.vrm + CharlesV1.vrm + CharlotteFX3DManager) dans n'importe quel matchup
 *   (Sonya vs Charlotte, miroir Charlotte vs Charlotte, miroir Sonya vs Sonya, vs Ryu).
 * - Cache les ArrayBuffers par chemin de modele afin que les miroirs ne re-telechargent jamais.
 * - Retargete automatiquement les animations humaines CC0 (Quaternius Universal Animation
 *   Library : ual_standard.gltf) sur les os normalises VRM 1.0 (zero glissement, appuis realistes).
 * - Gere le changement d'arme dynamique de Charlotte (double-lame combinee <-> demi-lame A <->
 *   demi-lames croisees sur Contre) et l'acteur compagnon Charles (rendu solide/opaque + demi-lame B)
 *   pendant les 10s du Super Art Duo.
 * - Synchro camera 2.5D exacte au pixel pres avec la camera 2D de FightRenderer sur le plan z = 0.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { SonyaFX3DManager } from './sonya_fx3d.js';
import { CharlotteFX3DManager } from './charlotte_fx3d.js';

const PIXELS_PER_METER = 114;
const CAMERA_FOV_DEG = 18;
const SOLE_HEIGHT_METERS = 0.056; // Epaisseur de la semelle (toe -> sol)
const BASE_YAW = Math.PI * 0.43;  // Profil 3/4 dynamique facon Smash Bros / SF6

const MODEL_PATHS = {
  sonya: 'assets/models/SonyaV2.vrm',
  charlotte: 'assets/models/CharlotteV1.vrm',
  charles: 'assets/models/CharlesV1.vrm',
};

const SUPPORTED_VRM_CHARS = new Set(['sonya', 'charlotte']);

// Correspondance exacte des 52 os humains de ual_standard.gltf (Rigify) vers VRM 1.0 Humanoid
const UAL_TO_VRM_BONES = {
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

  // Doigts gauche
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

  // Doigts droit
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

// Table rapide incluant les noms sanitizes par Three.js PropertyBinding
const SANITIZED_TO_RAW = {};
for (const rawName of Object.keys(UAL_TO_VRM_BONES)) {
  SANITIZED_TO_RAW[rawName] = rawName;
  SANITIZED_TO_RAW[THREE.PropertyBinding.sanitizeNodeName(rawName)] = rawName;
}

// Clips Mocap necessaires pour les movesets de Sonya, Charlotte et Charles
const NEEDED_CLIPS = [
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

// Mapping coup -> clip mocap + fenetre d'impact normalisee [impactStart, impactEnd]
const MOVE_MOCAP_MAP = {
  // === SONYA (Aphrodite · Love Song) ===
  sonya_neutral_1: { clip: 'Punch_Jab', impactStart: 0.24, impactEnd: 0.44, crouchDrop: 0 },
  sonya_neutral_2: { clip: 'Punch_Cross', impactStart: 0.26, impactEnd: 0.46, crouchDrop: 0 },
  sonya_neutral_3: { clip: 'Sword_Attack', impactStart: 0.26, impactEnd: 0.48, crouchDrop: 0 },

  sonya_side_1: { clip: 'Punch_Cross', impactStart: 0.24, impactEnd: 0.46, crouchDrop: 0, hideHandMicOnActive: true },
  sonya_side_2: { clip: 'Sword_Attack', impactStart: 0.26, impactEnd: 0.46, crouchDrop: 0, hideHandMicOnActive: true },
  sonya_side_3: { clip: 'Sword_Attack', impactStart: 0.24, impactEnd: 0.50, crouchDrop: 0, hideHandMicOnActive: true },

  sonya_up_1: { clip: 'Punch_Jab', impactStart: 0.22, impactEnd: 0.48, crouchDrop: 0, pitchUp: -0.18 },
  sonya_up_2: { clip: 'Punch_Cross', impactStart: 0.24, impactEnd: 0.48, crouchDrop: 0, pitchUp: -0.24 },
  sonya_up_3: { clip: 'Sword_Attack', impactStart: 0.26, impactEnd: 0.52, crouchDrop: 0, pitchUp: -0.28 },

  sonya_down_1: { clip: 'Punch_Jab', impactStart: 0.24, impactEnd: 0.46, crouchDrop: 0.34 },
  sonya_down_2: { clip: 'Punch_Cross', impactStart: 0.26, impactEnd: 0.46, crouchDrop: 0.38 },
  sonya_down_3: { clip: 'Sword_Attack', impactStart: 0.26, impactEnd: 0.50, crouchDrop: 0.44 },

  sonya_jump_light: { clip: 'Punch_Jab', impactStart: 0.22, impactEnd: 0.46, crouchDrop: 0 },
  sonya_jump_heavy: { clip: 'Sword_Attack', impactStart: 0.28, impactEnd: 0.50, crouchDrop: 0 },

  sonya_special_lasso: { clip: 'Sword_Attack', impactStart: 0.26, impactEnd: 0.48, crouchDrop: 0 },
  sonya_special_vocal_wave: { clip: 'Spell_Simple_Shoot', impactStart: 0.22, impactEnd: 0.72, crouchDrop: 0, singing: true },
  sonya_special_pink_cloud: { clip: 'Spell_Simple_Shoot', impactStart: 0.32, impactEnd: 0.65, crouchDrop: 0.16, singing: true },
  sonya_special_spotlight: { clip: 'Jump_Start', impactStart: 0.18, impactEnd: 0.68, crouchDrop: 0, pitchUp: -0.18 },

  sonya_super_love_song: { clip: 'Spell_Simple_Shoot', impactStart: 0.28, impactEnd: 0.68, crouchDrop: 0, singing: true },

  // === CHARLOTTE (Apollon · Twin-Blade Dancer) — 20 coups complets ===
  // 1. Normal Neutre : Slashs rapides (1 -> 2 -> 3)
  charlotte_neutral_1: { clip: 'Punch_Jab', impactStart: 0.22, impactEnd: 0.44, crouchDrop: 0 },
  charlotte_neutral_2: { clip: 'Punch_Cross', impactStart: 0.24, impactEnd: 0.46, crouchDrop: 0 },
  charlotte_neutral_3: { clip: 'Sword_Attack', impactStart: 0.24, impactEnd: 0.50, crouchDrop: 0 },

  // 2. Normal Cote : Grands slashs double-lame longue portee (1 -> 2 -> 3)
  charlotte_side_1: { clip: 'Sword_Attack', impactStart: 0.24, impactEnd: 0.48, crouchDrop: 0 },
  charlotte_side_2: { clip: 'Punch_Cross', impactStart: 0.24, impactEnd: 0.48, crouchDrop: 0, yawTwist: 0.36 },
  charlotte_side_3: { clip: 'Sword_Attack', impactStart: 0.22, impactEnd: 0.52, crouchDrop: 0, yawTwist: 0.48 },

  // 3. Normal Haut : Pirouette ascendante 360 deg anti-air (1 -> 2 -> 3)
  charlotte_up_1: { clip: 'Sword_Attack', impactStart: 0.20, impactEnd: 0.50, crouchDrop: 0, pitchUp: -0.18, yawSpin: Math.PI * 2 },
  charlotte_up_2: { clip: 'Punch_Cross', impactStart: 0.22, impactEnd: 0.52, crouchDrop: 0, pitchUp: -0.24, yawSpin: Math.PI * 2 },
  charlotte_up_3: { clip: 'Sword_Attack', impactStart: 0.22, impactEnd: 0.56, crouchDrop: 0, pitchUp: -0.30, yawSpin: Math.PI * 2 },

  // 4. Normal Bas : Glissade choregraphiee low sweep (1 -> 2 -> 3)
  charlotte_down_1: { clip: 'Punch_Jab', impactStart: 0.22, impactEnd: 0.46, crouchDrop: 0.34, pitchForward: 0.16 },
  charlotte_down_2: { clip: 'Punch_Cross', impactStart: 0.24, impactEnd: 0.48, crouchDrop: 0.38, pitchForward: 0.20 },
  charlotte_down_3: { clip: 'Sword_Attack', impactStart: 0.24, impactEnd: 0.52, crouchDrop: 0.44, pitchForward: 0.26 },

  // Aeriens
  charlotte_jump_light: { clip: 'Punch_Jab', impactStart: 0.22, impactEnd: 0.48, crouchDrop: 0 },
  charlotte_jump_heavy: { clip: 'Sword_Attack', impactStart: 0.24, impactEnd: 0.52, crouchDrop: 0, yawSpin: Math.PI * 2 },

  // 4 Speciaux + Riposte Contre
  charlotte_special_pierce: { clip: 'Sword_Attack', impactStart: 0.28, impactEnd: 0.54, crouchDrop: 0.08, pitchForward: 0.24 },
  charlotte_special_boomerang: { clip: 'Charlotte_Throw_Side', impactStart: 0.36, impactEnd: 0.54, crouchDrop: 0 },
  charlotte_special_counter: { clip: 'Push_Loop', impactStart: 0.15, impactEnd: 0.80, crouchDrop: 0.06, counterPose: true },
  charlotte_counter_riposte: { clip: 'Sword_Attack', impactStart: 0.18, impactEnd: 0.58, crouchDrop: 0, yawSpin: Math.PI * 2 },
  charlotte_special_sky_blade: { clip: 'Charlotte_Throw_Sky', impactStart: 0.36, impactEnd: 0.56, crouchDrop: 0 },

  // Super Art : Sync Duo 10s (Charles)
  charlotte_super_duo: { clip: 'Dance_Loop', impactStart: 0.18, impactEnd: 0.78, crouchDrop: 0, duoPose: true },
};

const IN_PLACE_CLIPS = new Set(['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Roll', 'Crouch_Idle_Loop']);

/**
 * Retargete un AnimationClip de ual_standard.gltf vers les os normalises d'un VRM 1.0.
 */
function retargetUALClipToVRM(clip, srcScene, vrm) {
  srcScene.updateMatrixWorld(true);

  const srcHipsNode = srcScene.getObjectByName('DEF-hips');
  const vrmHipsNode = vrm.humanoid.getNormalizedBoneNode('hips');
  if (!srcHipsNode || !vrmHipsNode) return null;

  const srcHipsWorldPos = new THREE.Vector3();
  srcHipsNode.getWorldPosition(srcHipsWorldPos);
  const vrmHipsRestPos = vrmHipsNode.position.clone();
  const hipsScale = vrmHipsRestPos.y / Math.max(0.2, srcHipsWorldPos.y);

  const restQuatInv = new THREE.Quaternion();
  const parentRestWorld = new THREE.Quaternion();
  const tmpQuat = new THREE.Quaternion();
  const tmpVec = new THREE.Vector3();
  const tracks = [];

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx < 0) continue;
    const rawTrackNode = track.name.slice(0, dotIdx);
    const property = track.name.slice(dotIdx + 1);

    const mappedSrcName = SANITIZED_TO_RAW[rawTrackNode];
    if (!mappedSrcName) continue;
    const vrmBoneName = UAL_TO_VRM_BONES[mappedSrcName];
    if (!vrmBoneName) continue;

    const vrmNode = vrm.humanoid.getNormalizedBoneNode(vrmBoneName);
    const srcNode = srcScene.getObjectByName(mappedSrcName) || srcScene.getObjectByName(rawTrackNode);
    if (!vrmNode || !srcNode || !srcNode.parent) continue;

    srcNode.getWorldQuaternion(restQuatInv).invert();
    srcNode.parent.getWorldQuaternion(parentRestWorld);

    if (track instanceof THREE.QuaternionKeyframeTrack && property === 'quaternion') {
      const vals = new Float32Array(track.values.length);
      for (let i = 0; i < track.values.length; i += 4) {
        tmpQuat.set(track.values[i], track.values[i + 1], track.values[i + 2], track.values[i + 3]);
        tmpQuat.premultiply(parentRestWorld).multiply(restQuatInv);
        vals[i] = tmpQuat.x;
        vals[i + 1] = tmpQuat.y;
        vals[i + 2] = tmpQuat.z;
        vals[i + 3] = tmpQuat.w;
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${vrmNode.name}.quaternion`, track.times, vals));
    } else if (
      track instanceof THREE.VectorKeyframeTrack &&
      property === 'position' &&
      vrmBoneName === 'hips'
    ) {
      const vals = new Float32Array(track.values.length);
      const isInPlace = IN_PLACE_CLIPS.has(clip.name);
      const horizFactor = isInPlace ? 0.0 : clip.name === 'Death01' ? 0.45 : 0.22;

      for (let i = 0; i < track.values.length; i += 3) {
        tmpVec.set(track.values[i], track.values[i + 1], track.values[i + 2]);
        tmpVec.applyQuaternion(parentRestWorld);
        const dx = (tmpVec.x - srcHipsWorldPos.x) * hipsScale * horizFactor;
        const dy = (tmpVec.y - srcHipsWorldPos.y) * hipsScale;
        const dz = (tmpVec.z - srcHipsWorldPos.z) * hipsScale * horizFactor;

        vals[i] = vrmHipsRestPos.x + dx;
        vals[i + 1] = vrmHipsRestPos.y + dy;
        vals[i + 2] = vrmHipsRestPos.z + dz;
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${vrmNode.name}.position`, track.times, vals));
    }
  }

  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/**
 * Construit un AnimationClip VRM 1.0 procedural fluide (SLERP continu, ordre Euler 'YXZ')
 * pour les animations de lancer de lame sur mesure de Charlotte & Charles (zero coup de poing !).
 */
function buildProceduralVRMClip(name, vrm, keyframes) {
  const vrmHipsNode = vrm.humanoid.getNormalizedBoneNode('hips');
  if (!vrmHipsNode || !keyframes || keyframes.length < 2) return null;

  const boneNames = new Set();
  for (const kf of keyframes) {
    if (kf.bones) {
      for (const bn of Object.keys(kf.bones)) boneNames.add(bn);
    }
  }

  const times = keyframes.map((kf) => kf.t);
  const duration = times[times.length - 1];
  const tracks = [];

  // Piste verticale de bassin (flexion / elan de lancer)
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
    const node = vrm.humanoid.getNormalizedBoneNode(bn);
    if (!node) continue;
    const vals = new Float32Array(times.length * 4);
    for (let i = 0; i < keyframes.length; i++) {
      const rot = (keyframes[i].bones && keyframes[i].bones[bn]) || [0, 0, 0];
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

function createCharlotteThrowClips(vrm) {
  // 1. Special Cote (Boomerang) : vrai lancer sidearm / disque (armement ample arriere -> fouette horizontal -> accompagnement)
  const throwSide = buildProceduralVRMClip('Charlotte_Throw_Side', vrm, [
    {
      t: 0.0,
      hipsOffsetY: -0.02,
      bones: {
        hips: [0.04, -0.10, 0],
        spine: [0.05, -0.08, 0],
        chest: [0.04, -0.10, 0],
        neck: [0, 0.10, 0],
        head: [0, 0.12, 0],
        rightUpperArm: [0.1, -0.25, 0.55],
        rightLowerArm: [0, 0.55, 0],
        rightHand: [0, 0.15, 0],
        leftUpperArm: [0, -0.35, -0.72],
        leftLowerArm: [0, -0.55, 0],
        leftHand: [0, 0, 0],
        leftUpperLeg: [-0.22, 0, 0.08],
        leftLowerLeg: [0.24, 0, 0],
        rightUpperLeg: [0.10, 0, -0.08],
        rightLowerLeg: [0.20, 0, 0],
      },
    },
    {
      // Armement complet : buste vrille loin en arriere, bras droit tendu horizontalement derriere l'epaule !
      t: 0.30,
      hipsOffsetY: -0.07,
      hipsOffsetZ: -0.04,
      bones: {
        hips: [0.08, -0.40, 0.04],
        spine: [0.10, -0.36, 0.04],
        chest: [0.08, -0.38, 0.05],
        neck: [0, 0.38, 0],
        head: [-0.04, 0.46, 0],
        rightUpperArm: [0.18, -1.08, 0.22],
        rightLowerArm: [0, 0.38, 0],
        rightHand: [0, 0.42, -0.08],
        leftUpperArm: [0.08, -0.92, -0.36],
        leftLowerArm: [0, -0.48, 0],
        leftHand: [0, -0.12, 0],
        leftUpperLeg: [-0.34, 0, 0.14],
        leftLowerLeg: [0.40, 0, 0],
        rightUpperLeg: [0.16, 0, -0.14],
        rightLowerLeg: [0.42, 0, 0],
      },
    },
    {
      // Relachement fouette sidearm : rotation explosive des hanches + bras fouettant a plat + coup de poignet !
      t: 0.44,
      hipsOffsetY: -0.03,
      hipsOffsetZ: 0.05,
      bones: {
        hips: [0.10, 0.42, -0.04],
        spine: [0.12, 0.34, -0.05],
        chest: [0.10, 0.38, -0.06],
        neck: [0, -0.32, 0],
        head: [-0.04, -0.38, 0],
        rightUpperArm: [-0.18, 1.34, 0.16],
        rightLowerArm: [0, 0.08, 0],
        rightHand: [0, -0.52, -0.06],
        leftUpperArm: [0.05, 0.62, -0.68],
        leftLowerArm: [0, -0.64, 0],
        leftHand: [0, 0.15, 0],
        leftUpperLeg: [-0.46, 0, 0.10],
        leftLowerLeg: [0.36, 0, 0],
        rightUpperLeg: [0.34, 0, -0.10],
        rightLowerLeg: [0.24, 0, 0],
      },
    },
    {
      // Accompagnement ample de danseuse : bras droit qui traverse devant le buste apres le lancer
      t: 0.68,
      hipsOffsetY: -0.04,
      hipsOffsetZ: 0.04,
      bones: {
        hips: [0.08, 0.48, -0.03],
        spine: [0.08, 0.38, -0.03],
        chest: [0.06, 0.44, -0.04],
        neck: [0, -0.36, 0],
        head: [-0.02, -0.44, 0],
        rightUpperArm: [-0.22, 1.78, 0.34],
        rightLowerArm: [0, 0.24, 0],
        rightHand: [0, -0.34, 0],
        leftUpperArm: [0.05, 0.72, -0.78],
        leftLowerArm: [0, -0.58, 0],
        leftHand: [0, 0.10, 0],
        leftUpperLeg: [-0.40, 0, 0.10],
        leftLowerLeg: [0.34, 0, 0],
        rightUpperLeg: [0.28, 0, -0.10],
        rightLowerLeg: [0.26, 0, 0],
      },
    },
    {
      t: 1.0,
      hipsOffsetY: 0,
      bones: {
        hips: [0.03, 0, 0],
        spine: [0.04, 0, 0],
        chest: [0.03, 0, 0],
        neck: [0, 0, 0],
        head: [0, 0, 0],
        rightUpperArm: [0, 0.20, 0.78],
        rightLowerArm: [0, 0.42, 0],
        rightHand: [0, 0, 0],
        leftUpperArm: [0, -0.25, -0.82],
        leftLowerArm: [0, -0.45, 0],
        leftHand: [0, 0, 0],
        leftUpperLeg: [-0.14, 0, 0.06],
        leftLowerLeg: [0.16, 0, 0],
        rightUpperLeg: [0.08, 0, -0.06],
        rightLowerLeg: [0.14, 0, 0],
      },
    },
  ]);

  // 2. Special Haut (Lame Celeste) : vrai lancer vers le ciel (flexion basse bras derriere la hanche -> elan vertical bras tendu haut !)
  const throwSky = buildProceduralVRMClip('Charlotte_Throw_Sky', vrm, [
    {
      t: 0.0,
      hipsOffsetY: -0.04,
      bones: {
        hips: [0.08, -0.08, 0],
        spine: [0.10, -0.08, 0],
        chest: [0.08, -0.08, 0],
        neck: [-0.06, 0.06, 0],
        head: [-0.08, 0.08, 0],
        rightUpperArm: [0.10, -0.20, 0.85],
        rightLowerArm: [0, 0.48, 0],
        rightHand: [0, 0, 0.12],
        leftUpperArm: [0, -0.25, -0.75],
        leftLowerArm: [0, -0.50, 0],
        leftHand: [0, 0, 0],
        leftUpperLeg: [-0.28, 0, 0.08],
        leftLowerLeg: [0.36, 0, 0],
        rightUpperLeg: [-0.10, 0, -0.08],
        rightLowerLeg: [0.32, 0, 0],
      },
    },
    {
      // Flexion d'appel basse : bras droit descendu loin derriere la hanche pret a catapulter la lame vers le haut !
      t: 0.28,
      hipsOffsetY: -0.14,
      hipsOffsetZ: -0.03,
      bones: {
        hips: [0.16, -0.26, 0.05],
        spine: [0.20, -0.24, 0.05],
        chest: [0.16, -0.24, 0.04],
        neck: [-0.14, 0.18, 0],
        head: [-0.20, 0.24, 0],
        rightUpperArm: [0.22, -0.62, 1.04],
        rightLowerArm: [0, 0.52, 0],
        rightHand: [0, 0.20, 0.34],
        leftUpperArm: [0.06, -0.45, -0.54],
        leftLowerArm: [0, -0.52, 0],
        leftHand: [0, -0.10, 0],
        leftUpperLeg: [-0.52, 0, 0.12],
        leftLowerLeg: [0.76, 0, 0],
        rightUpperLeg: [-0.26, 0, -0.12],
        rightLowerLeg: [0.64, 0, 0],
      },
    },
    {
      // Projection celeste : corps deplie vers le ciel, bras droit fouettant tout droit en l'air au-dessus de la tete !
      t: 0.46,
      hipsOffsetY: 0.05,
      hipsOffsetZ: 0.02,
      bones: {
        hips: [-0.08, 0.22, -0.04],
        spine: [-0.14, 0.20, -0.04],
        chest: [-0.16, 0.22, -0.05],
        neck: [-0.20, -0.14, 0],
        head: [-0.28, -0.18, 0],
        rightUpperArm: [-0.10, 0.44, -1.24],
        rightLowerArm: [0, 0.10, 0],
        rightHand: [0, -0.16, -0.46],
        leftUpperArm: [0.05, 0.42, -0.84],
        leftLowerArm: [0, -0.44, 0],
        leftHand: [0, 0.10, 0],
        leftUpperLeg: [-0.12, 0, 0.08],
        leftLowerLeg: [0.10, 0, 0],
        rightUpperLeg: [0.20, 0, -0.08],
        rightLowerLeg: [0.14, 0, 0],
      },
    },
    {
      // Accompagnement gracieusement leve vers le ciel en observant la lame monter
      t: 0.72,
      hipsOffsetY: 0.02,
      bones: {
        hips: [-0.05, 0.24, -0.03],
        spine: [-0.10, 0.22, -0.03],
        chest: [-0.12, 0.24, -0.04],
        neck: [-0.18, -0.14, 0],
        head: [-0.24, -0.18, 0],
        rightUpperArm: [-0.12, 0.62, -0.98],
        rightLowerArm: [0, 0.24, 0],
        rightHand: [0, -0.12, -0.26],
        leftUpperArm: [0.04, 0.36, -0.86],
        leftLowerArm: [0, -0.42, 0],
        leftHand: [0, 0.06, 0],
        leftUpperLeg: [-0.16, 0, 0.08],
        leftLowerLeg: [0.16, 0, 0],
        rightUpperLeg: [0.14, 0, -0.08],
        rightLowerLeg: [0.16, 0, 0],
      },
    },
    {
      t: 1.0,
      hipsOffsetY: 0,
      bones: {
        hips: [0.03, 0, 0],
        spine: [0.04, 0, 0],
        chest: [0.03, 0, 0],
        neck: [0, 0, 0],
        head: [0, 0, 0],
        rightUpperArm: [0, 0.20, 0.78],
        rightLowerArm: [0, 0.42, 0],
        rightHand: [0, 0, 0],
        leftUpperArm: [0, -0.25, -0.82],
        leftLowerArm: [0, -0.45, 0],
        leftHand: [0, 0, 0],
        leftUpperLeg: [-0.14, 0, 0.06],
        leftLowerLeg: [0.16, 0, 0],
        rightUpperLeg: [0.08, 0, -0.06],
        rightLowerLeg: [0.14, 0, 0],
      },
    },
  ]);

  return [throwSide, throwSky].filter(Boolean);
}

/**
 * Fallback procedural du micro de Sonya si SonyaFX3DManager n'est pas disponible.
 */
function createFallbackMicrophoneProp() {
  const group = new THREE.Group();
  group.name = 'SonyaMic3DFallback';

  const matBlue = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const matGold = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const matSilver = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  const matInk = new THREE.MeshBasicMaterial({ color: 0x161026 });

  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.014, 0.16, 12), matBlue);
  handle.rotation.x = Math.PI / 2;
  group.add(handle);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.024, 12), matGold);
  collar.rotation.x = Math.PI / 2;
  collar.position.z = 0.082;
  group.add(collar);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), matSilver);
  head.position.z = 0.125;
  group.add(head);

  const cordBase = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.05, 8), matInk);
  cordBase.rotation.x = Math.PI / 2;
  cordBase.position.z = -0.095;
  group.add(cordBase);

  group.position.set(-0.062, -0.026, 0.012);
  group.rotation.set(0.06, -0.1, 0.0);
  return group;
}

/**
 * Fallback stylise UAL Mannequin (uniquement si CharlesV1.vrm echoue au chargement).
 * Produit un acteur compatible avec l'interface updateAsCompanion() de VRMFighterActor.
 */
class StylizedMannequinCompanionActor {
  constructor(charlotteFx3d) {
    this.charId = 'charles';
    this.vrm = null;
    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.lookTarget = new THREE.Object3D();

    const matSuit = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.38,
      metalness: 0.25,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.22,
    });
    const matTrim = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      roughness: 0.25,
      metalness: 0.4,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
    });
    const matHead = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
      metalness: 0.1,
    });

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.42, 6, 12), matSuit);
    torso.position.y = 1.05;
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 8, 18), matTrim);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.y = 1.32;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), matHead);
    head.position.y = 1.54;
    const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.62, 4, 8), matSuit);
    legL.position.set(-0.10, 0.38, 0);
    const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.62, 4, 8), matSuit);
    legR.position.set(0.10, 0.38, 0);

    this.armPivot = new THREE.Group();
    this.armPivot.position.set(-0.22, 1.24, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.42, 4, 8), matSuit);
    arm.position.y = -0.22;
    this.armPivot.add(arm);

    if (charlotteFx3d) {
      const blade = charlotteFx3d.createHalfBladeProp('B', 'right');
      blade.position.set(0, -0.42, 0.04);
      this.armPivot.add(blade);
    }

    this.pivot.add(torso, collar, head, legL, legR, this.armPivot);
    this.currentYaw = BASE_YAW;
    this.root.visible = false;
  }

  updateAsCompanion(f, opp, engine, dt, C) {
    const worldX = (f.doubleX - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
    const worldY = (C.GROUND_Y - (f.doubleY !== undefined ? f.doubleY : f.y)) / PIXELS_PER_METER;
    const worldZ = f.doubleAttacking ? -0.06 : -0.34;
    this.root.position.set(worldX, worldY, worldZ);

    const cFacing = f.doubleFacing !== undefined ? f.doubleFacing : f.facing;
    const targetYaw = cFacing >= 0 ? BASE_YAW : -BASE_YAW;
    this.currentYaw += (targetYaw - this.currentYaw) * (1 - Math.exp(-22 * dt));
    this.pivot.rotation.set(0, this.currentYaw, 0);

    const t = engine.frame * 0.12;
    this.armPivot.rotation.x = f.doubleAttacking ? -1.45 + Math.sin(t * 2.5) * 0.5 : -0.45 + Math.sin(t) * 0.25;
  }
}

/**
 * Acteur VRM 1.0 generique pour Sonya, Charlotte et le compagnon Charles.
 */
class VRMFighterActor {
  constructor(charId, vrm, ualGltf, options = {}) {
    this.charId = charId;
    this.vrm = vrm;
    this.isCompanion = Boolean(options.isCompanion);
    this._sonyaFx3d = options.sonyaFx3d || null;
    this._charlotteFx3d = options.charlotteFx3d || null;

    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.pivot.add(vrm.scene);

    // Sauvegarde des couleurs originales pour basculer proprement la teinte miroir P2
    this._baseColors = [];
    this._mirrorTinted = false;
    vrm.scene.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.color) {
          this._baseColors.push({ mat: m, color: m.color.clone() });
        }
        // Pour Charles : garantir un rendu 100% SOLIDE / OPAQUE (zero transparence delavee)
        if (this.isCompanion && m.opacity !== undefined) {
          m.opacity = 1.0;
        }
      }
    });

    if (options.isMirrorP2) {
      this.setMirrorTint(true);
    }

    // Attachement des armes 3D dans les mains (rightHand / leftHand)
    this.micGroup = null;
    this.bladeCombined = null;
    this.bladeHalfA = null;
    this.bladeHalfLeft = null;
    this.charlesBlade = null;
    this._attachProps();

    // Cible LookAt dynamique
    this.lookTarget = new THREE.Object3D();
    if (vrm.lookAt) {
      vrm.lookAt.target = this.lookTarget;
    }

    // Retargeting de toutes les animations Mocap CC0 sur ce VRM
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.actions = {};
    for (const clipName of NEEDED_CLIPS) {
      const srcClip = ualGltf.animations.find((a) => a.name === clipName);
      if (!srcClip) continue;
      const retargeted = retargetUALClipToVRM(srcClip, ualGltf.scene, vrm);
      if (!retargeted) continue;
      const action = this.mixer.clipAction(retargeted);
      if (
        clipName === 'Death01' ||
        clipName === 'Jump_Start' ||
        clipName === 'Jump_Land' ||
        clipName === 'Roll' ||
        clipName === 'Hit_Chest' ||
        clipName === 'Hit_Head' ||
        clipName.startsWith('Punch_') ||
        clipName === 'Sword_Attack' ||
        clipName === 'Spell_Simple_Shoot'
      ) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions[clipName] = action;
    }

    // Animations procedurales VRM 1.0 sur mesure pour les lancers de lame (Boomerang & Lame Celeste)
    for (const customClip of createCharlotteThrowClips(vrm)) {
      const action = this.mixer.clipAction(customClip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      this.actions[customClip.name] = action;
    }

    this.currentActionName = null;
    this.currentAction = null;
    this.currentYaw = BASE_YAW;
    this.landBlendTimer = 0;
    this.wasGrounded = true;
    this.blinkTimer = 2.0 + Math.random() * 2.5;
    this.blinkProgress = 0;
    this.groundOffsetY = 0;
    this._tmpToeL = new THREE.Vector3();
    this._tmpToeR = new THREE.Vector3();

    this._playAction('Sword_Idle', 0.0, true);
  }

  _attachProps() {
    const rightHand = this.vrm.humanoid.getRawBoneNode('rightHand');
    const leftHand = this.vrm.humanoid.getRawBoneNode('leftHand');

    if (this.charId === 'sonya') {
      if (rightHand) {
        this.micGroup = this._sonyaFx3d ? this._sonyaFx3d.createHandMicProp() : createFallbackMicrophoneProp();
        rightHand.add(this.micGroup);
      }
    } else if (this.charId === 'charlotte') {
      if (rightHand && this._charlotteFx3d) {
        this.bladeCombined = this._charlotteFx3d.createCombinedBladeProp();
        this.bladeHalfA = this._charlotteFx3d.createHalfBladeProp('A', 'right');
        this.bladeHalfA.visible = false;
        rightHand.add(this.bladeCombined);
        rightHand.add(this.bladeHalfA);
      }
      if (leftHand && this._charlotteFx3d) {
        this.bladeHalfLeft = this._charlotteFx3d.createHalfBladeProp('B', 'left');
        this.bladeHalfLeft.visible = false;
        leftHand.add(this.bladeHalfLeft);
      }
    } else if (this.charId === 'charles') {
      if (rightHand && this._charlotteFx3d) {
        this.charlesBlade = this._charlotteFx3d.createHalfBladeProp('B', 'right');
        rightHand.add(this.charlesBlade);
      }
    }
  }

  /**
   * Re-attache les props Blender de Charlotte/Charles si charlotte_fx.glb vient juste d'etre charge.
   */
  refreshCharlotteProps(charlotteFx3d) {
    this._charlotteFx3d = charlotteFx3d;
    if (!charlotteFx3d) return;
    const rightHand = this.vrm.humanoid.getRawBoneNode('rightHand');
    const leftHand = this.vrm.humanoid.getRawBoneNode('leftHand');

    if (this.charId === 'charlotte') {
      if (rightHand) {
        if (this.bladeCombined) rightHand.remove(this.bladeCombined);
        if (this.bladeHalfA) rightHand.remove(this.bladeHalfA);
        this.bladeCombined = charlotteFx3d.createCombinedBladeProp();
        this.bladeHalfA = charlotteFx3d.createHalfBladeProp('A', 'right');
        this.bladeHalfA.visible = false;
        rightHand.add(this.bladeCombined);
        rightHand.add(this.bladeHalfA);
      }
      if (leftHand) {
        if (this.bladeHalfLeft) leftHand.remove(this.bladeHalfLeft);
        this.bladeHalfLeft = charlotteFx3d.createHalfBladeProp('B', 'left');
        this.bladeHalfLeft.visible = false;
        leftHand.add(this.bladeHalfLeft);
      }
    } else if (this.charId === 'charles' && rightHand) {
      if (this.charlesBlade) rightHand.remove(this.charlesBlade);
      this.charlesBlade = charlotteFx3d.createHalfBladeProp('B', 'right');
      rightHand.add(this.charlesBlade);
    }
  }

  setMirrorTint(enabled) {
    const want = Boolean(enabled);
    if (this._mirrorTinted === want) return;
    this._mirrorTinted = want;
    const hueShift = this.charId === 'charlotte' ? -0.07 : 0.09;
    for (const entry of this._baseColors) {
      entry.mat.color.copy(entry.color);
      if (want) {
        entry.mat.color.offsetHSL(hueShift, 0.05, 0.0);
      }
    }
  }

  _playAction(name, fadeSec = 0.1, reset = false) {
    const next = this.actions[name] || this.actions.Sword_Idle || this.actions.Idle_Loop;
    if (!next) return null;
    if (this.currentAction === next && !reset) {
      return next;
    }
    if (reset) {
      next.reset();
    }
    next.enabled = true;
    next.setEffectiveWeight(1.0);
    next.play();
    if (this.currentAction && this.currentAction !== next) {
      if (fadeSec > 0) {
        this.currentAction.crossFadeTo(next, fadeSec, false);
      } else {
        this.currentAction.stop();
      }
    }
    this.currentAction = next;
    this.currentActionName = name;
    return next;
  }

  _applyGroundClamp(shouldClamp, dt) {
    if (shouldClamp) {
      this.root.updateMatrixWorld(true);
      const toeL = this.vrm.humanoid.getRawBoneNode('leftToes');
      const toeR = this.vrm.humanoid.getRawBoneNode('rightToes');
      if (toeL && toeR) {
        toeL.getWorldPosition(this._tmpToeL);
        toeR.getWorldPosition(this._tmpToeR);
        const lowestSoleY = Math.min(this._tmpToeL.y, this._tmpToeR.y) - SOLE_HEIGHT_METERS;
        const targetCorrection = -lowestSoleY;
        const clampedCorrection = Math.max(-0.22, Math.min(0.28, targetCorrection));
        this.groundOffsetY += (clampedCorrection - this.groundOffsetY) * (1 - Math.exp(-24 * dt));
        this.vrm.scene.position.y += this.groundOffsetY;
      }
    } else {
      this.groundOffsetY *= Math.exp(-16 * dt);
      this.vrm.scene.position.y += this.groundOffsetY;
    }
  }

  _updateCharlotteWeaponHands(f, engine, C) {
    if (this.charId !== 'charlotte') return;

    const STATE = C.STATE;
    const bladeInFlight =
      typeof engine.hasActiveBladeProjectile === 'function'
        ? engine.hasActiveBladeProjectile(f.id)
        : (engine.projectiles || []).some(
            (p) => p && p.ownerId === f.id && (p.kind === 'blade_boomerang' || p.kind === 'blade_homing')
          );
    const duoActive = (f.doubleTimer || 0) > 0;
    const moveId = f.state === STATE.ATTACK && f.currentMove ? f.currentMove.id : '';
    const isCounterStance = moveId === 'charlotte_special_counter';
    const isCounterRiposte = moveId === 'charlotte_counter_riposte';
    const isThrowMove =
      moveId === 'charlotte_special_boomerang' || moveId === 'charlotte_special_sky_blade';

    if (isThrowMove && f.currentMove) {
      // Lancer de lame : pendant l'armement, la main droite tient la demi-lame qu'elle va lancer ;
      // au relachement (sf >= startup), la main droite s'ouvre VIDE tandis que la main gauche garde l'autre moitie !
      const released = f.stateFrame >= f.currentMove.startup || bladeInFlight;
      if (this.bladeCombined) this.bladeCombined.visible = false;
      if (this.bladeHalfA) this.bladeHalfA.visible = !released;
      if (this.bladeHalfLeft) this.bladeHalfLeft.visible = !duoActive;
    } else if (isCounterStance || isCounterRiposte) {
      // Sur Contre & Riposte : demi-lames croisees (ou demi-lame A si Charles tient deja la B / lame en vol)
      if (this.bladeCombined) this.bladeCombined.visible = false;
      if (this.bladeHalfA) this.bladeHalfA.visible = true;
      if (this.bladeHalfLeft) this.bladeHalfLeft.visible = !bladeInFlight && !duoActive;
    } else if (bladeInFlight || duoActive) {
      // Lame en vol OU Super Duo 10s : Charlotte combat avec sa demi-lame A !
      if (this.bladeCombined) this.bladeCombined.visible = false;
      if (this.bladeHalfA) this.bladeHalfA.visible = true;
      if (this.bladeHalfLeft) this.bladeHalfLeft.visible = false;
    } else {
      // Etat normal : double-lame complete reunie !
      if (this.bladeCombined) this.bladeCombined.visible = true;
      if (this.bladeHalfA) this.bladeHalfA.visible = false;
      if (this.bladeHalfLeft) this.bladeHalfLeft.visible = false;
    }
  }

  _computeAttackTimeWarping(act, m, cfg, stateFrame) {
    act.timeScale = 0;
    const dur = act.getClip().duration;
    const sf = Math.max(0, stateFrame);
    let normTime = 0;
    if (sf < m.startup) {
      const u = sf / Math.max(1, m.startup);
      normTime = cfg.impactStart * (u * u * 0.35 + u * 0.65);
    } else if (sf < m.startup + m.active) {
      const u = (sf - m.startup + 0.5) / Math.max(1, m.active);
      normTime = cfg.impactStart + (cfg.impactEnd - cfg.impactStart) * Math.min(1, u);
    } else {
      const u = (sf - (m.startup + m.active)) / Math.max(1, m.recovery);
      const eased = 1 - Math.pow(1 - Math.min(1, u), 1.6);
      normTime = cfg.impactEnd + (1 - cfg.impactEnd) * eased;
    }
    act.time = Math.min(dur * 0.995, normTime * dur);
  }

  update(f, opp, engine, fx, hitJitterX, dt, C) {
    const STATE = C.STATE;
    const inHitstop = engine.hitstopFrames > 0;
    const inSuperFlash = engine.superFlashFrames > 0;
    const frozen = inHitstop || inSuperFlash;

    // 1. Position monde alignee au pixel pres sur le plan z = 0
    const worldX = (f.x + hitJitterX - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
    const worldY = (C.GROUND_Y - f.y) / PIXELS_PER_METER;
    this.root.position.set(worldX, worldY, 0);

    // 2. Orientation 3/4 fluide
    const dir = f.facing >= 0 ? 1 : -1;
    const targetYaw = dir > 0 ? BASE_YAW : -BASE_YAW;
    const yawStep = 1 - Math.exp(-22 * dt);
    this.currentYaw += (targetYaw - this.currentYaw) * yawStep;

    // 3. Squash & Stretch dynamique autour de l'ancrage aux pieds
    const sx = fx ? fx.scaleX : 1;
    const sy = fx ? fx.scaleY : 1;
    const sz = 1 / Math.sqrt(Math.max(0.5, sx * sy));
    this.pivot.scale.set(sx, sy, sz);

    // 4. Detection atterrissage
    if (!this.wasGrounded && f.grounded && f.state === STATE.IDLE) {
      this.landBlendTimer = 0.16;
    }
    this.wasGrounded = f.grounded;
    if (this.landBlendTimer > 0 && !frozen) {
      this.landBlendTimer = Math.max(0, this.landBlendTimer - dt);
    }

    // 5. Machine a etats d'animation Mocap + Frame Data Sync
    let extraDropY = 0;
    let extraPitchX = 0;
    let extraYaw = 0;
    let hideHandMic = false;

    if (f.state === STATE.KO || f.state === STATE.KNOCKDOWN) {
      const act = this._playAction('Death01', 0.08, this.currentActionName !== 'Death01');
      if (act) {
        act.timeScale = 0;
        const dur = act.getClip().duration;
        const prog = Math.min(1, f.stateFrame / 26);
        act.time = prog * dur;
      }
    } else if (f.state === STATE.HITSTUN) {
      const heavyHit = (f.stunFrames || 0) >= 18;
      const clipName = heavyHit ? 'Hit_Head' : 'Hit_Chest';
      const restart = this.currentActionName !== clipName || f.stateFrame <= 1;
      const act = this._playAction(clipName, 0.04, restart);
      if (act) {
        act.timeScale = 0;
        const dur = act.getClip().duration;
        const prog = Math.min(0.95, f.stateFrame / Math.max(10, (f.stunFrames || 12) + f.stateFrame));
        act.time = Math.min(dur * 0.95, 0.05 + prog * dur * 0.9);
      }
    } else if (f.state === STATE.ROLL || f.state === STATE.AIR_DODGE) {
      const restart = this.currentActionName !== 'Roll' || f.stateFrame <= 1;
      const act = this._playAction('Roll', 0.05, restart);
      if (act) {
        act.timeScale = 0;
        const total = f.state === STATE.ROLL ? C.ROLL_FRAMES : C.AIR_DODGE_FRAMES;
        const prog = Math.min(0.98, f.stateFrame / Math.max(1, total));
        act.time = prog * act.getClip().duration;
      }
    } else if (f.state === STATE.ATTACK && f.currentMove) {
      const m = f.currentMove;
      const cfg = MOVE_MOCAP_MAP[m.id] || { clip: 'Sword_Attack', impactStart: 0.26, impactEnd: 0.48, crouchDrop: 0 };
      const restart = this.currentActionName !== cfg.clip || f.stateFrame <= 1;
      const act = this._playAction(cfg.clip, 0.05, restart);

      if (act) {
        this._computeAttackTimeWarping(act, m, cfg, f.stateFrame);
      }

      extraDropY = -(cfg.crouchDrop || 0);
      if (cfg.pitchUp && f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 6) {
        extraPitchX = cfg.pitchUp;
      }
      if (cfg.pitchForward && f.stateFrame >= m.startup - 2 && f.stateFrame < m.startup + m.active + 5) {
        extraPitchX = cfg.pitchForward;
      }
      if (cfg.yawSpin) {
        const totalSpinFrames = Math.max(1, m.startup + m.active + Math.min(6, m.recovery));
        const spinProg = Math.min(1, f.stateFrame / totalSpinFrames);
        // Courbe souple acceleree pendant les frames actives pour une pirouette 360 deg nette !
        const eased = spinProg < 0.5 ? 2 * spinProg * spinProg : 1 - Math.pow(-2 * spinProg + 2, 2) / 2;
        extraYaw = dir * cfg.yawSpin * eased;
      } else if (cfg.yawTwist && f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 4) {
        extraYaw = dir * cfg.yawTwist;
      }
      if (cfg.hideHandMicOnActive && f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 4) {
        hideHandMic = true;
      }
    } else if (f.state === STATE.BLOCKSTUN) {
      const act = this._playAction('Push_Loop', 0.08, false);
      if (act) act.timeScale = 0.3;
    } else if (f.state === STATE.VICTORY) {
      const act = this._playAction('Dance_Loop', 0.14, false);
      if (act) act.timeScale = 1.05;
    } else if (!f.grounded || f.state === STATE.JUMP) {
      if (f.vy < -3.5) {
        const act = this._playAction('Jump_Start', 0.06, this.currentActionName !== 'Jump_Start');
        if (act) act.timeScale = 1.4;
      } else {
        const act = this._playAction('Jump_Loop', 0.12, false);
        if (act) act.timeScale = 1.0;
      }
    } else if (f.state === STATE.CROUCH) {
      const act = this._playAction('Crouch_Idle_Loop', 0.10, false);
      if (act) act.timeScale = 1.0;
    } else if (f.state === STATE.WALK_FWD) {
      const speed = Math.abs(f.vx);
      const clipName = speed > 5.2 ? 'Sprint_Loop' : 'Jog_Fwd_Loop';
      const act = this._playAction(clipName, 0.10, false);
      if (act) act.timeScale = Math.max(0.75, speed / 5.4);
    } else if (f.state === STATE.WALK_BACK) {
      const act = this._playAction('Walk_Loop', 0.10, false);
      if (act) act.timeScale = -Math.max(0.85, Math.abs(f.vx) / 4.2);
    } else if (this.landBlendTimer > 0) {
      const act = this._playAction('Jump_Land', 0.05, this.currentActionName !== 'Jump_Land');
      if (act) act.timeScale = 1.8;
    } else {
      const act = this._playAction('Sword_Idle', 0.14, false);
      if (act) act.timeScale = 1.05;
    }

    this.pivot.rotation.set(extraPitchX, this.currentYaw + extraYaw, 0);

    // Visibilite des props d'arme
    if (this.micGroup) {
      this.micGroup.visible = !hideHandMic;
    }
    if (this.charId === 'charlotte') {
      this._updateCharlotteWeaponHands(f, engine, C);
    } else if (this.charId === 'charles' && this.charlesBlade) {
      const bladeInFlight =
        typeof engine.hasActiveBladeProjectile === 'function'
          ? engine.hasActiveBladeProjectile(f.id)
          : false;
      this.charlesBlade.visible = !bladeInFlight || (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id === 'charlotte_special_pierce');
    }

    // 6. Expressions faciales VRM
    this._updateExpressions(f, engine, dt, C);

    // 7. Regard (LookAt) vers la tete de l'adversaire
    if (opp) {
      const oppX = (opp.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      const oppY = (C.GROUND_Y - opp.y) / PIXELS_PER_METER + 1.38;
      this.lookTarget.position.set(oppX, oppY, 0.25);
    }

    // 8. Avancer le mixer + VRM (Humanoid + Spring Bones + BlendShapes)
    const mixerDt = frozen ? 0 : dt;
    const vrmDt = inHitstop ? dt * 0.25 : inSuperFlash ? dt * 0.1 : dt;

    this.mixer.update(mixerDt);
    this.vrm.scene.position.y = extraDropY;
    this.vrm.update(vrmDt);

    // 9. Ancrage precis des chaussures sur le sol
    const shouldGroundClamp =
      f.grounded &&
      f.state !== STATE.ROLL &&
      f.state !== STATE.KNOCKDOWN &&
      f.state !== STATE.KO &&
      extraDropY === 0;
    this._applyGroundClamp(shouldGroundClamp, dt);
  }

  /**
   * Mise a jour de Charlotte lorsqu'elle danse en retrait pour buffer Charles (10s).
   * - Positionnee a (f.doubleX, GROUND_Y, z = 0) bien separee de Charles pour une lisibilite parfaite !
   * - Joue Dance_Loop en tenant sa demi-lame A et regarde le combat.
   */
  updateAsBuffDancer(f, opp, engine, dt, C) {
    const inHitstop = engine.hitstopFrames > 0;
    const inSuperFlash = engine.superFlashFrames > 0;
    const frozen = inHitstop || inSuperFlash;

    const cX = f.doubleX !== undefined ? f.doubleX : f.x - f.facing * 150;
    const cY = C.GROUND_Y;
    const cFacing = f.doubleFacing !== undefined ? f.doubleFacing : f.facing;
    const dir = cFacing >= 0 ? 1 : -1;

    const worldX = (cX - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
    const worldY = (C.GROUND_Y - cY) / PIXELS_PER_METER;
    this.root.position.set(worldX, worldY, 0);

    const targetYaw = dir > 0 ? BASE_YAW : -BASE_YAW;
    const yawStep = 1 - Math.exp(-20 * dt);
    this.currentYaw += (targetYaw - this.currentYaw) * yawStep;
    this.pivot.scale.set(1, 1, 1);
    this.pivot.rotation.set(0, this.currentYaw, 0);

    const act = this._playAction('Dance_Loop', 0.14, false);
    if (act) act.timeScale = 1.05;

    // Charlotte garde uniquement sa demi-lame A pendant que Charles tient la B
    if (this.bladeCombined) this.bladeCombined.visible = false;
    if (this.bladeHalfA) this.bladeHalfA.visible = true;
    if (this.bladeHalfLeft) this.bladeHalfLeft.visible = false;

    const em = this.vrm.expressionManager;
    if (em) {
      em.setValue('happy', 0.72);
      em.setValue('angry', 0);
      em.setValue('sad', 0);
      em.setValue('surprised', 0);
      em.setValue('blink', 0);
    }

    if (opp) {
      const oppX = (opp.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      const oppY = (C.GROUND_Y - opp.y) / PIXELS_PER_METER + 1.38;
      this.lookTarget.position.set(oppX, oppY, 0.25);
    }

    const mixerDt = frozen ? 0 : dt;
    const vrmDt = inHitstop ? dt * 0.25 : inSuperFlash ? dt * 0.1 : dt;
    this.mixer.update(mixerDt);
    this.vrm.scene.position.y = 0;
    this.vrm.update(vrmDt);
    this._applyGroundClamp(true, dt);
  }

  /**
   * Mise a jour specifique du compagnon Charles (conserve pour compatibilite).
   */
  updateAsCompanion(f, opp, engine, dt, C) {
    this.update(f, opp, engine, null, 0, dt, C);
  }

  _updateExpressions(f, engine, dt, C) {
    const em = this.vrm.expressionManager;
    if (!em) return;
    const STATE = C.STATE;

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkProgress = 1.0;
      this.blinkTimer = 2.6 + Math.random() * 2.8;
    }
    let blinkVal = 0;
    if (this.blinkProgress > 0) {
      this.blinkProgress = Math.max(0, this.blinkProgress - dt * 8.5);
      blinkVal = Math.sin(this.blinkProgress * Math.PI);
    }

    let happy = 0;
    let angry = 0;
    let sad = 0;
    let surprised = 0;
    let aa = 0;
    let oh = 0;

    if (f.state === STATE.VICTORY) {
      happy = 0.95;
    } else if (f.state === STATE.KO || f.state === STATE.KNOCKDOWN) {
      sad = 0.8;
      surprised = 0.4;
      blinkVal = 0.9;
    } else if (f.state === STATE.HITSTUN) {
      surprised = 0.85;
      sad = 0.55;
      aa = 0.45;
    } else if (f.state === STATE.ATTACK && f.currentMove) {
      const cfg = MOVE_MOCAP_MAP[f.currentMove.id];
      if (cfg && cfg.singing) {
        happy = f.currentMove.id === 'sonya_super_love_song' ? 0.85 : 0.55;
        const wave = 0.5 + 0.5 * Math.sin(engine.frame * 0.48);
        aa = 0.35 + wave * 0.55;
        oh = 0.25 + (1 - wave) * 0.35;
      } else if (cfg && cfg.duoPose) {
        happy = 0.85;
        aa = 0.35;
      } else if (cfg && cfg.counterPose) {
        angry = 0.42;
      } else {
        angry = 0.72;
        if (f.stateFrame >= f.currentMove.startup && f.stateFrame < f.currentMove.startup + f.currentMove.active + 2) {
          aa = 0.38;
        }
      }
    } else if (f.state === STATE.IDLE) {
      happy = this.charId === 'charlotte' ? 0.30 : 0.22;
    }

    em.setValue('blink', blinkVal);
    em.setValue('happy', happy);
    em.setValue('angry', angry);
    em.setValue('sad', sad);
    em.setValue('surprised', surprised);
    em.setValue('aa', aa);
    em.setValue('oh', oh);
  }
}

export class MultiVRMStage {
  constructor(width = 960, height = 540) {
    this.width = width;
    this.height = height;
    this.ready = false;
    this.failed = false;

    this.loadProgress = {
      pct: 0,
      label: 'Chargement 3D...',
      done: false,
      failed: false,
    };
    this._onProgressCallback = null;
    this._progressListeners = [];

    // Cache partage d'ArrayBuffers par chemin de modele (zero re-telechargement en miroir !)
    this._vrmBuffers = {};
    this._vrmBufferPromises = {};

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.1, 80);

    try {
      this.renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(width, height, false);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setClearColor(0x000000, 0);
    } catch (err) {
      console.warn('WebGL indisponible, repli sur la spritesheet 2D:', err);
      this.failed = true;
      this._emitProgress(100, 'WebGL indisponible (repli 2D)', true, true);
      return;
    }

    // Eclairage calibre MToon VRM 1.0
    this.keyLight = new THREE.DirectionalLight(0xfffaf5, 0.92);
    this.keyLight.position.set(1.8, 2.8, 3.8);
    this.scene.add(this.keyLight);

    this.ambientLight = new THREE.AmbientLight(0xe8e0ff, 0.16);
    this.scene.add(this.ambientLight);

    this.rimLight = new THREE.DirectionalLight(0xf472b6, 0.22);
    this.rimLight.position.set(-2.6, 2.2, -3.2);
    this.scene.add(this.rimLight);

    // Pool d'acteurs par slot et par personnage (Sonya + Charlotte simultanes !)
    this.actorPool = { p1: {}, p2: {} };
    this.actors = { p1: null, p2: null };
    this.doubleActors = { p1: null, p2: null };
    this._loadingActorKeys = new Set();
    this._loadingDoubleSlots = new Set();

    this._ualGltf = null;
    this.fx3d = null;
    this.charlotteFx3d = null;
    this.sonyaFxReady = false;
    this.charlotteFxReady = false;
    this.fxReady = false;

    this._lastMatchChars = { p1: 'sonya', p2: 'ryu' };
    this._lastRenderMs = 0;

    this._initAssets();
  }

  get onProgress() {
    return this._onProgressCallback;
  }

  set onProgress(fn) {
    this._onProgressCallback = typeof fn === 'function' ? fn : null;
    if (this._onProgressCallback) {
      this._onProgressCallback({ ...this.loadProgress });
    }
  }

  addProgressListener(fn) {
    if (typeof fn !== 'function') return;
    this._progressListeners.push(fn);
    fn({ ...this.loadProgress });
  }

  _emitProgress(pct, label, done = false, failed = false) {
    this.loadProgress = {
      pct: Math.round(Math.max(0, Math.min(100, pct))),
      label,
      done,
      failed,
    };
    const snapshot = { ...this.loadProgress };
    if (typeof this._onProgressCallback === 'function') {
      try {
        this._onProgressCallback(snapshot);
      } catch (_) {}
    }
    for (const fn of this._progressListeners) {
      try {
        fn(snapshot);
      } catch (_) {}
    }
  }

  has3DFXFor(charId) {
    if (charId === 'sonya') return Boolean(this.sonyaFxReady);
    if (charId === 'charlotte') return Boolean(this.charlotteFxReady);
    return false;
  }

  setStageLighting(cfg) {
    if (!cfg) return;
    if (this.keyLight) {
      if (cfg.keyColor !== undefined) this.keyLight.color.set(cfg.keyColor);
      if (typeof cfg.keyIntensity === 'number') this.keyLight.intensity = cfg.keyIntensity;
    }
    if (this.ambientLight) {
      if (cfg.ambientColor !== undefined) this.ambientLight.color.set(cfg.ambientColor);
      if (typeof cfg.ambientIntensity === 'number') this.ambientLight.intensity = cfg.ambientIntensity;
    }
    if (this.rimLight) {
      if (cfg.rimColor !== undefined) this.rimLight.color.set(cfg.rimColor);
      if (typeof cfg.rimIntensity === 'number') this.rimLight.intensity = cfg.rimIntensity;
    }
  }

  async _fetchArrayBufferWithProgress(url, startPct, endPct, label) {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} sur ${url}`);
    }
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (!response.body || typeof response.body.getReader !== 'function' || !contentLength) {
      const buf = await response.arrayBuffer();
      if (label) this._emitProgress(endPct, label, false, false);
      return buf;
    }

    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    let lastEmitPct = startPct;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      const ratio = Math.min(1, received / contentLength);
      const pct = startPct + ratio * (endPct - startPct);
      if (label && (pct - lastEmitPct >= 2 || ratio >= 1)) {
        lastEmitPct = pct;
        this._emitProgress(pct, label, false, false);
      }
    }

    const combined = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined.buffer;
  }

  /**
   * Recupere un ArrayBuffer VRM depuis le cache ou le telecharge une seule fois.
   */
  _getVrmArrayBuffer(url, progressOpts = null) {
    if (this._vrmBuffers[url]) {
      return Promise.resolve(this._vrmBuffers[url]);
    }
    if (this._vrmBufferPromises[url]) {
      return this._vrmBufferPromises[url];
    }

    const p = (
      progressOpts
        ? this._fetchArrayBufferWithProgress(url, progressOpts.start, progressOpts.end, progressOpts.label)
        : fetch(url).then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
            return res.arrayBuffer();
          })
    )
      .then((buf) => {
        this._vrmBuffers[url] = buf;
        delete this._vrmBufferPromises[url];
        return buf;
      })
      .catch((err) => {
        delete this._vrmBufferPromises[url];
        throw err;
      });

    this._vrmBufferPromises[url] = p;
    return p;
  }

  async _parseVrmFromBuffer(buf) {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(buf.slice(0), 'assets/models/');
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('VRM non trouve dans le fichier');
    return vrm;
  }

  async _initAssets() {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    try {
      this._emitProgress(4, 'Téléchargement modèles 3D & animations...', false, false);

      let auxDone = 0;
      const onAuxStep = () => {
        auxDone++;
        const base = Math.max(this.loadProgress.pct, 52 + auxDone * 8);
        this._emitProgress(Math.min(76, base), 'Chargement animations & FX 3D...', false, false);
      };

      const [sonyaBuf, ualGltf, sonyaFxGltf, charlotteFxGltf] = await Promise.all([
        this._getVrmArrayBuffer(MODEL_PATHS.sonya, {
          start: 6,
          end: 54,
          label: 'Téléchargement modèle 3D Sonya V2...',
        }),
        loader.loadAsync('assets/animations/ual_standard.gltf').then((res) => {
          onAuxStep();
          return res;
        }),
        loader
          .loadAsync('assets/models/sonya_fx.glb')
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('sonya_fx.glb indisponible:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync('assets/models/charlotte_fx.glb')
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('charlotte_fx.glb indisponible, repli procedural 3D actif:', err);
            onAuxStep();
            return null;
          }),
      ]);

      this._ualGltf = ualGltf;

      this._emitProgress(80, 'Initialisation rigs VRM 1.0 & FX 3D...', false, false);

      if (sonyaFxGltf) {
        this.fx3d = new SonyaFX3DManager(this.scene, sonyaFxGltf);
        this.sonyaFxReady = true;
      }

      // CharlotteFX3DManager gere nativement son repli procedural si charlotteFxGltf est null
      this.charlotteFx3d = new CharlotteFX3DManager(this.scene, charlotteFxGltf);
      this.charlotteFxReady = true;
      this.fxReady = Boolean(this.sonyaFxReady || this.charlotteFxReady);

      const sonyaVrm = await this._parseVrmFromBuffer(sonyaBuf);
      this._emitProgress(92, 'Préparation scène 2.5D multi-combattants...', false, false);

      const sonyaP1 = new VRMFighterActor('sonya', sonyaVrm, ualGltf, {
        isMirrorP2: false,
        sonyaFx3d: this.fx3d,
        charlotteFx3d: this.charlotteFx3d,
      });
      this.actorPool.p1.sonya = sonyaP1;
      this.actors.p1 = sonyaP1;
      this.scene.add(sonyaP1.root);
      this.scene.add(sonyaP1.lookTarget);

      this.ready = true;
      this._emitProgress(100, 'Modèles 3D prêts !', true, false);

      // Prechargement silencieux en tache de fond de CharlotteV1.vrm pour un lancement instantane
      this._getVrmArrayBuffer(MODEL_PATHS.charlotte).catch(() => {});
    } catch (err) {
      console.warn('Echec chargement VRM 3D temps reel, repli spritesheet 2D:', err);
      this.failed = true;
      this._emitProgress(100, 'Repli 2D actif', true, true);
    }
  }

  ingestEvents(events, C) {
    if (!events || !events.length || !C) return;

    const sonyaEvents = [];
    const charlotteEvents = [];
    const matchChars = this._lastMatchChars;

    for (const ev of events) {
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
      const isCharMove = moveId.startsWith('charlotte_');
      const isSonyaMove = moveId.startsWith('sonya_');
      const attackerChar = ev.attackerId ? matchChars[ev.attackerId] : null;
      const ownerChar = ev.ownerId ? matchChars[ev.ownerId] : null;

      if (
        ev.type === 'guard_break' ||
        ev.type === 'counter_parry' ||
        ev.type === 'projectile_parry' ||
        ev.type === 'blade_throw' ||
        ev.type === 'duo_spawn' ||
        ev.type === 'duo_sync_hit' ||
        ev.type === 'charles_shockwave' ||
        ev.type === 'charlotte_buff_broken' ||
        ev.type === 'duo_end'
      ) {
        charlotteEvents.push(ev);
      } else if (
        ev.type === 'lasso_pull' ||
        ev.type === 'love_song_stun' ||
        ev.type === 'spotlight_grapple' ||
        ev.type === 'pink_cloud_spawn'
      ) {
        sonyaEvents.push(ev);
      } else if (isCharMove || attackerChar === 'charlotte' || ownerChar === 'charlotte') {
        charlotteEvents.push(ev);
      } else if (isSonyaMove || attackerChar === 'sonya' || ownerChar === 'sonya') {
        sonyaEvents.push(ev);
      } else {
        // Repli generique si un autre personnage (ex: Ryu) declenche un hit/block/super_flash
        // Un seul gestionnaire recoit l'evenement pour eviter tout double-burst
        if (matchChars.p1 === 'sonya' || matchChars.p2 === 'sonya') {
          sonyaEvents.push(ev);
        } else if (matchChars.p1 === 'charlotte' || matchChars.p2 === 'charlotte') {
          charlotteEvents.push(ev);
        }
      }
    }

    if (this.fx3d && this.sonyaFxReady && sonyaEvents.length > 0) {
      this.fx3d.ingestEvents(sonyaEvents, C);
    }
    if (this.charlotteFx3d && this.charlotteFxReady && charlotteEvents.length > 0) {
      this.charlotteFx3d.ingestEvents(charlotteEvents, C, matchChars);
    }
  }

  _ensureActor(slot, charId, isMirrorP2) {
    if (!this.ready || !this._ualGltf || !SUPPORTED_VRM_CHARS.has(charId)) return null;

    const existing = this.actorPool[slot][charId];
    if (existing) {
      existing.setMirrorTint(slot === 'p2' && isMirrorP2);
      return existing;
    }

    const loadKey = `${slot}:${charId}`;
    if (!this._loadingActorKeys.has(loadKey)) {
      this._loadingActorKeys.add(loadKey);
      const url = MODEL_PATHS[charId];
      this._getVrmArrayBuffer(url)
        .then((buf) => this._parseVrmFromBuffer(buf))
        .then((vrm) => {
          const actor = new VRMFighterActor(charId, vrm, this._ualGltf, {
            isMirrorP2: slot === 'p2' && isMirrorP2,
            sonyaFx3d: this.fx3d,
            charlotteFx3d: this.charlotteFx3d,
          });
          actor.root.visible = false;
          this.actorPool[slot][charId] = actor;
          this.scene.add(actor.root);
          this.scene.add(actor.lookTarget);
          this._loadingActorKeys.delete(loadKey);
        })
        .catch((err) => {
          console.warn(`Echec chargement acteur VRM ${charId} (${slot}):`, err);
          this._loadingActorKeys.delete(loadKey);
        });
    }
    return null;
  }

  /**
   * Charge paresseusement CharlesV1.vrm (avec cache partage & repli UAL Mannequin stylise)
   * des qu'une Charlotte est presente dans le match, afin qu'il apparaisse instantanement au Super Duo.
   */
  _ensureDoubleActor(slot) {
    if (!this.ready || !this._ualGltf) return null;
    if (this.doubleActors[slot]) return this.doubleActors[slot];

    if (!this._loadingDoubleSlots.has(slot)) {
      this._loadingDoubleSlots.add(slot);
      this._getVrmArrayBuffer(MODEL_PATHS.charles)
        .then((buf) => this._parseVrmFromBuffer(buf))
        .then((vrm) => {
          const actor = new VRMFighterActor('charles', vrm, this._ualGltf, {
            isCompanion: true,
            charlotteFx3d: this.charlotteFx3d,
          });
          actor.root.visible = false;
          this.doubleActors[slot] = actor;
          this.scene.add(actor.root);
          this.scene.add(actor.lookTarget);
          this._loadingDoubleSlots.delete(slot);
        })
        .catch((err) => {
          console.warn(`CharlesV1.vrm indisponible (${slot}), repli Mannequin UAL stylise:`, err);
          const fallback = new StylizedMannequinCompanionActor(this.charlotteFx3d);
          this.doubleActors[slot] = fallback;
          this.scene.add(fallback.root);
          this._loadingDoubleSlots.delete(slot);
        });
    }
    return null;
  }

  /**
   * Synchronise la camera Perspective 3D exactement sur la camera 2D (camX, camY, camZoom, shake).
   */
  _syncCamera(camX, camY, camZoom, shakeX, shakeY, C) {
    const visibleHeightMeters = (this.height / camZoom) / PIXELS_PER_METER;
    const halfFovRad = THREE.MathUtils.degToRad(CAMERA_FOV_DEG * 0.5);
    const distZ = (visibleHeightMeters * 0.5) / Math.tan(halfFovRad);

    const cx = (camX - shakeX / camZoom - this.width * 0.5) / PIXELS_PER_METER;
    const cy = (C.GROUND_Y - (camY - shakeY / camZoom)) / PIXELS_PER_METER;

    this.camera.position.set(cx, cy, distZ);
    this.camera.lookAt(cx, cy, 0);
    this.camera.updateProjectionMatrix();
  }

  renderFrame(engine, paused, camState, fighterFx, getHitJitter, C) {
    if (!this.ready || this.failed || !this.renderer) return { p1: false, p2: false };

    const now = performance.now();
    const rawDt = this._lastRenderMs ? (now - this._lastRenderMs) / 1000 : 1 / 60;
    this._lastRenderMs = now;
    const dt = paused ? 0 : Math.min(0.05, Math.max(0.001, rawDt));

    this._lastMatchChars.p1 = engine.p1.charId;
    this._lastMatchChars.p2 = engine.p2.charId;

    this._syncCamera(
      camState.camX,
      camState.camY,
      camState.camZoom,
      camState.shakeX,
      camState.shakeY,
      C
    );

    const rendered = { p1: false, p2: false };
    const isMirror = engine.p1.charId === engine.p2.charId;
    let anySonya = false;
    let anyCharlotte = false;

    for (const [slot, f, opp] of [
      ['p1', engine.p1, engine.p2],
      ['p2', engine.p2, engine.p1],
    ]) {
      const charId = f.charId;
      const wantVrm = SUPPORTED_VRM_CHARS.has(charId);

      if (charId === 'sonya') anySonya = true;
      if (charId === 'charlotte') anyCharlotte = true;

      // Masque les autres acteurs deja charges dans ce slot (ex: changement de personnage)
      for (const [pooledChar, pooledActor] of Object.entries(this.actorPool[slot])) {
        if (pooledChar !== charId && pooledActor) {
          pooledActor.root.visible = false;
        }
      }

      const hiddenInCloud =
        typeof engine.isFighterInPinkCloud === 'function' &&
        engine.isFighterInPinkCloud(f);

      const actor = wantVrm ? this._ensureActor(slot, charId, isMirror && slot === 'p2') : null;
      const doubleActor = charId === 'charlotte' ? this._ensureDoubleActor(slot) : null;
      const charlesControlling = Boolean(charId === 'charlotte' && (f.doubleTimer || 0) > 0 && doubleActor);

      // Pendant les 10s d'ulti : le joueur controle CharlesV1.vrm au premier plan (f.x, f.y)
      // et CharlotteV1.vrm danse en retrait a (f.doubleX, GROUND_Y) !
      if (charlesControlling) {
        this.actors[slot] = doubleActor;
        doubleActor.root.visible = !hiddenInCloud;
        const fx = fighterFx[slot];
        const jitterX = getHitJitter(f, engine);
        if (typeof doubleActor.update === 'function') {
          doubleActor.update(f, opp, engine, fx, jitterX, dt, C);
        } else {
          doubleActor.updateAsCompanion(f, opp, engine, dt, C);
        }
        if (actor) {
          actor.root.visible = true;
          actor.updateAsBuffDancer(f, opp, engine, dt, C);
        }
        rendered[slot] = true;
      } else {
        this.actors[slot] = actor;
        if (actor) {
          actor.root.visible = !hiddenInCloud;
          const fx = fighterFx[slot];
          const jitterX = getHitJitter(f, engine);
          actor.update(f, opp, engine, fx, jitterX, dt, C);
          rendered[slot] = true;
        }
        if (this.doubleActors[slot]) {
          this.doubleActors[slot].root.visible = false;
        }
      }
    }

    const hasBladeProjectiles = (engine.projectiles || []).some(
      (p) => p && (p.kind === 'blade_boomerang' || p.kind === 'blade_homing')
    );
    const hasPinkClouds = (engine.pinkClouds || []).length > 0;

    if (rendered.p1 || rendered.p2 || hasBladeProjectiles || hasPinkClouds) {
      if (this.fx3d && (anySonya || hasPinkClouds || this.fx3d.bursts.length > 0)) {
        this.fx3d.update(engine, this.actors, dt, C);
      }
      if (this.charlotteFx3d && (anyCharlotte || hasBladeProjectiles || this.charlotteFx3d.bursts.length > 0)) {
        this.charlotteFx3d.update(engine, this.actors, this.doubleActors, dt, C);
      }
      this.renderer.render(this.scene, this.camera);
    }

    return rendered;
  }

  get domElement() {
    return this.renderer ? this.renderer.domElement : null;
  }
}

export { MultiVRMStage as SonyaVRMStage };

// Expose l'instance partagee pour FightRenderer (scripts classiques)
window.SF = window.SF || {};
window.SF.VRMStage = MultiVRMStage;
window.SF.vrmStage = new MultiVRMStage(960, 540);
