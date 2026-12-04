/**
 * Rendu 3D temps reel 2.5D multi-personnages (Three.js + @pixiv/three-vrm).
 *
 * - Supporte simultanement Sonya (SonyaV2.vrm + SonyaFX3DManager) et Charlotte
 *   (CharlotteV1.vrm + CharlesV1.vrm + CharlotteFX3DManager) dans n'importe quel matchup
 *   (Sonya vs Charlotte, miroir Charlotte vs Charlotte, miroir Sonya vs Sonya).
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
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { PostFX } from './post_fx';
import type { QualityPreset } from './quality';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { SonyaFX3DManager } from '../characters/sonya/fx3d';
import { CharlotteFX3DManager } from '../characters/charlotte/fx3d';
import { YuFX3DManager } from '../characters/yu/fx3d';
import { AarenFX3DManager } from '../characters/aaren/fx3d';
// Jeux d'animations exclusifs a chaque personnage (un clip dedie par coup).
// Les variantes *ClipList renvoient le TABLEAU de clips (meme contrat que les
// createXClips() des modules .mjs originaux, iterable avec for...of).
import { createSonyaClipList, MOVE_CLIP_MAP as SONYA_MOVE_MAP } from '../characters/sonya/clips';
import { createCharlotteClipList, MOVE_CLIP_MAP as CHARLOTTE_MOVE_MAP } from '../characters/charlotte/clips';
import { createYuClipList, MOVE_CLIP_MAP as YU_MOVE_MAP } from '../characters/yu/clips';
import { createAarenClipList, MOVE_CLIP_MAP as AAREN_MOVE_MAP } from '../characters/aaren/clips';
import type {
  CameraState,
  EngineEvent,
  FighterRuntimeState,
  MoveDef,
  PinkCloudZone,
  PlayerSlot,
  ProjectileState,
} from '../core/types';
import type { MoveClipSpec } from '../characters/types';

// ─── Types locaux ────────────────────────────────────────────────────────────
// Le moteur (engine.js) et les combattants sont des objets JS plats : on decrit
// ici exactement le sous-ensemble de contrat utilise par le rendu VRM 3D.

/** Alias du sac de constantes global (src/core/constants.ts CONSTANTS). */
type StageConstants = typeof import('../core/constants').CONSTANTS;

/** Move actif : dans le moteur, startup/active/recovery sont toujours renseignes. */
interface VRMActiveMove extends MoveDef {
  startup: number;
  active: number;
  recovery: number;
}

/** Entites moteur du masque Renard de Yu (yuClone / yuDecoy / yuGhost). */
interface YuFoxEntityLike {
  x: number;
  y: number;
  facing?: number;
  framesLeft?: number;
  shotIn?: number;
}

/** Combattant tel que vu par le rendu 3D (FighterRuntimeState + champs par perso). */
interface VRMFighterLike extends FighterRuntimeState {
  currentMove: VRMActiveMove | null;
  moveFrame?: number;
  doubleX?: number;
  doubleY?: number;
  doubleFacing?: number;
  doubleTimer?: number;
  doubleAttacking?: boolean;
  yuMask?: number;
  yuHeavyCharge?: number;
  yuMaskTimer?: number;
  aarenKoglogTimer?: number;
  aarenShieldFrames?: number;
  swallowBy?: unknown;
  yuClone?: YuFoxEntityLike | null;
  yuDecoy?: YuFoxEntityLike | null;
  yuGhost?: YuFoxEntityLike | null;
}

/** Sous-ensemble du moteur utilise par la stage VRM. */
interface VRMEngineLike {
  frame: number;
  hitstopFrames: number;
  superFlashFrames: number;
  p1: VRMFighterLike;
  p2: VRMFighterLike;
  projectiles: ProjectileState[];
  pinkClouds: PinkCloudZone[];
  hasActiveBladeProjectile?(ownerId: PlayerSlot): boolean;
  isFighterInPinkCloud?(f: VRMFighterLike): boolean;
}

/** Squash & stretch 2D reutilise pour le scale du pivot 3D (vfx2d.fighterFx). */
interface FighterFxState {
  scaleX: number;
  scaleY: number;
}

/** Progression de chargement emise vers le HUD. */
export interface LoadProgress {
  pct: number;
  label: string;
  done: boolean;
  failed: boolean;
}

export type ProgressCallback = (p: LoadProgress) => void;

/** Options de telechargement avec barre de progression. */
interface ProgressOpts {
  start: number;
  end: number;
  label: string;
}

/** Reglages d'eclairage du stage (setStageLighting). */
interface StageLightingConfig {
  keyColor?: THREE.ColorRepresentation;
  keyIntensity?: number;
  ambientColor?: THREE.ColorRepresentation;
  ambientIntensity?: number;
  rimColor?: THREE.ColorRepresentation;
  rimIntensity?: number;
}

/**
 * Materiau de mesh VRM avec les champs utilises par le feedback visuel.
 * (THREE.Material ne declare pas color/emissive : ils existent sur les
 * sous-classes concretes des modeles VRM — d'ou ce raffinement de type.)
 */
interface VRMFeedbackMaterial extends THREE.Material {
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  opacity: number;
}

interface BaseColorEntry {
  mat: VRMFeedbackMaterial;
  color: THREE.Color;
  emissive: THREE.Color | null;
  emissiveIntensity: number;
}

/** Etat physique/visuel du compagnon Bimi d'Aaren. */
interface BimiState {
  initialized: boolean;
  time: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  alpha: number;
  blinkTimer: number;
  blinkProg: number;
  blinkCount: number;
  prevWorldX: number;
  prevWorldY: number;
  wasKoglog: boolean;
  wasShield: boolean;
  wasBite: boolean;
  wasTrampoline: boolean;
  peelOutTimer: number;
  koglogMaskScale: number;
}

/** Options de construction d'un VRMFighterActor. */
interface VRMFighterActorOptions {
  isCompanion?: boolean;
  isMirrorP2?: boolean;
  sonyaFx3d?: SonyaFX3DManager | null;
  charlotteFx3d?: CharlotteFX3DManager | null;
  yuFx3d?: YuFX3DManager | null;
  aarenFx3d?: AarenFX3DManager | null;
}

/**
 * Contrat commun du compagnon Charles (VRMFighterActor 'charles' OU repli
 * mannequin) : renderFrame branche sur la presence optionnelle de update() /
 * setVisualFeedback().
 */
interface CompanionActorLike {
  root: THREE.Group;
  updateAsCompanion(
    f: VRMFighterLike,
    opp: VRMFighterLike | null,
    engine: VRMEngineLike,
    dt: number,
    C: StageConstants
  ): void;
  setVisualFeedback?(hitFlash: boolean, invulnTintHex?: number): void;
  update?(
    f: VRMFighterLike,
    opp: VRMFighterLike | null,
    engine: VRMEngineLike,
    fx: FighterFxState | null,
    hitJitterX: number,
    dt: number,
    C: StageConstants
  ): void;
}

type StageActor = VRMFighterActor | CompanionActorLike;

/** Trio de clones VRM Renard d'un joueur Yu. */
interface YuFoxTrio {
  clone: VRMYuFoxCloneActor | null;
  decoy: VRMYuFoxCloneActor | null;
  ghost: VRMYuFoxCloneActor | null;
}

const PIXELS_PER_METER = 114;
const CAMERA_FOV_DEG = 18;
const SOLE_HEIGHT_METERS = 0.056; // Epaisseur de la semelle (toe -> sol)
const BASE_YAW = Math.PI * 0.43;  // Profil 3/4 dynamique facon Smash Bros / SF6

const MODEL_PATHS: Record<string, string> = {
  sonya: 'assets/models/SonyaV2.opt.vrm',
  charlotte: 'assets/models/CharlotteV1.opt.vrm',
  charles: 'assets/models/CharlesV1.opt.vrm',
  yu: 'assets/models/YUV1.opt.vrm',
  aaren: 'assets/models/Aaren.opt.vrm',
};

const MODEL_FALLBACK_PATHS: Record<string, string> = {
  sonya: 'assets/models/SonyaV2.vrm',
  charlotte: 'assets/models/CharlotteV1.vrm',
  charles: 'assets/models/CharlesV1.vrm',
  yu: 'assets/models/YUV1.vrm',
  aaren: 'assets/models/Aaren.vrm',
};

const ANIM_LIB_PATH = 'assets/animations/ual_combat.glb';
const ANIM_LIB_FALLBACK_PATH = 'assets/animations/ual_combat.glb';

// FX 3D (arc + fleches + masques animaux sculptes dans Blender, un jeu de meshes par masque)
const YU_BOW_PATH = 'assets/models/yu_bow.glb';
const YU_ARROW_PATH = 'assets/models/yu_arrow.glb';
const YU_MASKS_PATH = 'assets/models/yu_masks.glb';

// Placement du masque animal sur le visage de Yu, en METRES le long des axes
// LOCAUX de l'os head (cales sur le vrai modele YUV1.opt.vrm : l'os head siege
// a l'arriere de la boite cranienne, le nez est a ~0,174 m devant lui et les
// yeux a ~0,17 m ; la cavite de la coque du masque fait ~0,028 m) :
// - avant : le nez du modele affleure l'interieur du masque (ni enfonce, ni flottant),
// - haut : le museau du masque tombe au niveau bouche/menton, ses yeux sur les yeux.
const YU_MASK_FACE_FWD_M = 0.148;
const YU_MASK_FACE_UP_M = 0.066;

async function yieldToMain(): Promise<void> {
  // `scheduler` est un global navigateur optionnel (Scheduler.yield, Chrome) :
  // on y accede via globalThis pour rester compatible avec le typage strict DOM.
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<unknown> } }).scheduler;
  if (sched && typeof sched.yield === 'function') {
    await sched.yield();
    return;
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// Sonya, Charlotte et Yu sont rendus en VRM 3D temps reel (personnage legacy 2D supprimé).
const SUPPORTED_VRM_CHARS = new Set<string>(['sonya', 'charlotte', 'yu', 'aaren']);

// Correspondance exacte des 52 os humains de ual_standard.gltf (Rigify) vers VRM 1.0 Humanoid
const UAL_TO_VRM_BONES: Record<string, VRMHumanBoneName> = {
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
const NEEDED_CLIPS: string[] = [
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
//   src/clips_sonya.mjs / src/clips_charlotte.mjs / src/clips_yu.mjs
// Aucun clip de coup n'est partage entre deux personnages (verifie par les tests).
const MOVE_MOCAP_MAP: Record<string, MoveClipSpec> = { ...SONYA_MOVE_MAP, ...CHARLOTTE_MOVE_MAP, ...YU_MOVE_MAP };
Object.assign(MOVE_MOCAP_MAP, AAREN_MOVE_MAP);

const IN_PLACE_CLIPS = new Set<string>(['Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Roll', 'Crouch_Idle_Loop']);

/**
 * Retargete un AnimationClip de ual_standard.gltf vers les os normalises d'un VRM 1.0.
 */
function retargetUALClipToVRM(clip: THREE.AnimationClip, srcScene: THREE.Object3D, vrm: VRM): THREE.AnimationClip | null {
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
function createFallbackMicrophoneProp(): THREE.Group {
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
 * Fallback procedural de l'arc de Yu si YuFX3DManager n'est pas disponible
 * (memes proportions que yu_bow.glb : 1.50 m, courbure vers l'avant).
 */
function createFallbackBowProp(): THREE.Group {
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
function createFallbackMaskProp(mask = 'bear'): THREE.Group {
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
function createFallbackHeavyArrowProp(): THREE.Group {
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
function createFallbackNockedArrowProp(): THREE.Group {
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
function createClipsForChar(charId: string, vrm: VRM): THREE.AnimationClip[] {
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
class StylizedMannequinCompanionActor implements CompanionActorLike {
  charId: string;
  vrm: VRM | null;
  root: THREE.Group;
  pivot: THREE.Group;
  lookTarget: THREE.Object3D;
  armPivot: THREE.Group;
  currentYaw: number;

  constructor(charlotteFx3d: CharlotteFX3DManager | null) {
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

  updateAsCompanion(f: VRMFighterLike, _opp: VRMFighterLike | null, engine: VRMEngineLike, dt: number, C: StageConstants): void {
    // doubleX est toujours renseigne quand updateAsCompanion est appele (doubleTimer > 0)
    const worldX = (f.doubleX! - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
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
class VRMFighterActor implements CompanionActorLike {
  charId: string;
  vrm: VRM;
  isCompanion: boolean;
  _sonyaFx3d: SonyaFX3DManager | null;
  _charlotteFx3d: CharlotteFX3DManager | null;
  _yuFx3d: YuFX3DManager | null;
  _aarenFx3d: AarenFX3DManager | null;

  root: THREE.Group;
  pivot: THREE.Group;

  _baseColors: BaseColorEntry[];
  _origMaterials: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  _koglogActive: boolean;
  _koglogMat: THREE.MeshStandardMaterial | null;
  _koglogEyeMat: THREE.MeshStandardMaterial | null;
  _koglogMatArrays: Map<THREE.Mesh, THREE.Material[]>;
  _mirrorTinted: boolean;
  _hitFlashActive: boolean;
  _invulnTintHex: number;
  _tmpColor: THREE.Color;

  _toeL: THREE.Object3D | null;
  _toeR: THREE.Object3D | null;

  micGroup: THREE.Group | null;
  bladeCombined: THREE.Group | null;
  bladeHalfA: THREE.Group | null;
  bladeHalfLeft: THREE.Group | null;
  charlesBlade: THREE.Group | null;
  bowProp: THREE.Group | null;
  heavyArrowProp: THREE.Group | null;
  nockedArrowProp: THREE.Group | null;
  bimiProp: THREE.Group | null;
  koglogMaskProp: THREE.Group | null;
  yuMaskProp: THREE.Group | null = null;
  _maskPropIndex: number = -1;
  _nockedMask: string = '';
  _bowMask: string;
  _tmpBowVec: THREE.Vector3;

  _tmpHeadQuat: THREE.Quaternion;
  _tmpPivotQuat: THREE.Quaternion;
  _tmpMaskPos: THREE.Vector3;
  _tmpMaskFwd: THREE.Vector3;
  _tmpMaskUp: THREE.Vector3;
  _tmpNockA: THREE.Vector3;
  _tmpNockB: THREE.Vector3;
  _nockAxis: THREE.Vector3;

  lookTarget: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  currentActionName: string | null;
  currentAction: THREE.AnimationAction | null;
  currentYaw: number;
  landBlendTimer: number;
  wasGrounded: boolean;
  blinkTimer: number;
  blinkProgress: number;
  groundOffsetY: number;
  _tmpToeL: THREE.Vector3;
  _tmpToeR: THREE.Vector3;
  _tmpBimiOpp: THREE.Vector3;
  _tmpBimiHand: THREE.Vector3;
  _bimiState: BimiState;

  constructor(charId: string, vrm: VRM, ualGltf: GLTF, options: VRMFighterActorOptions = {}) {
    this.charId = charId;
    this.vrm = vrm;
    this.isCompanion = Boolean(options.isCompanion);
    this._sonyaFx3d = options.sonyaFx3d || null;
    this._charlotteFx3d = options.charlotteFx3d || null;
    this._yuFx3d = options.yuFx3d || null;
    this._aarenFx3d = options.aarenFx3d || null;

    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.pivot.add(vrm.scene);

    // Sauvegarde des couleurs originales pour basculer proprement la teinte miroir P2, hit flash et invulnerabilite
    this._baseColors = [];
    this._origMaterials = new Map();
    this._koglogActive = false;
    this._koglogMat = null;
    this._koglogEyeMat = null;
    this._koglogMatArrays = new Map();
    this._mirrorTinted = false;
    this._hitFlashActive = false;
    this._invulnTintHex = 0;
    this._tmpColor = new THREE.Color();
    vrm.scene.traverse((obj) => {
      // isMesh n'existe que sur THREE.Mesh (et sous-classes : SkinnedMesh...) ;
      // instanceof est l'equivalent type-safe du test obj.isMesh du module JS.
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      this._origMaterials.set(obj, obj.material);
      const mats = (Array.isArray(obj.material) ? obj.material : [obj.material]) as VRMFeedbackMaterial[];
      for (const m of mats) {
        if (m.color) {
          this._baseColors.push({
            mat: m,
            color: m.color.clone(),
            emissive: m.emissive ? m.emissive.clone() : null,
            emissiveIntensity: m.emissiveIntensity !== undefined ? m.emissiveIntensity : 0,
          });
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

    // Cache des os frequemment lus par frame (zero lookup repetitif)
    this._toeL = vrm.humanoid.getRawBoneNode('leftToes');
    this._toeR = vrm.humanoid.getRawBoneNode('rightToes');

    // Attachement des armes 3D dans les mains (rightHand / leftHand)
    this.micGroup = null;
    this.bladeCombined = null;
    this.bladeHalfA = null;
    this.bladeHalfLeft = null;
    this.charlesBlade = null;
    this.bowProp = null;
    this.heavyArrowProp = null;
    this.nockedArrowProp = null;
    this.bimiProp = null;
    this.koglogMaskProp = null;
    this._bowMask = '';
    this._tmpBowVec = new THREE.Vector3();
    this._attachProps();

    // Masque animal solidaire de la tete : reperes temporaires. Le masque est
    // aligne DIRECTEMENT sur le repere reel de l'os head (getWorldQuaternion
    // ramene dans le repere du pivot), sans passer par une pose de repos.
    this._tmpHeadQuat = new THREE.Quaternion();
    this._tmpPivotQuat = new THREE.Quaternion();
    this._tmpMaskPos = new THREE.Vector3();
    this._tmpMaskFwd = new THREE.Vector3();
    this._tmpMaskUp = new THREE.Vector3();
    this._tmpNockA = new THREE.Vector3();
    this._tmpNockB = new THREE.Vector3();
    this._nockAxis = new THREE.Vector3(1, 0, 0);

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

    // Set d'animations EXCLUSIF au personnage : chaque coup a son propre clip,
    // construit depuis le module d'animation du personnage (src/clips_<char>.mjs).
    for (const charClip of createClipsForChar(this.charId, vrm)) {
      const action = this.mixer.clipAction(charClip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      this.actions[charClip.name] = action;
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
    this._tmpBimiOpp = new THREE.Vector3();
    this._tmpBimiHand = new THREE.Vector3();
    this._bimiState = {
      initialized: false,
      time: 0,
      x: 0.06,
      y: 1.32,
      z: -0.24,
      vx: 0,
      vy: 0,
      vz: 0,
      sx: 0.84,
      sy: 0.84,
      sz: 0.84,
      rx: 0,
      ry: 0,
      rz: 0,
      alpha: 1,
      blinkTimer: 2.2,
      blinkProg: 0,
      blinkCount: 0,
      prevWorldX: 0,
      prevWorldY: 0,
      wasKoglog: false,
      wasShield: false,
      wasBite: false,
      wasTrampoline: false,
      peelOutTimer: 0,
      koglogMaskScale: 0,
    };

    this._playAction('Sword_Idle', 0.0, true);
  }

  _attachProps(): void {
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
    } else if (this.charId === 'yu') {
      // L'arc est un prop dynamique : il est replace chaque frame sur la vraie main
      // gauche VRM (os leftHand), dans le repere du pivot pour suivre l'orientation.
      this.bowProp = this._yuFx3d
        ? this._yuFx3d.createBowProp('bear')
        : createFallbackBowProp();
      this._bowMask = 'bear';
      this.pivot.add(this.bowProp);

      // Fleche lourde du masque Ours : glissee dans le dos (os poitrine) et rendue
      // visible des que la recharge est terminee (spec : elle apparait quand rechargee).
      this.heavyArrowProp = this._yuFx3d
        ? this._yuFx3d.createHeavyArrowProp()
        : createFallbackHeavyArrowProp();
      this.heavyArrowProp.position.set(0.02, -0.04, -0.16);
      this.heavyArrowProp.rotation.set(0.2, 0.0, 1.05);
      this.heavyArrowProp.visible = false;
      const chestBone =
        this.vrm.humanoid.getNormalizedBoneNode('chest') ||
        this.vrm.humanoid.getRawBoneNode('chest') ||
        this.vrm.humanoid.getNormalizedBoneNode('spine');
      // Masque animal porte sur le visage : prop 3D replace chaque frame sur la tete
      this.yuMaskProp = this._yuFx3d
        ? this._yuFx3d.createMaskProp('bear')
        : createFallbackMaskProp('bear');
      this.yuMaskProp.visible = false;
      this._maskPropIndex = -1;
      this.pivot.add(this.yuMaskProp);

      // Fleche encochee sur la corde : visible pendant le startup des coups a arc
      this.nockedArrowProp = this._yuFx3d
        ? this._yuFx3d.createArrowProp('normal')
        : createFallbackNockedArrowProp();
      this.nockedArrowProp.visible = false;
      this._nockedMask = 'normal';
      this.pivot.add(this.nockedArrowProp);

      if (chestBone) chestBone.add(this.heavyArrowProp);
      else this.pivot.add(this.heavyArrowProp);
    } else if (this.charId === 'aaren') {
      if (this._aarenFx3d) {
        this.bimiProp = this._aarenFx3d.createBimiCompanionProp();
        if (typeof this._aarenFx3d.createKoglogMaskProp === 'function') {
          this.koglogMaskProp = this._aarenFx3d.createKoglogMaskProp();
        }
      } else {
        this.bimiProp = new THREE.Group();
        const bBody = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0x2a144a, emissive: 0x6b21a8, emissiveIntensity: 0.7 })
        );
        this.bimiProp.add(bBody);
      }
      this.pivot.add(this.bimiProp);
      if (this.koglogMaskProp) {
        this.koglogMaskProp.visible = false;
        this.pivot.add(this.koglogMaskProp);
      }
    }
  }

  refreshAarenProps(aarenFx3d: AarenFX3DManager | null): void {
    if (!aarenFx3d || this.charId !== 'aaren') return;
    this._aarenFx3d = aarenFx3d;
    if (this.bimiProp && this.bimiProp.parent) {
      this.bimiProp.parent.remove(this.bimiProp);
    }
    this.bimiProp = aarenFx3d.createBimiCompanionProp();
    this.pivot.add(this.bimiProp);
    if (this.koglogMaskProp && this.koglogMaskProp.parent) {
      this.koglogMaskProp.parent.remove(this.koglogMaskProp);
    }
    if (typeof aarenFx3d.createKoglogMaskProp === 'function') {
      this.koglogMaskProp = aarenFx3d.createKoglogMaskProp();
      this.koglogMaskProp.visible = false;
      this.pivot.add(this.koglogMaskProp);
    }
    if (this._bimiState) {
      this._bimiState.initialized = false;
    }
  }

  /**
   * Re-attache les props Blender de Charlotte/Charles si charlotte_fx.glb vient juste d'etre charge.
   */
  refreshCharlotteProps(charlotteFx3d: CharlotteFX3DManager | null): void {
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

  /**
   * Re-attache les props Blender de Yu si yu_bow.glb vient juste d'etre charge.
   */
  refreshYuProps(yuFx3d: YuFX3DManager | null): void {
    if (!yuFx3d || this.charId !== 'yu') return;
    this._yuFx3d = yuFx3d;
    if (this.bowProp && this.bowProp.parent) this.bowProp.parent.remove(this.bowProp);
    this.bowProp = yuFx3d.createBowProp(this._bowMask || 'bear');
    this.pivot.add(this.bowProp);

    if (this.heavyArrowProp) {
      const parent = this.heavyArrowProp.parent;
      const wasVisible = this.heavyArrowProp.visible;
      if (parent) parent.remove(this.heavyArrowProp);
      this.heavyArrowProp = yuFx3d.createHeavyArrowProp();
      this.heavyArrowProp.position.set(0.02, -0.04, -0.16);
      this.heavyArrowProp.rotation.set(0.2, 0.0, 1.05);
      this.heavyArrowProp.visible = wasVisible;
      (parent || this.pivot).add(this.heavyArrowProp);
    }

    // Masque porte sur le visage : reconstruit avec le vrai moteur FX
    if (this.yuMaskProp) {
      const maskParent = this.yuMaskProp.parent;
      const maskVisible = this.yuMaskProp.visible;
      if (maskParent) maskParent.remove(this.yuMaskProp);
      this.yuMaskProp = yuFx3d.createMaskProp(this._bowMask || 'bear');
      this.yuMaskProp.visible = maskVisible;
      this._maskPropIndex = -1;
      (maskParent || this.pivot).add(this.yuMaskProp);
    }

    // Fleche encochee : reconstruite avec le vrai moteur FX (masque actif conserve)
    if (this.nockedArrowProp) {
      const nockVisible = this.nockedArrowProp.visible;
      this._nockedMask = '';
      this._fillNockedArrow(this._bowMask || 'normal');
      this.nockedArrowProp.visible = nockVisible;
    }
  }

  /**
   * Replace l'arc sur la main gauche VRM, echange son masque (Ours/Loup/Aigle/Renard,
   * ou le style neutre « normal » quand Yu ne porte aucun masque) et incline l'arc
   * pendant l'armement pour accompagner la frame data du coup.
   */
  _updateYuBow(f: VRMFighterLike, engine: VRMEngineLike, C: StageConstants): void {
    if (!this.bowProp) return;

    const masks = (C && C.YU_MASKS) || ['bear', 'wolf', 'eagle', 'fox'];
    // Aucun masque porte (yuMask < 0) : arc et fleches en style neutre « normal »
    const maskIndex = typeof f.yuMask === 'number' ? f.yuMask : -1;
    const wornMask = maskIndex >= 0 && maskIndex < masks.length;
    const mask = wornMask ? masks[maskIndex] : 'normal';
    if (mask !== this._bowMask) {
      this._bowMask = mask;
      if (this._yuFx3d) this._yuFx3d.applyBowMask(this.bowProp, mask);
    }

    const hand = this.vrm.humanoid.getRawBoneNode('leftHand');
    if (hand) {
      // getWorldPosition() rafraichit toute la chaine d'ancetres (root -> pivot -> squelette),
      // donc pivot.worldToLocal() dispose deja de la matrice a jour : pas de passe complete.
      hand.getWorldPosition(this._tmpBowVec);
      this.pivot.worldToLocal(this._tmpBowVec);
      this.bowProp.position.copy(this._tmpBowVec);
    } else {
      this.bowProp.position.set(0.3, 1.2, 0.18);
    }

    // Inclinaison : arc redresse pendant l'armement, detente au relachement
    let tilt = 0.06;
    let yaw = -0.42;
    const atk = f.state === C.STATE.ATTACK && f.currentMove ? f.currentMove : null;
    const cfg = atk ? MOVE_MOCAP_MAP[atk.id] : null;
    if (cfg && cfg.bowDraw && atk) {
      const startup = Math.max(1, atk.startup);
      const windup = Math.min(1, Math.max(0, f.stateFrame / startup));
      const release = f.stateFrame >= startup ? 1 : 0;
      tilt = 0.06 - 0.34 * windup + 0.16 * release;
      yaw = -0.42 - 0.12 * windup;
    } else if (cfg && cfg.trapSet) {
      tilt = 0.5;
      yaw = -0.3;
    }
    this.bowProp.rotation.set(0, yaw, tilt);

    // Masque animal porte sur le visage
    this._updateYuMaskProp(f, C);

    // Fleche lourde dans le dos : visible des que la recharge du masque Ours est prete
    if (this.heavyArrowProp) {
      const recharge = (C && C.YU_HEAVY_ARROW_RECHARGE_FRAMES) || 540;
      const charge = f.yuHeavyCharge || 0;
      const charged = charge >= recharge;
      if (this.heavyArrowProp.visible !== charged) this.heavyArrowProp.visible = charged;
      // Pulsation douce une fois prete (lisibilite "recharge terminee")
      if (charged) {
        const phase = ((engine && engine.frame) || 0) * 0.09;
        this.heavyArrowProp.scale.setScalar(1 + Math.sin(phase) * 0.05);
      }
    }

    // Fleche encochee sur la corde pendant l'armement (startup des coups a arc)
    this._updateYuNockedArrow(f, atk, cfg, mask);
  }

  /**
   * Fleche encochee visible sur l'arc pendant l'armement : posee entre les deux
   * mains (milieu de la corde), alignee sur le vecteur rightHand -> leftHand et
   * teintee selon le masque actif (style neutre si aucun masque).
   */
  _updateYuNockedArrow(f: VRMFighterLike, atk: VRMActiveMove | null, cfg: MoveClipSpec | null, mask: string): void {
    const prop = this.nockedArrowProp;
    if (!prop) return;

    // Visible uniquement pendant le startup d'un coup qui arme l'arc
    const drawing = Boolean(atk && cfg && cfg.bowDraw && f.stateFrame < atk.startup);
    if (!drawing) {
      if (prop.visible) prop.visible = false;
      return;
    }

    const right = this.vrm.humanoid.getRawBoneNode('rightHand');
    const left = this.vrm.humanoid.getRawBoneNode('leftHand');
    if (!right || !left) {
      prop.visible = false;
      return;
    }

    // Teinte du masque actif : la fleche encochee suit l'arc (jamais dans la boucle chaude)
    if (this._nockedMask !== mask) {
      this._nockedMask = mask;
      this._fillNockedArrow(mask);
    }

    right.getWorldPosition(this._tmpNockA);
    left.getWorldPosition(this._tmpNockB);
    this.pivot.worldToLocal(this._tmpNockA);
    this.pivot.worldToLocal(this._tmpNockB);

    // Milieu de la corde, oriente de la main droite vers la main gauche
    this._tmpNockA.lerp(this._tmpNockB, 0.5);
    prop.position.copy(this._tmpNockA);
    this._tmpNockB.sub(this._tmpNockA);
    if (this._tmpNockB.lengthSq() > 1e-8) {
      this._tmpNockB.normalize();
      prop.quaternion.setFromUnitVectors(this._nockAxis, this._tmpNockB);
    }
    prop.visible = true;
  }

  /** Reconstruit la fleche encochee avec la geometrie du masque demande. */
  _fillNockedArrow(mask: string): void {
    const prop = this.nockedArrowProp;
    if (!prop) return;
    while (prop.children.length) prop.remove(prop.children[0]);
    const built = this._yuFx3d ? this._yuFx3d.createArrowProp(mask) : createFallbackNockedArrowProp();
    while (built.children.length) prop.add(built.children[0]);
    prop.visible = false;
  }

  /**
   * Pose le masque equipe sur le visage de Yu, ENTIEREMENT dans le repere reel
   * de l'os head (aucune annulation du yaw du pivot : le masque suit la direction
   * REELLE du visage, pas la camera — c'est ce qui le posait sur la joue avant).
   * - Orientation : headBone.getWorldQuaternion ramene dans le repere du pivot ;
   *   le masque est aligne sur les axes locaux de la tete (+Z VRM 1.0 = avant du
   *   visage, +Y = sommet du crane).
   * - Position : headBone.getWorldPosition ramene dans le pivot, puis translate
   *   le long des axes LOCAUX de l'os head vers le vrai centre du visage ( niveau
   *   nez/yeux, pas le cou) — offsets cales sur le modele reel YUV1.opt.vrm.
   * Le masque reste ainsi colle au visage, meme tete inclinee ou tir en cloche.
   * Aucun masque porte = prop cache.
   */
  _updateYuMaskProp(f: VRMFighterLike, C: StageConstants): void {
    if (!this.yuMaskProp) return;
    const masks = (C && C.YU_MASKS) || ['bear', 'wolf', 'eagle', 'fox'];
    const index = typeof f.yuMask === 'number' ? f.yuMask : -1;
    const worn = index >= 0 && index < masks.length;

    if (!worn) {
      if (this.yuMaskProp.visible) this.yuMaskProp.visible = false;
      return;
    }

    const mask = masks[index];
    if (this._maskPropIndex !== index) {
      this._maskPropIndex = index;
      if (this._yuFx3d) {
        this._yuFx3d.applyMaskToProp(this.yuMaskProp, mask);
      } else if (this.yuMaskProp.userData.yuMask !== mask) {
        const rebuilt = createFallbackMaskProp(mask);
        while (this.yuMaskProp.children.length) this.yuMaskProp.remove(this.yuMaskProp.children[0]);
        while (rebuilt.children.length) this.yuMaskProp.add(rebuilt.children[0]);
        this.yuMaskProp.userData.yuMask = mask;
      }
    }

    const headBone =
      this.vrm.humanoid.getRawBoneNode('head') || this.vrm.humanoid.getNormalizedBoneNode('head');

    if (headBone) {
      // Position : vraie position de l'os tete ramenee dans le repere du pivot
      headBone.getWorldPosition(this._tmpMaskPos);
      this.pivot.worldToLocal(this._tmpMaskPos);

      // Orientation : rotation reelle de l'os tete, convertie dans le repere du
      // pivot — SANS annuler this.currentYaw. Le masque regarde exactement la ou
      // regarde le visage (il suivait la camera avant, d'ou le masque sur la joue).
      headBone.getWorldQuaternion(this._tmpHeadQuat);
      this.pivot.getWorldQuaternion(this._tmpPivotQuat).invert();
      this._tmpHeadQuat.premultiply(this._tmpPivotQuat);
      this.yuMaskProp.quaternion.copy(this._tmpHeadQuat);

      // Decalage vers le vrai centre du visage, le long des axes LOCAUX de l'os
      // head : +Z = avant du visage (VRM 1.0), +Y = vers le nez/les yeux.
      this._tmpMaskFwd.set(0, 0, 1).applyQuaternion(this._tmpHeadQuat);
      this._tmpMaskUp.set(0, 1, 0).applyQuaternion(this._tmpHeadQuat);
      this._tmpMaskPos
        .addScaledVector(this._tmpMaskFwd, YU_MASK_FACE_FWD_M)
        .addScaledVector(this._tmpMaskUp, YU_MASK_FACE_UP_M);
    } else {
      // Repli sans os tete : position nominative d'un visage de combattante
      this._tmpMaskPos.set(0, 1.62, 0);
      this.yuMaskProp.quaternion.identity();
    }

    this.yuMaskProp.position.copy(this._tmpMaskPos);
    this.yuMaskProp.visible = true;

    // Un masque proche de la rupture clignote (0,5 s restantes)
    const yuMaskTimer = f.yuMaskTimer || 0;
    if (yuMaskTimer > 0 && yuMaskTimer < 30) {
      this.yuMaskProp.visible = Math.floor(yuMaskTimer / 3) % 2 === 0;
    }
  }

  _applyMaterialFeedback(): void {
    const hueShift = this.charId === 'charlotte' ? -0.07 : 0.09;
    const hitFlash = this._hitFlashActive;
    const invulnHex = this._invulnTintHex;
    if (invulnHex) {
      this._tmpColor.setHex(invulnHex);
    }
    if (this._koglogActive && this._koglogMat) {
      if (hitFlash) {
        this._koglogMat.color.setHex(0xffffff);
        this._koglogMat.emissive.setHex(0xffffff);
        this._koglogMat.emissiveIntensity = 0.75;
        if (this._koglogEyeMat) {
          this._koglogEyeMat.color.setHex(0xffffff);
          this._koglogEyeMat.emissive.setHex(0xffffff);
          this._koglogEyeMat.emissiveIntensity = 2.0;
        }
      } else if (invulnHex) {
        this._koglogMat.color.setHex(0x140b20);
        this._koglogMat.emissive.setHex(0x7e22ce);
        this._koglogMat.emissiveIntensity = 0.55;
        if (this._koglogEyeMat) {
          this._koglogEyeMat.color.setHex(0xfacc15);
          this._koglogEyeMat.emissive.setHex(0xfacc15);
          this._koglogEyeMat.emissiveIntensity = 1.85;
        }
      } else {
        this._koglogMat.color.setHex(0x140b20);
        this._koglogMat.emissive.setHex(0x2e1065);
        this._koglogMat.emissiveIntensity = 0.28;
        if (this._koglogEyeMat) {
          this._koglogEyeMat.color.setHex(0xfacc15);
          this._koglogEyeMat.emissive.setHex(0xfacc15);
          this._koglogEyeMat.emissiveIntensity = 1.85;
        }
      }
      return;
    }
    for (let i = 0; i < this._baseColors.length; i++) {
      const entry = this._baseColors[i];
      const mat = entry.mat;
      mat.color.copy(entry.color);
      if (this._mirrorTinted) {
        mat.color.offsetHSL(hueShift, 0.05, 0.0);
      }
      if (hitFlash) {
        mat.color.multiplyScalar(1.9);
      } else if (invulnHex) {
        mat.color.lerp(this._tmpColor, 0.35);
      }
      if (entry.emissive && mat.emissive) {
        if (hitFlash) {
          mat.emissive.setHex(0xffffff);
          if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = 0.55;
        } else if (invulnHex) {
          mat.emissive.copy(this._tmpColor);
          if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = 0.42;
        } else {
          mat.emissive.copy(entry.emissive);
          if (mat.emissiveIntensity !== undefined) mat.emissiveIntensity = entry.emissiveIntensity;
        }
      }
    }
  }

  setMirrorTint(enabled: boolean): void {
    const want = Boolean(enabled);
    if (this._mirrorTinted === want) return;
    this._mirrorTinted = want;
    this._applyMaterialFeedback();
  }

  setVisualFeedback(hitFlash: boolean, invulnTintHex = 0): void {
    const wantFlash = Boolean(hitFlash);
    const wantInvuln = invulnTintHex | 0;
    if (this._hitFlashActive === wantFlash && this._invulnTintHex === wantInvuln) return;
    this._hitFlashActive = wantFlash;
    this._invulnTintHex = wantInvuln;
    this._applyMaterialFeedback();
  }

  _isKoglogEyeMaterial(mat: THREE.Material | null, meshName: string, isSingleMat: boolean): boolean {
    const matName = (mat && mat.name) || '';
    if (/EyeIris|EyeHighlight/i.test(matName)) return true;
    if (/\beye\b/i.test(matName) && !/white|line|brow|lash/i.test(matName)) return true;
    if (isSingleMat && /eye/i.test(meshName || '') && !/white|line|brow|lash/i.test(meshName || '')) return true;
    return false;
  }

  setKoglogMode(enabled: boolean): void {
    const want = Boolean(enabled);
    if (this._koglogActive === want) return;
    this._koglogActive = want;
    if (want) {
      if (!this._koglogMat) {
        this._koglogMat = new THREE.MeshStandardMaterial({
          color: 0x140b20,
          emissive: 0x2e1065,
          emissiveIntensity: 0.28,
          roughness: 0.16,
          metalness: 0.25,
        });
      }
      if (!this._koglogEyeMat) {
        this._koglogEyeMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xfacc15,
          emissiveIntensity: 1.85,
          roughness: 0.15,
          metalness: 0.05,
        });
      }
      // Copies locales : le narrowing des proprietes this.* ne tient pas dans
      // les closures (map), on fige les materiaux Koglog dans des const.
      const koglogMat = this._koglogMat;
      const koglogEyeMat = this._koglogEyeMat;
      for (const [mesh, origMat] of this._origMaterials) {
        if (Array.isArray(origMat)) {
          let mapped = this._koglogMatArrays.get(mesh);
          if (!mapped) {
            mapped = origMat.map((m) =>
              this._isKoglogEyeMaterial(m, mesh.name, false) ? koglogEyeMat : koglogMat
            );
            this._koglogMatArrays.set(mesh, mapped);
          }
          mesh.material = mapped;
        } else {
          mesh.material = this._isKoglogEyeMaterial(origMat, mesh.name, true)
            ? koglogEyeMat
            : koglogMat;
        }
      }
      this._applyMaterialFeedback();
    } else {
      for (const [mesh, origMat] of this._origMaterials) {
        mesh.material = origMat;
      }
      this._applyMaterialFeedback();
    }
  }

  _updateAarenBimi(f: VRMFighterLike, opp: VRMFighterLike | null, engine: VRMEngineLike, dt = 1 / 60, C: StageConstants | null = null): void {
    const bs = this._bimiState;
    const stepDt = dt > 0 ? dt : 0;
    const frozen = Boolean(
      engine && ((engine.hitstopFrames || 0) > 0 || (engine.superFlashFrames || 0) > 0)
    );
    const bimiDt = frozen ? 0 : stepDt;
    if (bimiDt > 0) {
      bs.time += bimiDt;
    }
    const t = bs.time;

    const koglogOn = (f.aarenKoglogTimer || 0) > 0;
    if (this.koglogMaskProp) {
      this.koglogMaskProp.visible = koglogOn;
      if (koglogOn) {
        if (!bs.wasKoglog && bs.koglogMaskScale <= 0) {
          bs.koglogMaskScale = 0.35;
        }
        bs.koglogMaskScale = bimiDt > 0
          ? bs.koglogMaskScale + (1 - bs.koglogMaskScale) * (1 - Math.exp(-22 * bimiDt))
          : 1;
        this.koglogMaskProp.scale.setScalar(Math.max(0.25, bs.koglogMaskScale));
        const headBone =
          this.vrm.humanoid.getRawBoneNode('head') || this.vrm.humanoid.getNormalizedBoneNode('head');
        if (headBone) {
          headBone.getWorldPosition(this._tmpMaskPos);
          this.pivot.worldToLocal(this._tmpMaskPos);
          headBone.getWorldQuaternion(this._tmpHeadQuat);
          this.pivot.getWorldQuaternion(this._tmpPivotQuat).invert();
          this._tmpHeadQuat.premultiply(this._tmpPivotQuat);
          this.koglogMaskProp.quaternion.copy(this._tmpHeadQuat);
          this._tmpMaskFwd.set(0, 0, 1).applyQuaternion(this._tmpHeadQuat);
          this._tmpMaskUp.set(0, 1, 0).applyQuaternion(this._tmpHeadQuat);
          this._tmpMaskPos
            .addScaledVector(this._tmpMaskFwd, 0.095)
            .addScaledVector(this._tmpMaskUp, 0.045);
          this.koglogMaskProp.position.copy(this._tmpMaskPos);
        } else {
          this.koglogMaskProp.position.set(0, 1.32, 0.095);
          this.koglogMaskProp.quaternion.identity();
        }
      } else {
        bs.koglogMaskScale = 0;
      }
    }

    if (!this.bimiProp) return;
    const STATE = (C && C.STATE) || {
      IDLE: 'IDLE',
      ATTACK: 'ATTACK',
      HITSTUN: 'HITSTUN',
      BLOCKSTUN: 'BLOCKSTUN',
      KNOCKDOWN: 'KNOCKDOWN',
      KO: 'KO',
      VICTORY: 'VICTORY',
      SWALLOWED: 'SWALLOWED',
    };

    if (f.state === STATE.SWALLOWED) {
      this.bimiProp.visible = false;
      return;
    }

    // Dans le moteur currentMove est toujours un MoveDef avec un id non vide ;
    // `|| ''` preserve le comportement si l'id etait vide (comparaisons a false).
    const curMoveId: string | null = f.currentMove ? f.currentMove.id || '' : null;
    const sf = typeof f.stateFrame === 'number' ? f.stateFrame : f.moveFrame || 0;
    const oppSwallowed = Boolean(
      opp && opp.state === STATE.SWALLOWED && (opp.swallowOwnerId || opp.swallowBy) === f.id
    );
    const shieldActive = (f.aarenShieldFrames || 0) > 0;
    const biteActive = (f.state === STATE.ATTACK && curMoveId === 'aaren_counter_bite') || oppSwallowed;
    const trampStartup = f.state === STATE.ATTACK && curMoveId === 'aaren_special_trampoline';
    const engulfStartup = f.state === STATE.ATTACK && curMoveId === 'aaren_super_koglog' && !koglogOn;

    // Pendant Koglog Install actif : Bimi fusionne avec Aaren
    if (koglogOn) {
      bs.wasKoglog = true;
      bs.alpha = 0;
      this.bimiProp.visible = false;
      return;
    }

    // Sortie de Koglog : Bimi se decolle elastiquement du torse vers l'epaule
    if (bs.wasKoglog) {
      bs.wasKoglog = false;
      bs.peelOutTimer = 0.3;
      bs.x = 0.02;
      bs.y = 1.02;
      bs.z = 0.08;
      bs.vx = 0.45;
      bs.vy = 0.72;
      bs.vz = -1.95;
      bs.sx = 0.42;
      bs.sy = 0.42;
      bs.sz = 0.42;
      bs.alpha = 0.45;
    }
    if (bs.wasShield && !shieldActive) {
      bs.wasShield = false;
      bs.x = 0.04;
      bs.y = 0.86;
      bs.z = 0.26;
      bs.vx = 0.2;
      bs.vy = 0.48;
      bs.vz = -1.75;
      bs.alpha = 0.4;
    }
    if (bs.wasBite && !biteActive) {
      bs.wasBite = false;
      bs.x = 0.04;
      bs.y = 0.88;
      bs.z = 0.36;
      bs.vx = 0.12;
      bs.vy = 0.55;
      bs.vz = -1.9;
      bs.alpha = 0.4;
    }
    if (bs.wasTrampoline && !trampStartup) {
      bs.wasTrampoline = false;
      bs.x = 0.0;
      bs.y = 0.08;
      bs.z = -0.04;
      bs.vx = 0.14;
      bs.vy = 2.65;
      bs.vz = -0.75;
      bs.alpha = 0.45;
    }

    if (bs.peelOutTimer > 0 && bimiDt > 0) {
      bs.peelOutTimer = Math.max(0, bs.peelOutTimer - bimiDt);
    }

    // Epaule d'ancrage par defaut
    const shoulder =
      this.vrm.humanoid.getNormalizedBoneNode('leftShoulder') ||
      this.vrm.humanoid.getRawBoneNode('leftShoulder') ||
      this.vrm.humanoid.getNormalizedBoneNode('chest');
    let baseX = 0.06;
    let baseY = 1.32;
    let baseZ = -0.24;
    if (shoulder) {
      shoulder.getWorldPosition(this._tmpBowVec);
      this.pivot.worldToLocal(this._tmpBowVec);
      baseX = this._tmpBowVec.x + 0.06;
      baseY = this._tmpBowVec.y + 0.24;
      baseZ = this._tmpBowVec.z - 0.24;
    }

    // Respiration organique conservant le volume (scaleY <-> scaleXZ)
    const breath = Math.sin(t * 3.1);
    const breathBob = Math.sin(t * 2.4) * 0.032;
    const breathSy = 1.0 + breath * 0.055;
    const breathSxz = 1.0 / Math.sqrt(breathSy);

    let targetX = baseX;
    let targetY = baseY + breathBob;
    let targetZ = baseZ;
    let targetSx = 0.84 * breathSxz;
    let targetSy = 0.84 * breathSy;
    let targetSz = 0.84 * breathSxz;
    let targetAlpha = 1.0;
    let targetRx = 0;
    let targetRz = 0;
    let tailSway = 0.24;
    let eyeMult = 1.0;
    let hideNow = false;
    let fastSpring = false;

    // Transitions speciaux & etats expressifs
    if (shieldActive) {
      bs.wasShield = true;
      fastSpring = true;
      if (curMoveId === 'aaren_special_shield' && sf < 4) {
        targetX = 0.0;
        targetY = 0.86;
        targetZ = 0.26;
        targetSx = 1.25;
        targetSy = 1.25;
        targetSz = 0.9;
        targetAlpha = Math.max(0.05, 1 - sf / 4);
      } else {
        hideNow = true;
      }
    } else if (biteActive) {
      bs.wasBite = true;
      fastSpring = true;
      if (oppSwallowed || sf >= 3) {
        hideNow = true;
      } else {
        targetX = 0.0;
        targetY = 0.88;
        targetZ = 0.38;
        targetSx = 1.35;
        targetSy = 1.35;
        targetSz = 1.2;
        targetAlpha = Math.max(0.08, 1 - sf / 3);
      }
    } else if (trampStartup) {
      bs.wasTrampoline = true;
      fastSpring = true;
      targetX = 0.0;
      targetY = 0.08;
      targetZ = 0.04;
      targetSx = 1.42;
      targetSy = 0.42;
      targetSz = 1.42;
      targetAlpha = Math.max(0.15, 1 - sf / 3);
    } else if (engulfStartup) {
      fastSpring = true;
      const u = Math.min(1, sf / 7);
      targetX = 0.0;
      targetY = 1.04;
      targetZ = 0.05;
      targetSx = 0.95 + u * 0.72;
      targetSy = 0.95 + u * 0.72;
      targetSz = 0.95 + u * 0.65;
      targetAlpha = 1.0 - u * 0.25;
      tailSway = 0.48;
    } else if (f.state === STATE.KO) {
      targetX = baseX + 0.08;
      targetY = 0.12;
      targetZ = -0.28;
      targetSx = 1.18;
      targetSy = 0.34;
      targetSz = 1.18;
      eyeMult = 0.08;
      tailSway = 0.04;
    } else if (f.state === STATE.HITSTUN || f.state === STATE.BLOCKSTUN || f.state === STATE.KNOCKDOWN) {
      const wobble = Math.sin(t * 34);
      targetX = baseX + wobble * 0.04;
      targetY = baseY + 0.08;
      targetZ = baseZ - 0.06;
      const shockSy = 0.74 + Math.abs(wobble) * 0.14;
      const shockSxz = 0.88 / Math.sqrt(shockSy);
      targetSx = shockSxz;
      targetSy = shockSy;
      targetSz = shockSxz;
      targetRz = wobble * 0.22;
      eyeMult = 1.25;
      tailSway = 0.42;
    } else if (f.state === STATE.VICTORY) {
      targetX = baseX + Math.sin(t * 3.4) * 0.22;
      targetY = baseY + 0.14 + Math.abs(Math.sin(t * 5.2)) * 0.14;
      targetZ = baseZ + 0.06 + Math.cos(t * 3.4) * 0.12;
      const bounceSy = 0.84 * (1 + Math.sin(t * 10.4) * 0.14);
      targetSx = 0.84 * (1 / Math.sqrt(bounceSy / 0.84));
      targetSy = bounceSy;
      targetSz = targetSx;
      tailSway = 0.38;
    } else if (f.state === STATE.ATTACK && curMoveId) {
      const mv = f.currentMove && typeof f.currentMove === 'object' ? f.currentMove : null;
      const startup = (mv && mv.startup) || 5;
      const active = (mv && mv.active) || 4;
      const inStrike = sf >= startup && sf <= startup + active + 3;
      if (inStrike || curMoveId === 'aaren_special_spit' || curMoveId === 'aaren_special_counter') {
        fastSpring = true;
      }

      if (curMoveId === 'aaren_special_spit') {
        if (sf < startup) {
          // Gonflement sur place devant l'epaule avant le crachat
          targetX = 0.08;
          targetY = baseY - 0.06;
          targetZ = 0.22;
          targetSx = 1.18;
          targetSy = 1.12;
          targetSz = 1.18;
        } else if (sf < startup + 5) {
          // Recul compresse a l'ejection
          targetX = 0.06;
          targetY = baseY - 0.04;
          targetZ = 0.08;
          targetSx = 1.04;
          targetSy = 1.04;
          targetSz = 0.58;
          targetRx = -0.25;
        }
      } else if (curMoveId === 'aaren_special_counter') {
        // Bimi se pose en orbe pulsant sur la main tendue d'Aaren
        const leftHand = this.vrm.humanoid.getRawBoneNode('leftHand') || this.vrm.humanoid.getNormalizedBoneNode('leftHand');
        if (leftHand) {
          leftHand.getWorldPosition(this._tmpBimiHand);
          this.pivot.worldToLocal(this._tmpBimiHand);
          targetX = this._tmpBimiHand.x;
          targetY = this._tmpBimiHand.y + 0.1;
          targetZ = this._tmpBimiHand.z + 0.04;
        } else {
          targetX = 0.12;
          targetY = 0.94;
          targetZ = 0.34;
        }
        const orbPulse = 0.78 + Math.sin(t * 22) * 0.11;
        targetSx = orbPulse;
        targetSy = orbPulse;
        targetSz = orbPulse;
        tailSway = 0.45;
      } else if (curMoveId.startsWith('aaren_up_') || curMoveId === 'aaren_koglog_up') {
        if (inStrike) {
          targetX = 0.0;
          targetY = baseY + 0.36;
          targetZ = 0.16;
          targetSx = 0.76;
          targetSy = 1.18;
          targetSz = 0.76;
        } else if (sf < startup) {
          targetY = baseY - 0.12;
          targetZ = baseZ + 0.02;
        }
      } else if (curMoveId.startsWith('aaren_down_') || curMoveId === 'aaren_koglog_down') {
        if (inStrike) {
          targetX = 0.02;
          targetY = 0.16;
          targetZ = 0.34;
          targetSx = 1.12;
          targetSy = 0.54;
          targetSz = 1.18;
        } else if (sf < startup) {
          targetY = baseY - 0.18;
          targetZ = baseZ;
        }
      } else if (curMoveId.startsWith('aaren_side_') || curMoveId === 'aaren_koglog_side') {
        if (inStrike) {
          targetX = 0.06;
          targetY = baseY - 0.14;
          targetZ = 0.48;
          targetSx = 0.74;
          targetSy = 0.74;
          targetSz = 1.28;
        } else if (sf < startup) {
          targetZ = baseZ - 0.05;
        }
      } else if (curMoveId.startsWith('aaren_jump_')) {
        if (inStrike) {
          targetX = 0.04;
          targetY = baseY - 0.1;
          targetZ = 0.3;
          targetSx = 0.78;
          targetSy = 0.78;
          targetSz = 1.14;
        }
      } else if (inStrike) {
        // Normaux neutres : bondit vers l'avant par-dessus l'epaule
        targetX = 0.06;
        targetY = baseY + 0.04;
        targetZ = 0.28;
        targetSx = 0.78;
        targetSy = 0.78;
        targetSz = 1.18;
      } else if (sf < startup) {
        targetZ = baseZ - 0.04;
      }
    }

    if (hideNow) {
      bs.alpha = 0;
      this.bimiProp.visible = false;
      return;
    }

    this.bimiProp.visible = true;

    // Clignement periodique deterministe des yeux
    if (bimiDt > 0) {
      bs.blinkTimer -= bimiDt;
      if (bs.blinkTimer <= 0) {
        bs.blinkProg = 1.0;
        bs.blinkCount++;
        bs.blinkTimer = 2.6 + ((bs.blinkCount * 0.73) % 1.4);
      }
      if (bs.blinkProg > 0) {
        bs.blinkProg = Math.max(0, bs.blinkProg - bimiDt * 7.5);
      }
    }
    const blinkDip = bs.blinkProg > 0 ? 1 - Math.sin(bs.blinkProg * Math.PI) * 0.92 : 1;
    const eyeOpen = Math.max(0.06, Math.min(1.3, eyeMult * blinkDip));

    // Regard vers l'adversaire dans le repere du pivot
    let targetRy = 0;
    if (opp && C) {
      const oppWX = (opp.x - C.STAGE_WIDTH * 0.5) / PIXELS_PER_METER;
      const oppWY = (C.GROUND_Y - opp.y) / PIXELS_PER_METER + 1.05;
      this._tmpBimiOpp.set(oppWX, oppWY, 0);
      this.pivot.worldToLocal(this._tmpBimiOpp);
      const dx = this._tmpBimiOpp.x - bs.x;
      const dz = this._tmpBimiOpp.z - bs.z;
      if (dx * dx + dz * dz > 1e-4) {
        const yaw = Math.atan2(dx, dz);
        targetRy = Math.max(-0.65, Math.min(0.65, yaw));
      }
    }

    // Inertie de deplacement d'Aaren -> trainee organique derriere l'epaule
    const curWX = this.root.position.x;
    const curWY = this.root.position.y;
    if (!bs.initialized) {
      bs.x = targetX;
      bs.y = targetY;
      bs.z = targetZ;
      bs.vx = 0;
      bs.vy = 0;
      bs.vz = 0;
      bs.sx = targetSx;
      bs.sy = targetSy;
      bs.sz = targetSz;
      bs.rx = targetRx;
      bs.ry = targetRy;
      bs.rz = targetRz;
      bs.alpha = targetAlpha;
      bs.prevWorldX = curWX;
      bs.prevWorldY = curWY;
      bs.initialized = true;
    } else {
      const dxW = curWX - bs.prevWorldX;
      const dyW = curWY - bs.prevWorldY;
      bs.prevWorldX = curWX;
      bs.prevWorldY = curWY;
      if (Math.abs(dxW) < 1.2 && Math.abs(dyW) < 1.2) {
        const cy = Math.cos(this.currentYaw);
        const sy = Math.sin(this.currentYaw);
        bs.x -= dxW * cy * 0.45;
        bs.z -= dxW * sy * 0.45;
        bs.y -= dyW * 0.45;
      }

      if (bimiDt > 0) {
        const steps = bimiDt > 0.025 ? 2 : 1;
        const subDt = Math.min(0.025, bimiDt / steps);
        const stiff = fastSpring ? 620 : 210;
        const damp = fastSpring ? 38 : 22;
        for (let k = 0; k < steps; k++) {
          const ax = (targetX - bs.x) * stiff - bs.vx * damp;
          const ay = (targetY - bs.y) * stiff - bs.vy * damp;
          const az = (targetZ - bs.z) * stiff - bs.vz * damp;
          bs.vx += ax * subDt;
          bs.vy += ay * subDt;
          bs.vz += az * subDt;
          bs.x += bs.vx * subDt;
          bs.y += bs.vy * subDt;
          bs.z += bs.vz * subDt;
        }
        const kScale = 1 - Math.exp(-18 * bimiDt);
        const peelBoost = bs.peelOutTimer > 0 ? 1 + Math.sin((bs.peelOutTimer / 0.3) * Math.PI) * 0.28 : 1;
        bs.sx += (targetSx * peelBoost - bs.sx) * kScale;
        bs.sy += (targetSy * peelBoost - bs.sy) * kScale;
        bs.sz += (targetSz * peelBoost - bs.sz) * kScale;

        const velPitch = Math.max(-0.4, Math.min(0.4, bs.vz * 0.28));
        const velBank = Math.max(-0.4, Math.min(0.4, -bs.vx * 0.35));
        const kRot = 1 - Math.exp(-16 * bimiDt);
        bs.rx += (targetRx + velPitch - bs.rx) * kRot;
        bs.ry += (targetRy - bs.ry) * kRot;
        bs.rz += (targetRz + velBank - bs.rz) * kRot;
        bs.alpha += (targetAlpha - bs.alpha) * (1 - Math.exp(-22 * bimiDt));
      }
    }

    this.bimiProp.position.set(bs.x, bs.y, bs.z);
    this.bimiProp.scale.set(bs.sx, bs.sy, bs.sz);
    this.bimiProp.rotation.set(bs.rx, bs.ry, bs.rz);

    if (this._aarenFx3d && typeof this._aarenFx3d._setGroupAlpha === 'function') {
      this._aarenFx3d._setGroupAlpha(this.bimiProp, bs.alpha, 0);
    }

    const parts = this.bimiProp.userData && this.bimiProp.userData.bimiParts;
    if (parts) {
      const eyes = parts.eyes;
      for (let i = 0; i < eyes.length; i++) {
        const e = eyes[i];
        e.mesh.scale.y = e.baseScaleY * eyeOpen;
        if (e.centerY) {
          e.mesh.position.y = e.centerY * (1 - eyeOpen);
        }
      }
      const tails = parts.tails;
      for (let i = 0; i < tails.length; i++) {
        const tl = tails[i];
        tl.mesh.rotation.z = tl.baseRotZ + Math.sin(t * 4.8 + i * 1.1) * tailSway;
        tl.mesh.rotation.x = tl.baseRotX + Math.cos(t * 3.7 + i * 0.9) * (tailSway * 0.6);
      }
    }
  }

  _playAction(name: string, fadeSec = 0.1, reset = false): THREE.AnimationAction | null {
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

  _applyGroundClamp(shouldClamp: boolean, dt: number): void {
    if (shouldClamp) {
      const toeL = this._toeL;
      const toeR = this._toeR;
      if (toeL && toeR) {
        this.root.updateMatrixWorld(true);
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

  _updateCharlotteWeaponHands(f: VRMFighterLike, engine: VRMEngineLike, C: StageConstants): void {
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

  _computeAttackTimeWarping(act: THREE.AnimationAction, m: VRMActiveMove, cfg: MoveClipSpec, stateFrame: number): void {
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

  update(
    f: VRMFighterLike,
    opp: VRMFighterLike | null,
    engine: VRMEngineLike,
    fx: FighterFxState | null,
    hitJitterX: number,
    dt: number,
    C: StageConstants
  ): void {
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
      this.charlesBlade.visible = !bladeInFlight || Boolean(f.state === STATE.ATTACK && f.currentMove && f.currentMove.id === 'charlotte_special_pierce');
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

    // 10. Arc de Yu : replace sur la vraie main gauche apres APRES la mise a jour du squelette
    // (mixer + spring bones), pour zero latence entre la main et l'arme.
    if (this.charId === 'yu') {
      this._updateYuBow(f, engine, C);
    } else if (this.charId === 'aaren') {
      this.setKoglogMode((f.aarenKoglogTimer || 0) > 0);
      this._updateAarenBimi(f, opp, engine, dt, C);
    }
  }

  /**
   * Mise a jour de Charlotte lorsqu'elle danse en retrait pour buffer Charles (10s).
   * - Positionnee a (f.doubleX, GROUND_Y, z = 0) bien separee de Charles pour une lisibilite parfaite !
   * - Joue Dance_Loop en tenant sa demi-lame A et regarde le combat.
   */
  updateAsBuffDancer(f: VRMFighterLike, opp: VRMFighterLike | null, engine: VRMEngineLike, dt: number, C: StageConstants): void {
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
  updateAsCompanion(f: VRMFighterLike, opp: VRMFighterLike | null, engine: VRMEngineLike, dt: number, C: StageConstants): void {
    this.update(f, opp, engine, null, 0, dt, C);
  }

  _updateExpressions(f: VRMFighterLike, engine: VRMEngineLike, dt: number, C: StageConstants): void {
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
      } else if (cfg && cfg.maskPose) {
        happy = 0.72;
        aa = 0.5;
      } else if (cfg && cfg.bowDraw) {
        // Concentration d'archère : sourcils fronces, levres pincees, zero cri
        angry = 0.5 + (f.stateFrame >= f.currentMove.startup ? 0.28 : 0);
        aa = f.stateFrame >= f.currentMove.startup ? 0.16 : 0;
      } else if (cfg && cfg.trapSet) {
        angry = 0.62;
        aa = 0.12;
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

// =========================================================================
// Clones hologrammes orange de Yu (entites du masque Renard)
// =========================================================================
/**
 * Materiau hologramme orange transparent applique a TOUS les meshes d'un clone
 * VRM de Yu (corps, arc Renard, masque Renard).
 */
const YU_CLONE_HOLO = {
  color: 0xf97316,
  emissive: 0xea580c,
  emissiveIntensity: 0.65,
  opacity: 0.52,
};

/**
 * Vrai clone VRM de Yu pour les entites du masque Renard :
 * - 'clone' (Renard Cote) : pose d'archeresse MENACANTE figee, arc plein
 *   armement, fondu d'opacite sur framesLeft ;
 * - 'decoy' (Renard Bas) : pose d'archeresse EN GARDE figee, leger pulse
 *   d'opacite ;
 * - 'ghost' (Renard Haut) : UN SEUL modele, strictement IMMOBILE a son point
 *   de spawn, pose de tir a l'arc animee sur shotIn (armement progressif vers
 *   la prochaine salve, detente nette au tir pendant les 5 s).
 * Modele : le vrai YUV1 (ArrayBuffer deja en cache, aucun re-telechargement),
 * re-teint en hologramme orange transparent, arc orange en main gauche et
 * masque Renard sur le visage. Pose procedurale sur les os normalises VRM 1.0
 * (les clips dedies de clips_yu.mjs arrivent au Lot D) ; les props sont
 * repositionnes APRES vrm.update(), comme pour tout acteur 3D du projet.
 */
class VRMYuFoxCloneActor {
  kind: string;
  vrm: VRM;
  root: THREE.Group;
  pivot: THREE.Group;
  holoMat: THREE.MeshStandardMaterial;
  bowProp: THREE.Group;
  maskProp: THREE.Group;
  _tmpBowVec: THREE.Vector3;
  _tmpMaskPos: THREE.Vector3;
  _tmpHeadQuat: THREE.Quaternion;
  _tmpPivotQuat: THREE.Quaternion;
  _tmpMaskFwd: THREE.Vector3;
  _tmpMaskUp: THREE.Vector3;
  _clock: number;
  _restArm: Record<string, { bone: THREE.Object3D; restQuat: THREE.Quaternion; dirParent: THREE.Vector3 }>;
  _tmpParentQuat: THREE.Quaternion;
  _tmpTargetDir: THREE.Vector3;
  _tmpAlign: THREE.Quaternion;
  _tmpNudgeEuler: THREE.Euler;
  _tmpNudgeQuat: THREE.Quaternion;
  _tmpModelQuat: THREE.Quaternion;
  _tmpModelDir: THREE.Vector3;

  constructor(kind: string, vrm: VRM, yuFx3d: YuFX3DManager | null) {
    this.kind = kind;
    this.vrm = vrm;

    this.root = new THREE.Group();
    this.root.name = `YuFoxClone_${kind}`;
    this.root.visible = false;
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.pivot.add(vrm.scene);

    // Un materiau hologramme PAR clone : l'opacite est pilotee individuellement
    this.holoMat = new THREE.MeshStandardMaterial({
      color: YU_CLONE_HOLO.color,
      emissive: YU_CLONE_HOLO.emissive,
      emissiveIntensity: YU_CLONE_HOLO.emissiveIntensity,
      transparent: true,
      opacity: YU_CLONE_HOLO.opacity,
      depthWrite: false,
    });
    vrm.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.material = this.holoMat;
    });

    // Arc Renard orange transparent en main gauche + masque Renard sur le
    // visage : memes props Blender que Yu, re-teintes en hologramme.
    this.bowProp = yuFx3d ? yuFx3d.createBowProp('fox') : createFallbackBowProp();
    this.maskProp = yuFx3d ? yuFx3d.createMaskProp('fox') : createFallbackMaskProp('fox');
    this._tintHologram(this.bowProp);
    this._tintHologram(this.maskProp);
    this.pivot.add(this.bowProp);
    this.pivot.add(this.maskProp);

    // Repres temporaires : zero allocation dans la boucle de rendu
    this._tmpBowVec = new THREE.Vector3();
    this._tmpMaskPos = new THREE.Vector3();
    this._tmpHeadQuat = new THREE.Quaternion();
    this._tmpPivotQuat = new THREE.Quaternion();
    this._tmpMaskFwd = new THREE.Vector3();
    this._tmpMaskUp = new THREE.Vector3();
    this._clock = 0;

    // Directions bind des os des bras (pour la pose d'archeresse par alignement,
    // valide sur tout rig : on pointe un os vers une direction cible en espace
    // scene, quelle que soit l'orientation locale de ses axes).
    this._restArm = Object.create(null) as Record<string, { bone: THREE.Object3D; restQuat: THREE.Quaternion; dirParent: THREE.Vector3 }>;
    this._tmpParentQuat = new THREE.Quaternion();
    this._tmpTargetDir = new THREE.Vector3();
    this._tmpAlign = new THREE.Quaternion();
    this._tmpNudgeEuler = new THREE.Euler();
    this._tmpNudgeQuat = new THREE.Quaternion();
    this._tmpModelQuat = new THREE.Quaternion();
    this._tmpModelDir = new THREE.Vector3();
    this._cacheRestDir('leftUpperArm', 'leftLowerArm');
    this._cacheRestDir('leftLowerArm', 'leftHand');
    this._cacheRestDir('rightUpperArm', 'rightLowerArm');
    this._cacheRestDir('rightLowerArm', 'rightHand');

    // Pose figee selon le type de clone (le ghost s'anime ensuite sur shotIn)
    this._poseArcher(kind === "clone" ? 1 : 0);
  }

  /** Applique le materiau hologramme orange a tous les meshes d'un prop. */
  _tintHologram(prop: THREE.Object3D): void {
    prop.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.material = this.holoMat;
    });
  }

  /**
   * Met en cache la direction bind d'un os (vers son fils) dans le repere de
   * son parent : sert de base a _alignBone quelle que soit l'orientation des
   * axes locaux du rig (UAL comme VRM 1.0 normalise).
   */
  _cacheRestDir(boneName: VRMHumanBoneName, childName: VRMHumanBoneName): void {
    const humanoid = this.vrm.humanoid;
    if (!humanoid) return;
    const bone = humanoid.getNormalizedBoneNode(boneName);
    const child = humanoid.getNormalizedBoneNode(childName);
    if (!bone || !child || !bone.parent) return;
    this.root.updateMatrixWorld(true);
    const dirWorld = bone.getWorldPosition(new THREE.Vector3());
    child.getWorldPosition(dirWorld);
    // dirWorld = position monde du fils ; direction os -> fils dans le repere parent au repos
    const bonePos = bone.getWorldPosition(new THREE.Vector3());
    dirWorld.sub(bonePos).normalize();
    const parentQuat = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    dirWorld.applyQuaternion(parentQuat);
    this._restArm[boneName] = {
      bone,
      restQuat: bone.quaternion.clone(),
      dirParent: dirWorld.clone(),
    };
  }

  /** Pointe un os vers une direction cible exprimee en espace scene. */
  _alignBone(name: string, tx: number, ty: number, tz: number): void {
    const entry = this._restArm[name];
    if (!entry || !entry.bone.parent) return;
    entry.bone.parent.getWorldQuaternion(this._tmpParentQuat);
    this._tmpTargetDir.set(tx, ty, tz).applyQuaternion(this._tmpParentQuat.invert());
    if (this._tmpTargetDir.lengthSq() < 1e-8) return;
    this._tmpTargetDir.normalize();
    this._tmpAlign.setFromUnitVectors(entry.dirParent, this._tmpTargetDir);
    entry.bone.quaternion.copy(this._tmpAlign).multiply(entry.restQuat);
  }

  /** Petite rotation relative additive (buste, jambes) par rapport au repos. */
  _nudgeBone(name: VRMHumanBoneName, x: number, y: number, z: number): void {
    const humanoid = this.vrm.humanoid;
    if (!humanoid) return;
    const bone = humanoid.getNormalizedBoneNode(name);
    if (!bone) return;
    if (!bone.userData.yuCloneRest) bone.userData.yuCloneRest = bone.quaternion.clone();
    this._tmpNudgeEuler.set(x, y, z, 'YXZ');
    this._tmpNudgeQuat.setFromEuler(this._tmpNudgeEuler);
    bone.quaternion.copy(bone.userData.yuCloneRest).multiply(this._tmpNudgeQuat);
  }

  /**
   * Pose d'archeresse procedurale, definie en espace MODELE (+Z avant, +Y
   * haut, +X cote gauche) : la MEME pose corporelle sert les deux facings,
   * seul le pivot tourne de +/- BASE_YAW — exactement le contrat des clips
   * UAL du jeu (aucun miroir). draw = 0 (garde / detente) -> 1 (plein
   * armement : bras d'arc tendu vers l'avant, coude de corde tire vers
   * l'arriere, main ramenee a la joue).
   */
  _poseArcher(draw: number): void {
    const d = Math.max(0, Math.min(1, draw));

    // Buste d'archeresse : epaules bladees, stance de tir (torsions legères)
    this._nudgeBone('hips', 0.02, -0.14, 0.03);
    this._nudgeBone('spine', 0.05, -0.1, 0.02);
    this._nudgeBone('chest', 0.04, -0.12, 0.0);
    this._nudgeBone('upperChest', 0.03, -0.06, 0.0);
    this._nudgeBone('neck', 0.0, 0.08, 0.0);
    this._nudgeBone('head', -0.05, 0.12, 0.0);

    // Bras d'arc (gauche) : tendu vers l'avant, legerement releve a l'armement.
    // Bras de corde (droit) : garde main vers l'arc -> armement coude arriere,
    // main remontee vers la joue (le tir casse la pose a chaque salve).
    // Cibles converties vers l'espace scene via le quaternion du pivot.
    this.pivot.getWorldQuaternion(this._tmpModelQuat);
    const aim = (name: string, x: number, y: number, z: number) => {
      this._tmpModelDir.set(x, y, z).applyQuaternion(this._tmpModelQuat);
      this._alignBone(name, this._tmpModelDir.x, this._tmpModelDir.y, this._tmpModelDir.z);
    };
    aim('leftUpperArm', 0.12, -0.12 + 0.07 * d, 0.98);
    aim('leftLowerArm', 0.06, -0.08 + 0.05 * d, 0.99);
    aim('rightUpperArm', -0.18, -0.35 + 0.59 * d, 0.91 - 1.86 * d);
    aim('rightLowerArm', -0.06, -0.1 + 0.41 * d, 0.97);

    // Jambes : stance d'archer, legerement fléchies, ancrees au sol
    this._nudgeBone('leftUpperLeg', -0.06, 0.1, 0.05);
    this._nudgeBone('rightUpperLeg', -0.1, -0.14, -0.06);
  }

  /**
   * Place le clone : pixels moteur -> metres Three.js, oriente selon facing,
   * opacite pilotee, pose fixee a draw, squelette avance puis props ancres
   * (arc sur la vraie main gauche, masque sur le vrai visage — zero latence).
   */
  showAt(xPx: number, yPx: number, facing: number, opacity: number, draw: number, dt: number, C: StageConstants | null): void {
    const stageW = C && C.STAGE_WIDTH ? C.STAGE_WIDTH : 960;
    const groundY = C && C.GROUND_Y !== undefined ? C.GROUND_Y : 460;
    this._clock += dt || 0;
    this.root.visible = true;
    this.root.position.set(
      (xPx - stageW / 2) / PIXELS_PER_METER,
      (groundY - yPx) / PIXELS_PER_METER,
      0
    );
    const dir = facing >= 0 ? 1 : -1;
    this.pivot.rotation.set(0, dir > 0 ? BASE_YAW : -BASE_YAW, 0);
    this.holoMat.opacity = Math.max(0.02, Math.min(1, opacity));

    this._poseArcher(draw);
    if (typeof this.vrm.update === 'function') this.vrm.update(dt || 0);
    this._placeProps(draw);
  }

  /** Cache immediatement le clone (fin de duree, reset, changement de perso). */
  hide(): void {
    this.root.visible = false;
  }

  /**
   * Ancrage des props APRES vrm.update() (meme contrat que VRMFighterActor) :
   * arc pose sur la vraie main gauche, incline selon l'armement ; masque
   * Renard aligne sur le repere REEL de l'os head (position + orientation).
   */
  _placeProps(draw: number): void {
    const humanoid = this.vrm.humanoid;
    if (!humanoid) return;
    const d = Math.max(0, Math.min(1, draw));

    const hand = humanoid.getRawBoneNode('leftHand');
    if (hand) {
      hand.getWorldPosition(this._tmpBowVec);
      this.pivot.worldToLocal(this._tmpBowVec);
      this.bowProp.position.copy(this._tmpBowVec);
    } else {
      this.bowProp.position.set(0.3, 1.2, 0.18);
    }
    // Meme inclinaison que Yu : arc redresse a l'armement
    this.bowProp.rotation.set(0, -0.42 - 0.12 * d, 0.06 - 0.34 * d + 0.16 * (1 - d));

    const headBone =
      humanoid.getRawBoneNode('head') || humanoid.getNormalizedBoneNode('head');
    if (headBone) {
      headBone.getWorldPosition(this._tmpMaskPos);
      this.pivot.worldToLocal(this._tmpMaskPos);
      headBone.getWorldQuaternion(this._tmpHeadQuat);
      this.pivot.getWorldQuaternion(this._tmpPivotQuat).invert();
      this._tmpHeadQuat.premultiply(this._tmpPivotQuat);
      this.maskProp.quaternion.copy(this._tmpHeadQuat);
      this._tmpMaskFwd.set(0, 0, 1).applyQuaternion(this._tmpHeadQuat);
      this._tmpMaskUp.set(0, 1, 0).applyQuaternion(this._tmpHeadQuat);
      this._tmpMaskPos
        .addScaledVector(this._tmpMaskFwd, YU_MASK_FACE_FWD_M)
        .addScaledVector(this._tmpMaskUp, YU_MASK_FACE_UP_M);
      this.maskProp.position.copy(this._tmpMaskPos);
    } else {
      this.maskProp.position.set(0, 1.62, 0.1);
      this.maskProp.quaternion.identity();
    }
  }
}

export class MultiVRMStage {
  width: number;
  height: number;
  ready: boolean;
  failed: boolean;

  loadProgress: LoadProgress;
  _onProgressCallback: ProgressCallback | null;
  _progressListeners: ProgressCallback[];

  // `declare` : champs type-only (jamais emis), assignes dans le corps du
  // constructeur — evite les faux positifs TS2564 lies au try/catch WebGL.
  _vrmBuffers: Record<string, ArrayBuffer | undefined>;
  _vrmBufferPromises: Record<string, Promise<ArrayBuffer> | undefined>;

  declare scene: THREE.Scene;
  declare camera: THREE.PerspectiveCamera;
  declare renderer: THREE.WebGLRenderer | null;
  /** Composer post-FX (bloom) — null si le renderer a echoue. */
  postfx: PostFX | null = null;

  declare keyLight: THREE.DirectionalLight;
  declare ambientLight: THREE.AmbientLight;
  declare rimLight: THREE.DirectionalLight;

  declare actorPool: Record<PlayerSlot, Record<string, VRMFighterActor>>;
  declare actors: Record<PlayerSlot, StageActor | null>;
  declare doubleActors: Record<PlayerSlot, CompanionActorLike | null>;
  declare _loadingActorKeys: Set<string>;
  declare _loadingDoubleSlots: Set<PlayerSlot>;
  declare yuFoxActors: Record<PlayerSlot, YuFoxTrio | null>;
  declare _loadingYuFoxSlots: Set<PlayerSlot>;

  declare _ualGltf: GLTF | null;
  declare fx3d: SonyaFX3DManager | null;
  declare charlotteFx3d: CharlotteFX3DManager | null;
  declare yuFx3d: YuFX3DManager | null;
  declare aarenFx3d: AarenFX3DManager | null;
  declare sonyaFxReady: boolean;
  declare charlotteFxReady: boolean;
  declare yuFxReady: boolean;
  declare aarenFxReady: boolean;
  declare fxReady: boolean;

  declare _lastMatchChars: Record<PlayerSlot, string>;
  declare _lastRenderMs: number;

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

    // Composer post-FX (bloom UnrealBloomPass threshold 0.88) pour le rendu "Vitrine Anime"
    this.postfx = new PostFX(this.renderer, this.scene, this.camera);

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
    // Vrais clones VRM de Yu (Renard cote / bas / haut) : un trio par joueur yu
    this.yuFoxActors = { p1: null, p2: null };
    this._loadingYuFoxSlots = new Set();

    this._ualGltf = null;
    this.fx3d = null;
    this.charlotteFx3d = null;
    this.yuFx3d = null;
    this.aarenFx3d = null;
    this.sonyaFxReady = false;
    this.charlotteFxReady = false;
    this.yuFxReady = false;
    this.aarenFxReady = false;
    this.fxReady = false;

    this._lastMatchChars = { p1: 'sonya', p2: 'charlotte' };
    this._lastRenderMs = 0;

    this._initAssets();
  }

  get onProgress(): ProgressCallback | null {
    return this._onProgressCallback;
  }

  set onProgress(fn: ProgressCallback | null) {
    this._onProgressCallback = typeof fn === 'function' ? fn : null;
    if (this._onProgressCallback) {
      this._onProgressCallback({ ...this.loadProgress });
    }
  }

  /**
   * Libere toutes les ressources GPU du stage : geometries, materiaux, textures,
   * puis le contexte WebGL lui-meme (renderer.dispose + forceContextLoss).
   * A appeler au changement de match / quit (sinon fuite de contextes GL).
   * Le cache d'ArrayBuffers VRM (_vrmBuffers) est conserve : reutilise au prochain match.
   */
  dispose(): void {
    this._onProgressCallback = null;
    this._progressListeners = [];

    // Le groupe de stage mis en cache par Stage3DManager (userData.persistAcrossDispose)
    // est reutilise au match suivant : on ne dispose pas son sous-arbre.
    const disposeTree = (root: THREE.Object3D): void => {
      for (const child of [...root.children]) {
        if ((child as THREE.Object3D & { userData: Record<string, unknown> }).userData?.persistAcrossDispose) {
          continue;
        }
        disposeTree(child);
      }
      const mesh = root as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) {
        for (const m of material) this._disposeMaterial(m);
      } else if (material) {
        this._disposeMaterial(material);
      }
    };
    disposeTree(this.scene);
    this.scene.clear();

    this.actors = { p1: null, p2: null };
    this.doubleActors = { p1: null, p2: null };
    this.yuFoxActors = { p1: null, p2: null };
    this.actorPool = { p1: {}, p2: {} };
    this._loadingActorKeys.clear();
    this._loadingDoubleSlots.clear();
    this._loadingYuFoxSlots.clear();
    this.fx3d = null;
    this.charlotteFx3d = null;
    this.yuFx3d = null;
    this.aarenFx3d = null;
    this.sonyaFxReady = false;
    this.charlotteFxReady = false;
    this.yuFxReady = false;
    this.aarenFxReady = false;
    this.fxReady = false;
    this._ualGltf = null;
    this.ready = false;

    this.postfx?.dispose();
    this.postfx = null;

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
  }

  private _disposeMaterial(material: THREE.Material): void {
    for (const value of Object.values(material)) {
      if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
    }
    material.dispose();
  }

  /** Applique un preset qualite au composer post-FX (bloom on/off, force, demi-res). */
  setQualityPreset(preset: QualityPreset): void {
    this.postfx?.applyPreset(preset);
  }

  /** Propage la taille du buffer au renderer ET au composer post-FX. */
  setSize(width: number, height: number): void {
    this.renderer?.setSize(width, height, false);
    this.postfx?.setSize(width, height);
  }

  addProgressListener(fn: ProgressCallback): void {
    if (typeof fn !== 'function') return;
    this._progressListeners.push(fn);
    fn({ ...this.loadProgress });
  }

  _emitProgress(pct: number, label: string, done = false, failed = false): void {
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

  has3DFXFor(charId: string): boolean {
    if (charId === 'sonya') return Boolean(this.sonyaFxReady);
    if (charId === 'charlotte') return Boolean(this.charlotteFxReady);
    if (charId === 'yu') return Boolean(this.yuFxReady);
    if (charId === 'aaren') return Boolean(this.aarenFxReady);
    return false;
  }

  setStageLighting(cfg: StageLightingConfig | null): void {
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

  async _fetchArrayBufferWithProgress(url: string, startPct: number, endPct: number, label: string | null): Promise<ArrayBuffer> {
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
    const chunks: Uint8Array[] = [];
    let received = 0;
    let lastEmitPct = startPct;

    while (true) {
      // Forme non destructuree pour garder le raffinement du ReadableStreamReadResult
      const result = await reader.read();
      if (result.done) break;
      const value = result.value;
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
    return combined.buffer as ArrayBuffer;
  }

  /**
   * Recupere un ArrayBuffer VRM depuis le cache ou le telecharge une seule fois.
   */
  _getVrmArrayBuffer(url: string, progressOpts: ProgressOpts | null = null, fallbackUrl: string | null = null): Promise<ArrayBuffer> {
    if (this._vrmBuffers[url]) {
      return Promise.resolve(this._vrmBuffers[url]);
    }
    if (this._vrmBufferPromises[url]) {
      return this._vrmBufferPromises[url];
    }

    const fetchOnce = (targetUrl: string, opts: ProgressOpts | null) =>
      opts
        ? this._fetchArrayBufferWithProgress(targetUrl, opts.start, opts.end, opts.label)
        : fetch(targetUrl).then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status} sur ${targetUrl}`);
            return res.arrayBuffer();
          });

    const p = fetchOnce(url, progressOpts)
      .catch((err) => {
        if (fallbackUrl && fallbackUrl !== url) {
          return fetchOnce(fallbackUrl, progressOpts);
        }
        throw err;
      })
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

  async _parseVrmFromBuffer(buf: ArrayBuffer): Promise<VRM> {
    await yieldToMain();
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder); // VRM .opt.vrm = EXT_meshopt_compression
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(buf, 'assets/models/');
    const vrm = gltf.userData.vrm as VRM;
    if (!vrm) throw new Error('VRM non trouve dans le fichier');
    try {
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.combineSkeletons(gltf.scene);
    } catch (_) {
      // Garde le VRM intact si un modele specifique refuse l'optimisation de squelette
    }
    return vrm;
  }

  async _initAssets(): Promise<void> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder); // ual_combat.glb + *_fx.glb sont compresses Meshopt
    loader.register((parser) => new VRMLoaderPlugin(parser));

    try {
      this._emitProgress(4, 'Téléchargement modèles 3D & animations...', false, false);

      let auxDone = 0;
      const onAuxStep = () => {
        auxDone++;
        const base = Math.max(this.loadProgress.pct, 52 + auxDone * 8);
        this._emitProgress(Math.min(76, base), 'Chargement animations & FX 3D...', false, false);
      };

      const [sonyaBuf, ualGltf, sonyaFxGltf, charlotteFxGltf, yuBowGltf, yuArrowGltf, yuMasksGltf, aarenFxGltf] = await Promise.all([
        this._getVrmArrayBuffer(
          MODEL_PATHS.sonya,
          {
            start: 6,
            end: 54,
            label: 'Téléchargement modèle 3D Sonya V2...',
          },
          MODEL_FALLBACK_PATHS.sonya
        ),
        loader
          .loadAsync(ANIM_LIB_PATH)
          .catch(() => loader.loadAsync(ANIM_LIB_FALLBACK_PATH))
          .then((res) => {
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
        loader
          .loadAsync(YU_BOW_PATH)
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('yu_bow.glb indisponible, arc procedural 3D actif:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync(YU_ARROW_PATH)
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('yu_arrow.glb indisponible, fleches procedurales 3D actives:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync(YU_MASKS_PATH)
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('yu_masks.glb indisponible, masques proceduraux 3D actifs:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync('assets/models/aaren_fx.glb')
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('aaren_fx.glb indisponible, FX proceduraux 3D actifs:', err);
            onAuxStep();
            return null;
          }),
      ]);

      this._ualGltf = ualGltf;

      this._emitProgress(80, 'Initialisation rigs VRM 1.0 & FX 3D...', false, false);
      await yieldToMain();

      if (sonyaFxGltf) {
        this.fx3d = new SonyaFX3DManager(this.scene, sonyaFxGltf);
        this.sonyaFxReady = true;
      }

      // CharlotteFX3DManager gere nativement son repli procedural si charlotteFxGltf est null
      this.charlotteFx3d = new CharlotteFX3DManager(this.scene, charlotteFxGltf);
      this.charlotteFxReady = true;

      // YuFX3DManager gere de meme son repli procedural (arc + fleches + masques)
      // si les GLB manquent — yu_masks.glb est optionnel (repli coque galbee concave)
      this.yuFx3d = new YuFX3DManager(this.scene, yuBowGltf, yuArrowGltf, yuMasksGltf);
      this.yuFxReady = true;

      this.aarenFx3d = new AarenFX3DManager(this.scene, aarenFxGltf);
      this.aarenFxReady = true;

      this.fxReady = Boolean(this.sonyaFxReady || this.charlotteFxReady || this.yuFxReady || this.aarenFxReady);

      const sonyaVrm = await this._parseVrmFromBuffer(sonyaBuf);
      this._emitProgress(92, 'Préparation scène 2.5D multi-combattants...', false, false);
      await yieldToMain();

      const sonyaP1 = new VRMFighterActor('sonya', sonyaVrm, ualGltf, {
        isMirrorP2: false,
        sonyaFx3d: this.fx3d,
        charlotteFx3d: this.charlotteFx3d,
        yuFx3d: this.yuFx3d,
        aarenFx3d: this.aarenFx3d,
      });
      this.actorPool.p1.sonya = sonyaP1;
      this.actors.p1 = sonyaP1;
      this.scene.add(sonyaP1.root);
      this.scene.add(sonyaP1.lookTarget);

      this.ready = true;
      this._emitProgress(100, 'Modèles 3D prêts !', true, false);

      // Prechargement silencieux en tache de fond de CharlotteV1 pour un lancement instantane
      this._getVrmArrayBuffer(MODEL_PATHS.charlotte, null, MODEL_FALLBACK_PATHS.charlotte).catch(() => {});
    } catch (err) {
      console.warn('Echec chargement VRM 3D temps reel, repli spritesheet 2D:', err);
      this.failed = true;
      this._emitProgress(100, 'Repli 2D actif', true, true);
    }
  }

  ingestEvents(events: readonly EngineEvent[], C: StageConstants): void {
    if (!events || !events.length || !C) return;

    const sonyaEvents: EngineEvent[] = [];
    const charlotteEvents: EngineEvent[] = [];
    const yuEvents: EngineEvent[] = [];
    const aarenEvents: EngineEvent[] = [];
    const matchChars = this._lastMatchChars;

    for (const ev of events) {
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
      const isCharMove = moveId.startsWith('charlotte_');
      const isSonyaMove = moveId.startsWith('sonya_');
      const isYuMove = moveId.startsWith('yu_');
      const isAarenMove = moveId.startsWith('aaren_');
      const attackerId = ev.attackerId;
      const ownerId = ev.ownerId;
      const attackerChar = typeof attackerId === 'string' ? matchChars[attackerId as PlayerSlot] : null;
      const ownerChar = typeof ownerId === 'string' ? matchChars[ownerId as PlayerSlot] : null;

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
      } else if (
        ev.type === 'arrow_shot' ||
        ev.type === 'yu_mask_change' ||
        ev.type === 'yu_super_masks' ||
        // 'yu_trap' est emis par le moteur JS mais absent du union EngineEventType
        (ev.type as string) === 'yu_trap'
      ) {
        yuEvents.push(ev);
      } else if (
        ev.type === 'aaren_shield_start' ||
        ev.type === 'aaren_shield_block' ||
        ev.type === 'aaren_shield_break' ||
        ev.type === 'aaren_shield_shatter' ||
        ev.type === 'aaren_swallow' ||
        ev.type === 'aaren_spit' ||
        ev.type === 'aaren_spit_shot' ||
        ev.type === 'aaren_trampoline' ||
        ev.type === 'aaren_koglog_start' ||
        ev.type === 'aaren_koglog_end' ||
        ev.type === 'aaren_slow'
      ) {
        aarenEvents.push(ev);
      } else if (isCharMove || attackerChar === 'charlotte' || ownerChar === 'charlotte') {
        charlotteEvents.push(ev);
      } else if (isSonyaMove || attackerChar === 'sonya' || ownerChar === 'sonya') {
        sonyaEvents.push(ev);
      } else if (isYuMove || attackerChar === 'yu' || ownerChar === 'yu') {
        yuEvents.push(ev);
      } else if (isAarenMove || attackerChar === 'aaren' || ownerChar === 'aaren') {
        aarenEvents.push(ev);
      } else {
        // Repli generique si un autre personnage (ex: perso legacy) declenche un hit/block/super_flash
        // Un seul gestionnaire recoit l'evenement pour eviter tout double-burst
        if (matchChars.p1 === 'sonya' || matchChars.p2 === 'sonya') {
          sonyaEvents.push(ev);
        } else if (matchChars.p1 === 'charlotte' || matchChars.p2 === 'charlotte') {
          charlotteEvents.push(ev);
        } else if (matchChars.p1 === 'yu' || matchChars.p2 === 'yu') {
          yuEvents.push(ev);
        } else if (matchChars.p1 === 'aaren' || matchChars.p2 === 'aaren') {
          aarenEvents.push(ev);
        }
      }
    }

    if (this.fx3d && this.sonyaFxReady && sonyaEvents.length > 0) {
      this.fx3d.ingestEvents(sonyaEvents, C);
    }
    if (this.charlotteFx3d && this.charlotteFxReady && charlotteEvents.length > 0) {
      this.charlotteFx3d.ingestEvents(charlotteEvents, C, matchChars);
    }
    if (this.yuFx3d && this.yuFxReady && yuEvents.length > 0) {
      this.yuFx3d.ingestEvents(yuEvents, C, matchChars);
    }
    if (this.aarenFx3d && this.aarenFxReady && aarenEvents.length > 0) {
      this.aarenFx3d.ingestEvents(aarenEvents, C, matchChars);
    }
  }

  _ensureActor(slot: PlayerSlot, charId: string, isMirrorP2: boolean): VRMFighterActor | null {
    if (!this.ready || !this._ualGltf || !SUPPORTED_VRM_CHARS.has(charId)) return null;
    // Copie locale : le narrowing de this._ualGltf ne tient pas dans les closures .then()
    const ualGltf = this._ualGltf;

    const existing = this.actorPool[slot][charId];
    if (existing) {
      existing.setMirrorTint(slot === 'p2' && isMirrorP2);
      return existing;
    }

    const loadKey = `${slot}:${charId}`;
    if (!this._loadingActorKeys.has(loadKey)) {
      this._loadingActorKeys.add(loadKey);
      const url = MODEL_PATHS[charId];
      const fallbackUrl = MODEL_FALLBACK_PATHS[charId];
      this._getVrmArrayBuffer(url, null, fallbackUrl)
        .then((buf) => this._parseVrmFromBuffer(buf))
        .then((vrm) => {
          const actor = new VRMFighterActor(charId, vrm, ualGltf, {
            isMirrorP2: slot === 'p2' && isMirrorP2,
            sonyaFx3d: this.fx3d,
            charlotteFx3d: this.charlotteFx3d,
            yuFx3d: this.yuFx3d,
            aarenFx3d: this.aarenFx3d,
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
  _ensureDoubleActor(slot: PlayerSlot): CompanionActorLike | null {
    if (!this.ready || !this._ualGltf) return null;
    if (this.doubleActors[slot]) return this.doubleActors[slot];
    const ualGltf = this._ualGltf;

    if (!this._loadingDoubleSlots.has(slot)) {
      this._loadingDoubleSlots.add(slot);
      this._getVrmArrayBuffer(MODEL_PATHS.charles, null, MODEL_FALLBACK_PATHS.charles)
        .then((buf) => this._parseVrmFromBuffer(buf))
        .then((vrm) => {
          const actor = new VRMFighterActor('charles', vrm, ualGltf, {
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
   * Charge paresseusement les 3 vrais clones VRM de Yu (Renard cote / bas /
   * haut) pour chaque joueur jouant yu — exactement le pattern de
   * _ensureDoubleActor : le buffer de YUV1 est deja en cache via
   * _getVrmArrayBuffer (aucun re-telechargement reseau, meme en miroir Yu/Yu).
   */
  _ensureYuFoxActors(slot: PlayerSlot): YuFoxTrio | null {
    if (!this.ready || !this._ualGltf) return null;
    if (this.yuFoxActors[slot]) return this.yuFoxActors[slot];

    if (!this._loadingYuFoxSlots.has(slot)) {
      this._loadingYuFoxSlots.add(slot);
      this._getVrmArrayBuffer(MODEL_PATHS.yu, null, MODEL_FALLBACK_PATHS.yu)
        .then(async (buf) => {
          const trio: YuFoxTrio = { clone: null, decoy: null, ghost: null };
          for (const kind of ['clone', 'decoy', 'ghost'] as const) {
            const vrm = await this._parseVrmFromBuffer(buf);
            const actor = new VRMYuFoxCloneActor(kind, vrm, this.yuFx3d);
            actor.hide();
            trio[kind] = actor;
            this.scene.add(actor.root);
          }
          this.yuFoxActors[slot] = trio;
          this._loadingYuFoxSlots.delete(slot);
        })
        .catch((err) => {
          console.warn(`Clones VRM de Yu indisponibles (${slot}), entites Renard sans corps 3D:`, err);
          this._loadingYuFoxSlots.delete(slot);
        });
    }
    return null;
  }

  /**
   * Synchronise les clones VRM orange de Yu sur les entites moteur du masque
   * Renard. Toute entite absente (expiration, reset de round, changement de
   * personnage, slot non-yu) => clone IMMEDIATEMENT cache (visible = false) :
   * jamais de clone fige qui reste a l'ecran, meme en miroir.
   */
  _syncYuFoxClones(engine: VRMEngineLike, dt: number, C: StageConstants): void {
    if (!engine) return;
    const pairs: Array<[PlayerSlot, VRMFighterLike]> = [
      ['p1', engine.p1],
      ['p2', engine.p2],
    ];
    for (const [slot, f] of pairs) {
      const trio = this.yuFoxActors[slot];
      if (!trio) continue;
      const isYu = Boolean(f && f.charId === 'yu');

      // Renard Cote : clone de la feinte, pose menacante figee, fondu sur framesLeft
      const clone = isYu ? f.yuClone : null;
      if (trio.clone) {
        if (clone) {
          const total = (C && C.YU_FOX_CLONE_FRAMES) || 42;
          const left = Math.max(0, Math.min(1, (clone.framesLeft || 0) / total));
          const facing =
            typeof clone.facing === 'number' ? clone.facing : f.facing >= 0 ? 1 : -1;
          trio.clone.showAt(
            clone.x,
            clone.y,
            facing,
            YU_CLONE_HOLO.opacity * (0.35 + 0.65 * left),
            1,
            dt,
            C
          );
        } else {
          trio.clone.hide();
        }
      }

      // Renard Bas : leurre immobile en garde, leger pulse d'opacite
      const decoy = isYu ? f.yuDecoy : null;
      if (trio.decoy) {
        if (decoy) {
          const pulse = 0.9 + 0.1 * Math.sin(trio.decoy._clock * 6.5);
          trio.decoy.showAt(
            decoy.x,
            decoy.y,
            decoy.facing === undefined ? 1 : decoy.facing,
            YU_CLONE_HOLO.opacity * pulse,
            0.15,
            dt,
            C
          );
        } else {
          trio.decoy.hide();
        }
      }

      // Renard Haut : UN SEUL double, strictement IMMOBILE a son point de
      // spawn (f.yuGhost.x, f.yuGhost.y) avec f.yuGhost.facing — il ne suit
      // JAMAIS les deplacements de Yu. Pose de tir animee sur shotIn.
      const ghost = isYu ? f.yuGhost : null;
      if (trio.ghost) {
        if (ghost) {
          const interval = (C && C.YU_FOX_GHOST_INTERVAL) || 20;
          const shotIn = typeof ghost.shotIn === 'number' ? ghost.shotIn : interval;
          const draw = Math.max(0, Math.min(1, 1 - shotIn / Math.max(1, interval)));
          const pulse = 0.85 + 0.15 * Math.sin(trio.ghost._clock * 4.2);
          trio.ghost.showAt(
            ghost.x,
            ghost.y,
            ghost.facing === undefined ? 1 : ghost.facing,
            YU_CLONE_HOLO.opacity * pulse,
            draw,
            dt,
            C
          );
        } else {
          trio.ghost.hide();
        }
      }
    }
  }

  /**
   * Precharge les acteurs 3D du matchup des la selection de personnages / scene
   * pour eviter tout micro-gel (parsing VRM) au demarrage du combat.
   */
  preloadMatchup(p1CharId: string, p2CharId: string): void {
    if (!this.ready || this.failed) return;
    const isMirror = p1CharId === p2CharId;
    if (SUPPORTED_VRM_CHARS.has(p1CharId)) {
      this._ensureActor('p1', p1CharId, false);
      if (p1CharId === 'charlotte') this._ensureDoubleActor('p1');
      if (p1CharId === 'yu') this._ensureYuFoxActors('p1');
    }
    if (SUPPORTED_VRM_CHARS.has(p2CharId)) {
      this._ensureActor('p2', p2CharId, isMirror);
      if (p2CharId === 'charlotte') this._ensureDoubleActor('p2');
      if (p2CharId === 'yu') this._ensureYuFoxActors('p2');
    }
  }

  /**
   * Synchronise la camera Perspective 3D exactement sur la camera 2D (camX, camY, camZoom, shake).
   */
  _syncCamera(camX: number, camY: number, camZoom: number, shakeX: number, shakeY: number, C: StageConstants): void {
    const visibleHeightMeters = (this.height / camZoom) / PIXELS_PER_METER;
    const halfFovRad = THREE.MathUtils.degToRad(CAMERA_FOV_DEG * 0.5);
    const distZ = (visibleHeightMeters * 0.5) / Math.tan(halfFovRad);

    const cx = (camX - shakeX / camZoom - this.width * 0.5) / PIXELS_PER_METER;
    const cy = (C.GROUND_Y - (camY - shakeY / camZoom)) / PIXELS_PER_METER;

    this.camera.position.set(cx, cy, distZ);
    this.camera.lookAt(cx, cy, 0);
  }

  renderFrame(
    engine: VRMEngineLike,
    paused: boolean,
    camState: CameraState,
    fighterFx: Record<PlayerSlot, FighterFxState | null>,
    getHitJitter: (f: VRMFighterLike, engine: VRMEngineLike) => number,
    C: StageConstants
  ): { p1: boolean; p2: boolean } {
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

    const rendered: { p1: boolean; p2: boolean } = { p1: false, p2: false };
    const isMirror = engine.p1.charId === engine.p2.charId;
    let anySonya = false;
    let anyCharlotte = false;
    let anyYu = false;
    let anyAaren = false;

    const slotPairs: Array<[PlayerSlot, VRMFighterLike, VRMFighterLike]> = [
      ['p1', engine.p1, engine.p2],
      ['p2', engine.p2, engine.p1],
    ];
    for (const [slot, f, opp] of slotPairs) {
      const charId = f.charId;
      const wantVrm = SUPPORTED_VRM_CHARS.has(charId);

      if (charId === 'sonya') anySonya = true;
      if (charId === 'charlotte') anyCharlotte = true;
      if (charId === 'yu') anyYu = true;
      if (charId === 'aaren') anyAaren = true;

      // Masque les autres acteurs deja charges dans ce slot (ex: changement de personnage)
      for (const [pooledChar, pooledActor] of Object.entries(this.actorPool[slot])) {
        if (pooledChar !== charId && pooledActor) {
          pooledActor.root.visible = false;
        }
      }

      const hiddenInCloud =
        typeof engine.isFighterInPinkCloud === 'function' &&
        engine.isFighterInPinkCloud(f);
      const hiddenSwallowed = f.state === C.STATE.SWALLOWED;
      const hiddenActor = hiddenInCloud || hiddenSwallowed;

      const actor = wantVrm ? this._ensureActor(slot, charId, isMirror && slot === 'p2') : null;
      const doubleActor = charId === 'charlotte' ? this._ensureDoubleActor(slot) : null;
      // Clones VRM du masque Renard : charges des qu'un yu est dans le match
      if (charId === 'yu') this._ensureYuFoxActors(slot);
      const charlesControlling = Boolean(charId === 'charlotte' && (f.doubleTimer || 0) > 0 && doubleActor);

      // Pendant les 10s d'ulti : le joueur controle CharlesV1.vrm au premier plan (f.x, f.y)
      // et CharlotteV1.vrm danse en retrait a (f.doubleX, GROUND_Y) !
      const hitFlash = !hiddenActor && f.state === C.STATE.HITSTUN && engine.frame % 4 < 2;
      const invulnHex = !hiddenActor && f.invulnFrames > 0
        ? (charId === 'charlotte' ? 0x60a5fa : charId === 'yu' ? 0x34d399 : charId === 'aaren' ? 0xa855f7 : 0xf472b6)
        : 0;

      if (charlesControlling && doubleActor) {
        this.actors[slot] = doubleActor;
        doubleActor.root.visible = !hiddenActor;
        const fx = fighterFx[slot];
        const jitterX = getHitJitter(f, engine);
        if (typeof doubleActor.setVisualFeedback === 'function') {
          doubleActor.setVisualFeedback(hitFlash, invulnHex);
        }
        if (typeof doubleActor.update === 'function') {
          doubleActor.update(f, opp, engine, fx, jitterX, dt, C);
        } else {
          doubleActor.updateAsCompanion(f, opp, engine, dt, C);
        }
        if (actor) {
          actor.root.visible = true;
          actor.setVisualFeedback(false, 0);
          actor.updateAsBuffDancer(f, opp, engine, dt, C);
        }
        rendered[slot] = true;
      } else {
        this.actors[slot] = actor;
        if (actor) {
          actor.root.visible = !hiddenActor;
          actor.setVisualFeedback(hitFlash, invulnHex);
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
    const hasArrowProjectiles = (engine.projectiles || []).some(
      (p) => p && typeof p.kind === 'string' && p.kind.startsWith('arrow')
    );
    const hasAarenSpit = (engine.projectiles || []).some(
      (p) => p && p.kind === 'aaren_spit'
    );

    // Clones VRM du masque Renard (yuClone / yuDecoy / yuGhost) : synchronises
    // sur les entites moteur avant le rendu — caches immediatement si absents.
    this._syncYuFoxClones(engine, dt, C);

    if (rendered.p1 || rendered.p2 || hasBladeProjectiles || hasPinkClouds || hasArrowProjectiles || hasAarenSpit) {
      if (this.fx3d && (anySonya || hasPinkClouds || this.fx3d.bursts.length > 0)) {
        this.fx3d.update(engine, this.actors, dt, C);
      }
      if (this.charlotteFx3d && (anyCharlotte || hasBladeProjectiles || this.charlotteFx3d.bursts.length > 0)) {
        this.charlotteFx3d.update(engine, this.actors, this.doubleActors, dt, C);
      }
      if (
        this.yuFx3d &&
        (anyYu || hasArrowProjectiles || this.yuFx3d.bursts.some((b) => b.active))
      ) {
        this.yuFx3d.update(engine, this.actors, dt, C);
      }
      if (this.aarenFx3d && (anyAaren || hasAarenSpit || this.aarenFx3d.bursts.length > 0)) {
        this.aarenFx3d.update(engine, this.actors, dt, C);
      }
      if (this.postfx) this.postfx.render();
      else this.renderer.render(this.scene, this.camera);
    }

    return rendered;
  }

  get domElement(): HTMLCanvasElement | null {
    return this.renderer ? this.renderer.domElement : null;
  }
}

export { MultiVRMStage as SonyaVRMStage };
export { SUPPORTED_VRM_CHARS, MOVE_MOCAP_MAP, NEEDED_CLIPS };
export { VRMFighterActor, VRMYuFoxCloneActor, UAL_TO_VRM_BONES };

// Expose l'instance partagee pour FightRenderer (scripts classiques)
declare global {
  interface Window {
    /** Namespace global historique du jeu (scripts non modules). */
    SF?: {
      CONSTANTS?: unknown;
      VRMStage?: unknown;
      vrmStage?: MultiVRMStage;
      [key: string]: unknown;
    };
  }
}

window.SF = window.SF || {};
window.SF.VRMStage = MultiVRMStage;
// Instance partagee en lazy getter : ne construit aucun WebGLRenderer au chargement
// du module, sinon le probe WebGL2 de main.ts ne suffit pas a garder l'ecran
// d'erreur #webgl-error-overlay propre (pas de console.error de Three.js).
let sharedVRMStage: MultiVRMStage | null = null;
Object.defineProperty(window.SF, 'vrmStage', {
  configurable: true,
  get(): MultiVRMStage {
    if (!sharedVRMStage) sharedVRMStage = new MultiVRMStage(960, 540);
    return sharedVRMStage;
  },
});
