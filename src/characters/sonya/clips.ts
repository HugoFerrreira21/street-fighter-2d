import type * as THREE from 'three';
import { P, m, blend, buildCharacterClipRecord, buildCharacterClips, type BoneRotationMap, type PoseDef, type PoseRecipe } from '../clips_kit';
import type { MoveClipSpec } from '../types';

export const CHAR_ID = 'sonya';

/** Posture de diva : micro au menton, hanche sortie, poids sur la jambe arriere. */
export const SONYA_STANCE: BoneRotationMap = {
  hips: [0.03, -0.1, 0.06],
  spine: [0.02, -0.06, -0.03],
  chest: [0.01, -0.08, -0.04],
  neck: [0.02, 0.1, 0.02],
  head: [0.03, 0.14, 0.03],
  rightShoulder: [0.0, 0.0, 0.04],
  rightUpperArm: [-0.95, 0.35, 0.25],
  rightLowerArm: [-1.9, 0.0, 0.0],
  rightHand: [0.0, 0.3, 0.0],
  leftShoulder: [0.0, 0.0, -0.03],
  leftUpperArm: [0.1, 0.0, -0.72],
  leftLowerArm: [-0.85, 0.0, 0.0],
  leftHand: [0.0, 0.0, 0.0],
  leftUpperLeg: [-0.12, 0.0, 0.05],
  leftLowerLeg: [0.16, 0.0, 0.0],
  leftFoot: [0.02, 0.0, 0.0],
  rightUpperLeg: [0.1, 0.0, -0.05],
  rightLowerLeg: [0.22, 0.0, 0.0],
  rightFoot: [0.04, 0.0, 0.0],
};

/** Estoc de micro : le bras droit part du menton et fouette devant. */
function micThrustRecipe({ height = 0, twist = 0.3, step = 0 }: { height?: number; twist?: number; step?: number } = {}): PoseDef[] {
  const coil = m(SONYA_STANCE, {
    hips: [0.02, 0.18, 0.05],
    spine: [0.03, 0.22, -0.04],
    chest: [0.02, 0.26, -0.05],
    neck: [0.02, -0.12, 0],
    head: [0.04, -0.18, 0],
    rightUpperArm: [-0.55, 0.5, 0.35],
    rightLowerArm: [-2.15, 0, 0],
    rightHand: [0, 0.4, 0],
    leftUpperArm: [0.2, 0, -0.85],
    leftLowerArm: [-1.1, 0, 0],
    leftUpperLeg: [-0.2, 0, 0.06],
    leftLowerLeg: [0.26, 0, 0],
    rightUpperLeg: [0.16, 0, -0.06],
    rightLowerLeg: [0.3, 0, 0],
  });
  const strike = m(SONYA_STANCE, {
    hips: [0.04, -0.24 * twist, 0.05],
    spine: [0.04, -0.3 * twist, -0.02],
    chest: [0.03, -0.34 * twist, -0.03],
    neck: [0.02, 0.16, 0],
    head: [0.02 - 0.2 * height, 0.22, 0],
    rightUpperArm: [-1.5 - 0.5 * height, -0.1, 0.12],
    rightLowerArm: [-0.35, 0, 0],
    rightHand: [0, -0.1, 0],
    leftUpperArm: [-0.15, 0, -0.95],
    leftLowerArm: [-0.5, 0, 0],
    leftUpperLeg: [-0.3 - 0.5 * step, 0, 0.07],
    leftLowerLeg: [0.2 + 0.3 * step, 0, 0],
    rightUpperLeg: [0.24, 0, -0.07],
    rightLowerLeg: [0.16, 0, 0],
  });
  const follow = m(strike, {
    spine: [0.04, -0.4 * twist, 0],
    chest: [0.03, -0.45 * twist, 0],
    head: [0.02, 0.3, 0],
    rightUpperArm: [-1.15 - 0.3 * height, 0.1, 0.3],
    rightLowerArm: [-0.85, 0, 0],
  });
  return [
    P(SONYA_STANCE, 0),
    P(coil, -0.02, -0.03),
    P(coil, -0.03, -0.04),
    P(strike, -0.01, 0.05),
    P(blend(strike, follow, 0.5), -0.01, 0.03),
    P(follow, 0, 0.02),
    P(SONYA_STANCE, 0),
  ];
}

/** Balayage de micro : grand arc horizontal, cheveux et hanches qui suivent. */
function micSwingRecipe({ height = 0, twist = 1, step = 0.2 }: { height?: number; twist?: number; step?: number } = {}): PoseDef[] {
  const windup = m(SONYA_STANCE, {
    hips: [0.02, 0.28, 0.08],
    spine: [0.03, 0.34, -0.03],
    chest: [0.02, 0.4, -0.04],
    neck: [0.02, -0.14, 0],
    head: [0.04, -0.2, 0],
    rightUpperArm: [-0.35 - 0.3 * height, 0.4, 0.55],
    rightLowerArm: [-1.75, 0, 0],
    rightHand: [0, 0.3, 0],
    leftUpperArm: [0.3, 0, -0.9],
    leftLowerArm: [-1.2, 0, 0],
    leftUpperLeg: [-0.18, 0, 0.07],
    leftLowerLeg: [0.24, 0, 0],
    rightUpperLeg: [0.18, 0, -0.07],
    rightLowerLeg: [0.28, 0, 0],
  });
  const impact = m(SONYA_STANCE, {
    hips: [0.04, -0.32 * twist, 0.04],
    spine: [0.04, -0.38 * twist, -0.04],
    chest: [0.03, -0.44 * twist, -0.05],
    neck: [0.02, 0.2, 0],
    head: [0.02 - 0.18 * height, 0.28, 0],
    rightUpperArm: [-1.35 - 0.55 * height, -0.2, -0.25],
    rightLowerArm: [-0.3, 0, 0],
    rightHand: [0, -0.2, 0],
    leftUpperArm: [-0.35, 0, -1.05],
    leftLowerArm: [-0.4, 0, 0],
    leftUpperLeg: [-0.34 - 0.4 * step, 0, 0.08],
    leftLowerLeg: [0.22, 0, 0],
    rightUpperLeg: [0.26, 0, -0.08],
    rightLowerLeg: [0.14, 0, 0],
  });
  const follow = m(impact, {
    spine: [0.04, -0.5 * twist, -0.05],
    chest: [0.03, -0.56 * twist, -0.06],
    head: [0.03, 0.36, 0],
    rightUpperArm: [-0.95 - 0.4 * height, 0.05, 0.15],
    rightLowerArm: [-0.9, 0, 0],
    leftUpperArm: [-0.5, 0, -1.15],
  });
  return [
    P(SONYA_STANCE, 0),
    P(windup, -0.02, -0.03),
    P(blend(windup, impact, 0.3), -0.03, -0.01),
    P(impact, -0.01, 0.04),
    P(blend(impact, follow, 0.5), -0.01, 0.03),
    P(follow, 0, 0.02),
    P(SONYA_STANCE, 0),
  ];
}

/** Marteau de micro : le micro monte tres haut puis s'ecrase devant. */
function micSmashRecipe(): PoseDef[] {
  const raise = m(SONYA_STANCE, {
    hips: [0.02, -0.06, 0.04],
    spine: [-0.1, -0.06, 0],
    chest: [-0.12, -0.08, -0.02],
    neck: [-0.14, 0.08, 0],
    head: [-0.2, 0.1, 0],
    rightUpperArm: [-2.45, 0.2, 0.1],
    rightLowerArm: [-0.45, 0, 0],
    rightHand: [0, 0.1, 0],
    leftUpperArm: [-1.7, 0, -0.35],
    leftLowerArm: [-0.5, 0, 0],
    leftUpperLeg: [-0.16, 0, 0.06],
    leftLowerLeg: [0.18, 0, 0],
    rightUpperLeg: [0.12, 0, -0.06],
    rightLowerLeg: [0.2, 0, 0],
  });
  const smash = m(SONYA_STANCE, {
    hips: [0.12, 0.06, 0.02],
    spine: [0.24, 0.04, 0],
    chest: [0.26, 0.06, 0],
    neck: [-0.16, 0, 0],
    head: [-0.22, 0, 0],
    rightUpperArm: [-0.8, -0.1, 0.05],
    rightLowerArm: [-0.15, 0, 0],
    rightHand: [0.2, 0, 0],
    leftUpperArm: [-0.9, 0, -0.3],
    leftLowerArm: [-0.6, 0, 0],
    leftUpperLeg: [-0.5, 0, 0.08],
    leftLowerLeg: [0.6, 0, 0],
    rightUpperLeg: [0.4, 0, -0.08],
    rightLowerLeg: [0.55, 0, 0],
  });
  return [
    P(SONYA_STANCE, 0),
    P(blend(SONYA_STANCE, raise, 0.7), 0.02, 0.02),
    P(raise, 0.04, 0.03),
    P(smash, -0.08, 0.03),
    P(blend(smash, SONYA_STANCE, 0.3), -0.06, 0.02),
    P(blend(smash, SONYA_STANCE, 0.65), -0.03, 0.01),
    P(SONYA_STANCE, 0),
  ];
}

/** Coup de talon ascendant (anti-aerien) : jambe tendue vers le ciel. */
function heelKickRecipe({ rise = 1 }: { rise?: number } = {}): PoseDef[] {
  const coil = m(SONYA_STANCE, {
    hips: [0.06, -0.04, 0.08],
    spine: [0.08, -0.04, -0.04],
    chest: [0.06, -0.06, -0.05],
    neck: [-0.06, 0.08, 0],
    head: [-0.08, 0.1, 0],
    rightUpperArm: [-0.7, 0.4, 0.3],
    rightLowerArm: [-1.7, 0, 0],
    leftUpperArm: [0.3, 0, -1.0],
    leftLowerArm: [-1.3, 0, 0],
    leftUpperLeg: [-0.35, 0, 0.1],
    leftLowerLeg: [0.7, 0, 0],
    rightUpperLeg: [0.18, 0, -0.1],
    rightLowerLeg: [0.5, 0, 0],
  });
  const kick = m(SONYA_STANCE, {
    hips: [-0.12, -0.1, 0.1],
    spine: [-0.16, -0.06, -0.04],
    chest: [-0.14, -0.08, -0.05],
    neck: [0.06, 0.1, 0],
    head: [0.1, 0.12, 0],
    rightUpperArm: [-2.1, 0.5, 0.2],
    rightLowerArm: [-0.4, 0, 0],
    leftUpperArm: [0.35, 0, -1.15],
    leftLowerArm: [-1.4, 0, 0],
    leftUpperLeg: [-1.55 * rise, 0, 0.12],
    leftLowerLeg: [0.12, 0, 0],
    leftFoot: [-0.3, 0, 0],
    rightUpperLeg: [0.12, 0, -0.08],
    rightLowerLeg: [0.2, 0, 0],
  });
  const follow = m(kick, {
    leftUpperLeg: [-1.2 * rise, 0, 0.1],
    leftLowerLeg: [0.5, 0, 0],
    spine: [-0.2, -0.06, -0.03],
  });
  return [
    P(SONYA_STANCE, 0),
    P(blend(SONYA_STANCE, coil, 0.75), -0.02, -0.01),
    P(coil, -0.05, -0.02),
    P(kick, 0.03, 0.02),
    P(follow, 0.02, 0.02),
    P(blend(follow, SONYA_STANCE, 0.55), 0.01, 0.01),
    P(SONYA_STANCE, 0),
  ];
}

/** Balayage au sol : la jambe fauche, le buste reste haut (ligne de scene). */
function legSweepRecipe({ reach = 1, twist = 1, depth = 1 }: { reach?: number; twist?: number; depth?: number } = {}): PoseDef[] {
  const squat = m(SONYA_STANCE, {
    hips: [0.1 + 0.02 * depth, -0.06, 0.04],
    spine: [0.18 + 0.04 * depth, -0.04, -0.02],
    chest: [0.14 + 0.03 * depth, -0.06, -0.03],
    neck: [-0.08, 0.06, 0],
    head: [-0.12, 0.08, 0],
    rightUpperArm: [-0.5, 0.4, 0.45],
    rightLowerArm: [-1.5, 0, 0],
    leftUpperArm: [-0.35, 0, -0.95],
    leftLowerArm: [-0.6, 0, 0],
    leftUpperLeg: [-0.8 - 0.2 * depth, 0, 0.1],
    leftLowerLeg: [1.1 + 0.25 * depth, 0, 0],
    rightUpperLeg: [0.3, 0, -0.1],
    rightLowerLeg: [1.0 + 0.2 * depth, 0, 0],
    rightFoot: [0.2, 0, 0],
  });
  const sweep = m(squat, {
    hips: [0.08, -0.2 * twist, 0.02],
    spine: [0.14, -0.24 * twist, 0],
    chest: [0.1, -0.28 * twist, 0],
    rightUpperArm: [-0.35, 0.2, 0.6],
    leftUpperArm: [-0.55, 0, -0.75],
    leftUpperLeg: [-0.35 - 0.25 * reach, 0, 0.16],
    leftLowerLeg: [0.15, 0, 0],
    leftFoot: [0.1, 0, 0],
    rightUpperLeg: [0.55 + 0.2 * depth, 0, -0.16],
    rightLowerLeg: [0.9, 0, 0],
  });
  const trail = m(sweep, {
    hips: [0.06, -0.34 * twist, 0.02],
    spine: [0.12, -0.36 * twist, 0],
    chest: [0.08, -0.4 * twist, 0],
    leftUpperLeg: [-0.1 - 0.3 * reach, 0, 0.18],
  });
  return [
    P(SONYA_STANCE, 0),
    P(squat, -0.1, -0.02),
    P(squat, -0.13, -0.03),
    P(sweep, -0.14, 0.02),
    P(trail, -0.13, 0.02),
    P(blend(trail, SONYA_STANCE, 0.5), -0.07, 0.01),
    P(SONYA_STANCE, 0),
  ];
}

/** Micro aerien : balayage en l'air, jambes ramenees. */
function airMicRecipe({ spin = 0 }: { spin?: number } = {}): PoseDef[] {
  const air = m(SONYA_STANCE, {
    hips: [-0.04, spin, 0],
    spine: [-0.06, spin * 0.8, 0],
    chest: [-0.05, spin * 0.9, 0],
    neck: [0.04, -spin * 0.4, 0],
    head: [0.06, -spin * 0.5, 0],
    rightUpperArm: [-2.2, 0.3, -0.2],
    rightLowerArm: [-0.4, 0, 0],
    leftUpperArm: [-0.4, 0, -1.0],
    leftLowerArm: [-1.2, 0, 0],
    leftUpperLeg: [-0.9, 0, 0.1],
    leftLowerLeg: [1.2, 0, 0],
    rightUpperLeg: [-0.5, 0, -0.08],
    rightLowerLeg: [1.1, 0, 0],
  });
  const swing = m(air, {
    rightUpperArm: [-1.1, -0.2, -0.5],
    rightLowerArm: [-0.3, 0, 0],
    spine: [-0.05, spin + 0.3, 0],
    chest: [-0.04, spin + 0.35, 0],
  });
  return [
    P(SONYA_STANCE, 0),
    P(blend(SONYA_STANCE, air, 0.7), 0.06, 0),
    P(air, 0.08, 0),
    P(swing, 0.07, 0.02),
    P(blend(swing, air, 0.4), 0.06, 0.01),
    P(blend(swing, SONYA_STANCE, 0.5), 0.03, 0),
    P(SONYA_STANCE, 0),
  ];
}

/** Lasso : le bras droit decrit un grand cercle au-dessus de la tete. */
function lassoRecipe(): PoseDef[] {
  const overhead = m(SONYA_STANCE, {
    hips: [0.04, 0.12, 0.05],
    spine: [0.03, 0.16, -0.03],
    chest: [0.02, 0.2, -0.04],
    neck: [-0.06, -0.08, 0],
    head: [-0.1, -0.1, 0],
    rightUpperArm: [-2.55, 0.2, 0.15],
    rightLowerArm: [-0.5, 0, 0],
    rightHand: [0, 0.4, 0],
    leftUpperArm: [0.25, 0, -1.0],
    leftLowerArm: [-1.1, 0, 0],
    leftUpperLeg: [-0.18, 0, 0.06],
    leftLowerLeg: [0.3, 0, 0],
    rightUpperLeg: [0.16, 0, -0.06],
    rightLowerLeg: [0.34, 0, 0],
  });
  const whirlA = m(overhead, {
    hips: [0.04, -0.1, 0.05],
    spine: [0.03, -0.14, -0.03],
    chest: [0.02, -0.18, -0.04],
    rightUpperArm: [-2.25, 0.1, -0.55],
    rightLowerArm: [-0.35, 0, 0],
  });
  const whirlB = m(overhead, {
    rightUpperArm: [-2.35, 0.6, 0.6],
    rightLowerArm: [-0.7, 0, 0],
  });
  const snap = m(overhead, {
    hips: [0.05, -0.26, 0.04],
    spine: [0.04, -0.3, -0.02],
    chest: [0.03, -0.34, -0.03],
    neck: [0.02, 0.16, 0],
    head: [0.04, 0.2, 0],
    rightUpperArm: [-1.75, -0.2, -0.15],
    rightLowerArm: [-0.2, 0, 0],
    leftUpperArm: [-0.3, 0, -0.9],
  });
  return [
    P(SONYA_STANCE, 0),
    P(blend(SONYA_STANCE, overhead, 0.7), 0.02, -0.02),
    P(overhead, 0.03, -0.03),
    P(whirlA, 0.03, 0),
    P(whirlB, 0.02, 0.01),
    P(snap, 0, 0.03),
    P(SONYA_STANCE, 0),
  ];
}

/** Onde vocale : micro au menton, buste ouvert, bras libre lance en avant. */
function vocalWaveRecipe({ power = 1 }: { power?: number } = {}): PoseDef[] {
  const inhale = m(SONYA_STANCE, {
    hips: [0.04, 0.06, 0.06],
    spine: [-0.06, 0.08, -0.03],
    chest: [-0.08, 0.1, -0.04],
    neck: [-0.12, 0.06, 0],
    head: [-0.18, 0.08, 0],
    rightUpperArm: [-1.6, 0.4, 0.2],
    rightLowerArm: [-1.9, 0, 0],
    rightHand: [0, 0.4, 0],
    leftUpperArm: [-0.5, 0, -1.05],
    leftLowerArm: [-1.2, 0, 0],
    leftUpperLeg: [-0.14, 0, 0.06],
    leftLowerLeg: [0.2, 0, 0],
    rightUpperLeg: [0.12, 0, -0.06],
    rightLowerLeg: [0.26, 0, 0],
  });
  const belt = m(SONYA_STANCE, {
    hips: [0.05, -0.06, 0.06],
    spine: [-0.02, -0.04, -0.03],
    chest: [-0.04, -0.06, -0.04],
    neck: [-0.1, 0.1, 0],
    head: [-0.16, 0.12, 0],
    rightUpperArm: [-1.35, 0.3, 0.35],
    rightLowerArm: [-2.0, 0, 0],
    rightHand: [0, 0.45, 0],
    leftUpperArm: [-1.45 - 0.25 * power, 0, -0.35],
    leftLowerArm: [-0.25, 0, 0],
    leftHand: [0, 0, 0.15],
    leftUpperLeg: [-0.2, 0, 0.06],
    leftLowerLeg: [0.22, 0, 0],
    rightUpperLeg: [0.18, 0, -0.06],
    rightLowerLeg: [0.24, 0, 0],
  });
  const push = m(belt, {
    leftUpperArm: [-1.75 - 0.3 * power, 0, -0.2],
    leftLowerArm: [-0.05, 0, 0],
    chest: [-0.06, -0.1, -0.03],
    neck: [-0.14, 0.12, 0],
    head: [-0.22, 0.14, 0],
  });
  return [
    P(SONYA_STANCE, 0),
    P(inhale, 0.01, -0.02),
    P(inhale, 0.02, -0.03),
    P(belt, 0.01, 0.02),
    P(push, 0, 0.04),
    P(blend(push, belt, 0.5), 0, 0.03),
    P(SONYA_STANCE, 0),
  ];
}

/** Nuage rose : Sonya s'accroupit et souffle le nuage vers le sol. */
function pinkCloudRecipe(): PoseDef[] {
  const gather = m(SONYA_STANCE, {
    hips: [0.12, -0.1, 0.06],
    spine: [0.16, -0.08, -0.02],
    chest: [0.12, -0.1, -0.03],
    neck: [-0.04, 0.08, 0],
    head: [-0.06, 0.1, 0],
    rightUpperArm: [-1.1, 0.45, 0.3],
    rightLowerArm: [-1.95, 0, 0],
    leftUpperArm: [-0.65, 0, -0.55],
    leftLowerArm: [-1.55, 0, 0],
    leftUpperLeg: [-0.55, 0, 0.1],
    leftLowerLeg: [0.9, 0, 0],
    rightUpperLeg: [0.25, 0, -0.1],
    rightLowerLeg: [0.85, 0, 0],
  });
  const blow = m(gather, {
    hips: [0.06, -0.3, 0.02],
    spine: [0.1, -0.34, 0],
    chest: [0.06, -0.38, 0],
    neck: [0.06, 0.2, 0],
    head: [0.12, 0.24, 0],
    rightUpperArm: [-1.5, 0.15, 0.1],
    rightLowerArm: [-1.2, 0, 0],
    leftUpperArm: [-1.85, 0, -0.25],
    leftLowerArm: [-0.15, 0, 0],
  });
  return [
    P(SONYA_STANCE, 0),
    P(blend(SONYA_STANCE, gather, 0.8), -0.08, -0.02),
    P(gather, -0.12, -0.03),
    P(blow, -0.13, 0.03),
    P(blend(blow, gather, 0.4), -0.11, 0.02),
    P(blend(blow, SONYA_STANCE, 0.5), -0.05, 0.01),
    P(SONYA_STANCE, 0),
  ];
}

/** Projecteur : saut de scene, micro pointe vers le ciel, jambe arriere tendue. */
function spotlightRecipe(): PoseDef[] {
  const crouch = m(SONYA_STANCE, {
    hips: [0.1, -0.08, 0.06],
    spine: [0.14, -0.06, -0.02],
    chest: [0.1, -0.08, -0.03],
    neck: [-0.06, 0.08, 0],
    head: [-0.1, 0.1, 0],
    rightUpperArm: [-0.6, 0.45, 0.4],
    rightLowerArm: [-2.0, 0, 0],
    leftUpperArm: [0.35, 0, -0.95],
    leftLowerArm: [-1.2, 0, 0],
    leftUpperLeg: [-0.7, 0, 0.1],
    leftLowerLeg: [1.15, 0, 0],
    rightUpperLeg: [0.35, 0, -0.1],
    rightLowerLeg: [1.1, 0, 0],
  });
  const leap = m(SONYA_STANCE, {
    hips: [-0.06, -0.02, 0.04],
    spine: [-0.12, -0.02, 0],
    chest: [-0.14, -0.04, -0.02],
    neck: [-0.24, 0.06, 0],
    head: [-0.32, 0.08, 0],
    rightUpperArm: [-2.85, 0.15, 0.05],
    rightLowerArm: [-0.15, 0, 0],
    rightHand: [0, 0.2, 0],
    leftUpperArm: [-1.15, 0, -0.85],
    leftLowerArm: [-0.5, 0, 0],
    leftUpperLeg: [-0.85, 0, 0.12],
    leftLowerLeg: [0.5, 0, 0],
    leftFoot: [-0.2, 0, 0],
    rightUpperLeg: [0.35, 0, -0.12],
    rightLowerLeg: [0.7, 0, 0],
    rightFoot: [0.2, 0, 0],
  });
  return [
    P(SONYA_STANCE, 0),
    P(crouch, -0.14, -0.02),
    P(crouch, -0.16, -0.03),
    P(leap, 0.16, 0.03),
    P(blend(leap, crouch, 0.35), 0.12, 0.02),
    P(blend(leap, SONYA_STANCE, 0.6), 0.04, 0.01),
    P(SONYA_STANCE, 0),
  ];
}

/** Super Love Song : micro au levre, bras ouverts, tete renversee, final. */
function loveSongRecipe(): PoseDef[] {
  const intro = m(SONYA_STANCE, {
    hips: [0.04, 0.04, 0.06],
    spine: [-0.08, 0.06, -0.03],
    chest: [-0.12, 0.08, -0.04],
    neck: [-0.18, 0.06, 0],
    head: [-0.26, 0.08, 0],
    rightUpperArm: [-1.7, 0.45, 0.15],
    rightLowerArm: [-1.95, 0, 0],
    rightHand: [0, 0.5, 0],
    leftUpperArm: [-1.2, 0, -0.7],
    leftLowerArm: [-0.8, 0, 0],
    leftUpperLeg: [-0.16, 0, 0.06],
    leftLowerLeg: [0.24, 0, 0],
    rightUpperLeg: [0.14, 0, -0.06],
    rightLowerLeg: [0.3, 0, 0],
  });
  const belt = m(intro, {
    hips: [0.05, -0.04, 0.06],
    spine: [-0.14, -0.02, -0.03],
    chest: [-0.2, -0.04, -0.04],
    neck: [-0.26, 0.1, 0],
    head: [-0.36, 0.12, 0],
    leftUpperArm: [-2.5, 0, -0.25],
    leftLowerArm: [-0.2, 0, 0],
    leftHand: [0, 0, 0.2],
  });
  const finale = m(belt, {
    hips: [0.06, -0.16, 0.05],
    spine: [-0.1, -0.18, -0.02],
    chest: [-0.14, -0.22, -0.03],
    neck: [-0.18, 0.2, 0],
    head: [-0.28, 0.26, 0],
    rightUpperArm: [-2.2, 0.2, -0.35],
    rightLowerArm: [-0.5, 0, 0],
    leftUpperArm: [-1.9, 0, -0.6],
  });
  return [
    P(SONYA_STANCE, 0),
    P(blend(SONYA_STANCE, intro, 0.7), 0.02, -0.02),
    P(intro, 0.03, -0.03),
    P(belt, 0.04, 0.02),
    P(finale, 0.02, 0.03),
    P(blend(finale, SONYA_STANCE, 0.35), 0.01, 0.01),
    P(SONYA_STANCE, 0),
  ];
}

export const RECIPES: Record<string, PoseRecipe> = {
  micThrust: micThrustRecipe,
  micSwing: micSwingRecipe,
  micSmash: micSmashRecipe,
  heelKick: heelKickRecipe,
  legSweep: legSweepRecipe,
  airMic: airMicRecipe,
  lasso: lassoRecipe,
  vocalWave: vocalWaveRecipe,
  pinkCloud: pinkCloudRecipe,
  spotlight: spotlightRecipe,
  loveSong: loveSongRecipe,
};

// ---------------------------------------------------------------------------
// Table des 19 coups de Sonya : un clip dedie par coup
// ---------------------------------------------------------------------------

export const MOVE_CLIP_MAP: Record<string, MoveClipSpec> = {
  sonya_neutral_1: {
    clip: 'Sonya_Neutral_1',
    recipe: 'micThrust',
    params: { height: 0, twist: 0.3, step: 0.15 },
    impactStart: 0.24,
    impactEnd: 0.44,
    crouchDrop: 0,
  },
  sonya_neutral_2: {
    clip: 'Sonya_Neutral_2',
    recipe: 'micSwing',
    params: { height: 0, twist: 0.7, step: 0.25 },
    impactStart: 0.26,
    impactEnd: 0.46,
    crouchDrop: 0,
  },
  sonya_neutral_3: {
    clip: 'Sonya_Neutral_3',
    recipe: 'micSmash',
    params: {},
    impactStart: 0.26,
    impactEnd: 0.48,
    crouchDrop: 0,
  },

  sonya_side_1: {
    clip: 'Sonya_Side_1',
    recipe: 'micSwing',
    params: { height: 0.2, twist: 0.9, step: 0.3 },
    impactStart: 0.24,
    impactEnd: 0.46,
    crouchDrop: 0,
    hideHandMicOnActive: true,
  },
  sonya_side_2: {
    clip: 'Sonya_Side_2',
    recipe: 'micSwing',
    params: { height: 0.6, twist: 1, step: 0.35 },
    impactStart: 0.26,
    impactEnd: 0.46,
    crouchDrop: 0,
    hideHandMicOnActive: true,
  },
  sonya_side_3: {
    clip: 'Sonya_Side_3',
    recipe: 'micThrust',
    params: { height: 0.4, twist: 1, step: 0.55 },
    impactStart: 0.24,
    impactEnd: 0.5,
    crouchDrop: 0,
    hideHandMicOnActive: true,
  },

  sonya_up_1: {
    clip: 'Sonya_Up_1',
    recipe: 'heelKick',
    params: { rise: 0.75 },
    impactStart: 0.22,
    impactEnd: 0.48,
    crouchDrop: 0,
    pitchUp: -0.18,
  },
  sonya_up_2: {
    clip: 'Sonya_Up_2',
    recipe: 'heelKick',
    params: { rise: 0.95 },
    impactStart: 0.24,
    impactEnd: 0.48,
    crouchDrop: 0,
    pitchUp: -0.24,
  },
  sonya_up_3: {
    clip: 'Sonya_Up_3',
    recipe: 'heelKick',
    params: { rise: 1.15 },
    impactStart: 0.26,
    impactEnd: 0.52,
    crouchDrop: 0,
    pitchUp: -0.28,
  },

  sonya_down_1: {
    clip: 'Sonya_Down_1',
    recipe: 'legSweep',
    params: { reach: 0.6, twist: 0.7, depth: 0.6 },
    impactStart: 0.24,
    impactEnd: 0.46,
    crouchDrop: 0.34,
  },
  sonya_down_2: {
    clip: 'Sonya_Down_2',
    recipe: 'legSweep',
    params: { reach: 0.9, twist: 0.95, depth: 0.9 },
    impactStart: 0.26,
    impactEnd: 0.46,
    crouchDrop: 0.38,
  },
  sonya_down_3: {
    clip: 'Sonya_Down_3',
    recipe: 'legSweep',
    params: { reach: 1.2, twist: 1.15, depth: 1.15 },
    impactStart: 0.26,
    impactEnd: 0.5,
    crouchDrop: 0.44,
  },

  sonya_jump_light: {
    clip: 'Sonya_Jump_Light',
    recipe: 'airMic',
    params: { spin: 0.15 },
    impactStart: 0.22,
    impactEnd: 0.46,
    crouchDrop: 0,
  },
  sonya_jump_heavy: {
    clip: 'Sonya_Jump_Heavy',
    recipe: 'airMic',
    params: { spin: 0.35 },
    impactStart: 0.28,
    impactEnd: 0.5,
    crouchDrop: 0,
  },

  sonya_special_lasso: {
    clip: 'Sonya_Special_Lasso',
    recipe: 'lasso',
    params: {},
    impactStart: 0.26,
    impactEnd: 0.48,
    crouchDrop: 0,
  },
  sonya_special_vocal_wave: {
    clip: 'Sonya_Special_Vocal_Wave',
    recipe: 'vocalWave',
    params: { power: 1 },
    impactStart: 0.22,
    impactEnd: 0.72,
    crouchDrop: 0,
    singing: true,
  },
  sonya_special_pink_cloud: {
    clip: 'Sonya_Special_Pink_Cloud',
    recipe: 'pinkCloud',
    params: {},
    impactStart: 0.32,
    impactEnd: 0.65,
    crouchDrop: 0.16,
    singing: true,
  },
  sonya_special_spotlight: {
    clip: 'Sonya_Special_Spotlight',
    recipe: 'spotlight',
    params: {},
    impactStart: 0.18,
    impactEnd: 0.68,
    crouchDrop: 0,
    pitchUp: -0.18,
  },
  sonya_super_love_song: {
    clip: 'Sonya_Super_Love_Song',
    recipe: 'loveSong',
    params: {},
    impactStart: 0.28,
    impactEnd: 0.68,
    crouchDrop: 0,
    singing: true,
  },
};

/** Construit les 19 clips de Sonya (un par coup, aucun partage). */
export function createSonyaClips(vrm: unknown): Record<string, THREE.AnimationClip> {
  return buildCharacterClipRecord(vrm, MOVE_CLIP_MAP, RECIPES);
}

export function createSonyaClipList(vrm: unknown): THREE.AnimationClip[] {
  return buildCharacterClips(vrm, MOVE_CLIP_MAP, RECIPES);
}