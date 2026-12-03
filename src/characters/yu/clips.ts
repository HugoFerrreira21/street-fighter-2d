/**
 * YÙ — Artémis · The Hunter : jeu d'animations EXCLUSIF.
 *
 * Avant ce module, les 33 coups de Yu se partageaient 8 clips communs : tous les
 * tirs, tous les masques et toutes les flèches jouaient la même animation.
 * Desormais chaque coup possede SON clip, construit ici, a partir du vocabulaire
 * propre de l'archere :
 *
 *   - armement d'arc (corde tiree, buste en opposition, appui arriere),
 *   - detente seche (main de corde fouetee derriere l'epaule, overshoot),
 *   - estoc de fleche tenue en main (buste projete, arc garde au corps),
 *   - gestuelle de masque (roue crantee, saisie a la ceinture, masque plaque),
 *   - gestes du Renard (dash furtif, leurre projete, appel du double fantome),
 *   - rituel de la Pluie des 4 Masques (tir vers le ciel puis danse des masques).
 *
 * Chaque masque animal imprime sa propre signature sur la pose (FLAVOR) :
 *   Ours  = masse, dos voute, appuis larges, corde tres tiree ;
 *   Loup  = corps tres bas, tete en avant, detente rasante ;
 *   Aigle = buste ouvert, menton haut, appui qui decolle ;
 *   Renard = buste vrille, feinte d'epaule, tete de biais.
 */
import type * as THREE from 'three';
import {
  P,
  m,
  add,
  blend,
  buildCharacterClipRecord,
  buildCharacterClips,
  type BoneRotationMap,
  type PoseDef,
  type PoseRecipe,
} from '../clips_kit';
import type { MoveClipSpec } from '../types';

export const CHAR_ID = 'yu';

/** Garde-robe de l'archere : arc tenu main gauche, corde main droite. */
const YU_STANCE: BoneRotationMap = {
  hips: [0.02, -0.06, 0.0],
  spine: [0.03, -0.05, 0.0],
  chest: [0.02, -0.06, 0.0],
  neck: [0.02, 0.08, 0.0],
  head: [0.02, 0.1, 0.0],
  leftShoulder: [0.0, 0.0, -0.06],
  leftUpperArm: [0.12, -0.78, -0.3],
  leftLowerArm: [0.0, 0.0, -0.5],
  leftHand: [0.0, 0.0, 0.1],
  rightShoulder: [0.0, 0.0, 0.06],
  rightUpperArm: [-0.52, 0.28, 0.54],
  rightLowerArm: [-1.05, 0.0, 0.0],
  rightHand: [0.0, 0.0, 0.0],
  leftUpperLeg: [-0.14, 0.0, 0.06],
  leftLowerLeg: [0.18, 0.0, 0.0],
  leftFoot: [0.02, 0.0, 0.0],
  rightUpperLeg: [0.12, 0.0, -0.06],
  rightLowerLeg: [0.16, 0.0, 0.0],
  rightFoot: [0.02, 0.0, 0.0],
};

/** Signature posturale de chaque masque animal (deltas additifs). */
const FLAVOR: Record<string, BoneRotationMap> = {
  bear: {
    hips: [0.03, 0, 0],
    spine: [0.07, 0, 0],
    chest: [0.05, 0, 0],
    neck: [0.04, 0, 0],
    head: [0.05, 0, 0],
    leftUpperArm: [0.04, 0, -0.05],
    rightUpperArm: [-0.05, -0.06, 0.06],
    leftUpperLeg: [-0.08, 0, 0.04],
    leftLowerLeg: [0.1, 0, 0],
    rightUpperLeg: [0.06, 0, -0.04],
    rightLowerLeg: [0.08, 0, 0],
  },
  wolf: {
    spine: [0.09, 0, 0],
    chest: [0.06, 0, 0],
    neck: [0.12, 0, 0],
    head: [0.14, 0, 0],
    leftUpperArm: [0.05, 0, 0.04],
    leftUpperLeg: [-0.12, 0, 0.03],
    leftLowerLeg: [0.2, 0, 0],
    rightUpperLeg: [0.08, 0, -0.03],
    rightLowerLeg: [0.18, 0, 0],
  },
  eagle: {
    spine: [-0.06, 0, 0],
    chest: [-0.05, 0, 0],
    neck: [-0.14, 0, 0],
    head: [-0.18, 0, 0],
    leftUpperArm: [-0.14, 0, 0.1],
    rightUpperArm: [-0.1, 0, 0],
    leftUpperLeg: [0.08, 0, 0],
    leftLowerLeg: [-0.08, 0, 0],
    rightLowerLeg: [-0.06, 0, 0],
  },
  fox: {
    hips: [0, -0.06, 0],
    spine: [0, -0.09, 0.03],
    chest: [0, -0.11, 0.04],
    neck: [0, 0.12, 0],
    head: [0.02, 0.16, 0.05],
    rightUpperArm: [0, 0.1, 0],
    leftUpperLeg: [-0.05, 0, 0.02],
    leftLowerLeg: [0.08, 0, 0],
  },
};

function flavored(bones: BoneRotationMap, flavor?: string | null): BoneRotationMap {
  return flavor && FLAVOR[flavor] ? add(bones, FLAVOR[flavor]) : bones;
}

/**
 * Armement complet : corde tiree au maximum, buste recule et vrille.
 * @param {{aim?:number, twist?:number, crouch?:number, lever?:number}} opts
 *        aim > 0 : tir vers le ciel, aim < 0 : tir rasant.
 */
function yuDraw({ aim = 0, twist = 0, crouch = 0, lever = 1 }: { aim?: number; twist?: number; crouch?: number; lever?: number } = {}): BoneRotationMap {
  const c = crouch;
  return m(YU_STANCE, {
    // Buste haut et legerement en arriere, epaules en opposition (pas de chute arriere)
    hips: [0.02 - 0.02 * c, -0.1 - 0.1 * twist, 0.02],
    spine: [0.0 + 0.16 * c, -0.1 - 0.12 * twist, 0.02],
    chest: [-0.02 + 0.18 * c, -0.12 - 0.14 * twist, 0.03],
    // La tete vise la cible, dans l'axe de la fleche
    neck: [-0.06 - 0.26 * aim, -0.04 + 0.06 * twist, 0],
    head: [-0.06 - 0.38 * aim, -0.12 + 0.08 * twist, 0],
    // Bras d'arc : tendu DEVANT (lacet du bras, pas un simple balancement), a hauteur d'epaule
    leftShoulder: [0, 0, -0.1],
    leftUpperArm: [0.4 + 0.25 * aim, -1.52, 0],
    leftLowerArm: [0, 0, 0],
    leftHand: [0, 0, 0.12],
    // Bras de corde : coude haut et en arriere (mesure), main a l'ancre le long de la machoire
    rightUpperArm: [-0.8 + 0.08 * aim, -0.8, -0.2],
    rightLowerArm: [1.4, -2.2, 1.2 + 0.06 * lever],
    rightHand: [0, 0, -0.1],
    // Appuis : fente avant basse mais pieds au sol, poids reparti
    leftUpperLeg: [-0.34 - 0.35 * c, 0, 0.1],
    leftLowerLeg: [0.3 + 0.6 * c, 0, 0],
    leftFoot: [-0.04 + 0.08 * c, 0, 0],
    rightUpperLeg: [0.26 + 0.2 * c, 0, -0.1],
    rightLowerLeg: [0.3 + 0.5 * c, 0, 0],
    rightFoot: [0.1 + 0.06 * c, 0, 0],
  });
}

/** Detente explosive : la main de corde fuse derriere l'epaule, buste fouette. */
function yuRelease({ aim = 0, twist = 0, crouch = 0, power = 1 }: { aim?: number; twist?: number; crouch?: number; power?: number } = {}): BoneRotationMap {
  return m(YU_STANCE, {
    // Detente : le buste passe devant, l'epaule de corde s'ouvre vers l'arriere
    hips: [0.03, 0.18 + 0.1 * twist, -0.02],
    spine: [0.02, 0.2 + 0.12 * twist, -0.02],
    chest: [0.0, 0.24 + 0.12 * twist, -0.03],
    neck: [-0.04 - 0.2 * aim, -0.08, 0],
    head: [-0.04 - 0.3 * aim, -0.14, 0],
    leftShoulder: [0, 0, -0.08],
    leftUpperArm: [0.42 + 0.22 * aim, -1.56, 0.04],
    leftLowerArm: [0, 0, 0.05],
    leftHand: [0, 0, 0.08],
    // Main de corde : part derriere l'epaule, coude ouvert (l'accompagnement continue)
    rightUpperArm: [-0.45 - 0.08 * aim, 0.1, -0.62],
    rightLowerArm: [0.5, -0.9, 0.55 + 0.05 * power],
    rightHand: [0, 0, 0],
    leftUpperLeg: [-0.38 - 0.3 * crouch, 0, 0.1],
    leftLowerLeg: [0.26 + 0.5 * crouch, 0, 0],
    leftFoot: [-0.02, 0, 0],
    rightUpperLeg: [0.3 + 0.25 * crouch, 0, -0.1],
    rightLowerLeg: [0.22 + 0.4 * crouch, 0, 0],
    rightFoot: [0.12, 0, 0],
  });
}

/**
 * Accompagnement : le bras d'arc reste tendu vers la cible, la main de corde
 * reste ouverte loin derriere l'epaule (overshoot) — memes axes mesures que
 * l'armement et la detente, donc aucune torsion en fin de tir.
 */
function yuFollow({ aim = 0, twist = 0 }: { aim?: number; twist?: number } = {}): BoneRotationMap {
  return m(YU_STANCE, {
    hips: [0.04, 0.3 + 0.08 * twist, -0.02],
    spine: [0.05, 0.26 + 0.1 * twist, -0.02],
    chest: [0.04, 0.3 + 0.1 * twist, -0.03],
    neck: [0.02 - 0.16 * aim, -0.22, 0],
    head: [-0.02 - 0.26 * aim, -0.28, 0],
    // Bras d'arc : la ligne de tir tient jusqu'au bout (suite directe de la detente)
    leftShoulder: [0, 0, -0.08],
    leftUpperArm: [0.46 + 0.2 * aim, -1.6, 0.02],
    leftLowerArm: [0, 0, 0.04],
    leftHand: [0, 0, 0.06],
    // Main de corde : fouetee derriere l'epaule, coude ouvert plus loin qu'a la detente
    rightUpperArm: [-0.5 - 0.06 * aim, 0.14, -0.72],
    rightLowerArm: [0.55, -1.0, 0.6],
    rightHand: [0, -0.22, 0],
    leftUpperLeg: [-0.22, 0, 0.07],
    leftLowerLeg: [0.22, 0, 0],
    rightUpperLeg: [0.18, 0, -0.07],
    rightLowerLeg: [0.2, 0, 0],
  });
}

// ---------------------------------------------------------------------------
// Recettes (vocabulaire gestuel de Yu)
// ---------------------------------------------------------------------------

/** Tir a l'arc : armement -> detente -> accompagnement. */
function shotRecipe({ aim = 0, twist = 0, crouch = 0, power = 1, flavor = null }: { aim?: number; twist?: number; crouch?: number; power?: number; flavor?: string | null } = {}): PoseDef[] {
  const peak = flavored(yuDraw({ aim, twist, crouch, lever: power }), flavor);
  const rel = flavored(yuRelease({ aim, twist, crouch, power }), flavor);
  const fol = flavored(yuFollow({ aim, twist }), flavor);
  const rest = flavored(YU_STANCE, flavor);
  return [
    P(rest, 0),
    P(blend(rest, peak, 0.58), -0.04 - 0.05 * crouch),
    P(peak, -0.06 - 0.11 * crouch, -0.03),
    P(rel, -0.01, 0.04),
    P(blend(rel, fol, 0.55), -0.02, 0.03),
    P(fol, -0.02, 0.02),
    P(rest, 0),
  ];
}

/** Coup d'arc au corps a corps : l'arc balaie de l'interieur vers l'exterieur. */
function bowSwingRecipe({ height = 0, twist = 1, rising = false }: { height?: number; twist?: number; rising?: boolean } = {}): PoseDef[] {
  const windup = m(YU_STANCE, {
    hips: [0.04, 0.1 * twist, 0],
    spine: [0.04, 0.32 * twist, 0.04],
    chest: [0.03, 0.38 * twist, 0.05],
    neck: [0.02, -0.12, 0],
    head: [0.04, -0.18, 0],
    leftUpperArm: [-0.45 - 0.3 * height, 0, 0.35],
    leftLowerArm: [-1.35, 0, 0],
    leftHand: [0, 0, 0.2],
    rightUpperArm: [-0.3, 0.1, 0.2],
    rightLowerArm: [-1.5, 0, 0],
    leftUpperLeg: [-0.2, 0, 0.06],
    leftLowerLeg: [0.3, 0, 0],
    rightUpperLeg: [0.1, 0, -0.06],
    rightLowerLeg: [0.26, 0, 0],
  });
  const impact = m(YU_STANCE, {
    hips: [0.05, -0.22 * twist, 0],
    spine: [0.05, -0.34 * twist, -0.05],
    chest: [0.04, -0.4 * twist, -0.06],
    neck: [0.02, 0.16, 0],
    head: [0.06 + (rising ? -0.24 : 0.04), 0.22, 0],
    leftUpperArm: [-1.5 - 0.5 * height, 0, -0.72],
    leftLowerArm: [-0.12, 0, 0],
    leftHand: [0, 0, 0.05],
    rightUpperArm: [-0.2, -0.2, 0.3],
    rightLowerArm: [-1.3, 0, 0],
    leftUpperLeg: [-0.34, 0, 0.08],
    leftLowerLeg: [0.22, 0, 0],
    rightUpperLeg: [0.22, 0, -0.08],
    rightLowerLeg: [0.18, 0, 0],
  });
  const follow = m(impact, {
    spine: [0.05, -0.44 * twist, -0.06],
    chest: [0.04, -0.5 * twist, -0.07],
    head: [0.04, 0.3, 0],
    leftUpperArm: [-1.2 - 0.35 * height, 0, -0.95],
    leftLowerArm: [-0.4, 0, 0],
  });
  return [
    P(YU_STANCE, 0),
    P(windup, -0.03, -0.02),
    P(blend(windup, impact, 0.35), -0.05, 0),
    P(impact, -0.02, 0.04),
    P(blend(impact, follow, 0.5), -0.02, 0.03),
    P(follow, -0.02, 0.02),
    P(YU_STANCE, 0),
  ];
}

/**
 * Coup de fleche en main (yu_side_2) : estoc puis taille rapides de la main
 * droite qui tient une fleche en poignard, buste projete en avant ; l'arc
 * reste colle au buste en garde, verrouille dans la main gauche.
 */
function arrowSlashRecipe(): PoseDef[] {
  const coil = m(YU_STANCE, {
    // Mise en charge : buste vrille en arriere, poids sur l'appui arriere
    hips: [0.05, -0.18, 0],
    spine: [0.06, -0.26, 0.03],
    chest: [0.05, -0.3, 0.04],
    neck: [0.04, 0.14, 0],
    head: [0.06, 0.18, 0],
    // Arc en garde : rentre contre le buste, coude plie
    leftShoulder: [0, 0, -0.12],
    leftUpperArm: [0.28, -0.62, -0.42],
    leftLowerArm: [0, 0, -0.85],
    leftHand: [0, 0, 0.14],
    // Fleche en poignard : main droite chambre a la hanche, coude plie
    rightShoulder: [0, 0, 0.08],
    rightUpperArm: [-0.2, 0.55, 0.95],
    rightLowerArm: [-1.7, 0, 0],
    rightHand: [0, -0.2, 0],
    leftUpperLeg: [-0.16, 0, 0.05],
    leftLowerLeg: [0.26, 0, 0],
    rightUpperLeg: [0.14, 0, -0.05],
    rightLowerLeg: [0.3, 0, 0],
  });
  const thrust = m(coil, {
    // ESTOC : buste projete, epaules lancees dans l'axe de la cible
    hips: [0.06, 0.3, -0.02],
    spine: [0.14, 0.34, -0.02],
    chest: [0.16, 0.38, -0.03],
    neck: [0.02, -0.16, 0],
    head: [0.04, -0.2, 0],
    leftShoulder: [0, 0, -0.06],
    leftUpperArm: [0.34, -0.7, -0.5],
    leftLowerArm: [0, 0, -0.7],
    // Main droite fusee devant, fleche pointee vers l'adversaire
    rightShoulder: [0, 0, 0.16],
    rightUpperArm: [-0.14, 1.35, 0.25],
    rightLowerArm: [-0.28, 0, 0],
    rightHand: [0, 0.08, 0],
    // Fente avant : le poids plonge vers la cible
    leftUpperLeg: [-0.36, 0, 0.08],
    leftLowerLeg: [0.2, 0, 0],
    rightUpperLeg: [0.3, 0, -0.08],
    rightLowerLeg: [0.16, 0, 0],
  });
  const slash = m(thrust, {
    // TAILLE : la fleche tranche vers le bas, epaule ouverte
    chest: [0.22, 0.42, -0.03],
    head: [0.16, -0.24, 0],
    rightUpperArm: [-0.4, 1.5, 0.32],
    rightLowerArm: [-0.6, 0, 0],
    leftUpperArm: [0.36, -0.78, -0.55],
  });
  const settle = m(slash, {
    hips: [0.05, 0.2, 0],
    spine: [0.1, 0.24, 0.02],
    chest: [0.12, 0.26, 0.02],
    head: [0.08, -0.12, 0],
    // Rebond : la main de fleche revient en garde, coude re-plie
    rightUpperArm: [-0.5, 1.1, 0.4],
    rightLowerArm: [-0.95, 0, 0],
  });
  return [
    P(YU_STANCE, 0),
    P(coil, -0.04, -0.02),
    P(blend(coil, thrust, 0.18), -0.05, 0),
    P(thrust, -0.02, 0.05),
    P(slash, -0.02, 0.03),
    P(blend(slash, settle, 0.6), -0.02, 0.01),
    P(YU_STANCE, 0),
  ];
}

/** Tir a bout portant : corde a peine armee, arc pousse vers l'adversaire. */
function pointBlankRecipe({ aim = 0, crouch = 0 }: { aim?: number; crouch?: number } = {}): PoseDef[] {
  const coil = m(YU_STANCE, {
    hips: [0.03, -0.08, 0],
    spine: [0.06, -0.04, 0.02],
    chest: [0.05, -0.06, 0.03],
    neck: [0.02, 0.1, 0],
    head: [0.04, 0.12, 0],
    leftUpperArm: [-0.86, 0, -0.12],
    leftLowerArm: [-0.9, 0, 0],
    rightUpperArm: [-0.72, 0.3, 0.5],
    rightLowerArm: [-1.9, 0, 0],
    leftUpperLeg: [-0.26, 0, 0.06],
    leftLowerLeg: [0.36, 0, 0],
    rightUpperLeg: [0.14, 0, -0.06],
    rightLowerLeg: [0.3, 0, 0],
  });
  const shove = m(YU_STANCE, {
    hips: [0.05, 0.14, 0.05],
    spine: [0.05, 0.18, 0.04],
    chest: [0.04, 0.2, 0.05],
    neck: [0.02 - 0.2 * aim, -0.1, 0],
    head: [-0.02 - 0.28 * aim, -0.14, 0],
    leftUpperArm: [-1.62 - 0.3 * aim, 0, -0.34],
    leftLowerArm: [-0.02, 0, 0],
    leftHand: [0, 0, 0],
    rightUpperArm: [-0.5, 0.5, 0.9],
    rightLowerArm: [-1.2, 0, 0],
    rightHand: [0, -0.24, 0],
    leftUpperLeg: [-0.4 - 0.3 * crouch, 0, 0.08],
    leftLowerLeg: [0.24 + 0.4 * crouch, 0, 0],
    rightUpperLeg: [0.3, 0, -0.08],
    rightLowerLeg: [0.14, 0, 0],
  });
  return [
    P(YU_STANCE, 0),
    P(coil, -0.05, -0.03),
    P(coil, -0.07, -0.04),
    P(shove, -0.01, 0.06),
    P(blend(shove, YU_STANCE, 0.25), -0.02, 0.03),
    P(blend(shove, YU_STANCE, 0.6), -0.01, 0.01),
    P(YU_STANCE, 0),
  ];
}

/** Roue crantee des masques : les deux mains montent devant le visage. */
function maskWheelRecipe({ spread = 1, dip = 1 }: { spread?: number; dip?: number } = {}): PoseDef[] {
  const lift = m(YU_STANCE, {
    hips: [0.02, -0.02 - 0.03 * dip, 0],
    spine: [0.03 + 0.03 * dip, 0, 0],
    chest: [0.02 + 0.02 * dip, -0.02, 0],
    neck: [0.06 * dip, 0.06, 0],
    head: [0.12 * dip, 0.08, 0],
    leftUpperArm: [-1.05, 0, 0.35 * spread],
    leftLowerArm: [-1.75, 0, 0],
    leftHand: [0, 0.2, 0],
    rightUpperArm: [-1.0, 0, -0.2 * spread],
    rightLowerArm: [-1.85, 0, 0],
    rightHand: [0, -0.2, 0],
    leftUpperLeg: [-0.1, 0, 0.05],
    leftLowerLeg: [0.14, 0, 0],
    rightUpperLeg: [0.1, 0, -0.05],
    rightLowerLeg: [0.14, 0, 0],
  });
  const open = m(lift, {
    neck: [0.02 * dip, 0.14, 0],
    head: [0.04 * dip, 0.18, 0.04],
    leftUpperArm: [-1.15, 0, 0.5 * spread],
    leftLowerArm: [-1.6, 0, 0],
    rightUpperArm: [-1.1, 0, -0.35 * spread],
    rightLowerArm: [-1.7, 0, 0],
  });
  const pick = m(open, {
    neck: [0.04 * dip, -0.1, 0],
    head: [0.1 * dip, -0.14, -0.03],
    leftUpperArm: [-1.3, 0, 0.2 * spread],
    leftLowerArm: [-1.5, 0, 0],
    rightUpperArm: [-0.9, 0.2, -0.1 * spread],
    rightLowerArm: [-1.95, 0, 0],
  });
  return [
    P(YU_STANCE, 0),
    P(blend(YU_STANCE, lift, 0.6), -0.01),
    P(lift, -0.02),
    P(open, -0.02, 0.01),
    P(pick, -0.03, 0),
    P(blend(pick, YU_STANCE, 0.45), -0.02),
    P(YU_STANCE, 0),
  ];
}

/** Saisie du masque a la ceinture puis masque plaque sur le visage. */
function maskSwapRecipe({ flavor = null }: { flavor?: string | null } = {}): PoseDef[] {
  const reach = m(YU_STANCE, {
    hips: [0.02, -0.12, 0],
    spine: [0.08, -0.1, 0],
    chest: [0.06, -0.12, 0.02],
    neck: [0.1, 0.06, 0],
    head: [0.18, 0.08, 0],
    rightUpperArm: [-0.15, 0.5, 0.85],
    rightLowerArm: [-1.55, 0, 0],
    rightHand: [0, -0.3, 0],
    leftUpperArm: [-0.7, 0, -0.45],
    leftLowerArm: [-0.9, 0, 0],
    leftUpperLeg: [-0.18, 0, 0.06],
    leftLowerLeg: [0.28, 0, 0],
    rightUpperLeg: [0.14, 0, -0.06],
    rightLowerLeg: [0.24, 0, 0],
  });
  const raise = m(reach, {
    neck: [0.04, 0.02, 0],
    head: [0.1, 0.04, 0],
    rightUpperArm: [-0.9, 0.4, 0.3],
    rightLowerArm: [-1.85, 0, 0],
    rightHand: [0, -0.1, 0],
  });
  const press = flavored(
    m(raise, {
      neck: [-0.04, 0, 0],
      head: [-0.1, 0, 0],
      rightUpperArm: [-1.15, 0.2, 0.06],
      rightLowerArm: [-1.95, 0, 0],
      rightHand: [0, 0.1, 0],
      spine: [0.02, -0.02, 0],
      chest: [0.01, -0.03, 0],
    }),
    flavor
  );
  return [
    P(YU_STANCE, 0),
    P(reach, -0.05, -0.02),
    P(reach, -0.06, -0.03),
    P(raise, -0.03, 0),
    P(press, -0.04, 0.01),
    P(press, -0.02, 0),
    P(flavored(YU_STANCE, flavor), 0),
  ];
}

/**
 * Feinte dans le dos (yu_fox_side) : dash furtif du Renard — corps tres bas,
 * buste penche loin en avant comme un sprinteur, arc rentre contre le buste,
 * main droite tendue derriere pour l'elancement.
 */
function foxDashRecipe(): PoseDef[] {
  const fox = (bones: BoneRotationMap): BoneRotationMap => flavored(bones, 'fox');
  const coil = fox(m(YU_STANCE, {
    // Flexion de depart : elle se plie sur l'appui arriere, regard vers la cible
    hips: [0.1, 0.1, 0],
    spine: [0.14, 0.08, 0.02],
    chest: [0.12, 0.1, 0.03],
    neck: [-0.12, -0.1, 0],
    head: [-0.16, -0.12, 0],
    leftUpperLeg: [-0.2, 0, 0.06],
    leftLowerLeg: [0.4, 0, 0],
    rightUpperLeg: [0.2, 0, -0.06],
    rightLowerLeg: [0.45, 0, 0],
  }));
  const sprint = fox(m(YU_STANCE, {
    // Sprint furtif : corps bas, buste projete tres en avant
    hips: [0.16, 0.14, 0],
    spine: [0.3, 0.12, 0.02],
    chest: [0.32, 0.14, 0.03],
    // La tete se releve pour guider le cross-up (malicieuse via le delta Renard)
    neck: [-0.26, -0.06, 0],
    head: [-0.3, -0.08, 0],
    // Arc rentre contre le buste, main gauche verrouillee devant l'epaule
    leftShoulder: [0, 0, -0.14],
    leftUpperArm: [0.32, -0.55, -0.55],
    leftLowerArm: [0, 0, -1.0],
    leftHand: [0, 0, 0.12],
    // Main droite tendue derriere, detendue vers l'arriere pour l'elancement
    rightShoulder: [0, 0, 0.1],
    rightUpperArm: [-0.2, -0.85, 0.3],
    rightLowerArm: [-0.4, 0, 0],
    rightHand: [0, -0.15, 0],
    // Stride complet : genou avant haut, jambe arriere en poussee
    leftUpperLeg: [-0.75, 0, 0.08],
    leftLowerLeg: [0.35, 0, 0],
    leftFoot: [0.28, 0, 0],
    rightUpperLeg: [0.55, 0, -0.08],
    rightLowerLeg: [1.15, 0, 0],
    rightFoot: [0.3, 0, 0],
  }));
  const glide = m(sprint, {
    // Le dash file : meme silhouette basse, appuis encore plus decales
    hips: [0.18, 0.1, 0],
    spine: [0.32, 0.08, 0.02],
    chest: [0.34, 0.1, 0.03],
    leftUpperLeg: [-0.85, 0, 0.08],
    rightUpperLeg: [0.65, 0, -0.08],
  });
  const rise = fox(m(glide, {
    // Releve : elle se redresse en glissant, tete qui pivote (elle passe dans le dos)
    hips: [0.06, 0.18, 0],
    spine: [0.14, 0.2, 0],
    chest: [0.12, 0.22, 0.02],
    neck: [0, 0.1, 0],
    head: [0.02, 0.14, 0],
    leftUpperArm: [0.2, -0.68, -0.4],
    leftLowerArm: [0, 0, -0.7],
    rightUpperArm: [-0.4, -0.2, 0.2],
    rightLowerArm: [-0.8, 0, 0],
    leftUpperLeg: [-0.4, 0, 0.06],
    leftLowerLeg: [0.3, 0, 0],
    rightUpperLeg: [0.3, 0, -0.06],
    rightLowerLeg: [0.35, 0, 0],
  }));
  return [
    P(YU_STANCE, 0),
    P(coil, -0.06, -0.02),
    P(blend(coil, sprint, 0.4), -0.1, 0),
    P(sprint, -0.13, 0.05),
    P(glide, -0.13, 0.04),
    P(rise, -0.06, 0.01),
    P(YU_STANCE, 0),
  ];
}

/**
 * Clone leurre (yu_fox_down) : pas de recul souple puis geste sec de la main
 * droite qui projette l'illusion devant elle — posture malicieuse du Renard,
 * debout, sans agenouillement (le leurre est une silhouette debout).
 */
function foxDecoyRecipe(): PoseDef[] {
  const fox = (bones: BoneRotationMap): BoneRotationMap => flavored(bones, 'fox');
  const gather = fox(m(YU_STANCE, {
    // Pas de recul : poids transfere sur l'appui arriere
    hips: [0.04, -0.14, 0],
    spine: [0.06, -0.1, 0.02],
    chest: [0.05, -0.12, 0.03],
    neck: [0.04, 0.1, 0],
    head: [0.06, 0.12, 0],
    // Arc baisse en garde le long du corps
    leftShoulder: [0, 0, -0.08],
    leftUpperArm: [0.3, -0.5, -0.5],
    leftLowerArm: [0, 0, -0.75],
    // Main droite ramenee a la hanche : elle saisit l'illusion dans son dos
    rightUpperArm: [-0.25, 0.5, 0.9],
    rightLowerArm: [-1.8, 0, 0],
    rightHand: [0, -0.25, 0],
    leftUpperLeg: [-0.12, 0, 0.05],
    leftLowerLeg: [0.24, 0, 0],
    rightUpperLeg: [0.18, 0, -0.05],
    rightLowerLeg: [0.34, 0, 0],
  }));
  const flick = fox(m(gather, {
    // Geste sec : la main droite claque vers l'avant/bas et depose le leurre
    hips: [0.05, 0.24, -0.02],
    spine: [0.08, 0.26, -0.02],
    chest: [0.08, 0.28, -0.03],
    neck: [0, -0.14, 0],
    head: [0.04, -0.18, 0],
    rightShoulder: [0, 0, 0.14],
    rightUpperArm: [-0.3, 1.15, 0.4],
    rightLowerArm: [-0.5, 0, 0],
    rightHand: [0, -0.3, 0],
    // Le recul s'installe : jambe arriere chargee
    leftUpperLeg: [-0.2, 0, 0.05],
    leftLowerLeg: [0.28, 0, 0],
    rightUpperLeg: [0.28, 0, -0.06],
    rightLowerLeg: [0.26, 0, 0],
  }));
  const release = m(flick, {
    // L'illusion file : la main s'ouvre, le buste accompagne sans basculer
    chest: [0.12, 0.32, -0.03],
    head: [0.1, -0.22, 0],
    rightUpperArm: [-0.42, 1.3, 0.5],
    rightLowerArm: [-0.35, 0, 0],
  });
  const smug = fox(m(release, {
    // Posture malicieuse : hanche sortie, tete de biais, elle se rejouit
    hips: [0.04, 0.16, 0],
    spine: [0.04, 0.18, 0.02],
    chest: [0.04, 0.2, 0.03],
    neck: [0.04, 0.08, 0],
    head: [0.08, 0.12, 0.04],
    rightUpperArm: [-0.45, 0.9, 0.55],
    rightLowerArm: [-1.0, 0, 0],
    rightHand: [0, -0.15, 0],
  }));
  return [
    P(YU_STANCE, 0),
    P(gather, -0.03, -0.03),
    P(gather, -0.04, -0.04),
    P(flick, -0.01, -0.01),
    P(release, -0.02, -0.02),
    P(smug, -0.02, -0.01),
    P(YU_STANCE, 0),
  ];
}

/**
 * Double fantomatique (yu_fox_up) : invocation — la main droite se leve
 * au-dessus et derriere l'epaule pour appeler le double, buste ouvert, arc
 * tenu bas en garde.
 */
function foxGhostRecipe(): PoseDef[] {
  const fox = (bones: BoneRotationMap): BoneRotationMap => flavored(bones, 'fox');
  const charge = fox(m(YU_STANCE, {
    // Mise en charge : genoux souples, main droite ramenee a la poitrine
    hips: [0.04, 0.08, 0],
    spine: [0.06, 0.06, 0],
    chest: [0.06, 0.08, 0.02],
    neck: [0.02, 0.06, 0],
    head: [0.04, 0.08, 0],
    // Arc deja garde bas : main gauche verrouillee
    leftShoulder: [0, 0, -0.08],
    leftUpperArm: [0.26, -0.5, -0.5],
    leftLowerArm: [0, 0, -0.8],
    rightUpperArm: [-0.35, 0.6, 0.75],
    rightLowerArm: [-1.6, 0, 0],
    rightHand: [0, -0.3, 0],
    leftUpperLeg: [-0.16, 0, 0.05],
    leftLowerLeg: [0.3, 0, 0],
    rightUpperLeg: [0.14, 0, -0.05],
    rightLowerLeg: [0.34, 0, 0],
  }));
  const call = fox(m(charge, {
    // APPEL : buste ouvert, main droite fusee au-dessus/derriere l'epaule
    hips: [-0.02, 0.22, 0],
    spine: [-0.04, 0.26, -0.02],
    chest: [-0.05, 0.3, -0.03],
    neck: [-0.18, -0.06, 0],
    head: [-0.26, -0.08, 0],
    // Arc tenu bas en garde pendant toute l'invocation
    leftUpperArm: [0.2, -0.42, -0.55],
    leftLowerArm: [0, 0, -0.9],
    rightShoulder: [0, 0, -0.1],
    rightUpperArm: [-0.35, -0.5, -0.85],
    rightLowerArm: [-0.3, 0, 0],
    rightHand: [0, -0.35, 0],
    // Jambes posees : l'appui arriere ancre l'invocation
    leftUpperLeg: [-0.24, 0, 0.06],
    leftLowerLeg: [0.26, 0, 0],
    rightUpperLeg: [0.22, 0, -0.06],
    rightLowerLeg: [0.3, 0, 0],
  }));
  const hold = m(call, {
    // Le double se forme : la main tient l'appel encore plus haut, doigts ecartes
    rightUpperArm: [-0.45, -0.6, -0.95],
    rightLowerArm: [-0.45, 0, 0],
    head: [-0.32, -0.1, 0],
  });
  const dismiss = fox(m(hold, {
    // Descente : la main balaie devant le buste, l'illusion vit sa vie
    hips: [0.04, 0.12, 0],
    spine: [0.1, 0.16, 0.02],
    chest: [0.1, 0.18, 0.02],
    neck: [0.02, 0.02, 0],
    head: [0.04, 0.04, 0],
    rightUpperArm: [-0.55, 0.7, 0.6],
    rightLowerArm: [-1.1, 0, 0],
    rightHand: [0, -0.15, 0],
    leftUpperArm: [0.24, -0.55, -0.45],
    leftLowerArm: [0, 0, -0.7],
  }));
  return [
    P(YU_STANCE, 0),
    P(blend(YU_STANCE, charge, 0.6), -0.02, -0.02),
    P(charge, -0.03, -0.02),
    P(call, -0.01, 0),
    P(hold, -0.02, 0),
    P(dismiss, -0.02, 0.01),
    P(YU_STANCE, 0),
  ];
}

/** Super Art : tir vers le ciel puis danse rituelle des quatre masques. */
function superMasksRecipe(): PoseDef[] {
  const skyDraw = flavored(yuDraw({ aim: 1, twist: 0, crouch: 0.15, lever: 1 }), 'eagle');
  const skyRelease = flavored(yuRelease({ aim: 1, twist: 0, crouch: 0.1, power: 1 }), 'eagle');
  const ritual = m(YU_STANCE, {
    hips: [-0.06, 0, 0],
    spine: [-0.14, 0.1, 0],
    chest: [-0.16, 0.12, 0],
    neck: [-0.3, 0, 0],
    head: [-0.4, 0, 0],
    leftUpperArm: [-2.35, 0, -0.35],
    leftLowerArm: [-0.3, 0, 0],
    leftHand: [0, 0, 0.2],
    rightUpperArm: [-2.25, 0, 0.4],
    rightLowerArm: [-0.35, 0, 0],
    rightHand: [0, 0, -0.15],
    leftUpperLeg: [-0.1, 0, 0.1],
    leftLowerLeg: [0.16, 0, 0],
    rightUpperLeg: [0.1, 0, -0.1],
    rightLowerLeg: [0.16, 0, 0],
  });
  const whirling = m(ritual, {
    hips: [0.02, 0.45, 0],
    spine: [0.04, 0.5, 0],
    chest: [0.03, 0.55, 0],
    neck: [0, -0.2, 0],
    head: [-0.05, -0.3, 0],
    leftUpperArm: [-1.75, 0, -0.95],
    rightUpperArm: [-1.6, 0, 1.0],
  });
  const settling = m(YU_STANCE, {
    neck: [-0.08, 0, 0],
    head: [-0.12, 0, 0],
    leftUpperArm: [-1.3, 0, -0.5],
    rightUpperArm: [-0.8, 0.3, 0.6],
  });
  return [
    P(YU_STANCE, 0),
    P(blend(YU_STANCE, skyDraw, 0.6), -0.06, -0.02),
    P(skyDraw, -0.08, -0.03),
    P(skyRelease, 0.03, 0.02),
    P(ritual, 0.04, 0),
    P(whirling, 0.02, -0.02),
    P(settling, 0),
  ];
}

const RECIPES: Record<string, PoseRecipe> = {
  shot: shotRecipe,
  arrowSlash: arrowSlashRecipe,
  bowSwing: bowSwingRecipe,
  pointBlank: pointBlankRecipe,
  maskWheel: maskWheelRecipe,
  maskSwap: maskSwapRecipe,
  foxDash: foxDashRecipe,
  foxDecoy: foxDecoyRecipe,
  foxGhost: foxGhostRecipe,
  superMasks: superMasksRecipe,
};

// ---------------------------------------------------------------------------
// Table des 33 coups : un clip dedie par coup (aucun clip partage)
// ---------------------------------------------------------------------------

export const MOVE_CLIP_MAP: Record<string, MoveClipSpec> = {
  // --- Normaux a chaine (arc, main gauche ; corde, main droite) ---
  yu_neutral_1: {
    clip: 'Yu_Neutral_1',
    recipe: 'shot',
    params: { aim: 0, twist: 0.15, power: 0.55 },
    impactStart: 0.42,
    impactEnd: 0.58,
    bowDraw: true,
  },
  yu_neutral_2: {
    clip: 'Yu_Neutral_2',
    recipe: 'shot',
    params: { aim: 0, twist: 0.32, power: 0.8 },
    impactStart: 0.44,
    impactEnd: 0.6,
    bowDraw: true,
  },
  yu_neutral_3: {
    clip: 'Yu_Neutral_3',
    recipe: 'shot',
    params: { aim: 0.12, twist: 0.5, power: 1 },
    impactStart: 0.44,
    impactEnd: 0.64,
    bowDraw: true,
  },

  // --- Normaux cote : balayage d'arc puis tir a bout portant ---
  yu_side_1: {
    clip: 'Yu_Side_1',
    recipe: 'bowSwing',
    params: { height: 0, twist: 0.8 },
    impactStart: 0.3,
    impactEnd: 0.58,
    bowDraw: true,
    meleeBow: true,
  },
  yu_side_2: {
    clip: 'Yu_Side_2',
    recipe: 'arrowSlash',
    params: {},
    impactStart: 0.32,
    impactEnd: 0.6,
    meleeBow: true,
    yawTwist: 0.24,
  },
  yu_side_3: {
    clip: 'Yu_Side_3',
    recipe: 'pointBlank',
    params: { aim: 0, crouch: 0.1 },
    impactStart: 0.34,
    impactEnd: 0.64,
    bowDraw: true,
    pointBlank: true,
  },

  // --- Normaux haut : tir vers le ciel ---
  yu_up_1: {
    clip: 'Yu_Up_1',
    recipe: 'shot',
    params: { aim: 0.85, twist: 0.1, power: 0.6 },
    impactStart: 0.4,
    impactEnd: 0.62,
    bowDraw: true,
  },
  yu_up_2: {
    clip: 'Yu_Up_2',
    recipe: 'shot',
    params: { aim: 1, twist: 0.2, power: 0.85 },
    impactStart: 0.4,
    impactEnd: 0.64,
    bowDraw: true,
  },
  yu_up_3: {
    clip: 'Yu_Up_3',
    recipe: 'shot',
    params: { aim: 1.15, twist: 0.3, power: 1, crouch: 0.12 },
    impactStart: 0.38,
    impactEnd: 0.68,
    bowDraw: true,
    pitchUp: -0.12,
  },

  // --- Normal bas : ouverture de la roue crantee des masques ---
  yu_down: {
    clip: 'Yu_Down_Wheel',
    recipe: 'maskWheel',
    params: { spread: 1, dip: 1 },
    impactStart: 0.2,
    impactEnd: 0.8,
    crouchDrop: 0,
    maskSwap: true,
  },

  // --- Aerien ---
  yu_jump_light: {
    clip: 'Yu_Jump_Light',
    recipe: 'shot',
    params: { aim: -0.35, twist: 0.1, power: 0.6, crouch: 0.25 },
    impactStart: 0.38,
    impactEnd: 0.6,
    bowDraw: true,
  },
  yu_jump_heavy: {
    clip: 'Yu_Jump_Heavy',
    recipe: 'shot',
    params: { aim: -0.55, twist: 0.3, power: 1, crouch: 0.35 },
    impactStart: 0.4,
    impactEnd: 0.64,
    bowDraw: true,
  },

  // --- MASQUE OURS : masse, corde surpuissante, appuis larges ---
  yu_bear_neutral: {
    clip: 'Yu_Bear_Neutral',
    recipe: 'shot',
    params: { aim: 0, twist: 0.1, power: 1, crouch: 0.2, flavor: 'bear' },
    impactStart: 0.42,
    impactEnd: 0.7,
    bowDraw: true,
    heavyShot: true,
  },
  yu_bear_side: {
    clip: 'Yu_Bear_Side',
    recipe: 'shot',
    params: { aim: 0, twist: 0.45, power: 1, crouch: 0.15, flavor: 'bear' },
    impactStart: 0.4,
    impactEnd: 0.66,
    bowDraw: true,
    heavyShot: true,
    yawTwist: 0.3,
  },
  yu_bear_down: {
    clip: 'Yu_Bear_Down',
    recipe: 'shot',
    params: { aim: -0.55, twist: 0, power: 1, crouch: 0.45, flavor: 'bear' },
    impactStart: 0.4,
    impactEnd: 0.66,
    crouchDrop: 0.14,
    bowDraw: true,
    heavyShot: true,
  },
  yu_bear_up: {
    clip: 'Yu_Bear_Up',
    recipe: 'shot',
    params: { aim: 1.05, twist: 0.15, power: 1, crouch: 0.25, flavor: 'bear' },
    impactStart: 0.4,
    impactEnd: 0.68,
    bowDraw: true,
    heavyShot: true,
    pitchUp: -0.18,
  },

  // --- MASQUE LOUP : corps ras, detente seche ---
  yu_wolf_neutral: {
    clip: 'Yu_Wolf_Neutral',
    recipe: 'shot',
    params: { aim: 0, twist: 0.2, power: 0.7, crouch: 0.3, flavor: 'wolf' },
    impactStart: 0.36,
    impactEnd: 0.56,
    bowDraw: true,
  },
  yu_wolf_side: {
    clip: 'Yu_Wolf_Side',
    recipe: 'shot',
    params: { aim: 0, twist: 0.5, power: 0.8, crouch: 0.28, flavor: 'wolf' },
    impactStart: 0.32,
    impactEnd: 0.56,
    bowDraw: true,
    yawTwist: 0.28,
  },
  yu_wolf_down: {
    clip: 'Yu_Wolf_Down',
    recipe: 'shot',
    params: { aim: -0.6, twist: 0, power: 0.75, crouch: 0.55, flavor: 'wolf' },
    impactStart: 0.38,
    impactEnd: 0.58,
    bowDraw: true,
  },
  yu_wolf_up: {
    clip: 'Yu_Wolf_Up',
    recipe: 'shot',
    params: { aim: 0.95, twist: 0.15, power: 0.8, crouch: 0.32, flavor: 'wolf' },
    impactStart: 0.3,
    impactEnd: 0.54,
    bowDraw: true,
    pitchUp: -0.14,
  },

  // --- MASQUE AIGLE : buste ouvert, tir ascendant ---
  yu_eagle_neutral: {
    clip: 'Yu_Eagle_Neutral',
    recipe: 'shot',
    params: { aim: 0.25, twist: 0.15, power: 0.85, crouch: 0, flavor: 'eagle' },
    impactStart: 0.4,
    impactEnd: 0.6,
    bowDraw: true,
  },
  yu_eagle_side: {
    clip: 'Yu_Eagle_Side',
    recipe: 'shot',
    params: { aim: 0.85, twist: 0.25, power: 0.9, flavor: 'eagle' },
    impactStart: 0.38,
    impactEnd: 0.66,
    bowDraw: true,
    pitchUp: -0.1,
  },
  yu_eagle_down: {
    clip: 'Yu_Eagle_Down',
    recipe: 'shot',
    params: { aim: 0.55, twist: 0, power: 0.9, crouch: -0.1, flavor: 'eagle' },
    impactStart: 0.38,
    impactEnd: 0.62,
    bowDraw: true,
    pitchUp: -0.16,
  },
  yu_eagle_up: {
    clip: 'Yu_Eagle_Up',
    recipe: 'shot',
    params: { aim: -0.75, twist: 0.25, power: 1, crouch: 0, flavor: 'eagle' },
    impactStart: 0.3,
    impactEnd: 0.58,
    bowDraw: true,
  },

  // --- MASQUE RENARD : feinte d'epaule, buste vrille, gestes de masque ---
  yu_fox_neutral: {
    clip: 'Yu_Fox_Neutral',
    recipe: 'shot',
    params: { aim: 0, twist: 0.65, power: 0.7, crouch: 0.12, flavor: 'fox' },
    impactStart: 0.38,
    impactEnd: 0.58,
    bowDraw: true,
    maskPose: true,
  },
  yu_fox_side: {
    clip: 'Yu_Fox_Side',
    recipe: 'foxDash',
    params: { flavor: 'fox' },
    impactStart: 0.24,
    impactEnd: 0.58,
    maskPose: true,
  },
  yu_fox_down: {
    clip: 'Yu_Fox_Down',
    recipe: 'foxDecoy',
    params: { flavor: 'fox' },
    impactStart: 0.3,
    impactEnd: 0.7,
    maskPose: true,
  },
  yu_fox_up: {
    clip: 'Yu_Fox_Up',
    recipe: 'foxGhost',
    params: { flavor: 'fox' },
    impactStart: 0.24,
    impactEnd: 0.7,
    maskPose: true,
  },

  // --- Super Art : La Pluie des 4 Masques ---
  yu_super_four_masks: {
    clip: 'Yu_Super_Four_Masks',
    recipe: 'superMasks',
    params: {},
    impactStart: 0.24,
    impactEnd: 0.74,
    maskPose: true,
  },
  yu_super_wave_fox: {
    clip: 'Yu_Super_Wave_Fox',
    recipe: 'shot',
    params: { aim: 0.1, twist: 0.7, power: 0.75, flavor: 'fox' },
    impactStart: 0.4,
    impactEnd: 0.6,
    bowDraw: true,
  },
  yu_super_wave_wolf: {
    clip: 'Yu_Super_Wave_Wolf',
    recipe: 'shot',
    params: { aim: -0.15, twist: 0.35, power: 0.9, crouch: 0.3, flavor: 'wolf' },
    impactStart: 0.4,
    impactEnd: 0.6,
    bowDraw: true,
  },
  yu_super_wave_eagle: {
    clip: 'Yu_Super_Wave_Eagle',
    recipe: 'shot',
    params: { aim: 0.6, twist: 0.2, power: 0.95, flavor: 'eagle' },
    impactStart: 0.4,
    impactEnd: 0.6,
    bowDraw: true,
  },
  yu_super_wave_bear: {
    clip: 'Yu_Super_Wave_Bear',
    recipe: 'shot',
    params: { aim: 0.05, twist: 0.15, power: 1, crouch: 0.25, flavor: 'bear' },
    impactStart: 0.4,
    impactEnd: 0.6,
    bowDraw: true,
    heavyShot: true,
  },
};

/** Construit les 33 clips de Yu (un par coup, aucun partage). */
export function createYuClips(vrm: unknown): Record<string, THREE.AnimationClip> {
  return buildCharacterClipRecord(vrm, MOVE_CLIP_MAP, RECIPES);
}

export function createYuClipList(vrm: unknown): THREE.AnimationClip[] {
  return buildCharacterClips(vrm, MOVE_CLIP_MAP, RECIPES);
}

export { YU_STANCE, FLAVOR, RECIPES };
