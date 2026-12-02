import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
globalThis.window = globalThis.window || {};

const stage = await import('../src/vrm_stage.mjs');
const { AarenFX3DManager } = await import('../src/aaren_fx3d.mjs');
const C = require('../src/constants.js');
const MOVES = require('../src/moves.js');
const { FightEngine } = require('../src/engine.js');

const { VRMFighterActor, UAL_TO_VRM_BONES, SUPPORTED_VRM_CHARS } = stage;

const VRM_TO_UAL = Object.create(null);
for (const [ualName, vrmName] of Object.entries(UAL_TO_VRM_BONES)) {
  if (!VRM_TO_UAL[vrmName]) VRM_TO_UAL[vrmName] = ualName;
}

function loadUalCombat() {
  const buf = fs.readFileSync(path.join(ROOT, 'assets/animations/ual_combat.glb'));
  return new GLTFLoader().parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  );
}

function createStubVrm(ualGltf) {
  const scene = ualGltf.scene;
  const dummyMat = new THREE.MeshStandardMaterial({ color: 0x3b1768, name: 'N00_007_02_Tops_01_CLOTH_01 (Instance)' });
  const dummyMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.2), dummyMat);
  dummyMesh.name = 'AarenStubBody';
  scene.add(dummyMesh);

  const eyeIrisMat = new THREE.MeshStandardMaterial({ color: 0x22d3ee, name: 'N00_000_00_EyeIris_00_EYE (Instance)' });
  const eyeHighlightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, name: 'N00_000_00_EyeHighlight_00_EYE (Instance)' });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf5d5c6, name: 'N00_000_00_Face_00_SKIN (Instance)' });
  const faceMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), [skinMat, eyeIrisMat, eyeHighlightMat]);
  faceMesh.name = 'Face (merged)(Clone)';
  scene.add(faceMesh);

  const boneOf = (vrmName) => {
    const ualName = VRM_TO_UAL[vrmName];
    if (!ualName) return null;
    return scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(ualName)) || null;
  };
  return {
    scene,
    lookAt: null,
    expressionManager: null,
    humanoid: { getNormalizedBoneNode: boneOf, getRawBoneNode: boneOf },
    update() {},
  };
}

test('VRMFighterActor(aaren) : 24 coups, prop Bimi derriere epaule, Koglog noir + yeux or + hit-flash sans fuite, et etats', async () => {
  assert.ok(SUPPORTED_VRM_CHARS.has('aaren'), 'SUPPORTED_VRM_CHARS doit inclure aaren');

  const ual = await loadUalCombat();
  const vrm = createStubVrm(ual);
  const scene = new THREE.Scene();
  const aarenFx3d = new AarenFX3DManager(scene, null);

  const actor = new VRMFighterActor('aaren', vrm, ual, { aarenFx3d });
  scene.add(actor.root);

  assert.ok(actor.bimiProp, 'actor.bimiProp doit exister');
  assert.ok(actor.koglogMaskProp, 'actor.koglogMaskProp doit exister');
  assert.ok(actor._origMaterials.size > 0, '_origMaterials doit memoriser les materiaux originaux');
  const origSnapshots = new Map(actor._origMaterials);

  const engine = new FightEngine({ p1Char: 'aaren', p2Char: 'ryu' });
  engine.phase = C.PHASE.FIGHT;
  const fx = { scaleX: 1, scaleY: 1 };

  // Tous les 24 coups d'Aaren s'executent sans erreur
  const aarenMoves = Object.keys(MOVES).filter((m) => m.startsWith('aaren_'));
  assert.equal(aarenMoves.length, 24);

  for (const moveId of aarenMoves) {
    const move = MOVES[moveId];
    engine.p1.currentMove = move;
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.stateFrame = Math.floor(move.startup / 2);
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  }

  // Bimi en IDLE doit flotter derriere l'epaule (z < 0 dans pivot, jamais devant le visage)
  engine.p1.state = C.STATE.IDLE;
  engine.p1.currentMove = null;
  engine.p1.aarenKoglogTimer = 0;
  engine.p1.aarenShieldFrames = 0;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true);
  assert.ok(actor.bimiProp.position.z < -0.1, `Bimi doit rester derriere le dos (z=${actor.bimiProp.position.z})`);
  assert.equal(actor.koglogMaskProp.visible, false);

  // Test swap materiau Koglog Install : corps noir encre #140b20 + yeux or #facc15 + hit-flash preserve
  engine.p1.aarenKoglogTimer = 180;
  actor.setVisualFeedback(false, 0);
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor._koglogActive, true);
  assert.equal(actor.bimiProp.visible, false, 'bimiProp masque pendant Koglog');
  assert.equal(actor.koglogMaskProp.visible, true, 'koglogMaskProp visible pendant Koglog');
  assert.equal(actor._koglogMat.color.getHex(), 0x140b20);
  assert.equal(actor._koglogEyeMat.color.getHex(), 0xfacc15);

  const faceMesh = vrm.scene.getObjectByName('Face (merged)(Clone)');
  assert.ok(Array.isArray(faceMesh.material), 'Face garde son tableau de materiaux');
  assert.equal(faceMesh.material[0], actor._koglogMat, 'Skin -> materiau noir encre Koglog');
  assert.equal(faceMesh.material[1], actor._koglogEyeMat, 'EyeIris -> materiau or Koglog');
  assert.equal(faceMesh.material[2], actor._koglogEyeMat, 'EyeHighlight -> materiau or Koglog');

  // Hit flash en Koglog doit eclairer _koglogMat sans perdre les yeux puis restaurer a l'arret du flash
  actor.setVisualFeedback(true, 0);
  assert.equal(actor._koglogMat.color.getHex(), 0xffffff);
  actor.setVisualFeedback(false, 0);
  assert.equal(actor._koglogMat.color.getHex(), 0x140b20);

  engine.p1.aarenKoglogTimer = 0;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor._koglogActive, false);
  assert.equal(actor.bimiProp.visible, true, 'bimiProp reapparait apres Koglog');
  assert.equal(actor.koglogMaskProp.visible, false);
  for (const [mesh, mat] of origSnapshots) {
    assert.equal(mesh.material, mat, 'Materiau original restaure sans fuite');
  }

  // Tous les etats standards + SWALLOWED
  for (const state of [
    C.STATE.IDLE,
    C.STATE.WALK_FWD,
    C.STATE.WALK_BACK,
    C.STATE.CROUCH,
    C.STATE.JUMP,
    C.STATE.HITSTUN,
    C.STATE.KNOCKDOWN,
    C.STATE.KO,
    C.STATE.VICTORY,
    C.STATE.SWALLOWED,
  ]) {
    engine.p1.state = state;
    assert.doesNotThrow(() => actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C));
  }

  aarenFx3d.dispose();
});

test('Bimi vivant : respiration volume-constant, trainee inertielle, clignement, KO/VICTORY et transitions continues', async () => {
  const ual = await loadUalCombat();
  const vrm = createStubVrm(ual);
  const scene = new THREE.Scene();
  const aarenFx3d = new AarenFX3DManager(scene, null);
  const actor = new VRMFighterActor('aaren', vrm, ual, { aarenFx3d });
  scene.add(actor.root);

  const engine = new FightEngine({ p1Char: 'aaren', p2Char: 'ryu' });
  engine.phase = C.PHASE.FIGHT;
  const fx = { scaleX: 1, scaleY: 1 };

  // 1. Frame initiale avec dt === 0 : Bimi place derriere l'epaule sans NaN
  engine.p1.state = C.STATE.IDLE;
  engine.p1.currentMove = null;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 0, C);
  assert.equal(actor.bimiProp.visible, true);
  assert.ok(actor.bimiProp.position.z < -0.1, `dt=0 initial z < -0.1 (z=${actor.bimiProp.position.z})`);
  assert.ok(Number.isFinite(actor.bimiProp.position.x) && Number.isFinite(actor.bimiProp.position.y));

  // 2. Respiration organique conservant le volume + battement de queue
  const parts = actor.bimiProp.userData.bimiParts;
  assert.ok(parts && parts.eyes.length > 0 && parts.tails.length > 0, 'Parties animees de Bimi referencees');
  const scaleYs = [];
  const tailRots = [];
  for (let i = 0; i < 45; i++) {
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    const s = actor.bimiProp.scale;
    const vol = s.x * s.y * s.z;
    assert.ok(Math.abs(vol - Math.pow(0.84, 3)) < 0.08, `Volume respiration conserve (vol=${vol.toFixed(3)})`);
    scaleYs.push(s.y);
    tailRots.push(parts.tails[0].mesh.rotation.z);
  }
  assert.ok(Math.max(...scaleYs) - Math.min(...scaleYs) > 0.01, 'Respiration visible sur scaleY');
  assert.ok(Math.max(...tailRots) - Math.min(...tailRots) > 0.05, 'Queue de Bimi oscille');

  // 3. Clignement periodique deterministe des yeux sur ~4 secondes
  const eyeScaleYs = [];
  for (let i = 0; i < 240; i++) {
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    eyeScaleYs.push(parts.eyes[0].mesh.scale.y);
  }
  assert.ok(
    Math.min(...eyeScaleYs) < parts.eyes[0].baseScaleY * 0.4,
    'Les yeux de Bimi clignent periodiquement'
  );
  assert.ok(
    Math.max(...eyeScaleYs) > parts.eyes[0].baseScaleY * 0.9,
    'Les yeux de Bimi se rouvrent apres clignement'
  );

  // 4. Trainee inertielle quand Aaren avance rapidement
  const zBeforeRun = actor.bimiProp.position.z;
  for (let i = 0; i < 6; i++) {
    engine.p1.x += 12;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  }
  assert.ok(actor.bimiProp.position.z < zBeforeRun - 0.02, 'Bimi traine derriere pendant une course');

  // 5. Mouvement actif des attaques normales (ex: aaren_up_1 monte au-dessus, aaren_down_1 plonge au sol)
  engine.p1.state = C.STATE.ATTACK;
  engine.p1.currentMove = MOVES.aaren_up_1;
  engine.p1.stateFrame = MOVES.aaren_up_1.startup + 1;
  for (let i = 0; i < 8; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  const upY = actor.bimiProp.position.y;
  engine.p1.currentMove = MOVES.aaren_down_1;
  engine.p1.stateFrame = MOVES.aaren_down_1.startup + 1;
  for (let i = 0; i < 15; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.ok(actor.bimiProp.position.y < upY - 0.4, 'Bimi descend vers le sol sur Flaque balayeuse');

  // 6. KO : Bimi se degonfle pres du sol ; VICTORY : Bimi orbite joyeusement
  engine.p1.currentMove = null;
  engine.p1.state = C.STATE.KO;
  for (let i = 0; i < 40; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.ok(actor.bimiProp.position.y < 0.35, `KO : Bimi pres du sol (y=${actor.bimiProp.position.y})`);
  assert.ok(actor.bimiProp.scale.y < 0.55 && actor.bimiProp.scale.x > actor.bimiProp.scale.y, 'KO : Bimi aplati');

  engine.p1.state = C.STATE.VICTORY;
  const vicXs = [];
  for (let i = 0; i < 40; i++) {
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    vicXs.push(actor.bimiProp.position.x);
  }
  assert.ok(Math.max(...vicXs) - Math.min(...vicXs) > 0.08, 'VICTORY : Bimi orbite autour d Aaren');

  // 7. Transition Super Koglog : engloutissement startup -> fusion -> peel-out elastique a la sortie
  engine.p1.state = C.STATE.ATTACK;
  engine.p1.currentMove = MOVES.aaren_super_koglog;
  engine.p1.aarenKoglogTimer = 0;
  for (let sf = 0; sf < 7; sf++) {
    engine.p1.stateFrame = sf;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  }
  assert.ok(actor.bimiProp.scale.x > 1.05, 'Super startup : Bimi gonfle pour engloutir Aaren');
  assert.ok(actor.bimiProp.position.z > -0.1, 'Super startup : Bimi enveloppe le torse');

  engine.p1.aarenKoglogTimer = 260;
  engine.p1.state = C.STATE.IDLE;
  engine.p1.currentMove = null;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, false);

  engine.p1.aarenKoglogTimer = 0;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true, 'Sortie Koglog : Bimi reapparait depuis la poitrine');
  assert.ok(actor.bimiProp.position.z > -0.1, 'Sortie Koglog : Bimi part du torse avant de revenir');
  for (let i = 0; i < 30; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.ok(actor.bimiProp.position.z < -0.12, 'Sortie Koglog : Bimi glisse de retour derriere l epaule');

  // 8. Transitions des 4 speciaux : crachat, bouclier, contre -> morsure -> crachat, trampoline
  // 8a. Crachat visqueux : Bimi avance et gonfle au startup puis recule compresse au tir
  engine.p1.state = C.STATE.ATTACK;
  engine.p1.currentMove = MOVES.aaren_special_spit;
  engine.p1.stateFrame = 4;
  for (let i = 0; i < 6; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.ok(actor.bimiProp.position.z > 0.05 && actor.bimiProp.scale.x > 0.95, 'Spit startup : Bimi avance et gonfle');
  engine.p1.stateFrame = MOVES.aaren_special_spit.startup + 1;
  for (let i = 0; i < 4; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.ok(actor.bimiProp.scale.z < 0.85, 'Spit release : Bimi se compresse en recul');

  // 8b. Bouclier -> fin bouclier : Bimi se fond dans le bouclier puis revient a l epaule
  engine.p1.currentMove = MOVES.aaren_special_shield;
  engine.p1.stateFrame = 5;
  engine.p1.aarenShieldFrames = 20;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, false, 'Shield actif : Bimi forme le dome');
  engine.p1.aarenShieldFrames = 0;
  engine.p1.state = C.STATE.IDLE;
  engine.p1.currentMove = null;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true, 'Fin shield : Bimi revient depuis le bouclier');

  // 8c. Contre -> Morsure -> SWALLOWED -> retour epaule
  engine.p1.state = C.STATE.ATTACK;
  engine.p1.currentMove = MOVES.aaren_special_counter;
  engine.p1.stateFrame = 6;
  for (let i = 0; i < 8; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true, 'Counter : Bimi en orbe sur la main');
  engine.p1.currentMove = MOVES.aaren_counter_bite;
  engine.p1.stateFrame = 4;
  engine.p2.state = C.STATE.SWALLOWED;
  engine.p2.swallowOwnerId = 'p1';
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, false, 'Bite/SWALLOWED : Bimi devient la gueule geante');
  engine.p2.state = C.STATE.KNOCKDOWN;
  engine.p2.swallowOwnerId = null;
  engine.p1.state = C.STATE.IDLE;
  engine.p1.currentMove = null;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true, 'Fin morsure : Bimi revient vers l epaule');

  // 8d. Trampoline -> saut : Bimi plonge au sol puis rebondit vers l epaule
  engine.p1.state = C.STATE.ATTACK;
  engine.p1.currentMove = MOVES.aaren_special_trampoline;
  engine.p1.stateFrame = 1;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true);
  engine.p1.state = C.STATE.JUMP;
  engine.p1.currentMove = null;
  engine.p1.grounded = false;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bimiProp.visible, true);
  assert.ok(actor.bimiProp.position.y < 0.8, 'Trampoline launch : Bimi decolle depuis les pieds vers l epaule');

  // 9. refreshAarenProps recree bien bimiProp ET koglogMaskProp attaches au pivot
  actor.refreshAarenProps(aarenFx3d);
  assert.ok(actor.bimiProp && actor.bimiProp.parent === actor.pivot, 'refreshAarenProps rattache bimiProp');
  assert.ok(actor.koglogMaskProp && actor.koglogMaskProp.parent === actor.pivot, 'refreshAarenProps rattache koglogMaskProp');

  aarenFx3d.dispose();
});
