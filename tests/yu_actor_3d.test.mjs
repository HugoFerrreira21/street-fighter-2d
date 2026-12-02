/**
 * Test d'integration headless de l'acteur VRM 3D de Yu.
 *
 * On instancie le vrai VRMFighterActor sur un squelette UAL (ual_combat.glb, sans texture
 * ni materiau -> parfaitement parsable en Node), avec un faux humanoid VRM 1.0 mappe sur
 * les os DEF-*. On pilote ensuite le vrai FightEngine sur les 33 coups de Yu et on verifie
 * a chaque frame que l'arc reste solidaire de la main gauche (aucune exception, aucune
 * derive de prop, changement de masque effectif).
 */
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

// vrm_stage.mjs expose une instance partagee sur window (script navigateur) : on fournit le global.
globalThis.window = globalThis.window || {};

const stage = await import('../src/vrm_stage.mjs');
const { YuFX3DManager } = await import('../src/yu_fx3d.mjs');

const C = require('../src/constants');
const MOVES = require('../src/moves');
const CHARACTERS = require('../src/characters');
const { FightEngine } = require('../src/engine');

const { VRMFighterActor, VRMYuFoxCloneActor, UAL_TO_VRM_BONES, MOVE_MOCAP_MAP } = stage;

function loadUalCombat() {
  const buf = fs.readFileSync(path.join(ROOT, 'assets/animations/ual_combat.glb'));
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new GLTFLoader().parseAsync(arrayBuffer, '');
}

const VRM_TO_UAL = Object.create(null);
for (const [ualName, vrmName] of Object.entries(UAL_TO_VRM_BONES)) {
  if (!VRM_TO_UAL[vrmName]) VRM_TO_UAL[vrmName] = ualName;
}

/** Faux VRM 1.0 adosse au squelette UAL : assez fidele pour le mixer, les os et le lookAt. */
function createStubVrm(ualGltf) {
  const scene = ualGltf.scene;
  // GLTFLoader assainit les noms de noeuds comme PropertyBinding ('DEF-hand.L' -> 'DEF-handL')
  const boneOf = (vrmName) => {
    const ualName = VRM_TO_UAL[vrmName];
    if (!ualName) return null;
    return scene.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(ualName)) || null;
  };
  return {
    scene,
    lookAt: null,
    expressionManager: null,
    humanoid: {
      getNormalizedBoneNode: boneOf,
      getRawBoneNode: boneOf,
    },
    update() {},
  };
}

function makeActor(yuFx3d) {
  return loadUalCombat().then((ual) => {
    const vrm = createStubVrm(ual);
    const actor = new VRMFighterActor('yu', vrm, ual, { yuFx3d });
    new THREE.Scene().add(actor.root);
    return actor;
  });
}

function startFight() {
  const engine = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
  engine.phase = C.PHASE.FIGHT;
  engine.phaseFrame = 0;
  engine.roundTimerFrames = 60 * 99;
  return engine;
}

const fx = { scaleX: 1, scaleY: 1 };

test("Acteur VRM de Yu : les 33 clips de son set exclusif sont enregistres dans le mixer", async () => {
  const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
  const yuClips = Object.keys(actor.actions).filter((name) => name.startsWith('Yu_'));
  const moves = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));
  const expected = new Set(moves.map((id) => MOVE_MOCAP_MAP[id].clip));

  assert.deepEqual(
    yuClips.sort(),
    [...expected].sort(),
    'un clip par coup de Yu, et rien de plus'
  );
  assert.equal(new Set(expected).size, 33, '33 clips distincts pour 33 coups');
  // Aucun clip de combat generique partage avec les autres personnages
  for (const clip of yuClips) {
    assert.ok(!/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot)$/.test(clip), `${clip} est un clip partage`);
  }
  assert.ok(actor.bowProp, 'arc attache a l\'acteur');
  assert.equal(actor.bowProp.userData.yuMask, 'bear');
});

test('L\'arc reste solidaire de la main gauche pendant les 33 coups de Yu', async () => {
  const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
  const engine = startFight();
  const sceneRoot = actor.root;
  const hand = actor.vrm.humanoid.getRawBoneNode('leftHand');
  const handWorld = new THREE.Vector3();
  const bowWorld = new THREE.Vector3();
  let worstGap = 0;

  for (const [moveId, move] of Object.entries(MOVES)) {
    if (!moveId.startsWith('yu_')) continue;
    assert.ok(MOVE_MOCAP_MAP[moveId], `${moveId} doit avoir une config mocap`);

    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    engine.p1.currentMove = move;
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.stateFrame = 0;
    engine.p1.moveHasHit = false;
    engine.p1.projectileSpawned = false;

    const total = move.startup + move.active + move.recovery;
    for (let frame = 0; frame < total; frame++) {
      engine.p1.stateFrame = frame;
      actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);

      sceneRoot.updateMatrixWorld(true);
      hand.getWorldPosition(handWorld);
      actor.bowProp.getWorldPosition(bowWorld);
      const gap = handWorld.distanceTo(bowWorld);
      if (gap > worstGap) worstGap = gap;
      assert.ok(
        Number.isFinite(bowWorld.x) && Number.isFinite(bowWorld.y),
        `${moveId} frame ${frame} : position d'arc invalide`
      );
    }
  }

  // La poignee est posee sur la main : l'ecart reste de l'ordre de la paume (< 25 cm)
  assert.ok(worstGap < 0.25, `ecart main/arc trop grand (${worstGap.toFixed(3)} m)`);
});

test('Changement de masque en combat : la geometrie de l\'arc suit yuMask', async () => {
  const bowBuf = fs.readFileSync(path.join(ROOT, 'assets/models/yu_bow.glb'));
  const bowGltf = await new GLTFLoader().parseAsync(
    bowBuf.buffer.slice(bowBuf.byteOffset, bowBuf.byteOffset + bowBuf.byteLength),
    ''
  );
  const yuFx = new YuFX3DManager(new THREE.Scene(), bowGltf, null);
  const actor = await makeActor(yuFx);
  const engine = startFight();
  const meshes = () => actor.bowProp.children[0].children[0].children[0].children.length;

  const bearCount = meshes();
  engine.p1.yuMask = 2; // Aigle
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  const eagleCount = meshes();
  assert.equal(actor.bowProp.userData.yuMask, 'eagle');
  assert.notEqual(bearCount, eagleCount, 'le masque Aigle change bien le mesh de l\'arc');

  engine.p1.yuMask = 3; // Renard
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bowProp.userData.yuMask, 'fox');
});

test('Etats non offensifs de Yu : idle, marche, saut, hitstun, KO, victoire', async () => {
  const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
  const engine = startFight();
  const states = [
    C.STATE.IDLE,
    C.STATE.WALK_FWD,
    C.STATE.WALK_BACK,
    C.STATE.CROUCH,
    C.STATE.JUMP,
    C.STATE.ROLL,
    C.STATE.HITSTUN,
    C.STATE.KNOCKDOWN,
    C.STATE.KO,
    C.STATE.VICTORY,
  ];

  for (const state of states) {
    engine.p1.state = state;
    engine.p1.stateFrame = 0;
    engine.p1.stunFrames = state === C.STATE.HITSTUN ? 12 : 0;
    engine.p1.grounded = state !== C.STATE.JUMP;
    for (let i = 0; i < 4; i++) {
      engine.p1.stateFrame = i * 2;
      assert.doesNotThrow(
        () => actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C),
        `etat ${state} frame ${i}`
      );
    }
  }
});

test('Miroir : Yu P1 et Yu P2 partagent le meme modele mais des arcs independants', async () => {
  const yuFx = new YuFX3DManager(new THREE.Scene());
  const [a1, a2] = await Promise.all([makeActor(yuFx), makeActor(yuFx)]);
  const engine = new FightEngine({ p1Char: 'yu', p2Char: 'yu' });
  engine.phase = C.PHASE.FIGHT;

  a1.setMirrorTint(false);
  a2.setMirrorTint(true);
  assert.notEqual(a1.bowProp, a2.bowProp, 'chaque acteur possede son propre arc');

  // Juste apres creation : arc de l'Ours (avant toute mise a jour)
  assert.equal(a1.bowProp.userData.yuMask, 'bear');

  a1.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  a2.update(engine.p2, engine.p1, engine, fx, 0, 1 / 60, C);
  // Aucun masque porte (yuMask = -1) : les deux arcs passent en style neutre « normal »
  assert.equal(a1.bowProp.userData.yuMask, 'normal', 'P1 sans masque = arc neutre');
  assert.equal(a2.bowProp.userData.yuMask, 'normal', 'P2 sans masque = arc neutre');

  // Puis chacun suit SES masques, sans contaminer le miroir
  engine.p1.yuMask = 0; // Ours
  engine.p2.yuMask = 3; // Renard
  a1.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  a2.update(engine.p2, engine.p1, engine, fx, 0, 1 / 60, C);
  assert.equal(a1.bowProp.userData.yuMask, 'bear');
  assert.equal(a2.bowProp.userData.yuMask, 'fox');
});

test('Sans masque : arc et fleche encochee en style neutre, puis retour au masque animal', async () => {
  const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
  const engine = startFight();
  assert.equal(engine.p1.yuMask, -1, 'Yu ne porte aucun masque au depart');

  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bowProp.userData.yuMask, 'normal', 'arc de bois neutre sans masque');

  engine.p1.yuMask = 1; // Loup
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bowProp.userData.yuMask, 'wolf', 'le masque porte reprend la main');

  engine.p1.yuMask = -1;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.bowProp.userData.yuMask, 'normal', 'masque brise : retour au style neutre');

  // La fleche encochee suit le meme style : elle existe et est teintee en neutre
  assert.ok(actor.nockedArrowProp, 'fleche encochee attachee a Yu');
  assert.equal(actor.nockedArrowProp.parent, actor.pivot, 'portee par le pivot de Yu');
});

test('Fleche encochee visible sur l\'arc pendant l\'armement (startup) des coups a arc', async () => {
  const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
  const engine = startFight();
  const move = MOVES.yu_neutral_1;
  const cfg = MOVE_MOCAP_MAP[move.id];
  assert.ok(cfg && cfg.bowDraw, 'yu_neutral_1 est bien un coup qui arme l\'arc');

  engine.p1.currentMove = move;
  engine.p1.state = C.STATE.ATTACK;
  engine.p1.stateFrame = 0;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.nockedArrowProp.visible, true, 'fleche encochee visible pendant le startup');

  // Posee entre les deux mains, alignee sur le vecteur rightHand -> leftHand
  actor.root.updateMatrixWorld(true);
  const right = actor.vrm.humanoid.getRawBoneNode('rightHand');
  const left = actor.vrm.humanoid.getRawBoneNode('leftHand');
  const rightWorld = right.getWorldPosition(new THREE.Vector3());
  const leftWorld = left.getWorldPosition(new THREE.Vector3());
  const midWorld = rightWorld.clone().lerp(leftWorld, 0.5);
  const nockWorld = actor.nockedArrowProp.getWorldPosition(new THREE.Vector3());
  assert.ok(
    nockWorld.distanceTo(midWorld) < 0.02,
    `fleche encochee au milieu de la corde (${nockWorld.distanceTo(midWorld).toFixed(3)} m)`
  );

  const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(
    actor.nockedArrowProp.getWorldQuaternion(new THREE.Quaternion())
  );
  const handVec = leftWorld.clone().sub(rightWorld);
  assert.ok(handVec.length() > 0.01, 'les deux mains sont bien ecartees');
  handVec.normalize();
  assert.ok(axis.dot(handVec) > 0.99, `alignee sur main droite -> main gauche (${axis.dot(handVec).toFixed(3)})`);

  // Des le debut des frames actives (stateFrame >= startup), la fleche est partie
  engine.p1.stateFrame = move.startup;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.nockedArrowProp.visible, false, 'fleche cachee des le relachement');

  // Hors coup a arc, jamais de fleche encochee
  engine.p1.currentMove = MOVES.yu_neutral_4 || move;
  engine.p1.stateFrame = 0;
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  const otherCfg = MOVE_MOCAP_MAP[engine.p1.currentMove.id];
  assert.equal(
    actor.nockedArrowProp.visible,
    Boolean(otherCfg && otherCfg.bowDraw),
    'seuls les coups a armement montrent une fleche encochee'
  );
});

test('Masque solidaire de la tete : aligne sur le repere de l\'os head, il suit sa position ET son orientation', async () => {
  const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
  const engine = startFight();
  engine.p1.yuMask = 0; // Ours equipe
  actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
  assert.equal(actor.yuMaskProp.visible, true, 'masque pose sur le visage');

  const headBone = actor.vrm.humanoid.getRawBoneNode('head');
  actor.root.updateMatrixWorld(true);
  const restPos = actor.yuMaskProp.getWorldPosition(new THREE.Vector3());
  const restQuat = actor.yuMaskProp.getWorldQuaternion(new THREE.Quaternion());

  // Alignement DIRECT dans le repere de l'os head : l'axe +Z du masque (sa face)
  // pointe comme le +Z de la tete, sans annulation du yaw du pivot
  const headQuat = headBone.getWorldQuaternion(new THREE.Quaternion());
  const maskFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(restQuat);
  const headFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(headQuat);
  assert.ok(
    maskFwd.dot(headFwd) > 0.98,
    `la face du masque suit le +Z de l'os head (${maskFwd.dot(headFwd).toFixed(4)})`
  );

  // Pose sur le centre du visage (pas le cou) : avance le long du +Z local de
  // la tete (~0,15 m) et monte le long du +Y local (~0,066 m)
  const headPos = headBone.getWorldPosition(new THREE.Vector3());
  const toMask = restPos.clone().sub(headPos);
  const upLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(headQuat);
  assert.ok(
    toMask.dot(maskFwd) > 0.05,
    `le masque est devant la tete (${toMask.dot(maskFwd).toFixed(3)} m vers l'avant)`
  );
  assert.ok(
    toMask.dot(upLocal) > 0.03,
    `le masque est au niveau du nez/yeux, pas du cou (${toMask.dot(upLocal).toFixed(3)} m vers le haut)`
  );

  // Yu penche la tete et tire vers le ciel : le masque doit suivre le visage
  headBone.rotateX(0.5);
  headBone.rotateY(0.35);
  actor._updateYuMaskProp(engine.p1, C);
  actor.root.updateMatrixWorld(true);
  const tiltedPos = actor.yuMaskProp.getWorldPosition(new THREE.Vector3());
  const tiltedQuat = actor.yuMaskProp.getWorldQuaternion(new THREE.Quaternion());

  assert.ok(restPos.distanceTo(tiltedPos) > 0.015, 'le masque suit la position de la tete');
  assert.ok(
    Math.abs(restQuat.dot(tiltedQuat)) < 0.999,
    `le masque suit l'orientation de la tete (${Math.abs(restQuat.dot(tiltedQuat)).toFixed(4)})`
  );
  // Et il reste aligne sur le nouveau repere de la tete apres rotation
  const tiltedHeadFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(
    headBone.getWorldQuaternion(new THREE.Quaternion())
  );
  const tiltedMaskFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(tiltedQuat);
  assert.ok(
    tiltedMaskFwd.dot(tiltedHeadFwd) > 0.98,
    `aligne sur l'os head apres rotation (${tiltedMaskFwd.dot(tiltedHeadFwd).toFixed(4)})`
  );

  // Aucun masque porte : prop cache, aucun calcul d'orientation
  engine.p1.yuMask = -1;
  actor._updateYuMaskProp(engine.p1, C);
  assert.equal(actor.yuMaskProp.visible, false, 'masque cache quand Yu ne porte rien');
});

test('Le roster de Yu reste coherent avec le moteur', () => {
  assert.equal(CHARACTERS.yu.id, 'yu');
  assert.equal(CHARACTERS.yu.maxHealth, 880);
  assert.equal(C.YU_MASKS.length, 4);
});

/** Fabrique un clone VRM de Yu sur un squelette UAL frais (un par clone : rigs independants). */
async function makeFoxClone(kind, yuFx) {
  const actor = new VRMYuFoxCloneActor(kind, createStubVrm(await loadUalCombat()), yuFx);
  new THREE.Scene().add(actor.root);
  return actor;
}

test("Clones VRM du masque Renard : hologramme orange transparent, arc en main, pose d'archeresse", async () => {
  const yuFx = new YuFX3DManager(new THREE.Scene());
  const clone = await makeFoxClone('clone', yuFx);
  const decoy = await makeFoxClone('decoy', yuFx);
  const ghost = await makeFoxClone('ghost', yuFx);

  // Materiau hologramme orange transparent EXACT sur TOUS les meshes des 3 clones
  for (const actor of [clone, decoy, ghost]) {
    assert.equal(actor.holoMat.color.getHex(), 0xf97316, 'orange #f97316');
    assert.equal(actor.holoMat.emissive.getHex(), 0xea580c, 'emissive #ea580c');
    assert.equal(actor.holoMat.emissiveIntensity, 0.65, 'emissiveIntensity 0.65');
    assert.equal(actor.holoMat.transparent, true, 'transparent');
    assert.equal(actor.holoMat.opacity, 0.52, 'opacity 0.52');
    assert.equal(actor.holoMat.depthWrite, false, 'depthWrite false');
    actor.vrm.scene.traverse((obj) => {
      if (obj.isMesh) {
        assert.equal(obj.material, actor.holoMat, 'hologramme applique a tous les meshes');
      }
    });
    assert.ok(actor.bowProp, 'arc orange transparent tenu');
    assert.ok(actor.maskProp, 'masque Renard porte');
  }
  assert.notEqual(clone.holoMat, decoy.holoMat, 'un materiau PAR clone (opacites independantes)');

  // Placement pixels moteur -> metres, orientation selon le facing
  clone.showAt(340, C.GROUND_Y, 1, 0.52, 1, 1 / 60, C);
  assert.equal(clone.root.visible, true, 'clone visible');
  assert.ok(
    Math.abs(clone.root.position.x - (340 - C.STAGE_WIDTH / 2) / 114) < 1e-6,
    'x moteur -> metres'
  );
  assert.ok(Math.abs(clone.root.position.y - 0) < 1e-6, 'GROUND_Y -> sol');
  assert.ok(clone.pivot.rotation.y > 0, 'facing droite = +BASE_YAW');
  clone.showAt(340, C.GROUND_Y, -1, 0.52, 1, 1 / 60, C);
  assert.ok(clone.pivot.rotation.y < 0, 'facing gauche = -BASE_YAW');

  // Pose d'archeresse MENACANTE (draw = 1) : bras d'arc tendu vers l'avant,
  // main de corde ramenee pres de la joue, arc solidaire de la main gauche.
  clone.showAt(340, C.GROUND_Y, 1, 0.52, 1, 1 / 60, C);
  clone.root.updateMatrixWorld(true);
  const wp = (actor, bone) =>
    actor.vrm.humanoid.getRawBoneNode(bone).getWorldPosition(new THREE.Vector3());
  const L = wp(clone, 'leftHand').sub(clone.root.position);
  const R = wp(clone, 'rightHand').sub(clone.root.position);
  const H = wp(clone, 'head').sub(clone.root.position);
  assert.ok(L.x > 0.3, `bras d'arc tendu vers l'avant (${L.x.toFixed(2)} m)`);
  assert.ok(R.distanceTo(H) < 0.35, `main de corde pres de la joue (${R.distanceTo(H).toFixed(2)} m)`);
  assert.ok(R.x < L.x - 0.4, 'main de corde tiree vers l\'arriere (arc plein armement)');
  const bowWorld = clone.bowProp.getWorldPosition(new THREE.Vector3());
  assert.ok(bowWorld.distanceTo(wp(clone, 'leftHand')) < 0.05, `arc solidaire de la main gauche (${bowWorld.distanceTo(wp(clone, 'leftHand')).toFixed(3)} m)`);
  const maskWorld = clone.maskProp.getWorldPosition(new THREE.Vector3());
  assert.ok(maskWorld.distanceTo(wp(clone, 'head')) < 0.25, 'masque Renard colle au visage');

  // Pose EN GARDE (draw ~ 0.15) : les deux mains vers l'avant, pres de l'arc
  decoy.showAt(470, C.GROUND_Y, 1, 0.52, 0.15, 1 / 60, C);
  decoy.root.updateMatrixWorld(true);
  const Lg = wp(decoy, 'leftHand').sub(decoy.root.position);
  const Rg = wp(decoy, 'rightHand').sub(decoy.root.position);
  assert.ok(
    Rg.distanceTo(Lg) < 0.6,
    `garde : main de corde pres de l'arc (${Rg.distanceTo(Lg).toFixed(2)} m)`
  );
  assert.ok(Lg.x > 0.3, "garde : bras d'arc tendu vers l'avant");

  // Le double s'anime sur shotIn (testeur au niveau stage ci-dessous)

  // Cachage immediat
  clone.hide();
  assert.equal(clone.root.visible, false, 'clone cache immediatement');
});

test('Sync stage des clones Renard : placement moteur, double IMMOBILE, tir par salve, cachage', async () => {
  // WebGL est absent en Node : la scene echoue proprement, on branche les champs a la main
  const stageInst = new stage.SonyaVRMStage(960, 540);
  const yuFx = new YuFX3DManager(new THREE.Scene());
  const trio = {
    clone: await makeFoxClone('clone', yuFx),
    decoy: await makeFoxClone('decoy', yuFx),
    ghost: await makeFoxClone('ghost', yuFx),
  };
  stageInst.yuFoxActors = { p1: trio, p2: null };

  const engine = startFight();
  engine.p1.yuClone = { x: 340, y: C.GROUND_Y, framesLeft: 42, shotIn: 12 };
  engine.p1.yuDecoy = { x: 470, y: C.GROUND_Y, framesLeft: 180, facing: 1 };
  engine.p1.yuGhost = { x: 500, y: 320, facing: 1, framesLeft: 300, shotIn: 20 };

  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  const toX = (px) => (px - C.STAGE_WIDTH / 2) / 114;
  const toY = (py) => (C.GROUND_Y - py) / 114;

  for (const actor of [trio.clone, trio.decoy, trio.ghost]) {
    assert.equal(actor.root.visible, true, 'les 3 clones sont affiches');
  }
  assert.ok(Math.abs(trio.clone.root.position.x - toX(340)) < 1e-6, 'clone a (clone.x, clone.y)');
  assert.ok(Math.abs(trio.decoy.root.position.x - toX(470)) < 1e-6, 'leurre a (decoy.x, decoy.y)');
  assert.ok(
    Math.abs(trio.ghost.root.position.x - toX(500)) < 1e-6 &&
      Math.abs(trio.ghost.root.position.y - toY(320)) < 1e-6,
    'double a son point de spawn (ghost.x, ghost.y)'
  );
  // facing de chaque entite respecte
  assert.ok(trio.decoy.pivot.rotation.y > 0, 'leurre oriente selon decoy.facing');

  // Yu se deplace : le double reste strictement IMMOBILE (jamais f.x / f.y)
  engine.p1.x = 800;
  engine.p1.y = 300;
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  assert.ok(
    Math.abs(trio.ghost.root.position.x - toX(500)) < 1e-6 &&
      Math.abs(trio.ghost.root.position.y - toY(320)) < 1e-6,
    'le double ne suit JAMAIS les deplacements de Yu'
  );

  // Tir par salve : shotIn pilote l'armement de la pose de tir a l'arc
  const rightHand = trio.ghost.vrm.humanoid.getRawBoneNode('rightHand');
  trio.ghost.root.updateMatrixWorld(true);
  const relaxed = rightHand.getWorldPosition(new THREE.Vector3()).clone();
  engine.p1.yuGhost.shotIn = 1; // juste avant la salve : plein armement
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  trio.ghost.root.updateMatrixWorld(true);
  const drawn = rightHand.getWorldPosition(new THREE.Vector3());
  assert.ok(drawn.x < relaxed.x, 'la main de corde recule a l\'armement (shotIn baisse = draw monte)');
  assert.ok(drawn.distanceTo(relaxed) > 0.05, 'la pose de tir se declenche a chaque salve');

  // Fondu du clone de feinte sur framesLeft
  engine.p1.yuGhost.shotIn = 20;
  engine.p1.yuClone.framesLeft = 8; // ~19 % de la duree restante
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  assert.ok(trio.clone.holoMat.opacity < 0.5, `fondu sur framesLeft (${trio.clone.holoMat.opacity.toFixed(2)})`);
  assert.ok(trio.clone.holoMat.opacity > 0.02, 'toujours lisible en fin de fondu');

  // Expiration : cachage IMMEDIAT, aucun clone fige a l'ecran
  engine.p1.yuClone = null;
  engine.p1.yuDecoy = null;
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  assert.equal(trio.clone.root.visible, false, 'clone cache des que yuClone disparait');
  assert.equal(trio.decoy.root.visible, false, 'leurre cache des que yuDecoy disparait');
  assert.equal(trio.ghost.root.visible, true, 'le double dure encore (framesLeft > 0)');

  engine.p1.yuGhost = null; // fin des 5 s
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  assert.equal(trio.ghost.root.visible, false, 'double cache apres les 5 s');

  // Slot non-yu (changement de personnage) : rien ne s'affiche
  engine.p1.charId = 'ryu';
  engine.p1.yuClone = { x: 340, y: C.GROUND_Y, framesLeft: 42, shotIn: 12 };
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  assert.equal(trio.clone.root.visible, false, 'slot non-yu : clones immediatement caches');

  // Miroir : chaque slot a son propre trio, p2 reste independant
  const p2Trio = {
    clone: await makeFoxClone('clone', yuFx),
    decoy: await makeFoxClone('decoy', yuFx),
    ghost: await makeFoxClone('ghost', yuFx),
  };
  stageInst.yuFoxActors.p2 = p2Trio;
  engine.p1.charId = 'yu';
  stageInst._syncYuFoxClones(engine, 1 / 60, C);
  assert.equal(trio.clone.root.visible, true, 'p1 retrouve ses clones');
  assert.equal(p2Trio.clone.root.visible, false, 'p2 sans entite : ses clones restent caches');
  assert.equal(p2Trio.decoy.root.visible, false);
  assert.equal(p2Trio.ghost.root.visible, false);
});
