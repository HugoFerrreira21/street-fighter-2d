/**
 * CHARLOTTE — Apollon · Twin-Blade Dancer : jeu d'animations EXCLUSIF.
 *
 * Charlotte ne joue plus les coups d'epee mocap partages : tout son set est
 * ecrit ici, dans son propre vocabulaire de danseuse a deux lames.
 *
 *   - tailles diagonales : la lame droite trace le haut, la gauche repond au sol,
 *   - pirouettes 360 deg : buste vertical, lames en croix horizontale,
 *   - glissades basses a demi-lame pendant le lancer en vol,
 *   - garde croisee du Contre, riposte en croix ascendante,
 *   - lancers de lame (boomerang / lame celeste) conserves tels quels,
 *   - Super Duo : Charlotte ouvre la scene pendant que Charles frappe.
 *
 * Le clip de lancer d'origine (createThrowClips) est repris a l'identique :
 * il est deja cale sur la fenetre de relachement du moteur.
 */
import { P, m, blend, buildProceduralVRMClip, buildCharacterClips } from './clips_kit.mjs';

export const CHAR_ID = 'charlotte';

/** Posture de danseuse : double-lame en main droite, main gauche ouverte. */
const CHARLOTTE_STANCE = {
  hips: [0.02, -0.14, 0.04],
  spine: [0.03, -0.1, -0.02],
  chest: [0.02, -0.12, -0.03],
  neck: [0.02, 0.12, 0.0],
  head: [0.02, 0.16, 0.02],
  rightShoulder: [0.0, 0.0, 0.04],
  rightUpperArm: [-0.75, 0.3, 0.4],
  rightLowerArm: [-1.6, 0.0, 0.0],
  rightHand: [0.0, 0.25, 0.0],
  leftShoulder: [0.0, 0.0, -0.04],
  leftUpperArm: [-0.3, 0.0, -0.6],
  leftLowerArm: [-1.0, 0.0, 0.0],
  leftHand: [0.0, 0.0, 0.0],
  leftUpperLeg: [-0.16, 0.0, 0.07],
  leftLowerLeg: [0.2, 0.0, 0.0],
  leftFoot: [0.02, 0.0, 0.0],
  rightUpperLeg: [0.14, 0.0, -0.07],
  rightLowerLeg: [0.2, 0.0, 0.0],
  rightFoot: [0.03, 0.0, 0.0],
};

// ---------------------------------------------------------------------------
function createThrowClips(vrm) {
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


// ---------------------------------------------------------------------------
// Recettes (vocabulaire de lame de Charlotte)
// ---------------------------------------------------------------------------

/** Taille diagonale : la lame droite monte puis fend vers le bas-gauche. */
function slashRecipe({ height = 0.4, twist = 1, reverse = false } = {}) {
  const dir = reverse ? -1 : 1;
  const windup = m(CHARLOTTE_STANCE, {
    hips: [0.02, 0.3 * twist, 0.02],
    spine: [0.04, 0.38 * twist, -0.02],
    chest: [0.02, 0.44 * twist, -0.03],
    neck: [0.02, -0.16, 0],
    head: [0.04, -0.22, 0],
    rightUpperArm: [-2.3 - 0.5 * height, 0.3, -0.1 * dir],
    rightLowerArm: [-0.55, 0, 0],
    rightHand: [0, 0.3, 0],
    leftUpperArm: [-0.9, 0, -0.9],
    leftLowerArm: [-1.3, 0, 0],
    leftUpperLeg: [-0.2, 0, 0.07],
    leftLowerLeg: [0.24, 0, 0],
    rightUpperLeg: [0.16, 0, -0.07],
    rightLowerLeg: [0.28, 0, 0],
  });
  const impact = m(CHARLOTTE_STANCE, {
    hips: [0.04, -0.34 * twist, 0.03],
    spine: [0.05, -0.42 * twist, -0.04],
    chest: [0.03, -0.5 * twist, -0.05],
    neck: [0.02, 0.2, 0],
    head: [0.02 + 0.1 * height, 0.26, 0],
    rightUpperArm: [-1.25 - 0.45 * height, -0.25, 0.15 * dir],
    rightLowerArm: [-0.2, 0, 0],
    rightHand: [0, -0.2, 0],
    leftUpperArm: [-0.15, 0, -1.05],
    leftLowerArm: [-0.5, 0, 0],
    leftUpperLeg: [-0.36, 0, 0.08],
    leftLowerLeg: [0.2, 0, 0],
    rightUpperLeg: [0.26, 0, -0.08],
    rightLowerLeg: [0.16, 0, 0],
  });
  const follow = m(impact, {
    spine: [0.05, -0.56 * twist, -0.05],
    chest: [0.03, -0.64 * twist, -0.06],
    head: [0.03, 0.34, 0],
    rightUpperArm: [-0.75 - 0.3 * height, 0.1, 0.45 * dir],
    rightLowerArm: [-0.85, 0, 0],
    leftUpperArm: [-0.4, 0, -1.15],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(blend(CHARLOTTE_STANCE, windup, 0.75), -0.02, -0.03),
    P(windup, -0.03, -0.04),
    P(impact, -0.01, 0.05),
    P(blend(impact, follow, 0.5), -0.01, 0.03),
    P(follow, 0, 0.02),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Pirouette ascendante : buste vertical, lames en croix, montee sur demi-pointe. */
function pirouetteRecipe({ height = 1 } = {}) {
  const crouch = m(CHARLOTTE_STANCE, {
    hips: [0.1, 0.1, 0.03],
    spine: [0.12, 0.12, -0.02],
    chest: [0.08, 0.16, -0.03],
    neck: [-0.04, -0.06, 0],
    head: [-0.06, -0.08, 0],
    rightUpperArm: [-0.55, 0.4, 0.55],
    rightLowerArm: [-1.9, 0, 0],
    leftUpperArm: [-0.45, 0, -0.8],
    leftLowerArm: [-1.6, 0, 0],
    leftUpperLeg: [-0.45, 0, 0.08],
    leftLowerLeg: [0.8, 0, 0],
    rightUpperLeg: [0.3, 0, -0.08],
    rightLowerLeg: [0.75, 0, 0],
  });
  const spiral = m(CHARLOTTE_STANCE, {
    hips: [-0.08, 0.2, 0.02],
    spine: [-0.12, 0.24, -0.02],
    chest: [-0.1, 0.3, -0.03],
    neck: [-0.16, 0.06, 0],
    head: [-0.22, 0.08, 0],
    rightUpperArm: [-1.15 - 0.5 * height, 0.1, 0.85],
    rightLowerArm: [-0.3, 0, 0],
    rightHand: [0, 0.2, 0],
    leftUpperArm: [-1.15 - 0.5 * height, 0, 0.85],
    leftLowerArm: [-0.3, 0, 0],
    leftHand: [0, 0, 0.15],
    leftUpperLeg: [-0.75, 0, 0.1],
    leftLowerLeg: [0.45, 0, 0],
    leftFoot: [-0.25, 0, 0],
    rightUpperLeg: [0.25, 0, -0.1],
    rightLowerLeg: [0.35, 0, 0],
    rightFoot: [0.3, 0, 0],
  });
  const apex = m(spiral, {
    rightUpperArm: [-1.35 - 0.55 * height, 0.05, 0.95],
    leftUpperArm: [-1.35 - 0.55 * height, 0, 0.95],
    neck: [-0.2, 0.02, 0],
    head: [-0.28, 0.04, 0],
  });
  const land = m(apex, {
    hips: [-0.02, 0.34, 0.02],
    spine: [-0.02, 0.4, -0.02],
    chest: [-0.01, 0.46, -0.03],
    rightUpperArm: [-0.95, 0.1, 0.6],
    leftUpperArm: [-0.95, 0, 0.6],
    leftUpperLeg: [-0.4, 0, 0.09],
    leftLowerLeg: [0.5, 0, 0],
    leftFoot: [0, 0, 0],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(crouch, -0.1, -0.02),
    P(crouch, -0.12, -0.03),
    P(spiral, 0.12, 0.03),
    P(apex, 0.16, 0.03),
    P(land, 0.06, 0.02),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Glissade basse : genou au sol, lame qui fauche a hauteur de cheville. */
function slideRecipe({ depth = 0.2 } = {}) {
  const drop = m(CHARLOTTE_STANCE, {
    hips: [0.16, -0.1, 0.03],
    spine: [0.26, -0.08, -0.02],
    chest: [0.2, -0.1, -0.03],
    neck: [-0.12, 0.08, 0],
    head: [-0.16, 0.1, 0],
    rightUpperArm: [-0.95, 0.3, 0.5],
    rightLowerArm: [-1.45, 0, 0],
    leftUpperArm: [-0.5, 0, -0.75],
    leftLowerArm: [-1.15, 0, 0],
    leftUpperLeg: [-0.95, 0, 0.12],
    leftLowerLeg: [1.35, 0, 0],
    leftFoot: [0.35, 0, 0],
    rightUpperLeg: [0.45, 0, -0.12],
    rightLowerLeg: [1.45, 0, 0],
    rightFoot: [0.3, 0, 0],
  });
  const cut = m(drop, {
    hips: [0.14, -0.26, 0.03],
    spine: [0.24, -0.32, -0.02],
    chest: [0.18, -0.38, -0.03],
    neck: [0.04, 0.2, 0],
    head: [0.08, 0.24, 0],
    rightUpperArm: [-1.55, -0.15, 0.25],
    rightLowerArm: [-0.4, 0, 0],
    leftUpperArm: [-0.85, 0, -0.5],
    leftUpperLeg: [-1.15 - 0.4 * depth, 0, 0.16],
    leftLowerLeg: [0.35, 0, 0],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(blend(CHARLOTTE_STANCE, drop, 0.85), -0.11, -0.02),
    P(drop, -0.14, -0.03),
    P(cut, -0.15, 0.03),
    P(blend(cut, drop, 0.45), -0.13, 0.02),
    P(blend(drop, CHARLOTTE_STANCE, 0.5), -0.06, 0.01),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Taille aerienne : lames ouvertes, jambes ramenees, buste en arc. */
function airSlashRecipe({ height = 0.5 } = {}) {
  const tuck = m(CHARLOTTE_STANCE, {
    hips: [-0.04, 0.1, 0],
    spine: [-0.08, 0.14, 0],
    chest: [-0.06, 0.18, 0],
    neck: [0.04, -0.08, 0],
    head: [0.06, -0.1, 0],
    rightUpperArm: [-2.1, 0.25, 0.35],
    rightLowerArm: [-0.55, 0, 0],
    leftUpperArm: [-1.6, 0, -0.7],
    leftLowerArm: [-0.7, 0, 0],
    leftUpperLeg: [-1.0, 0, 0.1],
    leftLowerLeg: [1.3, 0, 0],
    rightUpperLeg: [-0.6, 0, -0.08],
    rightLowerLeg: [1.2, 0, 0],
  });
  const cross = m(tuck, {
    hips: [-0.02, -0.24, 0],
    spine: [-0.04, -0.3, 0],
    chest: [-0.02, -0.36, 0],
    neck: [0.02, 0.18, 0],
    head: [0.04, 0.22, 0],
    rightUpperArm: [-1.05 - 0.4 * height, -0.2, 0.15],
    rightLowerArm: [-0.25, 0, 0],
    leftUpperArm: [-1.35, 0, -0.4],
    leftLowerArm: [-0.3, 0, 0],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(blend(CHARLOTTE_STANCE, tuck, 0.8), 0.08, 0),
    P(tuck, 0.1, 0),
    P(cross, 0.09, 0.02),
    P(blend(cross, tuck, 0.4), 0.07, 0.01),
    P(blend(cross, CHARLOTTE_STANCE, 0.5), 0.03, 0),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Estoc perçant : les deux mains se rejoignent, la lame part droit devant. */
function pierceRecipe() {
  const gather = m(CHARLOTTE_STANCE, {
    hips: [0.06, 0.2, 0.03],
    spine: [0.1, 0.26, -0.02],
    chest: [0.08, 0.3, -0.03],
    neck: [-0.02, -0.12, 0],
    head: [0, -0.16, 0],
    rightUpperArm: [-0.5, 0.5, 0.55],
    rightLowerArm: [-2.0, 0, 0],
    leftUpperArm: [-0.45, 0, -0.75],
    leftLowerArm: [-1.9, 0, 0],
    leftUpperLeg: [-0.24, 0, 0.08],
    leftLowerLeg: [0.34, 0, 0],
    rightUpperLeg: [0.18, 0, -0.08],
    rightLowerLeg: [0.36, 0, 0],
  });
  const thrust = m(CHARLOTTE_STANCE, {
    hips: [0.06, -0.22, 0.05],
    spine: [0.1, -0.28, 0.02],
    chest: [0.08, -0.32, 0.02],
    neck: [0.02, 0.14, 0],
    head: [0.04, 0.18, 0],
    rightUpperArm: [-1.62, -0.05, 0.05],
    rightLowerArm: [-0.06, 0, 0],
    rightHand: [0, -0.05, 0],
    leftUpperArm: [-1.3, 0, -0.35],
    leftLowerArm: [-0.5, 0, 0],
    leftUpperLeg: [-0.62, 0, 0.08],
    leftLowerLeg: [0.4, 0, 0],
    rightUpperLeg: [0.32, 0, -0.08],
    rightLowerLeg: [0.18, 0, 0],
  });
  const over = m(thrust, {
    hips: [0.06, -0.32, 0.05],
    spine: [0.1, -0.38, 0.02],
    chest: [0.08, -0.42, 0.02],
    rightUpperArm: [-1.72, -0.1, 0.02],
    leftUpperArm: [-1.1, 0, -0.5],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(blend(CHARLOTTE_STANCE, gather, 0.8), -0.03, -0.03),
    P(gather, -0.05, -0.04),
    P(thrust, -0.03, 0.06),
    P(over, -0.03, 0.05),
    P(blend(over, CHARLOTTE_STANCE, 0.5), -0.02, 0.02),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Garde du Contre : demi-lames croisees devant la poitrine, poids bas. */
function counterGuardRecipe() {
  const guard = m(CHARLOTTE_STANCE, {
    hips: [0.08, 0.1, 0.03],
    spine: [0.12, 0.12, -0.02],
    chest: [0.1, 0.16, -0.03],
    neck: [0.04, -0.06, 0],
    head: [0.08, -0.08, 0],
    rightUpperArm: [-1.15, 0.45, 0.3],
    rightLowerArm: [-1.75, 0, 0],
    rightHand: [0, 0.3, 0],
    leftUpperArm: [-1.15, 0, -0.3],
    leftLowerArm: [-1.75, 0, 0],
    leftHand: [0, 0, 0],
    leftUpperLeg: [-0.3, 0, 0.09],
    leftLowerLeg: [0.45, 0, 0],
    rightUpperLeg: [0.22, 0, -0.09],
    rightLowerLeg: [0.4, 0, 0],
  });
  const breathe = m(guard, {
    hips: [0.1, 0.14, 0.03],
    spine: [0.14, 0.16, -0.02],
    chest: [0.12, 0.2, -0.03],
    rightUpperArm: [-1.22, 0.5, 0.32],
    leftUpperArm: [-1.22, 0, -0.32],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(guard, -0.07, -0.02),
    P(guard, -0.08, -0.03),
    P(breathe, -0.07, -0.02),
    P(guard, -0.06, -0.01),
    P(blend(guard, CHARLOTTE_STANCE, 0.4), -0.03, 0),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Riposte : croix ascendante explosive, les deux lames ouvertes vers le ciel. */
function riposteRecipe() {
  const load = m(CHARLOTTE_STANCE, {
    hips: [0.12, 0.24, 0.03],
    spine: [0.2, 0.3, -0.02],
    chest: [0.16, 0.36, -0.03],
    neck: [-0.06, -0.14, 0],
    head: [-0.08, -0.18, 0],
    rightUpperArm: [-0.4, 0.55, 0.6],
    rightLowerArm: [-2.1, 0, 0],
    leftUpperArm: [-0.4, 0, -0.8],
    leftLowerArm: [-2.0, 0, 0],
    leftUpperLeg: [-0.4, 0, 0.1],
    leftLowerLeg: [0.6, 0, 0],
    rightUpperLeg: [0.3, 0, -0.1],
    rightLowerLeg: [0.55, 0, 0],
  });
  const cross = m(CHARLOTTE_STANCE, {
    hips: [-0.08, -0.2, 0.03],
    spine: [-0.14, -0.26, -0.02],
    chest: [-0.16, -0.3, -0.03],
    neck: [-0.18, 0.14, 0],
    head: [-0.26, 0.18, 0],
    rightUpperArm: [-2.4, -0.15, -0.05],
    rightLowerArm: [-0.35, 0, 0],
    rightHand: [0, -0.15, 0],
    leftUpperArm: [-2.5, 0, -0.25],
    leftLowerArm: [-0.3, 0, 0],
    leftHand: [0, 0, 0.2],
    leftUpperLeg: [-0.2, 0, 0.09],
    leftLowerLeg: [0.2, 0, 0],
    rightUpperLeg: [0.16, 0, -0.09],
    rightLowerLeg: [0.22, 0, 0],
  });
  const ext = m(cross, {
    hips: [-0.1, -0.3, 0.03],
    spine: [-0.18, -0.36, -0.02],
    chest: [-0.2, -0.42, -0.03],
    rightUpperArm: [-2.6, -0.2, -0.2],
    leftUpperArm: [-2.65, 0, -0.1],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(load, -0.06, -0.03),
    P(load, -0.08, -0.04),
    P(cross, 0.04, 0.04),
    P(ext, 0.05, 0.03),
    P(blend(ext, CHARLOTTE_STANCE, 0.5), 0.02, 0.01),
    P(CHARLOTTE_STANCE, 0),
  ];
}

/** Super Duo : Charlotte presente la scene, main gauche tendue vers Charles. */
function duoRecipe() {
  const call = m(CHARLOTTE_STANCE, {
    hips: [0.02, 0.3, 0.04],
    spine: [0.02, 0.36, -0.02],
    chest: [0.01, 0.42, -0.03],
    neck: [0.02, -0.2, 0],
    head: [0.02, -0.26, 0],
    rightUpperArm: [-1.1, 0.35, 0.5],
    rightLowerArm: [-1.4, 0, 0],
    leftUpperArm: [-1.75, 0, -0.2],
    leftLowerArm: [-0.2, 0, 0],
    leftHand: [0, 0, 0.25],
    leftUpperLeg: [-0.22, 0, 0.08],
    leftLowerLeg: [0.3, 0, 0],
    rightUpperLeg: [0.18, 0, -0.08],
    rightLowerLeg: [0.3, 0, 0],
  });
  const present = m(call, {
    hips: [0.02, 0.1, 0.04],
    spine: [-0.06, 0.08, -0.02],
    chest: [-0.1, 0.06, -0.03],
    neck: [-0.12, 0.06, 0],
    head: [-0.18, 0.08, 0],
    rightUpperArm: [-1.9, 0.2, 0.55],
    rightLowerArm: [-0.5, 0, 0],
    leftUpperArm: [-1.1, 0, -0.5],
    leftLowerArm: [-0.35, 0, 0],
  });
  const spin = m(present, {
    hips: [-0.02, 0.5, 0.03],
    spine: [-0.04, 0.56, -0.02],
    chest: [-0.06, 0.62, -0.03],
    leftUpperArm: [-1.5, 0, -0.9],
    rightUpperArm: [-1.6, 0.1, 0.8],
  });
  return [
    P(CHARLOTTE_STANCE, 0),
    P(call, 0.01, 0.02),
    P(call, 0.02, 0.03),
    P(present, 0.03, 0.02),
    P(spin, 0.02, 0.01),
    P(blend(spin, CHARLOTTE_STANCE, 0.5), 0.01, 0),
    P(CHARLOTTE_STANCE, 0),
  ];
}

const RECIPES = {
  slash: slashRecipe,
  pirouette: pirouetteRecipe,
  slide: slideRecipe,
  airSlash: airSlashRecipe,
  pierce: pierceRecipe,
  counterGuard: counterGuardRecipe,
  riposte: riposteRecipe,
  duo: duoRecipe,
};

// ---------------------------------------------------------------------------
// Table des 20 coups de Charlotte : un clip dedie par coup
// ---------------------------------------------------------------------------

export const MOVE_CLIP_MAP = {
  charlotte_neutral_1: {
    clip: 'Charlotte_Neutral_1',
    recipe: 'slash',
    params: { height: 0.3, twist: 0.55 },
    impactStart: 0.22,
    impactEnd: 0.44,
    crouchDrop: 0,
  },
  charlotte_neutral_2: {
    clip: 'Charlotte_Neutral_2',
    recipe: 'slash',
    params: { height: 0.6, twist: 0.8, reverse: true },
    impactStart: 0.24,
    impactEnd: 0.46,
    crouchDrop: 0,
  },
  charlotte_neutral_3: {
    clip: 'Charlotte_Neutral_3',
    recipe: 'slash',
    params: { height: 1, twist: 1 },
    impactStart: 0.24,
    impactEnd: 0.5,
    crouchDrop: 0,
  },

  charlotte_side_1: {
    clip: 'Charlotte_Side_1',
    recipe: 'slash',
    params: { height: 0.5, twist: 0.9 },
    impactStart: 0.24,
    impactEnd: 0.48,
    crouchDrop: 0,
  },
  charlotte_side_2: {
    clip: 'Charlotte_Side_2',
    recipe: 'slash',
    params: { height: 0.8, twist: 1.15, reverse: true },
    impactStart: 0.24,
    impactEnd: 0.48,
    crouchDrop: 0,
    yawTwist: 0.36,
  },
  charlotte_side_3: {
    clip: 'Charlotte_Side_3',
    recipe: 'slash',
    params: { height: 1.2, twist: 1.35 },
    impactStart: 0.22,
    impactEnd: 0.52,
    crouchDrop: 0,
    yawTwist: 0.48,
  },

  charlotte_up_1: {
    clip: 'Charlotte_Up_1',
    recipe: 'pirouette',
    params: { height: 0.85 },
    impactStart: 0.2,
    impactEnd: 0.5,
    crouchDrop: 0,
    pitchUp: -0.18,
    yawSpin: Math.PI * 2,
  },
  charlotte_up_2: {
    clip: 'Charlotte_Up_2',
    recipe: 'pirouette',
    params: { height: 1.05 },
    impactStart: 0.22,
    impactEnd: 0.52,
    crouchDrop: 0,
    pitchUp: -0.24,
    yawSpin: Math.PI * 2,
  },
  charlotte_up_3: {
    clip: 'Charlotte_Up_3',
    recipe: 'pirouette',
    params: { height: 1.25 },
    impactStart: 0.22,
    impactEnd: 0.56,
    crouchDrop: 0,
    pitchUp: -0.3,
    yawSpin: Math.PI * 2,
  },

  charlotte_down_1: {
    clip: 'Charlotte_Down_1',
    recipe: 'slide',
    params: { depth: 0.1 },
    impactStart: 0.22,
    impactEnd: 0.46,
    crouchDrop: 0.34,
    pitchForward: 0.16,
  },
  charlotte_down_2: {
    clip: 'Charlotte_Down_2',
    recipe: 'slide',
    params: { depth: 0.25 },
    impactStart: 0.24,
    impactEnd: 0.48,
    crouchDrop: 0.38,
    pitchForward: 0.2,
  },
  charlotte_down_3: {
    clip: 'Charlotte_Down_3',
    recipe: 'slide',
    params: { depth: 0.45 },
    impactStart: 0.24,
    impactEnd: 0.52,
    crouchDrop: 0.44,
    pitchForward: 0.26,
  },

  charlotte_jump_light: {
    clip: 'Charlotte_Jump_Light',
    recipe: 'airSlash',
    params: { height: 0.4 },
    impactStart: 0.22,
    impactEnd: 0.48,
    crouchDrop: 0,
  },
  charlotte_jump_heavy: {
    clip: 'Charlotte_Jump_Heavy',
    recipe: 'airSlash',
    params: { height: 0.95 },
    impactStart: 0.24,
    impactEnd: 0.52,
    crouchDrop: 0,
    yawSpin: Math.PI * 2,
  },

  charlotte_special_pierce: {
    clip: 'Charlotte_Special_Pierce',
    recipe: 'pierce',
    params: {},
    impactStart: 0.28,
    impactEnd: 0.54,
    crouchDrop: 0.08,
    pitchForward: 0.24,
  },
  charlotte_special_boomerang: {
    clip: 'Charlotte_Throw_Side',
    recipe: null,
    impactStart: 0.36,
    impactEnd: 0.54,
    crouchDrop: 0,
  },
  charlotte_special_counter: {
    clip: 'Charlotte_Special_Counter',
    recipe: 'counterGuard',
    params: {},
    impactStart: 0.15,
    impactEnd: 0.8,
    crouchDrop: 0.06,
    counterPose: true,
  },
  charlotte_counter_riposte: {
    clip: 'Charlotte_Counter_Riposte',
    recipe: 'riposte',
    params: {},
    impactStart: 0.18,
    impactEnd: 0.58,
    crouchDrop: 0,
    yawSpin: Math.PI * 2,
  },
  charlotte_special_sky_blade: {
    clip: 'Charlotte_Throw_Sky',
    recipe: null,
    impactStart: 0.36,
    impactEnd: 0.56,
    crouchDrop: 0,
  },
  charlotte_super_duo: {
    clip: 'Charlotte_Super_Duo',
    recipe: 'duo',
    params: {},
    impactStart: 0.18,
    impactEnd: 0.78,
    crouchDrop: 0,
    duoPose: true,
  },
};

/** Construit les 20 clips de Charlotte (un par coup, aucun partage). */
export function createCharlotteClips(vrm) {
  return [...createThrowClips(vrm), ...buildCharacterClips(vrm, MOVE_CLIP_MAP, RECIPES)];
}

export { CHARLOTTE_STANCE, RECIPES };
