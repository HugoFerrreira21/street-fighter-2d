/**
 * Boite a outils d'animation VRM 1.0 « pose-to-pose ».
 *
 * Chaque personnage possede son propre module de clips (clips_sonya.mjs,
 * clips_charlotte.mjs, clips_yu.mjs) qui ne partage avec les autres qu'OUTILLAGE,
 * jamais des poses : c'est ce qui garantit que Sonya ne joue plus les coups de
 * poing de Charlotte, ni Yu les tirs generiques.
 *
 * Modele de temps : les clips d'attaque sont construits en temps NORMALISE
 * (0 -> 1 sur une duree de 1 s) et calees sur les fenetres du moteur
 * [impactStart, impactEnd] (cf. VRMFighterActor#_computeAttackTimeWarping) :
 *   - le sommet d'anticipation tombe exactement sur impactStart (debut de hitbox),
 *   - la detente explosive tombe dans la fenetre active,
 *   - l'accompagnement (overshoot) puis l'atterrissage de pose suivent.
 * Une animation ne peut donc jamais « rater » sa fenetre de coup.
 */
import * as THREE from 'three';

/** Duree de reference des clips d'attaque (le moteur normalise de toute facon). */
export const CLIP_DURATION = 1;

/**
 * Construit un AnimationClip VRM 1.0 procedural fluide (SLERP continu, ordre
 * Euler 'YXZ', quaternions deposes sur les os normalises du humanoid VRM).
 *
 * @param {string} name Nom du clip (unique par personnage)
 * @param {object} vrm VRM 1.0 charge
 * @param {Array<{t:number, hipsOffsetY?:number, hipsOffsetZ?:number, bones?:object}>} keyframes
 * @returns {THREE.AnimationClip|null}
 */
export function buildProceduralVRMClip(name, vrm, keyframes) {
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

// ---------------------------------------------------------------------------
// Autorat de poses
// ---------------------------------------------------------------------------

/**
 * Une pose = un jeu de rotations par os + un decalage de bassin.
 * @param {object} bones { nomOs: [x, y, z] } en radians
 * @param {number} [hy] decalage vertical du bassin (m)
 * @param {number} [hz] decalage avant/arriere du bassin (m)
 */
export function P(bones, hy = 0, hz = 0) {
  return { b: bones, hy, hz };
}

/** Surcharge : les os fournis remplacent ceux de la base. */
export function m(base, over) {
  return Object.assign({}, base, over);
}

/** Additionne des deltas de rotation os par os (base + delta). */
export function add(base, delta) {
  const out = Object.assign({}, base);
  if (!delta) return out;
  for (const bn of Object.keys(delta)) {
    const a = out[bn] || [0, 0, 0];
    const d = delta[bn] || [0, 0, 0];
    out[bn] = [a[0] + d[0], a[1] + d[1], a[2] + d[2]];
  }
  return out;
}

/** Interpole deux jeux d'os (union des os presents dans a et b). */
export function blend(a, b, k) {
  const out = {};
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

/** Facteur d'echelle d'un jeu d'os autour d'une pose neutre. */
export function scalePose(base, pose, k) {
  return blend(base, pose, k);
}

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * Sept temps de keyframes alignes sur les fenetres du moteur :
 * [repos, armement, sommet d'anticipation = impactStart, detente,
 *  fin de fenetre active = impactEnd, accompagnement, retombee = 1]
 */
export function attackTimes(impactStart = 0.26, impactEnd = 0.48) {
  const s = clamp01(impactStart);
  const e = Math.max(s + 0.04, clamp01(impactEnd));
  const round = (v) => Math.round(v * 1e4) / 1e4;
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

/**
 * Construit un clip d'attaque a partir de 7 poses ordonnees
 * [repos, armement, sommet, detente, fin de fenetre active, accompagnement, retombee].
 *
 * @param {string} name
 * @param {object} vrm
 * @param {{impactStart:number, impactEnd:number}} cfg
 * @param {Array} poses sept poses P(...)
 */
export function buildAttackClip(name, vrm, cfg, poses) {
  if (!Array.isArray(poses) || poses.length !== 7) return null;
  const times = attackTimes(cfg.impactStart, cfg.impactEnd);
  const keyframes = poses.map((p, i) => ({
    t: times[i],
    hipsOffsetY: p && p.hy ? p.hy : 0,
    hipsOffsetZ: p && p.hz ? p.hz : 0,
    bones: (p && p.b) || {},
  }));
  return buildProceduralVRMClip(name, vrm, keyframes);
}

/**
 * Construit tous les clips d'un personnage depuis sa table de coups.
 * Chaque entree de `moveMap` porte `clip` (nom unique) et `recipe` (nom du
 * generateur de poses) : la table est ainsi l'unique source de verite.
 *
 * @param {object} vrm
 * @param {object} moveMap table coup -> config (avec recipe/params)
 * @param {object} recipes nom -> (params) => sept poses
 * @returns {THREE.AnimationClip[]}
 */
export function buildCharacterClips(vrm, moveMap, recipes) {
  const clips = [];
  const seen = new Set();
  for (const cfg of Object.values(moveMap || {})) {
    if (!cfg || !cfg.clip || seen.has(cfg.clip)) continue;
    seen.add(cfg.clip);
    const recipe = recipes[cfg.recipe];
    if (typeof recipe !== 'function') continue;
    const clip = buildAttackClip(cfg.clip, vrm, cfg, recipe(cfg.params || {}));
    if (clip) clips.push(clip);
  }
  return clips;
}
