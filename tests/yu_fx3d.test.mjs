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

test('Fleches d\'illusion du masque Renard : translucides et traînee fantome', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [
      { id: 'fox_1', kind: 'arrow_fox_illusion', ownerId: 'p1', x: 400, y: 400, vx: -8, vy: 0, yuMask: 'fox', isIllusion: true },
      { id: 'fox_2', kind: 'arrow_fox', ownerId: 'p1', x: 500, y: 400, vx: -8, vy: 0, yuMask: 'fox' },
    ],
  };
  mgr.update(engine, {}, 1 / 60, C);

  const illusion = mgr._arrows.get('fox_1');
  const real = mgr._arrows.get('fox_2');
  // La fausse fleche reste visible mais nettement plus pale, sans coeur lumineux
  assert.ok(illusion.material.opacity < 0.5, `illusion translucide (${illusion.material.opacity})`);
  assert.equal(illusion.material.transparent, true);
  assert.equal(real.material.opacity, 1);
  assert.equal(real.trail.visible, true);
  assert.ok(
    illusion.trailMat.opacity < real.trailMat.opacity * 0.6,
    'la traînee de l\'illusion est bien plus faible'
  );
  assert.ok(illusion.trail.visible, "la trainee de l'illusion reste visible mais faible");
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

test('Roue crantee 3D : 4 medaillons orbitent autour de Yu pendant MASK_WHEEL', () => {
  const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
  const engine = {
    projectiles: [],
    p1: { id: 'p1', charId: 'yu', x: 480, y: C.GROUND_Y, state: 'MASK_WHEEL', yuWheelHover: 2, yuMaskBroken: [false, true, false, false] },
    p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
  };

  mgr.update(engine, {}, 1 / 60, C);
  const wheel = mgr._maskWheels[0];
  assert.equal(wheel.group.visible, true, 'la roue 3D apparaît');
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

  // Roue crantee reelle : les 4 medaillons doivent apparaitre puis disparaitre
  engine.step({ down: true, attackA: true }, emptyInput());
  mgr.ingestEvents(engine.events, REAL_C, chars);
  mgr.update(engine, actors, 1 / 60, REAL_C);
  assert.equal(engine.p1.state, REAL_C.STATE.MASK_WHEEL);
  assert.equal(mgr._maskWheels[0].group.visible, true, 'roue 3D visible pendant MASK_WHEEL');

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
