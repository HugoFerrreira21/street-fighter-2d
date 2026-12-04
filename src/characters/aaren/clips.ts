/**
 * Bibliotheque d'animations 3D dediees a Aaren X Bimi (Koglog).
 * Chaque coup du moveset possede son propre clip procedural unique via clips_kit.mjs.
 *
 * Convention VRM 1.0 normalisee (ordre Euler 'YXZ') :
 *   - leftUpperArm  (+X repos) : rz < 0 abaisse le bras le long du corps, ry < 0 le porte vers l'avant (+Z).
 *   - rightUpperArm (-X repos) : rz > 0 abaisse le bras le long du corps, ry > 0 le porte vers l'avant (+Z).
 *   - leftLowerArm  : ry < 0 flechit le coude vers l'avant.
 *   - rightLowerArm : ry > 0 flechit le coude vers l'avant.
 *   - Jambes : upperLeg rx < 0 leve la cuisse devant, lowerLeg rx > 0 plie le genou.
 */
import type * as THREE from 'three';
import {
  P,
  m,
  blend,
  buildCharacterClipRecord,
  buildCharacterClips,
  type BoneRotationMap,
  type PoseDef,
  type PoseRecipe,
} from '../clips_kit';
import type { MoveClipSpec } from '../types';

export const CHAR_ID = 'aaren';

const AAREN_STANCE: BoneRotationMap = {
  hips: [0.04, 0.14, 0],
  spine: [0.1, 0.1, 0.02],
  chest: [0.08, 0.12, 0.02],
  neck: [-0.04, -0.08, 0],
  head: [-0.06, -0.14, 0],
  leftShoulder: [0, 0, -0.05],
  leftUpperArm: [0.12, -0.52, -0.92],
  leftLowerArm: [0, -1.12, 0],
  leftHand: [0.04, -0.1, 0.08],
  rightShoulder: [0, 0, 0.05],
  rightUpperArm: [0.12, 0.56, 0.88],
  rightLowerArm: [0, 1.18, 0],
  rightHand: [0.04, 0.1, -0.08],
  leftUpperLeg: [-0.22, 0, 0.07],
  leftLowerLeg: [0.38, 0, 0],
  leftFoot: [-0.14, 0, 0],
  rightUpperLeg: [0.16, 0, -0.07],
  rightLowerLeg: [0.32, 0, 0],
  rightFoot: [-0.12, 0, 0],
};

/**
 * Normal neutre (Frappe tentaculaire 1..3) : garde timide/protegee, bras bas
 * devant le torse avec leger recul d'Aaren pendant que Bimi frappe devant.
 * En mode Koglog (feral >= 0.8) : griffe basse agressive vers l'avant.
 */
function clawComboRecipe({ step = 1, twist = 1, reach = 1, feral = 0 }: { step?: number; twist?: number; reach?: number; feral?: number } = {}): PoseDef[] {
  const s = step;
  const f = feral;
  const isFeral = f >= 0.7;
  const leadLeft = twist >= 0;
  // En VRM 1.0, ry < 0 avance l'epaule gauche (+X) vers +Z ; ry > 0 avance l'epaule droite (-X) vers +Z.
  const td = leadLeft ? -1 : 1;

  const wind = m(AAREN_STANCE, {
    hips: [0.06 + 0.04 * f, -0.14 * td, 0],
    spine: [0.12 + 0.08 * f, -0.18 * td, -0.03 * td],
    chest: [0.1 + 0.09 * f, -0.22 * td, -0.04 * td],
    neck: [0.02, 0.14 * td, 0],
    head: [0.02, 0.18 * td, -0.03 * f],
    leftUpperArm: [0.14, leadLeft ? -0.44 : -0.78, -0.96 + 0.12 * f],
    leftLowerArm: [0, -1.28, 0],
    rightUpperArm: [0.14, !leadLeft ? 0.44 : 0.78, 0.94 - 0.12 * f],
    rightLowerArm: [0, 1.3, 0],
    leftUpperLeg: [-0.22 - 0.05 * s, 0, 0.08],
    leftLowerLeg: [0.4 + 0.06 * s, 0, 0],
    rightUpperLeg: [0.18 + 0.05 * s, 0, -0.08],
    rightLowerLeg: [0.34, 0, 0],
  });

  const strike = m(AAREN_STANCE, {
    hips: [0.07 + 0.06 * f, (0.16 + 0.02 * Math.min(3, s)) * td, 0],
    spine: [isFeral ? 0.22 : 0.06, 0.22 * td, 0.04 * td],
    chest: [isFeral ? 0.24 : 0.05, 0.26 * td, 0.05 * td],
    neck: [-0.04, -0.18 * td, 0],
    head: [-0.05, -0.22 * td, 0.03 * f],
    leftUpperArm: [
      0.08,
      leadLeft || s >= 3 ? -1.16 - 0.08 * reach : -0.78,
      leadLeft || s >= 3 ? -0.68 + 0.14 * f : -0.92,
    ],
    leftLowerArm: [0, leadLeft || s >= 3 ? (isFeral ? -0.34 : -0.72) : -1.26, 0],
    leftHand: [0.08, -0.16 * reach, 0.12],
    rightUpperArm: [
      0.08,
      !leadLeft || s >= 3 ? 1.16 + 0.08 * reach : 0.78,
      !leadLeft || s >= 3 ? 0.66 - 0.14 * f : 0.9,
    ],
    rightLowerArm: [0, !leadLeft || s >= 3 ? (isFeral ? 0.34 : 0.7) : 1.28, 0],
    rightHand: [0.08, 0.16 * reach, -0.12],
    leftUpperLeg: [-0.28 - 0.06 * s, 0, 0.09],
    leftLowerLeg: [0.44, 0, 0],
    rightUpperLeg: [0.22 + 0.05 * s, 0, -0.09],
    rightLowerLeg: [0.32, 0, 0],
  });

  const follow = m(strike, {
    spine: [isFeral ? 0.2 : 0.08, 0.28 * td, 0.05 * td],
    chest: [isFeral ? 0.2 : 0.08, 0.32 * td, 0.06 * td],
    leftUpperArm: [0.1, -0.92 - 0.06 * reach, -0.82 + 0.1 * f],
    leftLowerArm: [0, -1.04, 0],
    rightUpperArm: [0.1, 0.92 + 0.06 * reach, 0.8 - 0.1 * f],
    rightLowerArm: [0, 1.06, 0],
  });

  const recoilZ = isFeral ? 0.06 : -0.04;
  return [
    P(AAREN_STANCE, 0),
    P(wind, -0.03 * Math.min(3, s), -0.02),
    P(blend(wind, strike, 0.35), -0.04 * Math.min(3, s), recoilZ * 0.4),
    P(strike, -0.02 * Math.min(3, s), recoilZ),
    P(blend(strike, follow, 0.52), -0.02, recoilZ * 0.85),
    P(follow, -0.02, recoilZ * 0.4),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Normal cote (Masse d'encre allongee 1..3) + Koglog Side :
 * fouet horizontal a hauteur de taille/poitrine (zero bras en l'air).
 */
function tendrilWhipRecipe({ reach = 1, sweep = 1, feral = 0 }: { reach?: number; sweep?: number; feral?: number } = {}): PoseDef[] {
  const leadLeft = sweep >= 0;
  const f = feral;
  const td = leadLeft ? -1 : 1;

  const wind = m(AAREN_STANCE, {
    hips: [0.06, -0.18 * td, 0],
    spine: [0.1 + 0.06 * f, -0.24 * td, -0.04 * td],
    chest: [0.1 + 0.08 * f, -0.28 * td, -0.05 * td],
    neck: [0.02, 0.2 * td, 0],
    head: [0.02, 0.24 * td, 0],
    leftUpperArm: [0.12, leadLeft ? -0.32 : -0.76, -0.78],
    leftLowerArm: [0, leadLeft ? -0.68 : -1.28, 0],
    rightUpperArm: [0.12, !leadLeft ? 0.32 : 0.76, 0.78],
    rightLowerArm: [0, !leadLeft ? 0.68 : 1.28, 0],
    leftUpperLeg: [-0.28, 0, 0.09],
    leftLowerLeg: [0.48, 0, 0],
    rightUpperLeg: [0.22, 0, -0.09],
    rightLowerLeg: [0.36, 0, 0],
  });

  const whip = m(AAREN_STANCE, {
    hips: [0.09, 0.2 * td, 0.03 * td],
    spine: [0.16 + 0.08 * f, 0.24 * td, 0.04 * td],
    chest: [0.18 + 0.08 * f, 0.28 * td, 0.05 * td],
    neck: [-0.06, -0.22 * td, 0],
    head: [-0.06, -0.26 * td, 0],
    leftUpperArm: [
      0.04,
      leadLeft ? -1.24 - 0.08 * reach : -0.74,
      leadLeft ? -0.28 + 0.06 * f : -0.94,
    ],
    leftLowerArm: [0, leadLeft ? -0.18 : -1.3, 0],
    leftHand: [0.06, leadLeft ? -0.2 : 0.08, 0.1],
    rightUpperArm: [
      0.04,
      !leadLeft ? 1.24 + 0.08 * reach : 0.74,
      !leadLeft ? 0.28 - 0.06 * f : 0.94,
    ],
    rightLowerArm: [0, !leadLeft ? 0.18 : 1.3, 0],
    rightHand: [0.06, !leadLeft ? 0.2 : -0.08, -0.1],
    leftUpperLeg: [-0.4, 0, 0.1],
    leftLowerLeg: [0.4, 0, 0],
    rightUpperLeg: [0.32, 0, -0.1],
    rightLowerLeg: [0.26, 0, 0],
  });

  const follow = m(whip, {
    spine: [0.14 + 0.06 * f, 0.34 * td, 0.05 * td],
    leftUpperArm: [0.08, leadLeft ? -1.42 : -0.82, leadLeft ? -0.58 : -0.92],
    leftLowerArm: [0, leadLeft ? -0.46 : -1.26, 0],
    rightUpperArm: [0.08, !leadLeft ? 1.42 : 0.82, !leadLeft ? 0.58 : 0.92],
    rightLowerArm: [0, !leadLeft ? 0.46 : 1.26, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(wind, -0.04, -0.04),
    P(blend(wind, whip, 0.32), -0.06, 0),
    P(whip, -0.04, 0.07 + 0.03 * reach),
    P(blend(whip, follow, 0.55), -0.03, 0.06 + 0.02 * reach),
    P(follow, -0.02, 0.03),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Normal haut (Geyser noir anti-air 1..3) + Koglog Up :
 * Aaren s'abaisse bas en garde protectrice pendant que Bimi bondit au-dessus de sa tete
 * (AUCUN bras tendu vers le haut !).
 */
function ascendingFangRecipe({ step = 1, lift = 1, feral = 0 }: { step?: number; lift?: number; feral?: number } = {}): PoseDef[] {
  const s = step;
  const f = feral;
  const isFeral = f >= 0.7;
  const dir = Math.round(s) % 2 === 0 ? 1 : -1;

  const crouch = m(AAREN_STANCE, {
    hips: [0.12, -0.08 * dir, 0],
    spine: [0.22 + 0.06 * f, -0.1 * dir, 0.03 * dir],
    chest: [0.2 + 0.06 * f, -0.12 * dir, 0.04 * dir],
    neck: [-0.12, 0.08 * dir, 0],
    head: [-0.14, 0.1 * dir, 0],
    leftUpperArm: [0.1, -0.78, -0.88 - 0.04 * Math.min(3, s)],
    leftLowerArm: [0, -1.38, 0],
    rightUpperArm: [0.1, 0.78, 0.88 + 0.04 * Math.min(3, s)],
    rightLowerArm: [0, 1.38, 0],
    leftUpperLeg: [-0.5 - 0.04 * Math.min(3, s), 0, 0.1],
    leftLowerLeg: [0.92 + 0.05 * Math.min(3, s), 0, 0],
    rightUpperLeg: [-0.36, 0, -0.1],
    rightLowerLeg: [0.84, 0, 0],
  });

  const duckGuard = m(crouch, {
    hips: [0.14, 0.14 * dir, 0],
    spine: [0.26 + 0.06 * f, 0.16 * dir, -0.04 * dir],
    chest: [0.24 + 0.06 * f, 0.2 * dir, -0.04 * dir],
    neck: [-0.18, -0.12 * dir, 0],
    head: [-0.22, -0.16 * dir, 0],
    leftUpperArm: [
      isFeral ? -0.04 : 0.06,
      -0.96 - 0.08 * lift,
      isFeral ? -0.52 : -0.72,
    ],
    leftLowerArm: [0, isFeral ? -0.62 : -1.36, 0],
    rightUpperArm: [
      isFeral ? -0.04 : 0.06,
      0.96 + 0.08 * lift,
      isFeral ? 0.52 : 0.72,
    ],
    rightLowerArm: [0, isFeral ? 0.62 : 1.36, 0],
    leftUpperLeg: [-0.56 - 0.04 * Math.min(3, s), 0, 0.11],
    leftLowerLeg: [1.02 + 0.04 * Math.min(3, s), 0, 0],
    rightUpperLeg: [-0.42, 0, -0.11],
    rightLowerLeg: [0.9, 0, 0],
  });

  const brace = m(duckGuard, {
    spine: [0.2 + 0.06 * f, 0.24 * dir, -0.05 * dir],
    chest: [0.18 + 0.06 * f, 0.28 * dir, -0.05 * dir],
    leftUpperArm: [0.06, -0.84, -0.78 + 0.12 * f],
    leftLowerArm: [0, isFeral ? -0.52 : -1.26, 0],
    rightUpperArm: [0.06, 0.84, 0.78 - 0.12 * f],
    rightLowerArm: [0, isFeral ? 0.52 : 1.26, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(crouch, -0.12, -0.02),
    P(blend(crouch, duckGuard, 0.45), -0.14, 0),
    P(duckGuard, -0.15, 0.02),
    P(brace, -0.13, 0.03),
    P(blend(brace, AAREN_STANCE, 0.5), -0.06, 0.01),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Normal bas (Flaque balayeuse 1..3) + Koglog Down :
 * accroupissement profond, buste bas, bras rasant le sol devant.
 */
function lowSpinEmbraceRecipe({ step = 1, reach = 1, feral = 0 }: { step?: number; reach?: number; feral?: number } = {}): PoseDef[] {
  const s = step;
  const f = feral;
  const useRight = Math.round(s) === 2;
  const td = useRight ? 1 : -1;

  const drop = m(AAREN_STANCE, {
    hips: [0.18, -0.14 * td, 0],
    spine: [0.3 + 0.06 * f, -0.18 * td, -0.04 * td],
    chest: [0.28 + 0.06 * f, -0.22 * td, -0.04 * td],
    neck: [-0.16, 0.14 * td, 0],
    head: [-0.18, 0.18 * td, 0],
    leftUpperArm: [0.16, -0.62, -0.94],
    leftLowerArm: [0, -1.24, 0],
    rightUpperArm: [0.16, 0.62, 0.94],
    rightLowerArm: [0, 1.24, 0],
    leftUpperLeg: [-0.72, 0, 0.13],
    leftLowerLeg: [1.34, 0, 0],
    rightUpperLeg: [-0.54, 0, -0.12],
    rightLowerLeg: [1.22, 0, 0],
  });

  const sweep = m(drop, {
    hips: [0.15, (0.2 + 0.04 * Math.min(3, s)) * td, 0.03 * td],
    spine: [0.34 + 0.08 * f, 0.24 * td, 0.04 * td],
    chest: [0.32 + 0.08 * f, 0.28 * td, 0.05 * td],
    neck: [-0.16, -0.2 * td, 0],
    head: [-0.16, -0.24 * td, 0],
    leftUpperArm: [
      0.16,
      useRight ? -0.72 : -1.16 - 0.08 * reach,
      useRight ? -0.96 : -0.76 + 0.1 * f,
    ],
    leftLowerArm: [0, useRight ? -1.24 : -0.24, 0],
    rightUpperArm: [
      0.16,
      !useRight ? 0.72 : 1.16 + 0.08 * reach,
      !useRight ? 0.96 : 0.76 - 0.1 * f,
    ],
    rightLowerArm: [0, !useRight ? 1.24 : 0.24, 0],
    leftUpperLeg: [-0.36, 0.12, 0.18],
    leftLowerLeg: [0.46, 0, 0],
    rightUpperLeg: [-0.78, 0, -0.14],
    rightLowerLeg: [1.4, 0, 0],
  });

  const snap = m(sweep, {
    spine: [0.28 + 0.06 * f, 0.34 * td, 0.05 * td],
    leftUpperArm: [0.14, -0.9, -0.86],
    leftLowerArm: [0, -0.92, 0],
    rightUpperArm: [0.14, 0.9, 0.86],
    rightLowerArm: [0, 0.92, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(drop, -0.18, -0.02),
    P(blend(drop, sweep, 0.38), -0.23, 0.02),
    P(sweep, -0.25, 0.06 + 0.02 * reach),
    P(snap, -0.22, 0.05),
    P(blend(snap, AAREN_STANCE, 0.48), -0.11, 0.02),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Normaux aeriens (Griffe aerienne / Morsure piquee) :
 * peloton compact en l'air, bras bas devant la poitrine.
 */
function airDiveRecipe({ heavy = false }: { heavy?: boolean } = {}): PoseDef[] {
  const tuck = m(AAREN_STANCE, {
    hips: [0.18, 0.1, 0],
    spine: [0.2, 0.12, 0],
    chest: [0.18, 0.14, 0],
    leftUpperArm: [0.12, -0.74, -0.9],
    leftLowerArm: [0, -1.28, 0],
    rightUpperArm: [0.12, 0.74, 0.9],
    rightLowerArm: [0, 1.28, 0],
    leftUpperLeg: [-0.72, 0, 0.1],
    leftLowerLeg: [1.28, 0, 0],
    rightUpperLeg: [-0.6, 0, -0.1],
    rightLowerLeg: [1.18, 0, 0],
  });

  const slash = m(tuck, {
    hips: [heavy ? 0.28 : 0.14, heavy ? 0.12 : -0.18, 0],
    spine: [heavy ? 0.34 : 0.22, heavy ? 0.14 : -0.22, 0.04],
    chest: [heavy ? 0.36 : 0.2, heavy ? 0.16 : -0.26, 0.05],
    leftUpperArm: [0.08, -1.16 - (heavy ? 0.08 : 0), -0.58],
    leftLowerArm: [0, -0.26, 0],
    rightUpperArm: [0.1, heavy ? 1.16 : 0.72, heavy ? 0.58 : 0.92],
    rightLowerArm: [0, heavy ? 0.26 : 1.25, 0],
    leftUpperLeg: [-0.52, 0, 0.1],
    leftLowerLeg: [0.88, 0, 0],
    rightUpperLeg: [0.18, 0, -0.1],
    rightLowerLeg: [0.64, 0, 0],
  });

  return [
    P(AAREN_STANCE, 0.04),
    P(tuck, 0.02, -0.02),
    P(blend(tuck, slash, 0.42), 0.02, 0.02),
    P(slash, 0.01, 0.06),
    P(slash, 0, 0.05),
    P(blend(slash, AAREN_STANCE, 0.45), 0.02, 0.02),
    P(AAREN_STANCE, 0.02),
  ];
}

/**
 * Special Neutre (Crachat visqueux) : garde protegee quand Bimi gonfle puis
 * poussee discrete a hauteur de torse au relachement.
 */
function spitOrbRecipe(): PoseDef[] {
  const wind = m(AAREN_STANCE, {
    hips: [0.06, -0.1, 0],
    spine: [0.04, -0.12, 0.02],
    chest: [0.02, -0.14, 0.03],
    neck: [-0.08, 0.1, 0],
    head: [-0.1, 0.12, 0],
    leftUpperArm: [0.12, -0.76, -0.84],
    leftLowerArm: [0, -1.28, 0],
    rightUpperArm: [0.12, 0.76, 0.84],
    rightLowerArm: [0, 1.28, 0],
    leftUpperLeg: [-0.28, 0, 0.09],
    leftLowerLeg: [0.52, 0, 0],
    rightUpperLeg: [0.22, 0, -0.09],
    rightLowerLeg: [0.4, 0, 0],
  });

  const launch = m(AAREN_STANCE, {
    hips: [0.08, 0.12, 0],
    spine: [0.16, 0.14, -0.02],
    chest: [0.18, 0.16, -0.03],
    neck: [0.02, -0.12, 0],
    head: [0.04, -0.14, 0],
    leftUpperArm: [0.08, -1.16, -0.54],
    leftLowerArm: [0, -0.46, 0],
    rightUpperArm: [0.08, 1.14, 0.56],
    rightLowerArm: [0, 0.48, 0],
    leftUpperLeg: [-0.34, 0, 0.1],
    leftLowerLeg: [0.46, 0, 0],
    rightUpperLeg: [0.24, 0, -0.1],
    rightLowerLeg: [0.3, 0, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(wind, -0.04, -0.03),
    P(blend(wind, launch, 0.35), -0.05, 0),
    P(launch, -0.02, 0.05),
    P(launch, -0.02, 0.04),
    P(blend(launch, AAREN_STANCE, 0.5), -0.01, 0.02),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Special Cote (Bouclier en arc de cercle) : avant-bras croises devant la poitrine.
 */
function shieldAdvanceRecipe(): PoseDef[] {
  const brace = m(AAREN_STANCE, {
    hips: [0.08, 0.04, 0],
    spine: [0.14, 0.04, 0],
    chest: [0.14, 0.04, 0],
    neck: [-0.08, -0.04, 0],
    head: [-0.1, -0.04, 0],
    leftUpperArm: [0.04, -1.04, -0.54],
    leftLowerArm: [0, -1.38, 0],
    rightUpperArm: [0.04, 1.04, 0.54],
    rightLowerArm: [0, 1.38, 0],
    leftUpperLeg: [-0.36, 0, 0.11],
    leftLowerLeg: [0.54, 0, 0],
    rightUpperLeg: [0.26, 0, -0.11],
    rightLowerLeg: [0.36, 0, 0],
  });

  const march = m(brace, {
    hips: [0.1, 0.06, 0],
    spine: [0.18, 0.06, 0],
    chest: [0.18, 0.06, 0],
    leftUpperArm: [0.04, -1.12, -0.5],
    leftLowerArm: [0, -1.44, 0],
    rightUpperArm: [0.04, 1.12, 0.5],
    rightLowerArm: [0, 1.44, 0],
    leftUpperLeg: [-0.42, 0, 0.12],
    rightUpperLeg: [0.32, 0, -0.12],
  });

  return [
    P(AAREN_STANCE, 0),
    P(brace, -0.04, 0.02),
    P(march, -0.05, 0.05),
    P(march, -0.05, 0.07),
    P(brace, -0.04, 0.06),
    P(blend(brace, AAREN_STANCE, 0.5), -0.02, 0.03),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Special Bas (Gueule gloutonne — Appat) : main tendue devant a hauteur de taille/poitrine
 * pour presenter Bimi comme appat, autre bras en retrait.
 */
function counterStanceRecipe(): PoseDef[] {
  const bait = m(AAREN_STANCE, {
    hips: [0.08, -0.12, 0],
    spine: [0.14, -0.16, 0.02],
    chest: [0.14, -0.18, 0.03],
    neck: [-0.06, 0.14, 0],
    head: [-0.08, 0.18, 0],
    leftUpperArm: [0.04, -1.18, -0.26],
    leftLowerArm: [0, -0.18, 0],
    leftHand: [0.06, -0.1, 0.12],
    rightUpperArm: [0.14, 0.54, 0.96],
    rightLowerArm: [0, 1.28, 0],
    leftUpperLeg: [-0.34, 0, 0.1],
    leftLowerLeg: [0.62, 0, 0],
    rightUpperLeg: [0.24, 0, -0.1],
    rightLowerLeg: [0.44, 0, 0],
  });

  const hold = m(bait, {
    spine: [0.16, -0.2, 0.03],
    leftUpperArm: [0.04, -1.24, -0.24],
    leftLowerArm: [0, -0.16, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(bait, -0.05, -0.01),
    P(hold, -0.06, 0.01),
    P(hold, -0.06, 0.01),
    P(bait, -0.04, 0),
    P(blend(bait, AAREN_STANCE, 0.5), -0.02, 0),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Riposte Contre (Gueule gloutonne · Morsure) : appui plante dans le sol (heel-dig)
 * pour encaisser l'elan de la gueule geante de Bimi.
 */
function counterBiteRecipe(): PoseDef[] {
  const braceBack = m(AAREN_STANCE, {
    hips: [0.04, -0.18, 0],
    spine: [-0.06, -0.18, 0],
    chest: [-0.08, -0.2, 0],
    neck: [-0.08, 0.12, 0],
    head: [-0.1, 0.14, 0],
    leftUpperArm: [0.12, -0.82, -0.76],
    leftLowerArm: [0, -1.18, 0],
    rightUpperArm: [0.12, 0.82, 0.76],
    rightLowerArm: [0, 1.18, 0],
    leftUpperLeg: [-0.36, 0, 0.12],
    leftLowerLeg: [0.58, 0, 0],
    rightUpperLeg: [0.24, 0, -0.12],
    rightLowerLeg: [0.42, 0, 0],
  });

  const heelDig = m(AAREN_STANCE, {
    hips: [0.12, 0.24, 0],
    spine: [0.18, 0.28, -0.04],
    chest: [0.2, 0.32, -0.04],
    neck: [-0.08, -0.2, 0],
    head: [-0.1, -0.24, 0],
    leftUpperArm: [0.14, -0.76, -0.68],
    leftLowerArm: [0, -0.96, 0],
    rightUpperArm: [0.14, 0.76, 0.68],
    rightLowerArm: [0, 0.96, 0],
    leftUpperLeg: [-0.48, 0, 0.12],
    leftLowerLeg: [0.64, 0, 0],
    rightUpperLeg: [0.34, 0, -0.12],
    rightLowerLeg: [0.32, 0, 0],
  });

  const spit = m(heelDig, {
    spine: [-0.04, 0.18, 0],
    chest: [-0.06, 0.2, 0],
    head: [-0.14, -0.16, 0],
    leftUpperArm: [0.1, -0.92, -0.84],
    leftLowerArm: [0, -1.12, 0],
    rightUpperArm: [0.1, 0.92, 0.84],
    rightLowerArm: [0, 1.12, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(braceBack, -0.05, -0.04),
    P(blend(braceBack, heelDig, 0.45), -0.07, 0.02),
    P(heelDig, -0.05, 0.07),
    P(heelDig, -0.04, 0.06),
    P(spit, -0.01, 0.02),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Special Haut (Trampoline visqueux) : flexion elastique sur Bimi -> envol groupe en l'air.
 */
function trampolineRecipe(): PoseDef[] {
  const compress = m(AAREN_STANCE, {
    hips: [0.2, 0, 0],
    spine: [0.32, 0, 0],
    chest: [0.28, 0, 0],
    neck: [-0.14, 0, 0],
    head: [-0.16, 0, 0],
    leftUpperArm: [0.14, -0.7, -0.94],
    leftLowerArm: [0, -1.28, 0],
    rightUpperArm: [0.14, 0.7, 0.94],
    rightLowerArm: [0, 1.28, 0],
    leftUpperLeg: [-0.88, 0, 0.14],
    leftLowerLeg: [1.54, 0, 0],
    rightUpperLeg: [-0.88, 0, -0.14],
    rightLowerLeg: [1.54, 0, 0],
  });

  const tuckAir = m(AAREN_STANCE, {
    hips: [0.1, 0.08, 0],
    spine: [0.16, 0.08, 0],
    chest: [0.14, 0.1, 0],
    neck: [-0.1, -0.06, 0],
    head: [-0.12, -0.08, 0],
    leftUpperArm: [0.12, -0.78, -0.84],
    leftLowerArm: [0, -1.32, 0],
    rightUpperArm: [0.12, 0.78, 0.84],
    rightLowerArm: [0, 1.32, 0],
    leftUpperLeg: [-0.66, 0, 0.1],
    leftLowerLeg: [1.24, 0, 0],
    rightUpperLeg: [-0.54, 0, -0.1],
    rightLowerLeg: [1.14, 0, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(compress, -0.22, 0),
    P(compress, -0.25, 0),
    P(tuckAir, 0.1, 0.02),
    P(tuckAir, 0.14, 0.02),
    P(blend(tuckAir, AAREN_STANCE, 0.45), 0.06, 0.01),
    P(AAREN_STANCE, 0),
  ];
}

/**
 * Super (Fusion de Koglog) : repli d'engloutissement contre le torse puis position
 * de predateur accroupi (griffes basses pretes a bondir).
 */
function koglogInstallRecipe(): PoseDef[] {
  const engulf = m(AAREN_STANCE, {
    hips: [0.14, 0, 0],
    spine: [0.28, 0, 0],
    chest: [0.26, 0, 0],
    neck: [0.14, 0, 0],
    head: [0.22, 0, 0],
    leftUpperArm: [0.08, -1.04, -0.78],
    leftLowerArm: [0, -1.42, 0],
    rightUpperArm: [0.08, 1.04, 0.78],
    rightLowerArm: [0, 1.42, 0],
    leftUpperLeg: [-0.48, 0, 0.13],
    leftLowerLeg: [0.86, 0, 0],
    rightUpperLeg: [-0.48, 0, -0.13],
    rightLowerLeg: [0.86, 0, 0],
  });

  const predator = m(AAREN_STANCE, {
    hips: [0.14, 0.1, 0],
    spine: [0.26, 0.1, 0],
    chest: [0.24, 0.12, 0],
    neck: [-0.16, -0.08, 0],
    head: [-0.22, -0.1, 0],
    leftUpperArm: [0.06, -0.96, -0.52],
    leftLowerArm: [0, -0.68, 0],
    rightUpperArm: [0.06, 0.96, 0.52],
    rightLowerArm: [0, 0.68, 0],
    leftUpperLeg: [-0.52, 0, 0.15],
    leftLowerLeg: [0.88, 0, 0],
    rightUpperLeg: [0.22, 0, -0.15],
    rightLowerLeg: [0.46, 0, 0],
  });

  const settle = m(predator, {
    spine: [0.18, 0.14, 0],
    chest: [0.16, 0.16, 0],
    head: [-0.14, -0.14, 0],
    leftUpperArm: [0.1, -0.78, -0.72],
    leftLowerArm: [0, -0.96, 0],
    rightUpperArm: [0.1, 0.78, 0.72],
    rightLowerArm: [0, 0.96, 0],
  });

  return [
    P(AAREN_STANCE, 0),
    P(engulf, -0.12, -0.02),
    P(engulf, -0.15, -0.01),
    P(predator, -0.08, 0.04),
    P(predator, -0.07, 0.05),
    P(settle, -0.04, 0.03),
    P(AAREN_STANCE, 0),
  ];
}

const RECIPES: Record<string, PoseRecipe> = {
  clawCombo: clawComboRecipe,
  tendrilWhip: tendrilWhipRecipe,
  ascendingFang: ascendingFangRecipe,
  lowSpinEmbrace: lowSpinEmbraceRecipe,
  airDive: airDiveRecipe,
  spitOrb: spitOrbRecipe,
  shieldAdvance: shieldAdvanceRecipe,
  counterStance: counterStanceRecipe,
  counterBite: counterBiteRecipe,
  trampoline: trampolineRecipe,
  koglogInstall: koglogInstallRecipe,
};

/** 24 coups d'Aaren X Bimi : chaque entree produit un clip unique. */
export const MOVE_CLIP_MAP: Record<string, MoveClipSpec> = {
  aaren_neutral_1: {
    clip: 'Aaren_Neutral_1',
    recipe: 'clawCombo',
    params: { step: 1, twist: 1, reach: 0.9, feral: 0 },
    impactStart: 0.27,
    impactEnd: 0.47,
  },
  aaren_neutral_2: {
    clip: 'Aaren_Neutral_2',
    recipe: 'clawCombo',
    params: { step: 2, twist: -1, reach: 1.05, feral: 0.15 },
    impactStart: 0.29,
    impactEnd: 0.47,
  },
  aaren_neutral_3: {
    clip: 'Aaren_Neutral_3',
    recipe: 'clawCombo',
    params: { step: 3, twist: 1.15, reach: 1.3, feral: 0.3 },
    impactStart: 0.28,
    impactEnd: 0.44,
  },

  aaren_side_1: {
    clip: 'Aaren_Side_1',
    recipe: 'tendrilWhip',
    params: { reach: 0.9, sweep: 1, feral: 0 },
    impactStart: 0.3,
    impactEnd: 0.48,
  },
  aaren_side_2: {
    clip: 'Aaren_Side_2',
    recipe: 'tendrilWhip',
    params: { reach: 1.15, sweep: -1, feral: 0.15 },
    impactStart: 0.31,
    impactEnd: 0.46,
  },
  aaren_side_3: {
    clip: 'Aaren_Side_3',
    recipe: 'tendrilWhip',
    params: { reach: 1.4, sweep: 1.2, feral: 0.35 },
    impactStart: 0.29,
    impactEnd: 0.45,
  },

  aaren_up_1: {
    clip: 'Aaren_Up_1',
    recipe: 'ascendingFang',
    params: { step: 1, lift: 0.9, feral: 0 },
    impactStart: 0.24,
    impactEnd: 0.48,
    crouchDrop: 0.08,
  },
  aaren_up_2: {
    clip: 'Aaren_Up_2',
    recipe: 'ascendingFang',
    params: { step: 2, lift: 1.1, feral: 0.15 },
    impactStart: 0.26,
    impactEnd: 0.48,
    crouchDrop: 0.1,
  },
  aaren_up_3: {
    clip: 'Aaren_Up_3',
    recipe: 'ascendingFang',
    params: { step: 3, lift: 1.35, feral: 0.35 },
    impactStart: 0.24,
    impactEnd: 0.45,
    crouchDrop: 0.12,
  },

  aaren_down_1: {
    clip: 'Aaren_Down_1',
    recipe: 'lowSpinEmbrace',
    params: { step: 1, reach: 0.9, feral: 0 },
    impactStart: 0.27,
    impactEnd: 0.45,
    crouchDrop: 0.14,
  },
  aaren_down_2: {
    clip: 'Aaren_Down_2',
    recipe: 'lowSpinEmbrace',
    params: { step: 2, reach: 1.15, feral: 0.15 },
    impactStart: 0.28,
    impactEnd: 0.44,
    crouchDrop: 0.16,
  },
  aaren_down_3: {
    clip: 'Aaren_Down_3',
    recipe: 'lowSpinEmbrace',
    params: { step: 3, reach: 1.4, feral: 0.4 },
    impactStart: 0.26,
    impactEnd: 0.42,
    crouchDrop: 0.18,
  },

  aaren_jump_light: {
    clip: 'Aaren_Jump_Light',
    recipe: 'airDive',
    params: { heavy: false },
    impactStart: 0.23,
    impactEnd: 0.64,
  },
  aaren_jump_heavy: {
    clip: 'Aaren_Jump_Heavy',
    recipe: 'airDive',
    params: { heavy: true },
    impactStart: 0.25,
    impactEnd: 0.64,
  },

  aaren_special_spit: {
    clip: 'Aaren_Special_Spit',
    recipe: 'spitOrb',
    params: {},
    impactStart: 0.34,
    impactEnd: 0.48,
  },
  aaren_special_shield: {
    clip: 'Aaren_Special_Shield',
    recipe: 'shieldAdvance',
    params: {},
    impactStart: 0.08,
    impactEnd: 0.88,
  },
  aaren_special_counter: {
    clip: 'Aaren_Special_Counter',
    recipe: 'counterStance',
    params: {},
    impactStart: 0.08,
    impactEnd: 0.54,
  },
  aaren_counter_bite: {
    clip: 'Aaren_Counter_Bite',
    recipe: 'counterBite',
    params: {},
    impactStart: 0.14,
    impactEnd: 0.43,
  },
  aaren_special_trampoline: {
    clip: 'Aaren_Special_Trampoline',
    recipe: 'trampoline',
    params: {},
    impactStart: 0.14,
    impactEnd: 0.43,
    crouchDrop: 0.12,
  },

  aaren_super_koglog: {
    clip: 'Aaren_Super_Koglog',
    recipe: 'koglogInstall',
    params: {},
    impactStart: 0.27,
    impactEnd: 0.53,
  },
  aaren_koglog_neutral: {
    clip: 'Aaren_Koglog_Neutral',
    recipe: 'clawCombo',
    params: { step: 3.4, twist: 1.35, reach: 1.45, feral: 0.9 },
    impactStart: 0.22,
    impactEnd: 0.5,
  },
  aaren_koglog_side: {
    clip: 'Aaren_Koglog_Side',
    recipe: 'tendrilWhip',
    params: { reach: 1.6, sweep: 1.35, feral: 0.95 },
    impactStart: 0.25,
    impactEnd: 0.5,
  },
  aaren_koglog_up: {
    clip: 'Aaren_Koglog_Up',
    recipe: 'ascendingFang',
    params: { step: 3.5, lift: 1.5, feral: 0.95 },
    impactStart: 0.21,
    impactEnd: 0.46,
    crouchDrop: 0.08,
  },
  aaren_koglog_down: {
    clip: 'Aaren_Koglog_Down',
    recipe: 'lowSpinEmbrace',
    params: { step: 3.5, reach: 1.55, feral: 0.95 },
    impactStart: 0.23,
    impactEnd: 0.46,
    crouchDrop: 0.16,
  },
};

/** Construit les 24 clips dedies d'Aaren X Bimi. */
export function createAarenClips(vrm: unknown): Record<string, THREE.AnimationClip> {
  return buildCharacterClipRecord(vrm, MOVE_CLIP_MAP, RECIPES);
}

export function createAarenClipList(vrm: unknown): THREE.AnimationClip[] {
  return buildCharacterClips(vrm, MOVE_CLIP_MAP, RECIPES);
}

export { AAREN_STANCE, RECIPES };
