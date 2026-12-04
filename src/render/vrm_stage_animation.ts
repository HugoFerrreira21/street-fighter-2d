/**
 * Tables de mocap, retargeting UAL et accessoires proceduraux de secours.
 */
import * as THREE from 'three';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import type { MoveClipSpec } from '../characters/types';
import { createSonyaClipList, MOVE_CLIP_MAP as SONYA_MOVE_MAP } from '../characters/sonya/clips';
import { createCharlotteClipList, MOVE_CLIP_MAP as CHARLOTTE_MOVE_MAP } from '../characters/charlotte/clips';
import { createYuClipList, MOVE_CLIP_MAP as YU_MOVE_MAP } from '../characters/yu/clips';
import { createAarenClipList, MOVE_CLIP_MAP as AAREN_MOVE_MAP } from '../characters/aaren/clips';

export const UAL_TO_VRM_BONES: Record<string, VRMHumanBoneName> = {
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
const SANITIZED_TO_RAW: Record<string, string> = {};
for (const rawName of Object.keys(UAL_TO_VRM_BONES)) {
  SANITIZED_TO_RAW[rawName] = rawName;
  SANITIZED_TO_RAW[THREE.PropertyBinding.sanitizeNodeName(rawName)] = rawName;
}

// Clips Mocap necessaires pour les movesets de Sonya, Charlotte et Charles
export const NEEDED_CLIPS: string[] = [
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

// Table cumulee coup -> clip + fenetre d'impact normalisee [impactStart, impactEnd].
// Chaque personnage apporte SES propres clips de combat depuis son module dedie :
//   src/characters/<perso>/clips.ts
// Aucun clip de coup n'est partage entre deux personnages (verifie par les tests).
export const MOVE_MOCAP_MAP: Record<string, MoveClipSpec> = { ...SONYA_MOVE_MAP, ...CHARLOTTE_MOVE_MAP, ...YU_MOVE_MAP };
Object.assign(MOVE_MOCAP_MAP, AAREN_MOVE_MAP);

const IN_PLACE_CLIPS = new Set<string>(['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Roll', 'Crouch_Idle_Loop']);

/**
 * Retargete un AnimationClip de ual_standard.gltf vers les os normalises d'un VRM 1.0.
 */
export function retargetUALClipToVRM(clip: THREE.AnimationClip, srcScene: THREE.Object3D, vrm: VRM): THREE.AnimationClip | null {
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
  const tracks: THREE.KeyframeTrack[] = [];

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
 * Fallback procedural du micro de Sonya si SonyaFX3DManager n'est pas disponible.
 */
export function createFallbackMicrophoneProp(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'SonyaMic3DFallback';
  group.scale.setScalar(0.8);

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
 * Fallback procedural de l'arc de Yu si YuFX3DManager n'est pas disponible
 * (memes proportions que yu_bow.glb : 1.50 m, courbure vers l'avant).
 */
export function createFallbackBowProp(): THREE.Group {
  const holder = new THREE.Group();
  holder.name = 'YuBow3DFallback';
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.62, metalness: 0.06 });
  const accent = new THREE.MeshStandardMaterial({
    color: 0xd4a24e,
    roughness: 0.3,
    metalness: 0.2,
    emissive: 0xd4a24e,
    emissiveIntensity: 0.5,
  });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });

  const oriented = new THREE.Group();
  oriented.rotation.set(0, -Math.PI / 2, 0.1);

  const H = 1.5;
  const CV = 0.12;
  const segments = 10;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const y0 = -H / 2 + H * t0;
    const y1 = -H / 2 + H * t1;
    const x0 = CV * Math.sin(t0 * Math.PI);
    const x1 = CV * Math.sin(t1 * Math.PI);
    const len = Math.hypot(x1 - x0, y1 - y0);
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, len, 7), wood);
    limb.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    limb.rotation.z = -Math.atan2(x1 - x0, y1 - y0);
    oriented.add(limb);
  }
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), accent);
  grip.position.x = CV;
  oriented.add(grip);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, H, 5), stringMat);
  string.position.set(0, 0, -0.005);
  oriented.add(string);

  holder.add(oriented);
  holder.userData.yuMask = 'bear';
  return holder;
}

/**
 * Repli procedural du masque animal pose sur le visage (si YuFX3DManager est absent).
 * Meme contrat que createMaskProp : un groupe centre sur le visage, oriente +Z.
 */
export function createFallbackMaskProp(mask = 'bear'): THREE.Group {
  const colors: Record<string, number> = { bear: 0xb45309, wolf: 0x4b5563, eagle: 0xf8fafc, fox: 0xf97316 };
  const color = colors[mask] || colors.bear;
  const holder = new THREE.Group();
  holder.name = `YuMask3DFallback_${mask}`;
  holder.userData.yuMask = mask;

  const plateMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.52,
    emissive: color,
    emissiveIntensity: 0.18,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), plateMat);
  base.scale.set(0.17, 0.2, 0.075);
  holder.add(base);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
    eye.scale.set(0.05, 0.034, 0.024);
    eye.position.set(side * 0.055, 0.026, 0.06);
    holder.add(eye);
  }
  const earGeo = new THREE.ConeGeometry(0.034, 0.085, 5);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, plateMat);
    ear.position.set(side * 0.07, 0.115, 0);
    ear.rotation.z = side * 0.22;
    holder.add(ear);
  }
  return holder;
}

/**
 * Fallback procedural de la fleche lourde du masque Ours (rechargee, portee dans le dos).
 * Meme repere que le prop GLB : hampe sur +X (sens de vol), pointe massive a l'avant.
 */
export function createFallbackHeavyArrowProp(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'YuHeavyArrow3DFallback';
  const wood = new THREE.MeshStandardMaterial({ color: 0x8c5a28, roughness: 0.5 });
  const metal = new THREE.MeshStandardMaterial({
    color: 0xb45309,
    roughness: 0.24,
    metalness: 0.35,
    emissive: 0xb45309,
    emissiveIntensity: 1.1,
  });

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.15, 7), wood);
  shaft.rotation.z = Math.PI / 2;
  root.add(shaft);

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 7), metal);
  head.rotation.z = -Math.PI / 2;
  head.position.x = 0.64;
  root.add(head);

  const fletch = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.035, 0.035), metal);
  fletch.position.x = -0.5;
  root.add(fletch);

  return root;
}

/**
 * Fallback procedural de la fleche encochee (si YuFX3DManager n'est pas disponible).
 * Meme repere que le prop GLB : hampe sur +X (sens de vol), pointe massive a l'avant.
 */
export function createFallbackNockedArrowProp(): THREE.Group {
  const root = new THREE.Group();
  root.name = 'YuNockedArrow3DFallback';
  const wood = new THREE.MeshStandardMaterial({ color: 0xb08d57, roughness: 0.5 });
  const steel = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.18,
    metalness: 0.9,
  });

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.6, 6), wood);
  shaft.rotation.z = Math.PI / 2;
  root.add(shaft);

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 6), steel);
  head.rotation.z = -Math.PI / 2;
  head.position.x = 0.33;
  root.add(head);

  const nock = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 6), steel);
  nock.rotation.z = Math.PI / 2;
  nock.position.x = -0.3;
  root.add(nock);

  root.visible = false;
  return root;
}

/**
 * Fabrique de clips du personnage : chaque personnage ne recoit QUE son propre
 * set d'animations (aucun clip de combat partage avec les autres).
 */
export function createClipsForChar(charId: string, vrm: VRM): THREE.AnimationClip[] {
  if (charId === 'sonya') return createSonyaClipList(vrm);
  if (charId === 'charlotte') return createCharlotteClipList(vrm);
  if (charId === 'yu') return createYuClipList(vrm);
  if (charId === 'aaren') return createAarenClipList(vrm);
  return [];
}

/**
 * Fallback stylise UAL Mannequin (uniquement si CharlesV1.vrm echoue au chargement).
 * Produit un acteur compatible avec l'interface updateAsCompanion() de VRMFighterActor.
 */
