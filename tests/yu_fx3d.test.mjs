/**
 * Tests du moteur FX 3D de Yu (arc + fleches Blender par masque animal).
 * Aucun DOM requis : Three.js et GLTFLoader tournent en Node, les GLB sont lus du disque.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { YuFX3DManager, MASK_KEYS, maskOfProjectile } from '../src/yu_fx3d.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = { STAGE_WIDTH: 960, GROUND_Y: 460 };

function readGlb(relPath) {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function loadGlb(relPath) {
  const loader = new GLTFLoader();
  return loader.parseAsync(readGlb(relPath), '');
}

function sizeOf(object3d) {
  const box = new THREE.Box3().setFromObject(object3d);
  return box.getSize(new THREE.Vector3());
}

function centerOf(object3d) {
  const box = new THREE.Box3().setFromObject(object3d);
  return box.getCenter(new THREE.Vector3());
}

test('GLB Blender : un arc et une fleche complets par masque animal', async () => {
  const bow = await loadGlb('assets/models/yu_bow.glb');
  const arrow = await loadGlb('assets/models/yu_arrow.glb');
  const mgr = new YuFX3DManager(new THREE.Scene(), bow, arrow);

  assert.equal(mgr.bowReady, true, 'arc Blender charge');
  assert.equal(mgr.arrowReady, true, 'fleche Blender chargee');

  for (const mask of MASK_KEYS) {
    assert.ok(mgr.bowTemplates[mask], `arc ${mask} present`);
    assert.ok(mgr.bowTemplates[mask].children.length >= 12, `arc ${mask} complet`);
    assert.ok(mgr.arrowTemplates[mask], `fleche ${mask} presente`);
    // Hampe + pointe + encoche (les plumes du GLB mal pivotees sont ecartees)
    assert.equal(mgr.arrowTemplates[mask].children.length, 3, `fleche ${mask} : 3 meshes utiles`);
  }
});

test('Arc tenu en main : vertical, courbure vers l\'avant, poignee a l\'origine', async () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), await loadGlb('assets/models/yu_bow.glb'), null);
  const bow = mgr.createBowProp('bear');
  const size = sizeOf(bow);
  const center = centerOf(bow);

  assert.ok(size.y > 1.3 && size.y < 1.8, `hauteur d'arc realiste (${size.y.toFixed(2)} m)`);
  assert.ok(size.x < 0.2, `arc fin en largeur (${size.x.toFixed(2)} m)`);
  assert.ok(size.z > 0.15, `courbure visible en profondeur (${size.z.toFixed(2)} m)`);
  assert.ok(Math.abs(center.x) < 0.08, 'poignee centree sur la main en X');
  assert.ok(center.z > 0, 'la courbure part vers l\'avant (+Z)');
});

function bowMeshCount(bow) {
  // holder -> oriented (Ry) -> upright (Rx) -> arc (clone du groupe Blender)
  return bow.children[0].children[0].children[0].children.length;
}

test('Changement de masque : echange la geometrie de l\'arc sans recreer le prop', async () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), await loadGlb('assets/models/yu_bow.glb'), null);
  const bow = mgr.createBowProp('bear');
  const before = bowMeshCount(bow);

  mgr.applyBowMask(bow, 'eagle');
  assert.equal(bow.userData.yuMask, 'eagle');
  const after = bowMeshCount(bow);
  assert.notEqual(before, after, 'le masque Aigle a plus de decorations que l\'Ours');

  // Reappliquer le meme masque ne reconstruit rien (zero travail par frame)
  const same = bow.children[0];
  mgr.applyBowMask(bow, 'eagle');
  assert.equal(bow.children[0], same);
});

test('Fleche 3D : pointe vers +X et de longueur realiste', async () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, await loadGlb('assets/models/yu_arrow.glb'));
  const arrow = mgr.createArrowProp('wolf');
  const size = sizeOf(arrow);

  assert.ok(size.x > 0.45 && size.x < 0.85, `longueur de fleche (${size.x.toFixed(2)} m)`);
  assert.ok(size.y < 0.12 && size.z < 0.12, 'hampe fine en section');

  arrow.updateMatrixWorld(true);
  const tip = arrow.getObjectByName('Arr_wolf_tip');
  assert.ok(tip, 'pointe presente');
  const tipPos = new THREE.Vector3();
  tip.getWorldPosition(tipPos);
  assert.ok(tipPos.x > 0.15, `la pointe est bien du cote +X (${tipPos.x.toFixed(2)})`);
});

test('Repli procedural : meme interface et memes proportions sans GLB', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  assert.equal(mgr.bowReady, false);
  const bow = mgr.createBowProp('fox');
  const arrow = mgr.createArrowProp('fox');

  const bowSize = sizeOf(bow);
  assert.ok(bowSize.y > 1.3);
  assert.ok(arrow.children[0].children.length >= 4, 'hampe + pointe + encoche + plumes');

  const arrowSize = sizeOf(arrow);
  assert.ok(arrowSize.x > 0.45 && arrowSize.x < 0.85);
});

test('Suivi des fleches en vol : position monde, orientation, recyclage du pool', () => {
  const scene = new THREE.Scene();
  const mgr = new YuFX3DManager(scene, null, null);
  const engine = {
    projectiles: [
      { id: 'p1_10', kind: 'arrow_wolf', ownerId: 'p1', x: 480, y: 380, vx: 12, vy: 0, yuMask: 'wolf' },
    ],
  };

  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(mgr._arrows.size, 1);
  const entry = mgr._arrows.get('p1_10');
  assert.equal(entry.root.visible, true);
  assert.equal(entry.mask, 'wolf');
  // 480 px est le centre de l'ecran (960/2) -> x monde 0
  assert.ok(Math.abs(entry.root.position.x) < 1e-6);
  assert.ok(Math.abs(entry.root.position.y - (C.GROUND_Y - 380) / 114) < 1e-6);

  engine.projectiles = [];
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(mgr._arrows.size, 0);
  assert.equal(mgr._freeArrows.length, 1);
  assert.equal(entry.root.visible, false);

  // Reutilisation du pool pour une fleche du meme masque
  engine.projectiles = [{ id: 'p2_20', kind: 'arrow_wolf', ownerId: 'p2', x: 300, y: 300, vx: -9, vy: 0, yuMask: 'wolf' }];
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(mgr._arrows.get('p2_20'), entry, 'le pool est bien reutilise');
});

test('Tir Mirage : les fausses fleches sont indiscernables (meme echelle, opacite >= 0,92)', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [
      { id: 'fox_1', kind: 'arrow_mirage', ownerId: 'p1', x: 400, y: 400, vx: -8, vy: 0, yuMask: 'fox', isIllusion: true },
      { id: 'fox_2', kind: 'arrow_mirage', ownerId: 'p1', x: 500, y: 400, vx: -8, vy: 0, yuMask: 'fox' },
    ],
  };
  mgr.update(engine, {}, 1 / 60, C);

  const illusion = mgr._arrows.get('fox_1');
  const real = mgr._arrows.get('fox_2');

  // Meme silhouette que la vraie fleche : la taille ne trahit jamais l'illusion
  assert.equal(illusion.root.scale.x, real.root.scale.x, 'meme echelle que la vraie fleche');
  // Opacite quasi pleine : impossible de repere la fausse fleche au premier coup d'oeil
  assert.ok(illusion.material.opacity >= 0.92, `illusion quasi opaque (${illusion.material.opacity})`);
  assert.ok(illusion.material.opacity < 1, 'un scintillement infime subsiste');
  assert.equal(real.material.opacity, 1);
  assert.equal(illusion.material.transparent, true);
  // Seule la traînee scintille tres legerement, jamais au point de se demarquer
  assert.ok(illusion.trail.visible, "la trainee de l'illusion reste visible");
  assert.ok(
    illusion.trailMat.opacity > real.trailMat.opacity * 0.8,
    'la traînee de l\'illusion est du meme ordre que la vraie'
  );
  assert.ok(illusion.trailMat.opacity <= real.trailMat.opacity, 'jamais plus brillante que la vraie');
});

test('Fleches orientees dans le bon sens vertical (+Y Three.js = haut, vy moteur = bas)', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [
      // Pluie de fleches : vy moteur positif (vers le bas) -> la pointe pique vers le sol
      { id: 'rain', kind: 'arrow_rain', ownerId: 'p1', x: 480, y: 200, vx: 6, vy: 9, yuMask: 'eagle' },
      // Tir vers le ciel : vy moteur negatif (vers le haut) -> la pointe monte
      { id: 'sky', kind: 'arrow_sky', ownerId: 'p1', x: 480, y: 380, vx: 2, vy: -11, yuMask: 'eagle' },
      // Tir horizontal : aucune bascule
      { id: 'flat', kind: 'arrow_simple', ownerId: 'p1', x: 300, y: 380, vx: 12, vy: 0, yuMask: 'normal' },
    ],
  };
  mgr.update(engine, {}, 1 / 60, C);

  const rain = mgr._arrows.get('rain');
  const sky = mgr._arrows.get('sky');
  const flat = mgr._arrows.get('flat');

  // rotation.z = atan2(-vy, vx) : vy est inverse pour passer du repere moteur a Three.js
  assert.ok(Math.abs(rain.root.rotation.z - Math.atan2(-9, 6)) < 1e-9, 'vy positif -> rotation negative');
  assert.ok(Math.abs(sky.root.rotation.z - Math.atan2(11, 2)) < 1e-9, 'vy negatif -> rotation positive');
  assert.ok(rain.root.rotation.z < 0, 'une fleche qui tombe pointe vers le bas');
  assert.ok(sky.root.rotation.z > 0, 'une fleche vers le ciel pointe vers le haut');
  assert.ok(Math.abs(flat.root.rotation.z) < 1e-9, 'un tir horizontal reste a plat');

  // La pointe locale (+X) part bien vers le sol pour la pluie et vers le haut pour le tir celeste
  const tipRain = new THREE.Vector3(1, 0, 0).applyEuler(rain.root.rotation);
  const tipSky = new THREE.Vector3(1, 0, 0).applyEuler(sky.root.rotation);
  assert.ok(tipRain.y < 0, `la pointe de la pluie descend (${tipRain.y.toFixed(3)})`);
  assert.ok(tipSky.y > 0, `la pointe du tir celeste monte (${tipSky.y.toFixed(3)})`);
});

test('GLB Masques Blender : 4 masques animaux galbes, fins, concaves a l arriere', async () => {
  const masks = await loadGlb('assets/models/yu_masks.glb');
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null, masks);

  assert.equal(mgr.maskReady, true, 'masques Blender charges');
  for (const mask of MASK_KEYS) {
    const tpl = mgr.maskTemplates[mask];
    assert.ok(tpl, `masque ${mask} present`);
    assert.ok(tpl.children.length >= 12, `masque ${mask} : coque + features (${tpl.children.length} meshes)`);

    // Le vrai mesh Blender est utilise par le prop (pas le repli procedural)
    const prop = mgr.createMaskProp(mask);
    assert.ok(prop.getObjectByName(`Mask_${mask}_shell`), `coque Blender du masque ${mask}`);

    const size = sizeOf(tpl);
    assert.ok(size.x > 0.14 && size.x < 0.23, `largeur de masque pour ${mask} (${size.x.toFixed(3)} m)`);
    assert.ok(size.y > 0.18 && size.y < 0.31, `hauteur de masque pour ${mask} (${size.y.toFixed(3)} m)`);

    // Epaisseur FINE et arriere CONCAVE : la coque seule fait 2,5-4 cm et ne
    // depasse jamais son rim vers l'arriere (une boule serait symetrique)
    const shell = tpl.getObjectByName(`Mask_${mask}_shell`);
    const shellBox = new THREE.Box3().setFromObject(shell);
    const shellSize = shellBox.getSize(new THREE.Vector3());
    assert.ok(
      shellSize.z > 0.025 && shellSize.z < 0.04,
      `epaisseur fine de la coque ${mask} (${shellSize.z.toFixed(3)} m)`
    );
    assert.ok(shellBox.min.z > -0.002, `l arriere de la coque ${mask} reste au plan du rim (concave)`);
    assert.ok(shellBox.max.z > 0.02, `face orientee +Z pour ${mask}`);
  }

  // Aucun mesh de masque partage entre deux animaux, prefixes imposes
  const names = [];
  for (const mask of MASK_KEYS) {
    mgr.maskTemplates[mask].traverse((o) => {
      if (o.isMesh) names.push(o.name);
    });
  }
  assert.equal(new Set(names).size, names.length, 'aucun mesh partage entre deux masques');
  assert.ok(
    names.every((n) => /^Mask_(bear|wolf|eagle|fox)_/.test(n)),
    'tous les meshes sont prefixes Mask_<animal>_'
  );
});

test('Repli procedural des masques : coque galbee concave, jamais une boule', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  assert.equal(mgr.maskReady, false, 'aucun GLB : repli actif');

  for (const mask of MASK_KEYS) {
    const prop = mgr.createMaskProp(mask);
    assert.ok(!prop.getObjectByName(`Mask_${mask}_shell`), 'pas de mesh Blender en repli');
    const size = sizeOf(prop);
    assert.ok(size.x > 0.12 && size.x < 0.3, `largeur de visage pour ${mask} (${size.x.toFixed(2)} m)`);
    assert.ok(size.y > 0.14 && size.y < 0.36, `hauteur de masque pour ${mask} (${size.y.toFixed(2)} m)`);
    assert.ok(size.z > 0.04 && size.z < 0.2, `museau/bec en relief pour ${mask}`);
  }
});

test('Oeil de l Aigle : sceau runique blanc au sol, contraction puis strike', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const chars = { p1: 'yu', p2: 'ryu' };

  // Pose de la marque : burst blanc discret au sol
  mgr.ingestEvents(
    [{ type: 'yu_eagle_mark_spawn', ownerId: 'p1', x: 600, y: C.GROUND_Y, delay: 48, shots: 3 }],
    C,
    chars
  );
  assert.ok(mgr.bursts.some((b) => b.active), 'la pose de marque declenche un burst blanc');

  const engine = {
    projectiles: [],
    p1: {
      id: 'p1',
      charId: 'yu',
      x: 480,
      y: C.GROUND_Y,
      yuEagleMark: { x: 600, y: C.GROUND_Y, framesLeft: 48, shots: 3 },
    },
    p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y },
  };
  mgr.update(engine, {}, 1 / 60, C);
  const slot = mgr._eagleMarks[0];
  assert.equal(slot.group.visible, true, 'sceau visible au sol sous la marque');
  assert.ok(
    Math.abs(slot.group.position.x - (600 - C.STAGE_WIDTH / 2) / 114) < 1e-6,
    'pose exactement a mark.x'
  );
  assert.equal(slot.ringMat.color.getHex(), 0xf8fafc, 'anneau blanc lumineux');
  const firstScale = slot.ring.scale.x;
  const firstGlow = slot.ringMat.opacity;

  // Il se contracte et brille de plus en plus fort pendant les 48 frames
  engine.p1.yuEagleMark.framesLeft = 8;
  mgr.update(engine, {}, 1 / 60, C);
  assert.ok(slot.ring.scale.x < firstScale, 'le sceau se contracte a l approche de la chute');
  assert.ok(slot.ringMat.opacity > firstGlow, 'il brille de plus en plus fort');

  // La marque expire (chute des fleches) : le sceau disparait
  engine.p1.yuEagleMark = null;
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(slot.group.visible, false, 'sceau efface apres la frappe celeste');

  // Chute des 3 fleches blanches : flash au sol + pilier + gerbe d eclats
  mgr.reset();
  mgr.ingestEvents(
    [{ type: 'yu_eagle_mark_strike', ownerId: 'p1', x: 600, y: C.GROUND_Y, shots: 3 }],
    C,
    chars
  );
  assert.ok(mgr.bursts.some((b) => b.active), 'le strike declenche un burst');
  assert.ok(mgr.bursts.some((b) => b.active && b.columnOn), 'avec un pilier lumineux');
  assert.ok(mgr.sparks.some((s) => s.active), 'et une gerbe d eclats');
});

test('Roue 3D : Ours en haut, Loup a droite, Aigle en bas, Renard a gauche', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const REAL_C = require('../src/constants.js');
  const SLOTS = REAL_C.YU_MASK_WHEEL_SLOTS;
  assert.deepEqual(SLOTS, { up: 0, right: 1, down: 2, left: 3 }, 'reference moteur des 4 directions');

  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [],
    p1: {
      id: 'p1',
      charId: 'yu',
      x: 480,
      y: C.GROUND_Y,
      state: 'MASK_WHEEL',
      yuMask: -1,
      yuWheelHover: -1,
      yuMaskBroken: [false, false, false, false],
    },
    p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
  };
  mgr.update(engine, {}, 1 / 60, C);
  const wheel = mgr._maskWheels[0];
  const at = (m) => wheel.rings[m].ring.position;
  const near = (a, b) => Math.abs(a - b) < 1e-6;

  // Meme repere que YU_MASK_WHEEL_SLOTS : 0 Ours, 1 Loup, 2 Aigle, 3 Renard
  assert.ok(near(at(SLOTS.up).x, 0) && near(at(SLOTS.up).y, 0.29), 'Ours (m=0) en HAUT');
  assert.ok(near(at(SLOTS.right).x, 0.36) && near(at(SLOTS.right).y, 0), 'Loup (m=1) a DROITE');
  assert.ok(near(at(SLOTS.down).x, 0) && near(at(SLOTS.down).y, -0.29), 'Aigle (m=2) en BAS');
  assert.ok(near(at(SLOTS.left).x, -0.36) && near(at(SLOTS.left).y, 0), 'Renard (m=3) a GAUCHE');
  // Le masque modelise est superpose a son emplacement (decalage d'affichage en Z seul)
  for (let m = 0; m < 4; m++) {
    assert.ok(near(wheel.rings[m].prop.position.x, wheel.rings[m].ring.position.x), `prop ${m} aligne en X`);
    assert.ok(near(wheel.rings[m].prop.position.y, wheel.rings[m].ring.position.y), `prop ${m} aligne en Y`);
  }
});

test('Masque Renard : anneaux d\'aura orange au sol uniquement (leurre + double), aucun bonhomme', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  // Pre-alloue 2 joueurs x 2 anneaux : aucune allocation pendant le combat
  assert.equal(mgr._foxEntities.length, 4, '4 anneaux pre-alloues (leurre + double par joueur)');

  // Plus AUCUN bonhomme en capsules/spheres/torus dans la section Renard :
  // les corps des 3 entites sont de vrais clones VRM dans vrm_stage.mjs.
  const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
  const foxStart = fxSrc.indexOf('Entites du masque Renard');
  const foxEnd = fxSrc.indexOf('_initEagleMarks() {');
  const foxSection = foxStart > 0 && foxEnd > foxStart ? fxSrc.slice(foxStart, foxEnd) : '';
  assert.ok(foxSection.length > 0, 'section des entites Renard isolee');
  assert.ok(!foxSection.includes('CapsuleGeometry'), 'plus de torse/membres en capsules');
  assert.ok(!foxSection.includes('SphereGeometry'), 'plus de tete en sphere');
  assert.ok(!foxSection.includes('TorusGeometry'), "plus d'arc fantome en torus");
  assert.ok(!foxSection.includes('createMaskProp'), 'plus de masque sur une silhouette capsule');
  assert.match(foxSection, /YuFoxAura3D/, 'anneaux nommes YuFoxAura3D');

  const engine = {
    projectiles: [],
    p1: {
      id: 'p1',
      charId: 'yu',
      x: 400,
      y: C.GROUND_Y,
      facing: 1,
      state: 'ATTACK',
      yuClone: { x: 340, y: C.GROUND_Y, framesLeft: 42, shotIn: 12 },
      yuDecoy: { x: 470, y: C.GROUND_Y, framesLeft: 180, facing: 1 },
      yuGhost: { x: 500, y: 320, facing: 1, framesLeft: 300, shotIn: 20 },
    },
    p2: { id: 'p2', charId: 'ryu', x: 800, y: C.GROUND_Y, facing: -1, state: 'IDLE' },
  };
  mgr.update(engine, {}, 1 / 60, C);

  const toX = (px) => (px - C.STAGE_WIDTH / 2) / 114;
  const toY = (py) => (C.GROUND_Y - py) / 114;
  const [decoyRing, ghostRing] = mgr._foxEntities;

  // Leurre : anneau pulsant au sol sous (decoy.x, sol)
  assert.equal(decoyRing.group.visible, true, "anneau du leurre visible au sol");
  assert.ok(Math.abs(decoyRing.group.position.x - toX(470)) < 1e-6, 'anneau du leurre a decoy.x');
  assert.ok(
    Math.abs(decoyRing.group.position.y - toY(C.GROUND_Y)) < 1e-6,
    'anneau du leurre pose au sol'
  );
  assert.ok(decoyRing.auraMat.opacity > 0, 'aura orange allumee');
  assert.equal(decoyRing.auraMat.color.getHex(), 0xf97316, 'orange #f97316');

  // Double fantomatique : anneau discret FIXE sous son point de spawn IMMOBILE
  // (f.yuGhost.x, C.GROUND_Y) — il ne suit jamais les deplacements de Yu.
  assert.equal(ghostRing.group.visible, true, "anneau du double visible au sol");
  assert.ok(Math.abs(ghostRing.group.position.x - toX(500)) < 1e-6, 'anneau du double a ghost.x');
  assert.ok(
    Math.abs(ghostRing.group.position.y - toY(C.GROUND_Y)) < 1e-6,
    'anneau du double pose au sol (pas a ghost.y)'
  );

  // Le clone de la feinte n'a plus de rendu ici : son corps est un vrai VRM
  // (vrm_stage.mjs) — aucun anneau ne lui est dedie dans ce moteur.

  // Miroir : le second joueur n'a aucune entite, ses anneaux restent caches
  assert.equal(mgr._foxEntities[2].group.visible, false);
  assert.equal(mgr._foxEntities[3].group.visible, false);

  // Entites expirees : tout disparait sans creer de nouvel objet
  engine.p1.yuClone = null;
  engine.p1.yuDecoy = null;
  engine.p1.yuGhost = null;
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(decoyRing.group.visible, false, 'anneau du leurre efface apres expiration');
  assert.equal(ghostRing.group.visible, false, 'anneau du double efface apres les 5 s');
  assert.equal(mgr._foxEntities.length, 4, 'le pool ne grandit jamais');

  // reset() cache aussi tous les anneaux
  engine.p1.yuGhost = { x: 500, y: 320, facing: 1, framesLeft: 42, shotIn: 20 };
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(ghostRing.group.visible, true);
  mgr.reset();
  assert.equal(ghostRing.group.visible, false, 'reset cache les entites Renard');
});

test('Arc et fleche « sans masque » : vrai modele Blender re-teint bois naturel', async () => {
  const bow = await loadGlb('assets/models/yu_bow.glb');
  const arrow = await loadGlb('assets/models/yu_arrow.glb');
  const mgr = new YuFX3DManager(new THREE.Scene(), bow, arrow);

  // 1. Arc neutre = le vrai arc sculpte Blender (jamais le repli procedural)
  const neutral = mgr.createBowProp('normal');
  assert.equal(neutral.userData.yuMask, 'normal');
  assert.equal(neutral.name, 'YuBowProp_normal');
  const arcRoot = neutral.children[0].children[0].children[0];
  assert.match(arcRoot.name, /^Yu_(bear|wolf|eagle|fox)$/, 'vrai groupe Blender clone');

  // 2. Re-teinte bois naturel chaud : #9c7344 (roughness 0.55), corde lin
  // clair #e5dec9, garnitures acier #cbd5e1 — sur TOUS les meshes
  const matsOf = (obj) => {
    const set = new Set();
    obj.traverse((o) => {
      if (o.isMesh && o.material) set.add(o.material);
    });
    return set;
  };
  const neutralMats = matsOf(neutral);
  assert.ok(neutralMats.has(mgr._neutralWoodMat), 'bois naturel chaud');
  assert.ok(neutralMats.has(mgr._neutralStringMat), 'corde lin clair');
  assert.ok(neutralMats.has(mgr._neutralSteelMat), 'garnitures acier');
  assert.equal(mgr._neutralWoodMat.color.getHex(), 0x9c7344, '#9c7344');
  assert.equal(mgr._neutralWoodMat.roughness, 0.55, 'roughness 0.55');
  assert.equal(mgr._neutralStringMat.color.getHex(), 0xe5dec9, '#e5dec9');
  assert.equal(mgr._neutralSteelMat.color.getHex(), 0xcbd5e1, '#cbd5e1');
  // La corde du GLB porte bien le materiau lin, les branches le bois
  assert.equal(arcRoot.getObjectByName('Bow_bear_str').material, mgr._neutralStringMat, 'corde re-teintee');
  assert.equal(arcRoot.getObjectByName('Bow_bear_grip').material, mgr._neutralSteelMat, 'poignee acier');
  assert.equal(arcRoot.getObjectByName('Bow_bear_l4').material, mgr._neutralWoodMat, 'branche bois naturel');

  // 3. Les arcs animaliers gardent leurs materiaux d'origine (zero mutation)
  const bearMats = matsOf(mgr.createBowProp('bear'));
  assert.ok(!bearMats.has(mgr._neutralWoodMat), "l'arc Ours n'est pas re-teint");

  // 4. Fleche neutre = vraie fleche Blender, pointe acier #e2e8f0
  const plain = mgr.createArrowProp('normal');
  assert.equal(plain.name, 'YuArrow_normal');
  const tip = plain.getObjectByName('Arr_bear_tip');
  const shaft = plain.getObjectByName('Arr_bear_shaft');
  assert.ok(tip && shaft, 'meshes Blender conserves (cascade bear)');
  assert.equal(tip.material, mgr._neutralTipMat, 'pointe acier');
  assert.equal(mgr._neutralTipMat.color.getHex(), 0xe2e8f0, '#e2e8f0');
  assert.equal(shaft.material, mgr._neutralWoodMat, 'hampe bois naturel');
  // Longueur realiste conservee du GLB
  const size = sizeOf(plain);
  assert.ok(size.x > 0.45 && size.x < 0.85, `longueur de fleche (${size.x.toFixed(2)} m)`);

  // 5. Repli procedural si les GLB manquent (meme interface)
  const fallbackMgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const fbBow = fallbackMgr.createBowProp('normal');
  assert.equal(fbBow.children[0].children[0].children[0].name, 'YuProceduralBow_normal', 'repli arc');
  const fbArrow = fallbackMgr.createArrowProp('normal');
  const fbColors = matsOf(fbArrow);
  let hasSteelTip = false;
  fbArrow.traverse((o) => {
    if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xe2e8f0) {
      hasSteelTip = true;
    }
  });
  assert.ok(hasSteelTip, 'repli fleche : pointe acier #e2e8f0');
  assert.ok(fbColors.size >= 2, 'repli fleche : palette distincte bois/acier');
});

test('Style neutre sans masque : bois naturel + pointe acier, jamais le marron Ours', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

  // 1. Le style neutre existe partout ou le masque est resolu
  assert.equal(maskOfProjectile({ kind: 'arrow_simple', yuMask: 'normal' }), 'normal');
  assert.equal(maskOfProjectile({ kind: 'arrow_heavy', yuMask: 'normal' }), 'normal');
  // Sans indication explicite, le masque reste deduit du type de fleche
  assert.equal(maskOfProjectile({ kind: 'arrow_simple' }), 'bear');

  // 2. Arc neutre : prop dedie, jamais la version animale
  const bow = mgr.createBowProp('normal');
  assert.equal(bow.userData.yuMask, 'normal');
  assert.equal(bow.name, 'YuBowProp_normal');
  assert.equal(bow.children[0].children[0].children[0].name, 'YuProceduralBow_normal');

  const bearBow = mgr.createBowProp('bear');
  assert.equal(bearBow.children[0].children[0].children[0].name, 'YuProceduralBow_bear');
  mgr.applyBowMask(bearBow, 'normal');
  assert.equal(bearBow.userData.yuMask, 'normal', 'applyBowMask accepte le style neutre');
  assert.equal(bearBow.children[0].children[0].children[0].name, 'YuProceduralBow_normal');

  // 3. Fleche neutre : hampe de bois naturel et pointe acier #e2e8f0
  const colors = (object3d) => {
    const out = [];
    object3d.traverse((o) => {
      if (o.isMesh && o.material && o.material.color) out.push(o.material.color.getHex());
    });
    return out;
  };
  const plain = mgr.createArrowProp('normal');
  assert.equal(plain.name, 'YuArrow_normal');
  const plainColors = colors(plain);
  assert.ok(plainColors.includes(0xe2e8f0), 'pointe acier #e2e8f0');
  assert.ok(plainColors.includes(0xb08d57), 'hampe de bois naturel');
  assert.ok(!plainColors.includes(0xb45309), "aucun marron de l'Ours");
  assert.ok(!plainColors.includes(0x3b2314), 'aucun bois sombre animal');

  const heavy = mgr.createArrowProp('bear');
  assert.ok(colors(heavy).includes(0xb45309), "l'arc/les plumes de l'Ours gardent leur marron");
});


test('Style par type de fleche : lourde massive, fine discrete, pluie legere', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [
      { id: 'h', kind: 'arrow_heavy', ownerId: 'p1', x: 300, y: 380, vx: 9, vy: 0, yuMask: 'bear' },
      { id: 't', kind: 'arrow_thin', ownerId: 'p1', x: 300, y: 380, vx: 22, vy: 0, yuMask: 'wolf' },
      { id: 'r', kind: 'arrow_rain', ownerId: 'p1', x: 300, y: 380, vx: 8, vy: 4, yuMask: 'eagle' },
    ],
  };
  mgr.update(engine, {}, 1 / 60, C);

  const heavy = mgr._arrows.get('h');
  const thin = mgr._arrows.get('t');
  const rain = mgr._arrows.get('r');
  assert.ok(heavy.root.scale.x > thin.root.scale.x * 2, 'la fleche lourde domine la fine');
  assert.ok(heavy.trail.scale.y > thin.trail.scale.y * 3, 'trainee epaisse pour l\'Ours');
  assert.ok(heavy.trail.scale.y > thin.trail.scale.y, 'traînée plus large sur la lourde');
  assert.ok(rain.root.scale.x < heavy.root.scale.x, 'la pluie reste discrete');
  assert.ok(heavy.trail.scale.x > 0.4, 'la traînee s\'allonge avec la vitesse');
});

test('Double onde d\'impact : chaque burst a un second anneau retarde qui s\'eteint', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  mgr.ingestEvents([{ type: 'yu_ground_burst', ownerId: 'p1', x: 480, y: C.GROUND_Y }], C, { p1: 'yu' });
  const burst = mgr.bursts.find((b) => b.active);
  assert.ok(burst, 'un burst est cree');
  assert.equal(burst.ring2.visible, true, 'second anneau affiche');
  assert.ok(burst.ring2.scale.x < burst.ring.scale.x, 'il demarre plus petit (onde retardee)');

  const first = burst.ring2.scale.x;
  for (let i = 0; i < 6; i++) mgr.update({ projectiles: [] }, {}, 1 / 60, C);
  assert.ok(burst.ring2.scale.x > first, 'il s\'etend apres la premiere onde');

  for (let i = 0; i < 90; i++) mgr.update({ projectiles: [] }, {}, 1 / 60, C);
  assert.equal(mgr.bursts.filter((b) => b.active).length, 0, 'tout s\'eteint');
  assert.equal(burst.ring2.visible, false);
});

test('Roue crantee 3D : medaillons synchronises, masquee par la roue 2D du HUD', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [],
    p1: { id: 'p1', charId: 'yu', x: 480, y: C.GROUND_Y, state: 'MASK_WHEEL', yuWheelHover: 2, yuMaskBroken: [false, true, false, false] },
    p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
  };

  // La roue 2D grise du HUD est la roue officielle : la roue 3D flottante
  // reste synchronisee mais n'est JAMAIS affichee en meme temps qu'elle.
  mgr.update(engine, {}, 1 / 60, C);
  const wheel = mgr._maskWheels[0];
  assert.equal(mgr.use2DMaskWheel, true, 'roue 2D activee par defaut');
  assert.equal(wheel.group.visible, false, 'la roue 3D reste masquee pendant MASK_WHEEL');

  // Reactivable pour le repli/debug : meme medaillon, meme synchro moteur
  mgr.use2DMaskWheel = false;
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(wheel.group.visible, true, 'la roue 3D reapparait si la 2D est desactivee');
  assert.equal(wheel.rings.length, 4, 'un medaillon par masque');
  assert.equal(wheel.sel.visible, true, 'le masque visé est cerclé de blanc');

  // Les 4 medaillons occupent 4 positions distinctes autour du centre
  const positions = wheel.rings.map((r) => r.ring.position.clone());
  for (let i = 0; i < positions.length; i++) {
    for (let j = i + 1; j < positions.length; j++) {
      assert.ok(positions[i].distanceTo(positions[j]) > 0.15, 'medaillons espaces');
    }
  }
  // Le masque brisé (Loup) est grisé, le masque visé est mis en avant
  assert.ok(wheel.rings[1].mat.opacity < 0.3, 'masque brise eteint');
  assert.ok(wheel.rings[2].ring.scale.x > wheel.rings[0].ring.scale.x, 'masque visé agrandi');

  engine.p1.state = 'IDLE';
  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(wheel.group.visible, false, 'la roue se cache hors MASK_WHEEL');
});

test('Nouveaux evenements Yù : roue, bris, fleche lourde, clones, vagues du super', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const chars = { p1: 'yu', p2: 'ryu' };
  const cases = [
    { type: 'yu_wheel_open', ownerId: 'p1', x: 480, y: 340 },
    { type: 'yu_mask_break', ownerId: 'p1', mask: 'wolf', x: 480, y: 340 },
    { type: 'yu_mask_denied', ownerId: 'p1', mask: 'wolf', x: 480, y: 340 },
    { type: 'yu_heavy_fired', ownerId: 'p1', x: 480, y: 350 },
    { type: 'yu_ground_burst', ownerId: 'p1', x: 520, y: C.GROUND_Y },
    { type: 'yu_clone_spawn', ownerId: 'p1', x: 400, y: 360 },
    { type: 'yu_decoy_burst', ownerId: 'p1', x: 400, y: 360 },
    { type: 'yu_ghost_spawn', ownerId: 'p1', x: 430, y: 330 },
    { type: 'yu_super_wave', ownerId: 'p1', mask: 'eagle', x: 600, y: 300 },
    { type: 'yu_super_end', ownerId: 'p1', x: 480, y: 340 },
  ];

  for (const ev of cases) {
    mgr.reset();
    mgr.ingestEvents([ev], C, chars);
    assert.ok(
      mgr.bursts.some((b) => b.active),
      `l'evenement ${ev.type} declenche un FX 3D`
    );
  }
});

test('Evenements moteur -> FX 3D : tir, masque, piege, super, impacts, ignores si pas Yu', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const chars = { p1: 'yu', p2: 'sonya' };

  mgr.ingestEvents(
    [
      { type: 'arrow_shot', ownerId: 'p1', yuMask: 'bear', x: 300, y: 380 },
      { type: 'yu_mask_change', ownerId: 'p1', mask: 'wolf', x: 300, y: 350 },
    ],
    C,
    chars
  );
  assert.ok(mgr.bursts.some((b) => b.active), 'un burst est declenche par le tir');

  mgr.reset();
  assert.equal(mgr.bursts.filter((b) => b.active).length, 0);
  assert.equal(mgr.sparks.filter((s) => s.active).length, 0);

  mgr.ingestEvents([{ type: 'yu_trap', ownerId: 'p1', x: 320, y: C.GROUND_Y }], C, chars);
  assert.ok(mgr.bursts.filter((b) => b.active).length >= 1);

  mgr.reset();
  mgr.ingestEvents([{ type: 'yu_super_masks', ownerId: 'p1', x: 300, y: 340 }], C, chars);
  assert.ok(mgr.bursts.filter((b) => b.active).length >= 4, '4 auras, une par masque');

  mgr.reset();
  // Un hit de Sonya ne doit rien declencher dans le moteur de Yu
  mgr.ingestEvents(
    [{ type: 'hit', attackerId: 'p2', defenderId: 'p1', moveId: 'sonya_neutral_1', x: 500, y: 400 }],
    C,
    chars
  );
  assert.equal(mgr.bursts.filter((b) => b.active).length, 0);

  // Le hit d'une fleche de Yu, lui, declenche un impact
  mgr.ingestEvents(
    [{ type: 'hit', attackerId: 'p1', defenderId: 'p2', moveId: 'yu_neutral_1', x: 500, y: 400 }],
    C,
    chars
  );
  assert.ok(mgr.bursts.some((b) => b.active));
});

test('Bursts : expansion puis extinction automatique (aucune fuite)', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  mgr.ingestEvents([{ type: 'yu_mask_change', ownerId: 'p1', mask: 'eagle', x: 480, y: 300 }], C, { p1: 'yu' });
  const burst = mgr.bursts.find((b) => b.active);
  assert.ok(burst);
  const startScale = burst.ring.scale.x;

  for (let i = 0; i < 120; i++) mgr.update({ projectiles: [] }, {}, 1 / 60, C);
  assert.equal(mgr.bursts.filter((b) => b.active).length, 0);
  assert.equal(burst.ring.visible, false);
  assert.ok(burst.mat.opacity < 1e-6, `opacite retombee a zero (${burst.mat.opacity})`);
  assert.ok(startScale >= 0);
});

test('Masque par defaut d\'un projectile selon son type', () => {
  // Le masque explicite du projectile gagne toujours
  assert.equal(maskOfProjectile({ kind: 'arrow', yuMask: 'fox' }), 'fox');
  // Loup : fines, anti-air fines et perce-bouclier
  assert.equal(maskOfProjectile({ kind: 'arrow_pierce' }), 'wolf');
  assert.equal(maskOfProjectile({ kind: 'arrow_thin' }), 'wolf');
  assert.equal(maskOfProjectile({ kind: 'arrow_thin_antiair' }), 'wolf');
  // Aigle : guidees, cloche, pluie et tir celeste
  assert.equal(maskOfProjectile({ kind: 'arrow_guided' }), 'eagle');
  assert.equal(maskOfProjectile({ kind: 'arrow_arc' }), 'eagle');
  assert.equal(maskOfProjectile({ kind: 'arrow_rain' }), 'eagle');
  assert.equal(maskOfProjectile({ kind: 'arrow_sky' }), 'eagle');
  // Renard : mirage et fleches des clones / du double
  assert.equal(maskOfProjectile({ kind: 'arrow_mirage' }), 'fox');
  // Ours : lourdes, launcher et onde de choc
  assert.equal(maskOfProjectile({ kind: 'arrow_heavy' }), 'bear');
  assert.equal(maskOfProjectile({ kind: 'arrow_launcher' }), 'bear');
  assert.equal(maskOfProjectile({ kind: 'arrow_shockwave' }), 'bear');
  assert.equal(maskOfProjectile({ kind: 'arrow' }), 'bear');
});

test('Integration moteur reel : la roue 3D et les impacts suivent une vraie session', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const REAL_C = require('../src/constants.js');
  const { FightEngine, emptyInput } = require('../src/engine.js');

  const engine = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const chars = { p1: 'yu', p2: 'ryu' };
  const actors = {};

  const tick = () => {
    engine.step(emptyInput(), emptyInput());
    mgr.ingestEvents(engine.events, REAL_C, chars);
    mgr.update(engine, actors, 1 / 60, REAL_C);
  };

  for (let i = 0; i < REAL_C.INTRO_FRAMES + 4; i++) {
    if (engine.phase === REAL_C.PHASE.FIGHT) break;
    tick();
  }
  assert.equal(engine.phase, REAL_C.PHASE.FIGHT);

  // Roue reelle : la roue 2D grise du HUD prend le relais, la 3D reste masquee
  engine.step({ down: true, attackA: true }, emptyInput());
  mgr.ingestEvents(engine.events, REAL_C, chars);
  mgr.update(engine, actors, 1 / 60, REAL_C);
  assert.equal(engine.p1.state, REAL_C.STATE.MASK_WHEEL);
  assert.equal(mgr.use2DMaskWheel, true, 'roue 2D du HUD activee par defaut');
  assert.equal(mgr._maskWheels[0].group.visible, false, 'roue 3D masquee pendant MASK_WHEEL (roue 2D)');

  for (let i = 0; i < 6; i++) tick();
  mgr.ingestEvents(engine.events, REAL_C, chars);
  assert.ok(mgr.bursts.some((b) => b.active), 'ouverture de la roue = FX 3D');

  // On vise le Loup puis on tire : une fleche 3D nait et suit le projectile
  engine.step({ right: true }, emptyInput());
  for (let i = 0; i < 8; i++) tick();
  assert.equal(engine.p1.yuMask, 1, 'masque Loup equipe via la roue');
  assert.equal(mgr._maskWheels[0].group.visible, false, 'roue 3D refermee');

  engine.p1.x = 260;
  engine.p2.x = 820;
  engine.step({ special: true }, emptyInput());
  let sawArrow = false;
  for (let i = 0; i < 20; i++) {
    tick();
    if (mgr._arrows.size > 0) sawArrow = true;
  }
  assert.ok(sawArrow, 'les fleches 3D suivent les projectiles du moteur');
});


test('Masques modelises : 4 masques animaux poses sur le visage', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

  for (const mask of MASK_KEYS) {
    const prop = mgr.createMaskProp(mask);
    assert.equal(prop.userData.yuMask, mask);
    assert.ok(prop.children.length >= 5, `masque ${mask} : plateau + yeux + signes de l'animal`);

    const size = sizeOf(prop);
    assert.ok(size.x > 0.12 && size.x < 0.3, `largeur de visage pour ${mask} (${size.x.toFixed(2)} m)`);
    assert.ok(size.y > 0.14 && size.y < 0.36, `hauteur de masque pour ${mask} (${size.y.toFixed(2)} m)`);

    // Le masque regarde l'avant (+Z) : la profondeur est faible mais non nulle
    assert.ok(size.z > 0.04 && size.z < 0.2, `epaisseur de masque pour ${mask}`);
  }

  // Les 4 masques sont bien differents (signes distinctifs propres a chaque animal)
  const counts = MASK_KEYS.map((m) => mgr.createMaskProp(m).children.length);
  assert.ok(new Set(counts).size >= 3, `silhouettes distinctes (${counts.join(', ')})`);
});

test('Masque : changement de geometrie sans recreer le prop (zero allocation)', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const prop = mgr.createMaskProp('bear');
  const before = prop.children.length;

  mgr.applyMaskToProp(prop, 'eagle');
  assert.equal(prop.userData.yuMask, 'eagle');
  assert.notEqual(prop.children.length, before, 'le masque Aigle a un bec et une aigrette');

  // Reappliquer le meme masque ne reconstruit rien
  const firstChild = prop.children[0];
  mgr.applyMaskToProp(prop, 'eagle');
  assert.equal(prop.children[0], firstChild);
});

test('Roue : chaque medaillon porte un masque 3D modelise', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [],
    p1: {
      id: 'p1',
      charId: 'yu',
      x: 480,
      y: C.GROUND_Y,
      state: 'MASK_WHEEL',
      yuMask: 1,
      yuWheelHover: -1,
      yuMaskBroken: [false, false, true, false],
    },
    p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
  };
  mgr.update(engine, {}, 1 / 60, C);
  const wheel = mgr._maskWheels[0];

  for (let m = 0; m < 4; m++) {
    const slot = wheel.rings[m];
    assert.ok(slot.prop, 'un prop de masque par emplacement');
    assert.equal(slot.prop.userData.yuMask, MASK_KEYS[m], 'le bon animal sur le bon emplacement');
  }
  // Masque brise (Aigle) : le modele disparait, l'emplacement reste lisible
  assert.equal(wheel.rings[2].prop.visible, false, 'masque brise non affiche');
  assert.equal(wheel.rings[0].prop.visible, true);
  // Le masque porte (Loup) est mis en avant
  assert.ok(wheel.rings[1].ring.scale.x > wheel.rings[0].ring.scale.x, 'masque porte agrandi');
});

test('Fleche : trainee en comete (triangle degrade), aucun rectangle lumineux', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [
      { id: 'a', kind: 'arrow_simple', ownerId: 'p1', x: 400, y: 380, vx: 12, vy: 0, yuMask: 'bear' },
    ],
  };
  mgr.update(engine, {}, 1 / 60, C);
  const entry = mgr._arrows.get('a');

  const positions = entry.trail.geometry.getAttribute('position');
  assert.equal(positions.count, 3, 'la traînee est un triangle (pas un quad)');
  const colors = entry.trail.geometry.getAttribute('color');
  assert.ok(colors, 'degrade de couleur present');
  // La pointe de la queue est noire : le fondu ne laisse aucun bord visible
  const last = [colors.getX(2), colors.getY(2), colors.getZ(2)];
  assert.ok(Math.max(...last) < 0.1, 'extremite de la traînee eteinte');
  assert.ok(entry.trailMat.opacity <= 0.5, 'trainee discrete');
  assert.equal(entry.trail.geometry.type, 'BufferGeometry');
});
