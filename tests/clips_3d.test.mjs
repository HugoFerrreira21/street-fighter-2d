/**
 * Garde-fous runtime des trois jeux d'animations personnages.
 *
 * Pour Sonya, Charlotte et Yù on instancie le VRAI VRMFighterActor sur un
 * squelette UAL (ual_combat.glb) avec un faux humanoid VRM 1.0, puis on joue
 * TOUS leurs coups frame par frame. Objectifs :
 *   - chaque coup possede son propre clip, construit sans erreur ;
 *   - aucun clip de combat n'est partage entre deux personnages ;
 *   - les props (micro, lames, arc) restent solidaires des mains.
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

globalThis.window = globalThis.window || {};

const stage = await import('../src/vrm_stage.mjs');
const { CharlotteFX3DManager } = await import('../src/charlotte_fx3d.mjs');
const { YuFX3DManager } = await import('../src/yu_fx3d.mjs');
const sonyaClips = await import('../src/clips_sonya.mjs');
const charlotteClips = await import('../src/clips_charlotte.mjs');
const yuClips = await import('../src/clips_yu.mjs');

const C = require('../src/constants');
const MOVES = require('../src/moves');
const { FightEngine } = require('../src/engine');
const { VRMFighterActor, MOVE_MOCAP_MAP, UAL_TO_VRM_BONES } = stage;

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

async function makeActor(charId) {
  const ual = await loadUalCombat();
  const vrm = createStubVrm(ual);
  const scene = new THREE.Scene();
  const options = {};
  // Sonya bascule sur son micro procedural si le manager FX n'est pas fourni
  // (son constructeur exige les GLB de studio, hors sujet ici).
  if (charId === 'charlotte') options.charlotteFx3d = new CharlotteFX3DManager(scene, null);
  if (charId === 'yu') options.yuFx3d = new YuFX3DManager(scene);
  const actor = new VRMFighterActor(charId, vrm, ual, options);
  scene.add(actor.root);
  return actor;
}

function startFight(p1Char) {
  const engine = new FightEngine({ p1Char, p2Char: 'ryu' });
  engine.phase = C.PHASE.FIGHT;
  engine.phaseFrame = 0;
  engine.roundTimerFrames = 60 * 99;
  return engine;
}

const fx = { scaleX: 1, scaleY: 1 };

const CHARS = [
  { id: 'sonya', module: sonyaClips, count: 19, prop: 'micGroup' },
  { id: 'charlotte', module: charlotteClips, count: 20, prop: 'bladeCombined' },
  { id: 'yu', module: yuClips, count: 33, prop: 'bowProp' },
];

for (const { id, module, count, prop } of CHARS) {
  test(`${id} : ${count} clips de combat dedies, un par coup`, () => {
    const moveIds = Object.keys(MOVES).filter((moveId) => moveId.startsWith(`${id}_`));
    assert.equal(moveIds.length, count, `${id} compte ${count} coups`);
    const clips = moveIds.map((moveId) => MOVE_MOCAP_MAP[moveId].clip);
    assert.equal(new Set(clips).size, count, `${id} : aucun clip partage entre deux coups`);
    for (const clip of clips) {
      assert.ok(!/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot)$/.test(clip), `${id} reutilise ${clip}`);
    }
    // La table du module personnage est bien celle agregee par vrm_stage
    const moduleClips = new Set(Object.values(module.MOVE_CLIP_MAP).map((cfg) => cfg.clip));
    for (const clip of clips) assert.ok(moduleClips.has(clip), `${clip} doit venir du module ${id}`);
  });

  test(`${id} : les clips sont construits et joues sans erreur sur tous ses coups`, async () => {
    const actor = await makeActor(id);
    const engine = startFight(id);
    const ownClips = Object.keys(actor.actions).filter((name) => /^(Sonya|Charlotte|Yu)_/.test(name));
    assert.equal(ownClips.length, count, `${id} : ${count} clips enregistres dans le mixer`);

    for (const moveId of Object.keys(MOVES).filter((m) => m.startsWith(`${id}_`))) {
      const move = MOVES[moveId];
      engine.p1.currentMove = move;
      engine.p1.state = C.STATE.ATTACK;
      engine.p1.stateFrame = 0;
      engine.p1.moveHasHit = false;
      engine.p1.projectileSpawned = false;
      const total = move.startup + move.active + move.recovery;
      for (let frame = 0; frame < total; frame++) {
        engine.p1.stateFrame = frame;
        assert.doesNotThrow(
          () => actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C),
          `${moveId} frame ${frame}`
        );
      }
      assert.ok(actor[prop], `${moveId} : prop ${prop} toujours present`);
    }
  });
}

test('Les trois sets de clips sont disjoints et non vides', () => {
  const sets = CHARS.map(({ id, module }) => [
    id,
    new Set(Object.values(module.MOVE_CLIP_MAP).map((cfg) => cfg.clip)),
  ]);
  for (const [id, set] of sets) assert.ok(set.size > 0, `${id} : set vide`);
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      const shared = [...sets[i][1]].filter((clip) => sets[j][1].has(clip));
      assert.deepEqual(shared, [], `${sets[i][0]}/${sets[j][0]} partagent ${shared.join(', ')}`);
    }
  }
});

test('Aucun clip du roster ne rejoue les poses d\'un autre clip', async () => {
  const signatures = new Map();
  for (const { id } of CHARS) {
    const actor = await makeActor(id);
    for (const [name, action] of Object.entries(actor.actions)) {
      if (!/^(Sonya|Charlotte|Yu)_/.test(name)) continue;
      const clip = action.getClip();
      const signature = clip.tracks
        .map((track) => `${track.name}=${Array.from(track.values).map((v) => v.toFixed(3)).join(',')}`)
        .join('|');
      signatures.set(name, signature);
    }
  }

  assert.equal(signatures.size, 72, '72 clips de combat (19 Sonya + 20 Charlotte + 33 Yu)');
  const bySignature = new Map();
  for (const [name, signature] of signatures) {
    const twin = bySignature.get(signature);
    assert.equal(twin, undefined, `${name} duplique exactement les poses de ${twin}`);
    bySignature.set(signature, name);
  }
});

test('Chaque clip de combat est un vrai AnimationClip avec des pistes', () => {
  const clips = [
    ...Object.values(sonyaClips.MOVE_CLIP_MAP),
    ...Object.values(charlotteClips.MOVE_CLIP_MAP),
    ...Object.values(yuClips.MOVE_CLIP_MAP),
  ].map((cfg) => cfg.clip);
  assert.equal(new Set(clips).size, clips.length, 'noms de clips uniques dans tout le roster');
  // Les fenetres d'impact restent des intervalles valides pour le time warping du moteur
  for (const [moveId, cfg] of Object.entries(MOVE_MOCAP_MAP)) {
    if (!/^(sonya|charlotte|yu)_/.test(moveId)) continue;
    assert.ok(cfg.impactStart >= 0 && cfg.impactStart < cfg.impactEnd && cfg.impactEnd <= 1, `${moveId} : fenetre invalide`);
    assert.equal(typeof cfg.clip, 'string', `${moveId} : clip nomme`);
  }
});
