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
const C = require('../src/constants.js');
const MOVES = require('../src/moves.js');

globalThis.SF = globalThis.SF || {};
globalThis.SF.MOVES = MOVES;

const { AarenFX3DManager, TEMPLATE_NAMES } = await import('../src/aaren_fx3d.mjs');

function loadAarenFxGlb() {
  const buf = fs.readFileSync(path.join(ROOT, 'assets/models/aaren_fx.glb'));
  return new GLTFLoader().parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  );
}

test('aaren_fx.glb contient les 9 templates FX Blender et AarenFX3DManager les charge', async () => {
  const gltf = await loadAarenFxGlb();
  const scene = new THREE.Scene();
  const mgr = new AarenFX3DManager(scene, gltf);

  for (const name of TEMPLATE_NAMES) {
    assert.ok(mgr.templates[name], `Template manquant : ${name}`);
  }
  const companion = mgr.createBimiCompanionProp();
  assert.ok(companion instanceof THREE.Group);
  assert.ok(companion.children.length > 0);
  assert.ok(companion.userData.bimiParts.eyes.length > 0, 'GLB BimiCompanion reference les yeux');
  assert.ok(companion.userData.bimiParts.tails.length > 0, 'GLB BimiCompanion reference la queue');
  const koglogMask = mgr.createKoglogMaskProp();
  assert.ok(koglogMask instanceof THREE.Group);
  assert.ok(koglogMask.children.length > 0);
  mgr.dispose();
  assert.equal(scene.children.includes(mgr.root), false, 'dispose retire root de la scene');
});

test('AarenFX3DManager repli procedural (fxGltf = null), pool zero-GC, events et cycle update/dispose', () => {
  const scene = new THREE.Scene();
  const mgr = new AarenFX3DManager(scene, null);

  for (const name of TEMPLATE_NAMES) {
    assert.ok(mgr.templates[name], `Fallback procedural manquant : ${name}`);
  }

  const events = [
    { type: 'aaren_shield_start', x: 460, y: C.GROUND_Y - 80, attackerId: 'p1' },
    { type: 'aaren_shield_block', x: 480, y: C.GROUND_Y - 80, attackerId: 'p1' },
    { type: 'aaren_shield_shatter', x: 480, y: C.GROUND_Y - 80, attackerId: 'p1' },
    { type: 'aaren_swallow', x: 520, y: C.GROUND_Y - 80, attackerId: 'p1' },
    { type: 'aaren_spit', x: 540, y: C.GROUND_Y - 80, attackerId: 'p1' },
    { type: 'aaren_trampoline', x: 490, y: C.GROUND_Y, attackerId: 'p1' },
    { type: 'aaren_koglog_start', x: 500, y: C.GROUND_Y - 90, attackerId: 'p1' },
    { type: 'aaren_slow', x: 560, y: C.GROUND_Y - 40, attackerId: 'p1' },
    { type: 'aaren_spit_shot', x: 520, y: C.GROUND_Y - 96, ownerId: 'p1' },
    { type: 'hit', x: 550, y: C.GROUND_Y - 90, attacker: 'p1', defender: 'p2', moveId: 'aaren_neutral_1' },
  ];
  mgr.ingestEvents(events, C, { p1: 'aaren', p2: 'ryu' });
  assert.ok(mgr.bursts.length > 0, 'ingestEvents doit activer des bursts du pool');

  const engineStub = {
    hitstopFrames: 0,
    superFlashFrames: 0,
    projectiles: [{ kind: 'aaren_spit', x: 540, y: C.GROUND_Y - 90, facing: 1 }],
    p1: {
      id: 'p1',
      charId: 'aaren',
      x: 480,
      y: C.GROUND_Y,
      facing: 1,
      state: C.STATE.ATTACK,
      currentMove: 'aaren_side_1',
      moveFrame: 8,
      aarenShieldFrames: 20,
      aarenKoglogTimer: 120,
    },
    p2: {
      id: 'p2',
      charId: 'ryu',
      x: 560,
      y: C.GROUND_Y,
      facing: -1,
      state: C.STATE.SWALLOWED,
      swallowBy: 'p1',
    },
  };

  mgr.update(engineStub, {}, 1 / 60, C);
  assert.equal(mgr.rigs.p1.shieldDome.visible, true);
  assert.equal(mgr.rigs.p1.koglogAura.visible, true);
  assert.equal(mgr.rigs.p1.giantMaw.visible, true);
  assert.equal(mgr.rigs.p1.tendrilSpike.visible, true);
  assert.equal(mgr.rigs.p2.group.visible, false);
  assert.equal(mgr._spitPool[0].visible, true, 'Projectile aaren_spit rendu en 3D');
  assert.equal(mgr._spitPool[1].visible, false);

  // Avancer le temps pour vider les bursts proprement sans fuite
  for (let i = 0; i < 60; i++) mgr.update(engineStub, {}, 1 / 60, C);
  assert.equal(mgr.bursts.length, 0, 'Tous les bursts expirent proprement');

  mgr.dispose();
  assert.equal(scene.children.includes(mgr.root), false);
});

test('AarenFX3DManager : isolation des materiaux clones, transitions continues et dispose sans fuite', () => {
  const scene = new THREE.Scene();
  const mgr = new AarenFX3DManager(scene, null);

  // 1. Clonage par instance : la transparence sur p1 ne touche jamais le template ni p2
  const tplShieldMesh = mgr.templates.FX_BimiShieldDome.children[0];
  const p1ShieldMesh = mgr.rigs.p1.shieldDome.children[0];
  const p2ShieldMesh = mgr.rigs.p2.shieldDome.children[0];
  assert.notEqual(p1ShieldMesh.material, tplShieldMesh.material, 'p1 shield material clone du template');
  assert.notEqual(p1ShieldMesh.material, p2ShieldMesh.material, 'p1 et p2 ont des materiaux distincts');

  const tplOrigOpacity = tplShieldMesh.material.opacity;
  mgr._setGroupAlpha(mgr.rigs.p1.shieldDome, 0.25);
  assert.equal(tplShieldMesh.material.opacity, tplOrigOpacity, 'Le template reste intact');
  assert.notEqual(p2ShieldMesh.material.opacity, p1ShieldMesh.material.opacity, 'p2 reste intact');

  // 2. Transitions continues (bouclier, gueule, trampoline, aura koglog) sans coupure brutale
  const engine = {
    hitstopFrames: 0,
    superFlashFrames: 0,
    projectiles: [],
    p1: {
      id: 'p1',
      charId: 'aaren',
      x: 480,
      y: C.GROUND_Y,
      facing: 1,
      state: C.STATE.ATTACK,
      currentMove: MOVES.aaren_special_shield,
      stateFrame: 5,
      aarenShieldFrames: 20,
      aarenKoglogTimer: 120,
    },
    p2: {
      id: 'p2',
      charId: 'ryu',
      x: 540,
      y: C.GROUND_Y,
      facing: -1,
      state: C.STATE.SWALLOWED,
      swallowOwnerId: 'p1',
    },
  };

  for (let i = 0; i < 10; i++) mgr.update(engine, {}, 1 / 60, C);
  assert.ok(mgr.rigs.p1.shieldAlpha > 0.8 && mgr.rigs.p1.koglogAlpha > 0.8 && mgr.rigs.p1.mawAlpha > 0.8);

  // Evenements block + spit + trampoline declenchent les impulsions visuelles
  mgr.ingestEvents(
    [
      { type: 'aaren_shield_block', ownerId: 'p1', x: 500, y: C.GROUND_Y - 80 },
      { type: 'aaren_spit', ownerId: 'p1', x: 520, y: C.GROUND_Y - 80 },
      { type: 'aaren_trampoline', ownerId: 'p1', x: 480, y: C.GROUND_Y },
    ],
    C,
    { p1: 'aaren', p2: 'ryu' }
  );
  assert.ok(mgr.rigs.p1.shieldBlockPulse > 0.5);
  assert.ok(mgr.rigs.p1.mawSpitPulse > 0.5);
  assert.ok(mgr.rigs.p1.trampolineTimer > 0.2);

  // Extinction progressive (1 frame apres fin -> toujours visible en fondu, puis disparait proprement)
  engine.p1.state = C.STATE.IDLE;
  engine.p1.currentMove = null;
  engine.p1.aarenShieldFrames = 0;
  engine.p1.aarenKoglogTimer = 0;
  engine.p2.state = C.STATE.KNOCKDOWN;
  engine.p2.swallowOwnerId = null;

  mgr.update(engine, {}, 1 / 60, C);
  assert.equal(mgr.rigs.p1.shieldDome.visible, true, 'Bouclier se retracte en fondu au lieu de pop');
  assert.equal(mgr.rigs.p1.koglogAura.visible, true, 'Aura Koglog se retracte en fondu');
  assert.equal(mgr.rigs.p1.giantMaw.visible, true, 'Gueule geante se retracte en fondu');
  assert.equal(mgr.rigs.p1.trampoline.visible, true, 'Trampoline rebondit puis s estompe au sol');

  for (let i = 0; i < 60; i++) mgr.update(engine, {}, 1 / 60, C);
  assert.equal(mgr.rigs.p1.shieldDome.visible, false);
  assert.equal(mgr.rigs.p1.koglogAura.visible, false);
  assert.equal(mgr.rigs.p1.giantMaw.visible, false);
  assert.equal(mgr.rigs.p1.trampoline.visible, false);
  assert.equal(mgr.bursts.length, 0);

  // 3. Props attaches suivis par _ownedProps et nettoyes sur dispose()
  const comp = mgr.createBimiCompanionProp();
  const mask = mgr.createKoglogMaskProp();
  assert.equal(mgr._ownedProps.length, 2);
  let matDisposeCount = 0;
  const trackMat = comp.userData._fadeRecords[0].mat;
  const origDispose = trackMat.dispose.bind(trackMat);
  trackMat.dispose = () => {
    matDisposeCount++;
    origDispose();
  };
  void mask;

  mgr.dispose();
  assert.equal(matDisposeCount, 1, 'Materiau de BimiCompanion nettoye une fois par dispose()');
  assert.equal(mgr._ownedProps.length, 0, '_ownedProps vide apres dispose()');
  assert.equal(scene.children.includes(mgr.root), false);
});
