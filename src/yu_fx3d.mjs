/**
 * Moteur FX 3D temps reel dedie a Yu (Artemis · The Huntress).
 *
 * Concu exactement comme SonyaFX3DManager et CharlotteFX3DManager :
 * - Arc, fleches ET masques animaux sculptes dans Blender (assets/models/yu_bow.glb /
 *   yu_arrow.glb / yu_masks.glb), avec un jeu de meshes complet par masque animal
 *   (Ours / Loup / Aigle / Renard).
 * - Repli procedural integral si les GLB sont absents (memes noms, meme interface,
 *   zero crash : la 3D degradee reste lisible). Le repli du masque reste une
 *   coque galbee concave qui epouse le visage (jamais une boule pleine).
 * - Aucun FX 2D pour Yu quand ce gestionnaire est actif : arc tenu en main, fleches
 *   en vol avec traînee additive, impacts, aura de changement de masque, piege de
 *   corde au sol, sceau runique d'Oeil de l'Aigle et onde du Super Danse des 4
 *   Masques sont tous des meshes 3D.
 */

import * as THREE from 'three';

const PIXELS_PER_METER = 114;

const MASK_KEYS = ['bear', 'wolf', 'eagle', 'fox'];
// Style neutre « sans masque » : aucune arme animale, hampe de bois naturel et
// pointe acier (jamais le marron de l'Ours).
const NORMAL_MASK = 'normal';
const STYLE_KEYS = MASK_KEYS.concat(NORMAL_MASK);
// Couleurs officielles du set : Ours marron, Loup noir/gris, Aigle blanc, Renard orange.
// « normal » = acier clair des fleches tirees a mains nues.
const MASK_COLORS = {
  normal: 0xe2e8f0,
  bear: 0xb45309,
  wolf: 0x4b5563,
  eagle: 0xf8fafc,
  fox: 0xf97316,
};

const BOW_MASK_RE = /^Bow_(bear|wolf|eagle|fox)_/;
const ARROW_MASK_RE = /^Arr_(bear|wolf|eagle|fox)_/;
// Masques animaux galbes sculptes dans Blender (assets/models/yu_masks.glb) :
// un jeu de meshes Mask_<animal>_ par masque (coque, oreilles, museau, yeux).
const MASK_MESH_RE = /^Mask_(bear|wolf|eagle|fox)_/;
// Les plumes du GLB ont ete exportees avec leur pivot a l'origine (elles se retrouvent
// projetees hors de la hampe) : on garde hampe/pointe/encoche et on redessine les plumes.
const ARROW_FLETCH_SKIP_RE = /^Arr_(bear|wolf|eagle|fox)_f\d+$/;

// Le GLB Blender exporte un arc de 1.50 m de haut et une fleche de 0.60 m :
// les combattants VRM mesurent ~1.65 m, l'echelle 1:1 est donc deja correcte.
const BOW_GRIP_X = 0.12; // Decalage de la poignee dans le repere Blender (CV)
const ARROW_LENGTH_M = 0.60;

/**
 * Style de vol par masque : echelle du prop, largeur de trainee, taille du coeur
 * lumineux. Le Loup est fin et nerveux, l'Ours massif, l'Aigle ailee, le Renard vif.
 */
const ARROW_STYLE = {
  normal: { scale: 1.0, trailWidth: 0.03 },
  bear: { scale: 1.22, trailWidth: 0.1 },
  wolf: { scale: 0.8, trailWidth: 0.028 },
  eagle: { scale: 0.93, trailWidth: 0.058 },
  fox: { scale: 0.87, trailWidth: 0.045 },
};

/**
 * Surcouche par type de fleche : une fleche lourde doit se lire comme une poutre,
 * une fleche de pluie comme un trait discret. Echelle + trainee + coeur.
 */
const ARROW_KIND_STYLE = {
  arrow_heavy: { scale: 1.62, trailWidth: 0.19 },
  arrow_heavy_short: { scale: 1.46, trailWidth: 0.15 },
  arrow_heavy_antiair: { scale: 1.5, trailWidth: 0.16 },
  arrow_launcher: { scale: 1.4, trailWidth: 0.14 },
  arrow_shockwave: { scale: 1.68, trailWidth: 0.22 },
  arrow_pointblank: { scale: 1.15, trailWidth: 0.11 },
  arrow_thin: { scale: 0.66, trailWidth: 0.018 },
  arrow_thin_antiair: { scale: 0.66, trailWidth: 0.018 },
  arrow_pierce: { scale: 0.75, trailWidth: 0.024 },
  arrow_guided: { scale: 0.92, trailWidth: 0.05 },
  arrow_arc: { scale: 0.9, trailWidth: 0.045 },
  arrow_rain: { scale: 0.7, trailWidth: 0.03 },
  arrow_mirage: { scale: 0.86, trailWidth: 0.04 },
  arrow_simple: { scale: 1.0, trailWidth: 0.055 },
};
const MASK_WHEEL_STATE = 'MASK_WHEEL'; // etat moteur de la roue crantee

/**
 * Masque par defaut d'un projectile quand le moteur n'en fournit pas
 * (fleches generiques des normaux Gatling, pluie, tir celeste, super).
 */
function defaultMaskForKind(kind) {
  switch (kind) {
    // Loup : flèches fines et perce-bouclier
    case 'arrow_thin':
    case 'arrow_thin_antiair':
    case 'arrow_pierce':
      return 'wolf';
    // Aigle : guidées, volées, cloche, pluie et tir céleste
    case 'arrow_guided':
    case 'arrow_arc':
    case 'arrow_sky':
    case 'arrow_rain':
      return 'eagle';
    // Renard : mirage et flèches des clones / du double
    case 'arrow_mirage':
      return 'fox';
    // Ours : flèches lourdes, launcher, onde de choc et vagues finales
    case 'arrow_heavy':
    case 'arrow_heavy_short':
    case 'arrow_heavy_antiair':
    case 'arrow_launcher':
    case 'arrow_shockwave':
      return 'bear';
    default:
      return 'bear';
  }
}

function maskOfProjectile(p) {
  if (p && typeof p.yuMask === 'string' && STYLE_KEYS.indexOf(p.yuMask) >= 0) {
    return p.yuMask;
  }
  return defaultMaskForKind(p && p.kind);
}

export class YuFX3DManager {
  /**
   * @param {THREE.Scene} scene Scene Three.js de l'arene 2.5D
   * @param {object|null} bowGltf GLTF de l'arc (assets/models/yu_bow.glb)
   * @param {object|null} arrowGltf GLTF de la fleche (assets/models/yu_arrow.glb)
   * @param {object|null} masksGltf GLTF des masques animaux (assets/models/yu_masks.glb)
   */
  constructor(scene, bowGltf = null, arrowGltf = null, masksGltf = null) {
    this.scene = scene;
    this.bowTemplates = this._extractMaskGroups(bowGltf, BOW_MASK_RE);
    this.arrowTemplates = this._extractMaskGroups(arrowGltf, ARROW_MASK_RE, ARROW_FLETCH_SKIP_RE);
    this.maskTemplates = this._extractMaskGroups(masksGltf, MASK_MESH_RE);
    this.bowReady = MASK_KEYS.some((k) => Boolean(this.bowTemplates[k]));
    this.arrowReady = MASK_KEYS.some((k) => Boolean(this.arrowTemplates[k]));
    this.maskReady = MASK_KEYS.some((k) => Boolean(this.maskTemplates[k]));
    // La roue des masques est desormais la roue RADIALE 2D grise du HUD (4 quartiers) :
    // la vieille roue 3D flottante reste synchronisee mais reste masquee pour eviter
    // tout doublon. Passer ce flag a false la reactivite (utile pour le repli/debug).
    this.use2DMaskWheel = true;

    // Fleches en vol : une entree par projectile du moteur (pool par masque)
    this._arrows = new Map();
    this._freeArrows = [];

    // Impacts / auras / pieges : pool de meshes pre-alloues (zero GC en combat)
    this.bursts = [];
    this._ringGeo = new THREE.RingGeometry(0.34, 0.5, 26);
    this._columnGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.6, 12, 1, true);
    this._sparkGeo = new THREE.TetrahedronGeometry(0.045);
    this._initBurstPool(28);
    this._initMaskWheelFx();
    // Silhouettes 3D des 3 entites du masque Renard (clone / leurre / double) :
    // tout est pre-alloue ici pour 2 joueurs, aucun objet cree en combat.
    this._initFoxEntities();
    // Sceaux runiques d'Oeil de l'Aigle au sol (un par joueur, pre-alloue)
    this._initEagleMarks();

    this._tmpVec = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._lastMaskByOwner = Object.create(null);
    this._wheelSpin = 0;
    this._fxClock = 0;
  }

  // =========================================================================
  // Extraction des meshes Blender (un groupe par masque animal)
  // =========================================================================
  _extractMaskGroups(gltf, nameRe, skipRe = null) {
    const groups = Object.create(null);
    for (const key of MASK_KEYS) groups[key] = null;
    const rootObj = gltf ? gltf.scene || (gltf.scenes && gltf.scenes[0]) : null;
    if (!rootObj) return groups;

    const byMask = Object.create(null);
    for (const key of MASK_KEYS) byMask[key] = [];

    rootObj.traverse((obj) => {
      if (!obj.isMesh) return;
      const name = obj.name || '';
      if (skipRe && skipRe.test(name)) return;
      const match = nameRe.exec(name);
      if (!match) return;
      byMask[match[1]].push(obj);
    });

    for (const key of MASK_KEYS) {
      const meshes = byMask[key];
      if (!meshes.length) continue;
      const holder = new THREE.Group();
      holder.name = `Yu_${key}`;
      for (const src of meshes) {
        // Geometries et materiaux partages entre tous les clones (zero duplication GPU)
        const mesh = new THREE.Mesh(src.geometry, src.material);
        mesh.name = src.name;
        mesh.position.copy(src.position);
        mesh.quaternion.copy(src.quaternion);
        mesh.scale.copy(src.scale);
        mesh.frustumCulled = false;
        holder.add(mesh);
      }
      groups[key] = holder;
    }
    return groups;
  }

  _templatesFor(kind) {
    return kind === 'bow' ? this.bowTemplates : this.arrowTemplates;
  }

  // =========================================================================
  // Props tenus en main / projetes
  // =========================================================================
  /**
   * Cree l'arc d'un masque, oriente arc vertical / courbure vers l'avant,
   * poignee ramenee a l'origine du groupe (le comediens le place a la main).
   */
  createBowProp(mask = 'bear') {
    const key = STYLE_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    const holder = new THREE.Group();
    holder.name = `YuBowProp_${key}`;
    holder.userData.yuMask = key;
    this._fillBowHolder(holder, key);
    return holder;
  }

  _fillBowHolder(holder, mask) {
    while (holder.children.length) holder.remove(holder.children[0]);
    // « sans masque » : arc de bois neutre procedural, jamais la version Ours
    const useTemplate = mask !== NORMAL_MASK;
    const tpl = useTemplate ? this.bowTemplates[mask] || this.bowTemplates.bear : null;
    const arc = tpl ? tpl.clone(true) : this._buildProceduralBow(mask);

    // Repere Blender exporte en Y-up : l'axe long de l'arc est +Z et la courbure +X.
    // 1) Poignee ramenee sur l'origine du groupe (le prop est ensuite pose sur la main).
    // 2) Rx(-90) redresse l'arc (axe long +Z -> +Y), puis Ry(-90) tourne la courbure vers l'avant (+Z).
    arc.position.x -= BOW_GRIP_X;
    const upright = new THREE.Group();
    upright.rotation.x = -Math.PI / 2;
    upright.add(arc);
    const oriented = new THREE.Group();
    oriented.rotation.set(0, Math.PI / 2, 0.1);
    oriented.add(upright);
    holder.add(oriented);
    holder.userData.yuMask = mask;
    holder.userData.arc = oriented;
  }

  /** Echange le masque de l'arc (Ours -> Loup -> Aigle -> Renard, ou normal). */
  applyBowMask(holder, mask) {
    if (!holder) return;
    const next = STYLE_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    if (holder.userData.yuMask === next && holder.userData.arc) return;
    this._fillBowHolder(holder, next);
  }

  createArrowProp(mask = 'bear') {
    const key = STYLE_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    // « sans masque » : hampe de bois naturel + pointe acier, aucun mesh animal
    const tpl = key === NORMAL_MASK ? null : this.arrowTemplates[key] || this.arrowTemplates.bear;
    const root = new THREE.Group();
    root.name = `YuArrow_${key}`;
    const body = new THREE.Group();
    body.add(tpl ? tpl.clone(true) : this._buildProceduralArrow(key));
    this._addArrowFletchings(body, key);
    // Le GLB pointe vers -Z (pointe) : Ry(-90) l'aligne sur +X, direction de vol.
    body.rotation.y = -Math.PI / 2;
    root.add(body);
    return root;
  }

  /**
   * Fleche lourde du masque Ours, rechargee avec le temps et visible dans le dos
   * de Yu des qu'elle est prete (spec : « elle apparait sur son dos quand elle
   * est rechargee »). Hampe epaisse, pointe massive, plumes marron lumineuses.
   */
  createHeavyArrowProp() {
    const root = new THREE.Group();
    root.name = 'YuHeavyArrowProp';
    const color = MASK_COLORS.bear;

    const arrow = this.createArrowProp('bear');
    // Echelle de fleche lourde : ~2x la fleche standard, lisible a l'ecran
    arrow.scale.setScalar(2.15);
    root.add(arrow);

    const glowMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.24,
      metalness: 0.35,
      emissive: color,
      emissiveIntensity: 1.15,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 14), glowMat);
    ring.rotation.y = Math.PI / 2;
    root.add(ring);

    const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 7), glowMat);
    head.rotation.z = -Math.PI / 2;
    head.position.x = 0.72;
    root.add(head);

    root.userData.heavy = true;
    return root;
  }

  /**
   * Masque animal modelise (Ours / Loup / Aigle / Renard). Oriente face camera (+Z),
   * taille d'un visage (~0,17 m de large), pose sur la tete de Yu ou en medaillon
   * dans la roue. Vraie geometrie Blender (yu_masks.glb) si disponible, repli
   * procedural galbe sinon : coque concave, jamais une boule pleine.
   */
  createMaskProp(mask = 'bear') {
    const holder = new THREE.Group();
    holder.name = `YuMaskProp_${mask}`;
    holder.userData.yuMask = mask;
    this._fillMaskHolder(holder, mask);
    return holder;
  }

  /** Echange le masque d'un prop existant (visage ou medaillon) sans le recreer. */
  applyMaskToProp(holder, mask) {
    if (!holder) return;
    const next = MASK_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    if (holder.userData.yuMask === next && holder.children.length) return;
    this._fillMaskHolder(holder, next);
  }

  _fillMaskHolder(holder, mask) {
    while (holder.children.length) holder.remove(holder.children[0]);
    const key = MASK_KEYS.indexOf(mask) >= 0 ? mask : 'bear';

    // Masque sculpte dans Blender (assets/models/yu_masks.glb) : coque fine galbee
    // concave a l'arriere (elle epouse un visage), features propres a l'animal.
    const template = this.maskTemplates ? this.maskTemplates[key] : null;
    if (template) {
      holder.add(template.clone(true));
      holder.userData.yuMask = mask;
      return holder;
    }

    // Repli procedural : COQUE GALBEE CONCAVE (pas une boule pleine). Calotte
    // d'ellipsoide fine, convexe devant, concave a l'arriere, DoubleSide pour
    // lire l'interieur : la meme silhouette que le masque Blender.
    const color = MASK_COLORS[mask] || 0xb45309;
    const plateMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.52,
      metalness: 0.08,
      emissive: color,
      emissiveIntensity: 0.16,
      side: THREE.DoubleSide,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.34,
      emissive: 0xf8fafc,
      emissiveIntensity: 0.3,
    });
    // Museau / bec : couleur du masque eclaircie
    const snoutColor = new THREE.Color(color).offsetHSL(0, -0.08, 0.16);
    const snoutMat = new THREE.MeshStandardMaterial({
      color: snoutColor,
      roughness: 0.6,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    // Coque du masque : calotte d'ellipsoide (hemisphere avant seulement), rim
    // ouvert a l'arriere, dome de ~0,032 m seulement — face vers +Z.
    const shellGeo = new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    shellGeo.rotateX(Math.PI / 2);
    const base = new THREE.Mesh(shellGeo, plateMat);
    base.scale.set(0.085, 0.095, 0.032);
    holder.add(base);

    // Orbites : deux creux sombres + pupilles claires, poses sur le dome
    for (const side of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), darkMat);
      socket.scale.set(0.05, 0.034, 0.024);
      socket.position.set(side * 0.048, 0.03, 0.022);
      holder.add(socket);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), lightMat);
      eye.scale.set(0.019, 0.014, 0.012);
      eye.position.set(side * 0.048, 0.03, 0.03);
      holder.add(eye);
    }

    if (mask === 'bear') {
      // Oreilles rondes + museau plat + sourcils marques
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), plateMat);
        ear.scale.set(0.036, 0.036, 0.018);
        ear.position.set(side * 0.06, 0.088, 0.006);
        holder.add(ear);
        const brow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), darkMat);
        brow.scale.set(0.026, 0.009, 0.009);
        brow.position.set(side * 0.036, 0.056, 0.024);
        brow.rotation.z = side * 0.3;
        holder.add(brow);
      }
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), snoutMat);
      muzzle.scale.set(0.055, 0.042, 0.022);
      muzzle.position.set(0, -0.03, 0.024);
      holder.add(muzzle);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
      nose.scale.set(0.024, 0.018, 0.014);
      nose.position.set(0, -0.014, 0.046);
      holder.add(nose);
      // Crocs
      for (const side of [-1, 1]) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.026, 6), lightMat);
        fang.position.set(side * 0.024, -0.058, 0.028);
        fang.rotation.x = Math.PI;
        holder.add(fang);
      }
    } else if (mask === 'wolf') {
      // Oreilles pointues dressees + museau profilé vers l'avant + crocs
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 5), plateMat);
        ear.position.set(side * 0.055, 0.118, 0.006);
        ear.rotation.z = side * 0.18;
        holder.add(ear);
      }
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.095, 8), snoutMat);
      snout.position.set(0, -0.038, 0.028);
      snout.rotation.x = Math.PI / 2;
      holder.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
      nose.scale.set(0.018, 0.014, 0.014);
      nose.position.set(0, -0.036, 0.075);
      holder.add(nose);
      for (const side of [-1, 1]) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 6), lightMat);
        fang.position.set(side * 0.02, -0.072, 0.034);
        fang.rotation.x = Math.PI;
        holder.add(fang);
      }
    } else if (mask === 'eagle') {
      // Bec crochu fin + couronne de plumes au front
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.075, 7), lightMat);
      beak.position.set(0, -0.026, 0.03);
      beak.rotation.x = Math.PI / 2.15;
      holder.add(beak);
      const hook = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.03, 6), lightMat);
      hook.position.set(0, -0.052, 0.062);
      hook.rotation.x = Math.PI;
      holder.add(hook);
      for (let i = -1; i <= 1; i++) {
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 5), plateMat);
        feather.position.set(i * 0.03, 0.096 - Math.abs(i) * 0.012, 0.004);
        feather.rotation.z = i * 0.34;
        holder.add(feather);
      }
      // Plaques sombres autour des yeux (regard d'aigle)
      for (const side of [-1, 1]) {
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
        patch.scale.set(0.045, 0.018, 0.012);
        patch.position.set(side * 0.05, 0.052, 0.02);
        patch.rotation.z = side * 0.35;
        holder.add(patch);
      }
    } else {
      // Renard : oreilles hautes, museau fin
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.095, 5), plateMat);
        ear.position.set(side * 0.056, 0.116, 0.006);
        ear.rotation.z = side * 0.18;
        holder.add(ear);
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.06, 5), snoutMat);
        inner.position.set(side * 0.056, 0.118, 0.014);
        inner.rotation.z = side * 0.18;
        holder.add(inner);
        // Favoris (joues blanches plates le long du rim)
        const cheek = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.055, 5), lightMat);
        cheek.position.set(side * 0.062, -0.028, 0.016);
        cheek.rotation.set(0, 0, side * 1.15);
        holder.add(cheek);
      }
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.085, 8), lightMat);
      snout.position.set(0, -0.04, 0.026);
      snout.rotation.x = Math.PI / 2;
      holder.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
      nose.scale.set(0.016, 0.013, 0.013);
      nose.position.set(0, -0.042, 0.07);
      holder.add(nose);
    }

    holder.userData.yuMask = mask;
    return holder;
  }

  /** Plumes de la fleche (couleur du masque), posees cote encoche (+Z du repere Blender). */
  _addArrowFletchings(body, mask) {
    const color = MASK_COLORS[mask] || 0xd4a24e;
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      emissive: color,
      emissiveIntensity: 0.5,
    });
    const geometry = new THREE.BoxGeometry(0.004, 0.03, 0.085);
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const feather = new THREE.Mesh(geometry, mat);
      feather.position.set(
        Math.cos(angle) * 0.016,
        Math.sin(angle) * 0.016,
        ARROW_LENGTH_M / 2 - 0.08
      );
      feather.rotation.z = angle;
      feather.frustumCulled = false;
      body.add(feather);
    }
  }

  // =========================================================================
  // Evenements du moteur -> FX 3D
  // =========================================================================
  ingestEvents(events, C, matchChars = null) {
    if (!events || !events.length || !C) return;
    const chars = matchChars || {};

    for (const ev of events) {
      if (!ev || typeof ev.type !== 'string') continue;
      const ownerChar = ev.ownerId ? chars[ev.ownerId] : null;
      const attackerChar = ev.attackerId ? chars[ev.attackerId] : null;
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
      const isYu =
        ownerChar === 'yu' ||
        attackerChar === 'yu' ||
        moveId.startsWith('yu_') ||
        (ev.ownerId && this._lastMaskByOwner[ev.ownerId] !== undefined);

      switch (ev.type) {
        case 'arrow_shot': {
          if (!isYu) break;
          const mask = MASK_KEYS.indexOf(ev.yuMask) >= 0 ? ev.yuMask : 'bear';
          const kindStyle = ARROW_KIND_STYLE[ev.kind] || null;
          const heavyShot = Boolean(kindStyle && kindStyle.scale >= 1.3);
          this._spawnBurst(ev.x, ev.y, C, mask, {
            scale: heavyShot ? 0.95 : 0.55,
            life: heavyShot ? 0.24 : 0.16,
            expand: heavyShot ? 2.4 : 1.7,
            z: 0.05,
            intensity: heavyShot ? 1 : 0.85,
          });
          if (heavyShot) this._spawnSparks(ev.x, ev.y, C, mask, 5);
          break;
        }
        case 'yu_wheel_open': {
          // Roue crantee : anneau dore + eclats des 4 masques (medaillons 3D ensuite)
          this._spawnBurst(ev.x, ev.y, C, 'bear', {
            scale: 1.15,
            life: 0.4,
            expand: 2.7,
            intensity: 0.7,
          });
          for (let i = 0; i < MASK_KEYS.length; i++) {
            this._spawnSparks(ev.x, ev.y, C, MASK_KEYS[i], 3);
          }
          break;
        }
        case 'yu_mask_change': {
          const mask = MASK_KEYS.indexOf(ev.mask) >= 0 ? ev.mask : 'bear';
          if (ev.ownerId) this._lastMaskByOwner[ev.ownerId] = mask;
          this._spawnBurst(ev.x, ev.y, C, mask, {
            scale: 1.5,
            life: 0.5,
            expand: 2.9,
          });
          this._spawnSparks(ev.x, ev.y, C, mask, 9);
          break;
        }
        case 'yu_mask_break': {
          // Le masque se brise : eclats gris + double onde
          const mask = MASK_KEYS.indexOf(ev.mask) >= 0 ? ev.mask : 'bear';
          if (ev.ownerId) this._lastMaskByOwner[ev.ownerId] = mask;
          this._spawnBurst(ev.x, ev.y, C, mask, {
            scale: 1.35,
            life: 0.52,
            expand: 3.2,
            spin: 1.4,
          });
          this._spawnSparks(ev.x, ev.y, C, 'wolf', 11);
          break;
        }
        case 'yu_mask_denied': {
          // Refus de la roue : petit anneau terne, lecture immediate du blocage
          this._spawnBurst(ev.x, ev.y, C, 'wolf', {
            scale: 0.6,
            life: 0.26,
            expand: 1.5,
            intensity: 0.5,
            double: false,
          });
          break;
        }
        case 'yu_mask_needed': {
          // Special tente sans masque : petit flash de rappel sur Yu (aucun FX lourd)
          this._spawnBurst(ev.x, ev.y, C, NORMAL_MASK, {
            scale: 0.5,
            life: 0.22,
            expand: 1.6,
            intensity: 0.5,
            double: false,
          });
          this._spawnSparks(ev.x, ev.y, C, NORMAL_MASK, 3);
          break;
        }
        case 'yu_super_masks': {
          for (const mask of MASK_KEYS) {
            this._spawnBurst(ev.x, ev.y, C, mask, {
              scale: 1.9,
              life: 0.55 + MASK_KEYS.indexOf(mask) * 0.08,
              expand: 3.6,
              spin: (MASK_KEYS.indexOf(mask) % 2 ? -1 : 1) * 1.6,
            });
            this._spawnSparks(ev.x, ev.y, C, mask, 4);
          }
          this._spawnBurst(ev.x, ev.y - 40, C, 'eagle', {
            scale: 2.6,
            life: 0.9,
            expand: 4.4,
            spin: -2.2,
            intensity: 0.55,
          });
          break;
        }
        case 'yu_super_wave': {
          // Chaque vague s'annonce par un pilier de la couleur de son masque
          const mask = MASK_KEYS.indexOf(ev.mask) >= 0 ? ev.mask : 'bear';
          this._spawnBurst(ev.x, ev.y, C, mask, {
            scale: 1.05,
            life: 0.34,
            expand: 2.4,
            z: 0.08,
          });
          this._spawnSparks(ev.x, ev.y, C, mask, 4);
          break;
        }
        case 'yu_super_end': {
          this._spawnBurst(ev.x, ev.y, C, 'eagle', {
            scale: 1.6,
            life: 0.6,
            expand: 3.2,
            intensity: 0.5,
          });
          break;
        }
        case 'yu_trap': {
          this._spawnBurst(ev.x, ev.y - 4, C, 'wolf', {
            scale: 1.15,
            life: 1.6,
            expand: 1.35,
            flat: true,
            spin: 0.5,
          });
          this._spawnBurst(ev.x, ev.y - 4, C, 'bear', {
            scale: 0.7,
            life: 1.2,
            expand: 1.1,
            flat: true,
            spin: -0.9,
          });
          break;
        }
        case 'yu_heavy_fired': {
          // Detente de la fleche lourde : souffle epais devant Yu
          this._spawnBurst(ev.x, ev.y, C, 'bear', {
            scale: 1.45,
            life: 0.46,
            expand: 3.3,
            z: 0.06,
          });
          this._spawnSparks(ev.x, ev.y, C, 'bear', 10);
          break;
        }
        case 'yu_ground_burst': {
          // Onde d'impact du tir au sol : anneau au sol + pilier de poussiere
          this._spawnBurst(ev.x, ev.y, C, 'bear', {
            scale: 1.35,
            life: 0.5,
            expand: 3.5,
            flat: true,
            spin: 1.3,
          });
          this._spawnBurst(ev.x, ev.y, C, 'bear', {
            scale: 0.85,
            life: 0.36,
            expand: 2.2,
            intensity: 0.65,
          });
          this._spawnSparks(ev.x, ev.y, C, 'bear', 12);
          break;
        }
        case 'yu_eagle_mark_spawn': {
          // Pose de la marque au sol : gerbe blanche discrete + eclats runiques
          this._spawnBurst(ev.x, ev.y, C, 'eagle', {
            scale: 0.85,
            life: 0.5,
            expand: 1.6,
            flat: true,
            spin: 0.9,
            intensity: 0.6,
          });
          this._spawnSparks(ev.x, ev.y, C, 'eagle', 5);
          break;
        }
        case 'yu_eagle_mark_strike': {
          // Chute des 3 fleches blanches : flash blanc au sol + pilier lumineux
          this._spawnBurst(ev.x, ev.y, C, 'eagle', {
            scale: 1.7,
            life: 0.5,
            expand: 3.4,
            flat: true,
            spin: 1.4,
          });
          this._spawnBurst(ev.x, ev.y - 70, C, 'eagle', {
            scale: 1.3,
            life: 0.6,
            expand: 2.8,
            column: true,
          });
          this._spawnSparks(ev.x, ev.y, C, 'eagle', 12);
          break;
        }
        case 'yu_clone_spawn':
        case 'yu_decoy_spawn': {
          this._spawnBurst(ev.x, ev.y, C, 'fox', {
            scale: 1.05,
            life: 0.42,
            expand: 2.5,
            spin: 1.1,
          });
          this._spawnSparks(ev.x, ev.y, C, 'fox', 7);
          break;
        }
        case 'yu_decoy_burst': {
          // Le leurre explose en tirant : double onde orange + eclats
          this._spawnBurst(ev.x, ev.y, C, 'fox', {
            scale: 1.25,
            life: 0.44,
            expand: 3,
            spin: -1.5,
          });
          this._spawnSparks(ev.x, ev.y, C, 'fox', 10);
          break;
        }
        case 'yu_clone_end':
        case 'yu_decoy_end': {
          this._spawnBurst(ev.x, ev.y, C, 'fox', {
            scale: 0.7,
            life: 0.3,
            expand: 1.7,
            intensity: 0.45,
            double: false,
          });
          break;
        }
        case 'yu_ghost_spawn': {
          // Double fantomatique : montee spectrale orange
          this._spawnBurst(ev.x, ev.y, C, 'fox', {
            scale: 1.55,
            life: 0.7,
            expand: 3.8,
            spin: 2.1,
          });
          this._spawnSparks(ev.x, ev.y, C, 'fox', 12);
          break;
        }
        case 'yu_ghost_stun': {
          // 1re fleche du Double Fantomatique qui touche : onde spectrale + pilier
          this._spawnBurst(ev.x, ev.y, C, 'fox', {
            scale: 1.35,
            life: 0.5,
            expand: 3.2,
            spin: 2.4,
            column: true,
          });
          this._spawnSparks(ev.x, ev.y, C, 'fox', 12);
          break;
        }
        case 'hit':
        case 'block':
        case 'guard_break':
        case 'counter_parry':
        case 'projectile_parry': {
          if (!isYu) break;
          const mask = this._maskForEvent(ev, attackerChar, ownerChar);
          this._spawnBurst(ev.x, ev.y, C, mask, {
            scale: ev.type === 'hit' ? 0.95 : 0.7,
            life: ev.type === 'hit' ? 0.34 : 0.24,
            expand: 2.3,
          });
          if (ev.type === 'hit') this._spawnSparks(ev.x, ev.y, C, mask, 6);
          break;
        }
        case 'immune': {
          if (!isYu) break;
          this._spawnBurst(ev.x, ev.y, C, 'eagle', { scale: 0.8, life: 0.3, expand: 1.8 });
          break;
        }
        default:
          break;
      }
    }
  }

  _maskForEvent(ev, attackerChar, ownerChar) {
    if (ev && STYLE_KEYS.indexOf(ev.yuMask) >= 0) return ev.yuMask;
    const ownerId = ev && (ev.attackerId || ev.ownerId);
    if (ownerId && this._lastMaskByOwner[ownerId]) return this._lastMaskByOwner[ownerId];
    if (attackerChar === 'yu' || ownerChar === 'yu') return 'bear';
    return 'bear';
  }

  // =========================================================================
  // Suivi des fleches en vol (synchronise sur les projectiles du moteur)
  // =========================================================================
  update(engine, actors, dt, C) {
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this._fxClock += step;
    this._syncArrows(engine, C);
    this._syncFoxEntities(engine, C);
    this._syncEagleMarks(engine, C);
    this._updateMaskWheel(engine, actors, dt, C);
    this._updateBursts(dt);
  }

  _syncArrows(engine, C) {
    const projectiles = (engine && engine.projectiles) || [];
    const alive = new Set();

    for (const p of projectiles) {
      if (!p || typeof p.kind !== 'string' || !p.kind.startsWith('arrow')) continue;
      const mask = maskOfProjectile(p);
      alive.add(p.id);

      let entry = this._arrows.get(p.id);
      if (!entry) {
        entry = this._acquireArrowEntry(mask);
        entry.mask = mask;
        this._arrows.set(p.id, entry);
      }

      const worldX = (p.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      const worldY = (C.GROUND_Y - p.y) / PIXELS_PER_METER;
      entry.root.position.set(worldX, worldY, 0);
      // Three.js : +Y monte, alors que la vitesse verticale du moteur pointe vers le
      // bas quand elle est positive. On inverse donc vy pour que la pluie de fleches
      // pique vers le sol et que les tirs vers le ciel pointent bien vers le haut.
      entry.root.rotation.z = Math.atan2(-(p.vy || 0), p.vx || 1);

      const illusion = Boolean(p.isIllusion);
      const speed = Math.hypot(p.vx || 0, p.vy || 0);
      const spin = p.spinAngle || 0;
      entry.root.rotation.z += spin * 0.15;

      // Style : chaque type de fleche a sa silhouette a l'ecran
      const maskStyle = ARROW_STYLE[mask] || ARROW_STYLE.bear;
      const kindStyle = ARROW_KIND_STYLE[p.kind] || null;
      const baseScale = kindStyle ? kindStyle.scale : maskStyle.scale;
      const trailWidth = kindStyle ? kindStyle.trailWidth : maskStyle.trailWidth;

      // Fondu de fin de vie (les fleches mourantes s'effacent au lieu de disparaitre)
      const life = p.lifetime === undefined ? 60 : p.lifetime;
      const fade = Math.max(0.15, Math.min(1, life / 12));

      // Mix-up du Tir Mirage : une fausse fleche est INDISCERNABLE au premier coup
      // d'oeil (meme echelle, opacite quasi pleine). Seul un scintillement de
      // quelques pourcents sur la traînee trahit l'illusion a l'examen.
      const shimmer = Math.sin(this._fxClock * 11 + entry.phase);

      entry.root.scale.setScalar(baseScale);
      entry.root.visible = true;

      if (entry.material) {
        entry.material.opacity = illusion
          ? Math.max(0.92, Math.min(1, 0.95 + 0.03 * shimmer))
          : (0.4 + 0.6 * fade);
        entry.material.transparent = illusion || fade < 0.97;
      }

      if (entry.trail && entry.trailMat) {
        // Longueur et largeur viennent du type de fleche, mais l'ensemble reste
        // fin : une comete, pas une plaque lumineuse.
        const length = Math.max(0.16, Math.min(0.95, 0.12 + speed * 0.045));
        const width = Math.max(0.01, Math.min(0.1, trailWidth * 0.8));
        entry.trail.visible = true;
        entry.trail.position.x = -ARROW_LENGTH_M * 0.46;
        entry.trail.scale.set(length, width, 1);
        entry.trailMat.color.setHex(MASK_COLORS[mask] || 0xe2e8f0);
        entry.trailMat.opacity =
          Math.min(0.5, 0.12 + speed * 0.014) * fade * (illusion ? 0.94 + 0.05 * shimmer : 1);
      }


    }

    for (const [id, entry] of this._arrows) {
      if (alive.has(id)) continue;
      entry.root.visible = false;
      this._arrows.delete(id);
      this._freeArrows.push(entry);
    }
  }

  _acquireArrowEntry(mask) {
    for (let i = 0; i < this._freeArrows.length; i++) {
      const candidate = this._freeArrows[i];
      if (candidate.mask === mask) {
        this._freeArrows.splice(i, 1);
        if (candidate.trailMat) candidate.trailMat.color.setHex(MASK_COLORS[mask] || 0xd4a24e);
        return candidate;
      }
    }
    return this._createArrowEntry(mask);
  }

  _createArrowEntry(mask) {
    const root = this.createArrowProp(mask);
    let material = null;
    root.traverse((obj) => {
      if (!obj.isMesh || material) return;
      if (obj.material && obj.material.transparent !== undefined) {
        // Materiau dedie a cette fleche pour pouvoir moduler l'opacite (illusions)
        obj.material = obj.material.clone();
        material = obj.material;
      }
    });

    // Traînée : etroite comete conique (sommet a l'encoche, pointe vers l'arriere).
    // Les couleurs de sommets s'eteignent vers la queue : aucun bord de rectangle visible.
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, -0.5, 0, 0, 0.5, 0, -1, 0, 0], 3)
    );
    trailGeo.setAttribute(
      'color',
      new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0.02, 0.02, 0.02], 3)
    );
    const trailMat = new THREE.MeshBasicMaterial({
      color: MASK_COLORS[mask] || 0xd4a24e,
      transparent: true,
      opacity: 0.35,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.position.set(-ARROW_LENGTH_M * 0.46, 0, 0);
    trail.frustumCulled = false;
    root.add(trail);

    root.visible = false;
    this.scene.add(root);
    this._arrowSerial = (this._arrowSerial || 0) + 1;
    // Phase propre a l'entree : scintillement decale d'une illusion a l'autre
    return { root, mask, material, trail, trailMat, phase: this._arrowSerial * 1.37 };
  }

  // =========================================================================
  // Auras / impacts / pieges (pool fixe, zero allocation par frame)
  // =========================================================================
  _initBurstPool(count) {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(this._ringGeo, mat);
      ring.visible = false;
      ring.frustumCulled = false;
      this.scene.add(ring);

      const colMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const column = new THREE.Mesh(this._columnGeo, colMat);
      column.visible = false;
      column.frustumCulled = false;
      this.scene.add(column);

      // Second anneau decale (double onde) : donne du corps aux gros impacts
      const subMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring2 = new THREE.Mesh(this._ringGeo, subMat);
      ring2.visible = false;
      ring2.frustumCulled = false;
      this.scene.add(ring2);

      this.bursts.push({
        ring,
        mat,
        ring2,
        subMat,
        ring2On: false,
        column,
        colMat,
        life: 0,
        maxLife: 1,
        expand: 1,
        spin: 0,
        flat: false,
        columnOn: false,
        active: false,
      });
    }

    this.sparks = [];
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this._sparkGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        x: 0,
        y: 0,
        z: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }
  }

  /**
   * Roue crantee des masques en 3D : 4 medaillons lumineux (un par masque) qui
   * orbitent au-dessus de Yu quand l'etat MASK_WHEEL est actif, avec un anneau
   * de selection blanc sur le masque vise. Deux jeux pour un miroir Yu vs Yu.
   */
  _initMaskWheelFx() {
    this._maskWheels = [];
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();
      group.name = 'YuMaskWheel3D';
      group.visible = false;

      const rings = [];
      for (const key of MASK_KEYS) {
        // Disque sombre de soutien + masque animal modelise
        const mat = new THREE.MeshBasicMaterial({
          color: MASK_COLORS[key],
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), mat);
        ring.frustumCulled = false;
        group.add(ring);

        const prop = this.createMaskProp(key);
        prop.scale.setScalar(0.62);
        prop.frustumCulled = false;
        group.add(prop);

        rings.push({ ring, mat, prop, mask: key });
      }

      const selMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const sel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.008, 6, 26), selMat);
      sel.frustumCulled = false;
      sel.visible = false;
      group.add(sel);

      this.scene.add(group);
      this._maskWheels.push({ group, rings, sel, selMat });
    }
  }

  /** Place et anime la roue 3D du ou des Yu en etat MASK_WHEEL. */
  _updateMaskWheel(engine, actors, dt, C) {
    if (!this._maskWheels || !engine) return;
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this._wheelSpin = (this._wheelSpin || 0) + step * 1.9;

    const wheelState = (C && C.STATE && C.STATE.MASK_WHEEL) || MASK_WHEEL_STATE;
    const fighters = [engine.p1, engine.p2].filter((f) => f && f.charId === 'yu');

    for (let slot = 0; slot < this._maskWheels.length; slot++) {
      const wheel = this._maskWheels[slot];
      const f = fighters[slot];
      const show = Boolean(f && f.state === wheelState);
      // La roue RADIALE 2D du HUD (grise, 4 quartiers) est la roue officielle :
      // la vieille roue 3D flottante reste synchronisee (positions, masques brises)
      // mais n'est JAMAIS affichee en meme temps qu'elle — aucun doublon.
      wheel.group.visible = show && !this.use2DMaskWheel;
      if (!show) {
        wheel.sel.visible = false;
        continue;
      }

      // Devant le buste (+Z = vers la camera) : la roue n'est jamais cachee par le modele
      const baseX = (f.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      const baseY = (C.GROUND_Y - f.y) / PIXELS_PER_METER + 1.32;
      wheel.group.position.set(baseX, baseY, 0.42);

      const broken = f.yuMaskBroken || [];
      const hover = f.yuWheelHover;
      const worn = f.yuMask;
      for (let m = 0; m < wheel.rings.length; m++) {
        const { ring, mat, prop } = wheel.rings[m];
        // Positions cardinales fixes, alignees sur YU_MASK_WHEEL_SLOTS cote moteur.
        // Three.js : +Y pointe vers le haut, donc m = 0 (Ours) est en HAUT,
        // 1 (Loup) a DROITE, 2 (Aigle) en BAS et 3 (Renard) a GAUCHE.
        const angle = Math.PI / 2 - (m / wheel.rings.length) * Math.PI * 2;
        const x = Math.cos(angle) * 0.36;
        const y = Math.sin(angle) * 0.29;
        ring.position.set(x, y, 0);
        prop.position.set(x, y, 0.02);

        const isHover = hover === m;
        const isWorn = worn === m;
        const pulse = 0.94 + 0.06 * Math.sin(this._wheelSpin * 5 + m * 1.3);
        const target = (isHover ? 1.35 : isWorn ? 1.12 : 1) * pulse;
        ring.scale.setScalar(target);
        prop.scale.setScalar(0.62 * target);
        // Le masque porte est toujours droit, les autres legerement inclines vers le centre
        prop.rotation.set(0, -x * 0.9, 0);
        mat.color.setHex(broken[m] ? 0x334155 : MASK_COLORS[MASK_KEYS[m]]);
        mat.opacity = broken[m] ? 0.12 : isHover ? 0.95 : isWorn ? 0.7 : 0.32;
        prop.visible = !broken[m];
      }

      // Anneau de selection : sur la direction survolee (ou sur le masque porte)
      const focus = hover >= 0 ? hover : worn >= 0 ? worn : -1;
      if (focus >= 0 && wheel.rings[focus] && !broken[focus]) {
        const target = wheel.rings[focus].ring;
        wheel.sel.visible = true;
        wheel.sel.position.set(target.position.x, target.position.y, -0.005);
        wheel.sel.rotation.z = this._wheelSpin * 1.4;
        wheel.sel.scale.setScalar(1.15 + 0.08 * Math.sin(this._wheelSpin * 8));
        wheel.selMat.opacity = hover >= 0 ? 0.95 : 0.6;
        wheel.selMat.color.setHex(0xffffff);
      } else {
        wheel.sel.visible = false;
      }
    }
  }

  // =========================================================================
  // Entites du masque Renard : clone de la feinte, clone leurre, double fantome
  // =========================================================================
  _foxHologramMaterial(color, opacity) {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  /**
   * Pre-alloue 2 joueurs x 3 entites = 6 silhouettes d'archère holographique
   * (buste, tete, membres, masque Renard en tete, arc fantome, anneau d'aura).
   * Les geometries sont partagees : aucune allocation GPU pendant le combat.
   */
  _initFoxEntities() {
    this._foxEntities = [];
    const geoTorso = new THREE.CapsuleGeometry(0.115, 0.3, 4, 10);
    const geoHead = new THREE.SphereGeometry(0.105, 12, 10);
    const geoLeg = new THREE.CapsuleGeometry(0.045, 0.38, 3, 7);
    const geoArm = new THREE.CapsuleGeometry(0.036, 0.28, 3, 7);
    const geoBow = new THREE.TorusGeometry(0.42, 0.012, 5, 20, Math.PI * 1.15);
    const geoString = new THREE.CylinderGeometry(0.0035, 0.0035, 0.78, 4);

    for (let i = 0; i < 6; i++) {
      const group = new THREE.Group();
      group.name = 'YuFoxEntity3D';
      group.visible = false;

      // Hologramme d'archère orange lumineux
      const bodyMat = this._foxHologramMaterial(0xf97316, 0.46);
      const glowMat = this._foxHologramMaterial(0xfb923c, 0.7);
      const auraMat = this._foxHologramMaterial(0xf97316, 0.55);

      const torso = new THREE.Mesh(geoTorso, bodyMat);
      torso.position.set(0, 1.0, 0);
      const head = new THREE.Mesh(geoHead, glowMat);
      head.position.set(0, 1.38, 0.01);

      const legL = new THREE.Mesh(geoLeg, bodyMat);
      legL.position.set(-0.085, 0.42, 0);
      legL.rotation.z = 0.06;
      const legR = new THREE.Mesh(geoLeg, bodyMat);
      legR.position.set(0.085, 0.42, 0);
      legR.rotation.z = -0.06;

      const armBow = new THREE.Mesh(geoArm, bodyMat);
      armBow.position.set(0.17, 1.14, 0.05);
      armBow.rotation.z = -1.05;
      const armString = new THREE.Mesh(geoArm, bodyMat);
      armString.position.set(-0.16, 1.16, 0.02);
      armString.rotation.z = 0.8;

      // Masque Renard en tete : la vraie geometrie du masque, materialisee en hologramme
      const mask = this.createMaskProp('fox');
      mask.scale.setScalar(0.74);
      mask.position.set(0, 1.44, 0.02);
      mask.traverse((obj) => {
        if (obj.isMesh) obj.material = glowMat;
      });

      // Arc fantome (demi-lune ouverte vers l'avant) + corde
      const bow = new THREE.Mesh(geoBow, glowMat);
      bow.position.set(0.24, 1.13, 0.12);
      bow.rotation.z = -Math.PI * 0.18;
      const string = new THREE.Mesh(geoString, auraMat);
      string.position.set(0.3, 1.13, 0.04);
      string.rotation.z = -0.12;

      // Anneau d'aura au sol (leurre : pulsation au sol)
      const aura = new THREE.Mesh(this._ringGeo, auraMat);
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.015;

      group.add(torso, head, legL, legR, armBow, armString, mask, bow, string, aura);
      this.scene.add(group);
      this._foxEntities.push({
        group,
        bodyMat,
        glowMat,
        auraMat,
        aura,
        baseBody: 0.46,
        baseGlow: 0.7,
        baseAura: 0.55,
      });
    }
  }

  /** Pose une silhouette dans le monde (pixels moteur -> metres Three.js +Y = haut). */
  _placeFoxEntity(entity, xPx, yPx, opacity, auraStrength, auraScale, facing, C) {
    const stageW = C && C.STAGE_WIDTH ? C.STAGE_WIDTH : 960;
    const groundY = C && C.GROUND_Y !== undefined ? C.GROUND_Y : 460;
    const visible = opacity > 0.02;
    entity.group.visible = visible;
    if (!visible) return;
    entity.group.position.set(
      (xPx - stageW / 2) / PIXELS_PER_METER,
      (groundY - yPx) / PIXELS_PER_METER,
      0.05
    );
    entity.group.rotation.y = facing >= 0 ? 0.32 : -0.32;
    entity.bodyMat.opacity = entity.baseBody * opacity;
    entity.glowMat.opacity = entity.baseGlow * opacity;
    entity.aura.visible = auraStrength > 0.02;
    entity.auraMat.opacity = entity.baseAura * opacity * auraStrength;
    entity.aura.scale.setScalar(auraScale);
  }

  /** Silhouettes 3D des entites Renard encore actives pour chacun des 2 joueurs. */
  _syncFoxEntities(engine, C) {
    if (!this._foxEntities || !this._foxEntities.length || !engine) return;
    const clock = this._fxClock || 0;
    const cloneTotal = (C && C.YU_FOX_CLONE_FRAMES) || 42;
    const decoyTotal = (C && C.YU_FOX_DECOY_FRAMES) || 180;

    for (let i = 0; i < 2; i++) {
      const f = i === 0 ? engine.p1 : engine.p2;
      const base = i * 3;
      const eClone = this._foxEntities[base];
      const eDecoy = this._foxEntities[base + 1];
      const eGhost = this._foxEntities[base + 2];
      if (!eClone || !eDecoy || !eGhost) continue;

      const isYu = Boolean(f && f.charId === 'yu');
      const facing = f && f.facing >= 0 ? 1 : -1;

      // 1. Feinte dans le dos : le clone s'efface sur les frames restantes
      const clone = isYu ? f.yuClone : null;
      if (clone) {
        const left = Math.max(0, Math.min(1, (clone.framesLeft || 0) / cloneTotal));
        this._placeFoxEntity(
          eClone,
          clone.x,
          clone.y,
          0.35 + 0.6 * left,
          0.25 * left,
          0.8 + 0.1 * Math.sin(clock * 10),
          facing,
          C
        );
      } else {
        eClone.group.visible = false;
      }

      // 2. Clone leurre immobile : silhouette + anneau pulsant au sol
      const decoy = isYu ? f.yuDecoy : null;
      if (decoy) {
        const left = Math.max(0, Math.min(1, (decoy.framesLeft || 0) / Math.min(24, decoyTotal)));
        const pulse = 0.78 + 0.22 * Math.sin(clock * 6.5);
        this._placeFoxEntity(
          eDecoy,
          decoy.x,
          decoy.y,
          (0.55 + 0.35 * pulse) * left,
          0.9 * pulse,
          1.05 + 0.22 * Math.sin(clock * 6.5),
          facing,
          C
        );
      } else {
        eDecoy.group.visible = false;
      }

      // 3. Double fantomatique : silhouette flottante qui pulse pendant les 5 s
      const ghostOn = isYu && (f.yuGhostTimer || 0) > 0;
      if (ghostOn) {
        const ghostTotal = (C && C.YU_FOX_GHOST_FRAMES) || 300;
        const lifeLeft = Math.max(0, Math.min(1, f.yuGhostTimer / ghostTotal));
        const pulse = 0.5 + 0.5 * Math.sin(clock * 4.2);
        this._placeFoxEntity(
          eGhost,
          f.x - facing * 54,
          f.y - 150,
          (0.3 + 0.6 * pulse) * (0.45 + 0.55 * lifeLeft),
          0,
          1,
          facing,
          C
        );
      } else {
        eGhost.group.visible = false;
      }
    }
  }

  // =========================================================================
  // Oeil de l'Aigle : sceau runique blanc lumineux au sol
  // =========================================================================
  /**
   * Pre-alloue 2 sceaux runiques (un par joueur) : anneau exterieur + sceau
   * interieur contre-rotatif + 8 eclats runiques en cercle. La marque se
   * contracte et brille de plus en plus fort pendant les 48 frames qui
   * precedent la chute des 3 fleches blanches guidees.
   */
  _initEagleMarks() {
    this._eagleMarks = [];
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();
      group.name = 'YuEagleMark';
      group.visible = false;

      const mkMat = () =>
        new THREE.MeshBasicMaterial({
          color: 0xf8fafc,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      const ringMat = mkMat();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.3, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;

      const innerMat = mkMat();
      const inner = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.135, 32), innerMat);
      inner.rotation.x = -Math.PI / 2;
      inner.position.y = 0.004;

      const shardMat = mkMat();
      const shards = [];
      for (let s = 0; s < 8; s++) {
        const shard = new THREE.Mesh(this._sparkGeo, shardMat);
        const a = (s / 8) * Math.PI * 2;
        shard.position.set(Math.cos(a) * 0.21, 0.02, Math.sin(a) * 0.21);
        shard.rotation.set(0, -a, 0.6);
        shards.push(shard);
        group.add(shard);
      }

      group.add(ring, inner);
      this.scene.add(group);
      this._eagleMarks.push({ group, ring, ringMat, inner, innerMat, shards, shardMat });
    }
  }

  /** Synchronise le sceau de chaque Yu sur la marque moteur (contraction + glow). */
  _syncEagleMarks(engine, C) {
    if (!this._eagleMarks || !engine) return;
    const defaultDelay = (C && C.YU_EAGLE_MARK_DELAY_FRAMES) || 48;
    const clock = this._fxClock || 0;

    for (let i = 0; i < this._eagleMarks.length; i++) {
      const f = i === 0 ? engine.p1 : engine.p2;
      const slot = this._eagleMarks[i];
      const mark = f && f.charId === 'yu' ? f.yuEagleMark : null;
      slot.group.visible = Boolean(mark);
      if (!mark) continue;

      // Position au sol, au point exact pose de la marque moteur
      slot.group.position.set(
        (mark.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER,
        0.015,
        0
      );

      // Progression 0 -> 1 pendant le compte a rebours avant la chute des fleches
      const delay = Math.max(1, mark.delay || defaultDelay);
      const p = Math.max(0, Math.min(1, 1 - (mark.framesLeft || 0) / delay));
      // Contraction : le sceau se resserre sur la cible
      const contract = 1.2 - 0.6 * p;
      slot.ring.scale.setScalar(contract);
      slot.inner.scale.setScalar(contract * (0.85 + 0.3 * (1 - p)));
      // Brille de plus en plus fort, avec un scintillement qui accelere
      const flicker = 0.88 + 0.12 * Math.sin(clock * (9 + 26 * p));
      slot.ringMat.opacity = Math.min(1, (0.28 + 0.72 * p) * flicker);
      slot.innerMat.opacity = Math.min(1, (0.2 + 0.8 * p) * (2 - flicker));
      slot.shardMat.opacity = Math.min(1, 0.35 + 0.65 * p);
      for (const shard of slot.shards) {
        shard.scale.setScalar(0.8 + 0.5 * p);
      }
      // Rotation lente du grand anneau, contre-rotation du sceau interieur
      slot.ring.rotation.z = clock * 1.6;
      slot.inner.rotation.z = -clock * 2.4;
    }
  }

  _spawnBurst(xPx, yPx, C, mask, opts = {}) {
    let slot = null;
    for (const burst of this.bursts) {
      if (!burst.active) {
        slot = burst;
        break;
      }
    }
    if (!slot) return;

    const color = MASK_COLORS[mask] || 0xd4a24e;
    const scale = opts.scale || 1;
    const life = opts.life || 0.35;
    const z = opts.z !== undefined ? opts.z : 0;

    slot.active = true;
    slot.life = life;
    slot.maxLife = life;
    slot.expand = opts.expand || 2.2;
    slot.spin = opts.spin || 0;
    slot.flat = Boolean(opts.flat);
    slot.columnOn = Boolean(opts.column);

    slot.baseScale = scale;
    slot.mat.color.setHex(color);
    slot.mat.opacity = opts.intensity !== undefined ? opts.intensity : 0.85;
    slot.ring.visible = true;
    slot.ring.position.set(
      (xPx - C.STAGE_WIDTH / 2) / PIXELS_PER_METER,
      (C.GROUND_Y - yPx) / PIXELS_PER_METER,
      z
    );
    slot.ring.rotation.set(slot.flat ? -Math.PI / 2 : 0, 0, 0);
    slot.ring.scale.setScalar(scale);

    // Double onde (desactivable pour les petits effets)
    if (opts.double !== false) {
      slot.ring2On = true;
      slot.ring2.visible = true;
      slot.subMat.color.setHex(color);
      slot.subMat.opacity = 0.6;
      slot.ring2.position.copy(slot.ring.position);
      slot.ring2.rotation.copy(slot.ring.rotation);
      slot.ring2.scale.setScalar(scale * 0.55);
    } else {
      slot.ring2On = false;
      slot.ring2.visible = false;
    }

    if (slot.columnOn) {
      slot.colMat.color.setHex(color);
      slot.colMat.opacity = 0.5;
      slot.column.visible = true;
      slot.column.position.copy(slot.ring.position);
      slot.column.position.y += 0.75 * scale;
      slot.column.scale.setScalar(scale);
    } else {
      slot.column.visible = false;
    }
  }

  _spawnSparks(xPx, yPx, C, mask, count = 7) {
    const color = MASK_COLORS[mask] || 0xd4a24e;
    let spawned = 0;
    for (const spark of this.sparks) {
      if (spawned >= count) break;
      if (spark.active) continue;
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.1 + Math.random() * 2.2;
      spark.active = true;
      spark.life = 0.28 + Math.random() * 0.22;
      spark.maxLife = spark.life;
      spark.x = (xPx - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      spark.y = (C.GROUND_Y - yPx) / PIXELS_PER_METER;
      spark.z = 0.02;
      spark.vx = Math.cos(angle) * speed;
      spark.vy = Math.abs(Math.sin(angle)) * speed * 0.9 + 0.6;
      spark.vz = (Math.random() - 0.5) * 0.4;
      spark.mat.color.setHex(color);
      spark.mat.opacity = 0.95;
      spark.mesh.visible = true;
      spark.mesh.position.set(spark.x, spark.y, spark.z);
      spark.mesh.scale.setScalar(1);
      spawned++;
    }
  }

  _updateBursts(dt) {
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    for (const burst of this.bursts) {
      if (!burst.active) continue;
      burst.life -= step;
      if (burst.life <= 0) {
        burst.active = false;
        burst.ring.visible = false;
        burst.column.visible = false;
        if (burst.ring2) burst.ring2.visible = false;
        continue;
      }
      const t = 1 - burst.life / burst.maxLife; // 0 -> 1
      const base = burst.baseScale || 1;
      burst.ring.scale.setScalar(Math.max(0.05, base * (1 + (burst.expand - 1) * t)));
      burst.mat.opacity = 0.85 * (1 - t) * (1 - t);
      if (burst.spin) burst.ring.rotation.z += burst.spin * step;

      if (burst.ring2On && burst.ring2 && burst.ring2.visible) {
        // Second anneau retarde : onde de choc qui rattrape la premiere
        const t2 = Math.max(0, (t - 0.16) / 0.84);
        burst.ring2.scale.setScalar(
          Math.max(0.05, base * 0.55 * (1 + (burst.expand - 1) * t2 * 1.45))
        );
        burst.subMat.opacity = 0.6 * (1 - t2) * (1 - t2);
        if (burst.spin) burst.ring2.rotation.z -= burst.spin * 0.7 * step;
      }

      if (burst.columnOn && burst.column.visible) {
        burst.colMat.opacity = 0.5 * (1 - t);
        burst.column.scale.y = 1 + t * 0.8;
      }
    }

    for (const spark of this.sparks) {
      if (!spark.active) continue;
      spark.life -= step;
      if (spark.life <= 0) {
        spark.active = false;
        spark.mesh.visible = false;
        continue;
      }
      spark.vy -= 9.5 * step;
      spark.x += spark.vx * step;
      spark.y += spark.vy * step;
      spark.z += spark.vz * step;
      spark.mesh.position.set(spark.x, spark.y, spark.z);
      spark.mat.opacity = 0.95 * (spark.life / spark.maxLife);
      spark.mesh.rotation.x += 6 * step;
      spark.mesh.rotation.y += 4 * step;
    }
  }

  /** Cache tout (changement de scene, fin de match). */
  reset() {
    for (const [, entry] of this._arrows) {
      entry.root.visible = false;
      this._freeArrows.push(entry);
    }
    this._arrows.clear();
    for (const burst of this.bursts) {
      burst.active = false;
      burst.ring.visible = false;
      burst.column.visible = false;
      if (burst.ring2) burst.ring2.visible = false;
      burst.ring2On = false;
    }
    if (this._maskWheels) {
      for (const wheel of this._maskWheels) {
        wheel.group.visible = false;
        wheel.sel.visible = false;
      }
    }
    for (const spark of this.sparks) {
      spark.active = false;
      spark.mesh.visible = false;
    }
    if (this._foxEntities) {
      for (const entity of this._foxEntities) {
        entity.group.visible = false;
        entity.aura.visible = false;
      }
    }
    if (this._eagleMarks) {
      for (const slot of this._eagleMarks) {
        slot.group.visible = false;
      }
    }
  }

  // =========================================================================
  // Replis proceduraux (GLB absents) : meme silhouette, meme ancrage
  // =========================================================================
  _buildProceduralBow(mask) {
    const group = new THREE.Group();
    group.name = `YuProceduralBow_${mask}`;
    const neutral = mask === NORMAL_MASK;
    const color = MASK_COLORS[mask] || 0xd4a24e;
    // « sans masque » : bois naturel clair + accents acier (pas le marron Ours)
    const wood = new THREE.MeshStandardMaterial({
      color: neutral ? 0xa9793f : 0x3b2314,
      roughness: 0.62,
      metalness: 0.06,
    });
    const accent = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.3,
      metalness: 0.2,
      emissive: color,
      emissiveIntensity: 0.55,
    });
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });

    // Meme repere que le GLB Blender exporte en Y-up : axe long +Z, courbure +X
    const H = 1.5;
    const CV = 0.12;
    const segments = 10;
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const z0 = -H / 2 + H * t0;
      const z1 = -H / 2 + H * t1;
      const x0 = CV * Math.sin(t0 * Math.PI);
      const x1 = CV * Math.sin(t1 * Math.PI);
      const len = Math.hypot(x1 - x0, z1 - z0);
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 7), wood);
      limb.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      limb.rotation.x = Math.atan2(x1 - x0, z1 - z0);
      group.add(limb);
    }

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), accent);
    grip.position.x = CV;
    grip.rotation.x = Math.PI / 2;
    group.add(grip);

    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, H, 5), stringMat);
    string.position.set(0, 0, -0.005);
    string.rotation.x = Math.PI / 2;
    group.add(string);

    // Signature visuelle du masque (plume / croc / aile / queue)
    const crest = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 12), accent);
    crest.position.set(CV + 0.02, 0.12, 0);
    crest.rotation.y = Math.PI / 2;
    group.add(crest);

    return group;
  }

  _buildProceduralArrow(mask) {
    const group = new THREE.Group();
    group.name = `YuProceduralArrow_${mask}`;
    const neutral = mask === NORMAL_MASK;
    const wood = new THREE.MeshStandardMaterial({
      color: neutral ? 0xb08d57 : 0x8c5a28,
      roughness: 0.5,
    });
    // Pointe acier clair des fleches tirees sans masque
    const metal = new THREE.MeshStandardMaterial({
      color: neutral ? 0xe2e8f0 : 0xb3b8be,
      roughness: 0.18,
      metalness: 0.95,
    });

    // Meme repere que le GLB : hampe sur Z, pointe vers -Z, encoche vers +Z
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, ARROW_LENGTH_M, 6), wood);
    shaft.rotation.x = Math.PI / 2;
    group.add(shaft);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 6), metal);
    tip.position.z = -(ARROW_LENGTH_M / 2 + 0.025);
    tip.rotation.x = -Math.PI / 2;
    group.add(tip);

    const nock = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 6), metal);
    nock.position.z = ARROW_LENGTH_M / 2;
    nock.rotation.x = Math.PI / 2;
    group.add(nock);

    return group;
  }
}

export {
  MASK_KEYS,
  MASK_COLORS,
  STYLE_KEYS,
  NORMAL_MASK,
  maskOfProjectile,
  defaultMaskForKind,
  PIXELS_PER_METER,
};
