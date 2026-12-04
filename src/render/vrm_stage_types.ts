/**
 * Types partages entre les acteurs VRM et le gestionnaire de scene.
 */
import type * as THREE from 'three';
import type { FighterRuntimeState, MoveDef, PinkCloudZone, PlayerSlot, ProjectileState } from '../core/types';
import type { SonyaFX3DManager } from '../characters/sonya/fx3d';
import type { CharlotteFX3DManager } from '../characters/charlotte/fx3d';
import type { YuFX3DManager } from '../characters/yu/fx3d';
import type { AarenFX3DManager } from '../characters/aaren/fx3d';

export type StageConstants = typeof import('../core/constants').CONSTANTS;

/** Move actif : dans le moteur, startup/active/recovery sont toujours renseignes. */
export interface VRMActiveMove extends MoveDef {
  startup: number;
  active: number;
  recovery: number;
}

/** Entites moteur du masque Renard de Yu (yuClone / yuDecoy / yuGhost). */
export interface YuFoxEntityLike {
  x: number;
  y: number;
  facing?: number;
  framesLeft?: number;
  shotIn?: number;
}

/** Combattant tel que vu par le rendu 3D (FighterRuntimeState + champs par perso). */
export interface VRMFighterLike extends FighterRuntimeState {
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
export interface VRMEngineLike {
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
export interface FighterFxState {
  scaleX: number;
  scaleY: number;
}

/** Progression de chargement emise vers le HUD. */
export interface VRMFeedbackMaterial extends THREE.Material {
  color: THREE.Color;
  emissive: THREE.Color;
  emissiveIntensity: number;
  opacity: number;
}

export interface BaseColorEntry {
  mat: VRMFeedbackMaterial;
  color: THREE.Color;
  emissive: THREE.Color | null;
  emissiveIntensity: number;
}

/** Etat physique/visuel du compagnon Bimi d'Aaren. */
export interface BimiState {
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
export interface VRMFighterActorOptions {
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
export interface CompanionActorLike {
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
