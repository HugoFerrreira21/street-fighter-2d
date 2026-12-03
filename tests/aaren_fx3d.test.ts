import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

await MeshoptDecoder.ready;

const ROOT = path.resolve(import.meta.dirname, '..');

// ---------------------------------------------------------------------------
// Modules UMD legacy : evaluation avec `module`/`require` indefinis -> branche
// globalThis.SF. aaren_fx3d.mjs lit globalThis.SF.MOVES a l'execution.
// ---------------------------------------------------------------------------
function loadUmd(rel: string): void {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  new Function(code)();
}

loadUmd('src/moves_aaren.js');
loadUmd('src/constants.js');
loadUmd('src/moves.js');
loadUmd('src/characters.js');
loadUmd('src/engine.js');

const SF = (globalThis as any).SF;
const C = SF.CONSTANTS;
const MOVES = SF.MOVES;

const { AarenFX3DManager, TEMPLATE_NAMES } = await import('../src/aaren_fx3d.mjs');

function loadAarenFxGlb(): Promise<any> {
  const buf = fs.readFileSync(path.join(ROOT, 'public/assets/models/aaren_fx.glb'));
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  ) as Promise<any>;
}

describe('AarenFX3DManager', () => {
  it('aaren_fx.glb contient les 9 templates FX Blender et AarenFX3DManager les charge', async () => {
    const gltf = await loadAarenFxGlb();
    const scene = new THREE.Scene();
    const mgr = new AarenFX3DManager(scene, gltf);

    for (const name of TEMPLATE_NAMES) {
      expect(mgr.templates[name], `Template manquant : ${name}`).toBeTruthy();
    }
    const companion = mgr.createBimiCompanionProp();
    expect(companion instanceof THREE.Group).toBe(true);
    expect(companion.children.length > 0).toBe(true);
    expect(companion.userData.bimiParts.eyes.length > 0, 'GLB BimiCompanion reference les yeux').toBe(true);
    expect(companion.userData.bimiParts.tails.length > 0, 'GLB BimiCompanion reference la queue').toBe(true);
    const koglogMask = mgr.createKoglogMaskProp();
    expect(koglogMask instanceof THREE.Group).toBe(true);
    expect(koglogMask.children.length > 0).toBe(true);
    mgr.dispose();
    expect(scene.children.includes(mgr.root), 'dispose retire root de la scene').toBe(false);
  });

  it('repli procedural (fxGltf = null), pool zero-GC, events et cycle update/dispose', () => {
    const scene = new THREE.Scene();
    const mgr = new AarenFX3DManager(scene, null);

    for (const name of TEMPLATE_NAMES) {
      expect(mgr.templates[name], `Fallback procedural manquant : ${name}`).toBeTruthy();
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
    expect(mgr.bursts.length > 0, 'ingestEvents doit activer des bursts du pool').toBe(true);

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
    expect(mgr.rigs.p1.shieldDome.visible).toBe(true);
    expect(mgr.rigs.p1.koglogAura.visible).toBe(true);
    expect(mgr.rigs.p1.giantMaw.visible).toBe(true);
    expect(mgr.rigs.p1.tendrilSpike.visible).toBe(true);
    expect(mgr.rigs.p2.group.visible).toBe(false);
    expect(mgr._spitPool[0].visible, 'Projectile aaren_spit rendu en 3D').toBe(true);
    expect(mgr._spitPool[1].visible).toBe(false);

    // Avancer le temps pour vider les bursts proprement sans fuite
    for (let i = 0; i < 60; i++) mgr.update(engineStub, {}, 1 / 60, C);
    expect(mgr.bursts.length, 'Tous les bursts expirent proprement').toBe(0);

    mgr.dispose();
    expect(scene.children.includes(mgr.root)).toBe(false);
  });

  it('isolation des materiaux clones, transitions continues et dispose sans fuite', () => {
    const scene = new THREE.Scene();
    const mgr = new AarenFX3DManager(scene, null);

    // 1. Clonage par instance : la transparence sur p1 ne touche jamais le template ni p2
    const tplShieldMesh = mgr.templates.FX_BimiShieldDome.children[0];
    const p1ShieldMesh = mgr.rigs.p1.shieldDome.children[0];
    const p2ShieldMesh = mgr.rigs.p2.shieldDome.children[0];
    expect(p1ShieldMesh.material, 'p1 shield material clone du template').not.toBe(tplShieldMesh.material);
    expect(p1ShieldMesh.material, 'p1 et p2 ont des materiaux distincts').not.toBe(p2ShieldMesh.material);

    const tplOrigOpacity = tplShieldMesh.material.opacity;
    mgr._setGroupAlpha(mgr.rigs.p1.shieldDome, 0.25);
    expect(tplShieldMesh.material.opacity, 'Le template reste intact').toBe(tplOrigOpacity);
    expect(p2ShieldMesh.material.opacity, 'p2 reste intact').not.toBe(p1ShieldMesh.material.opacity);

    // 2. Transitions continues (bouclier, gueule, trampoline, aura koglog) sans coupure brutale
    const engine: any = {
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
    expect(mgr.rigs.p1.shieldAlpha > 0.8 && mgr.rigs.p1.koglogAlpha > 0.8 && mgr.rigs.p1.mawAlpha > 0.8).toBe(true);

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
    expect(mgr.rigs.p1.shieldBlockPulse > 0.5).toBe(true);
    expect(mgr.rigs.p1.mawSpitPulse > 0.5).toBe(true);
    expect(mgr.rigs.p1.trampolineTimer > 0.2).toBe(true);

    // Extinction progressive (1 frame apres fin -> toujours visible en fondu, puis disparait proprement)
    engine.p1.state = C.STATE.IDLE;
    engine.p1.currentMove = null;
    engine.p1.aarenShieldFrames = 0;
    engine.p1.aarenKoglogTimer = 0;
    engine.p2.state = C.STATE.KNOCKDOWN;
    engine.p2.swallowOwnerId = null;

    mgr.update(engine, {}, 1 / 60, C);
    expect(mgr.rigs.p1.shieldDome.visible, 'Bouclier se retracte en fondu au lieu de pop').toBe(true);
    expect(mgr.rigs.p1.koglogAura.visible, 'Aura Koglog se retracte en fondu').toBe(true);
    expect(mgr.rigs.p1.giantMaw.visible, 'Gueule geante se retracte en fondu').toBe(true);
    expect(mgr.rigs.p1.trampoline.visible, "Trampoline rebondit puis s'estompe au sol").toBe(true);

    for (let i = 0; i < 60; i++) mgr.update(engine, {}, 1 / 60, C);
    expect(mgr.rigs.p1.shieldDome.visible).toBe(false);
    expect(mgr.rigs.p1.koglogAura.visible).toBe(false);
    expect(mgr.rigs.p1.giantMaw.visible).toBe(false);
    expect(mgr.rigs.p1.trampoline.visible).toBe(false);
    expect(mgr.bursts.length).toBe(0);

    // 3. Props attaches suivis par _ownedProps et nettoyes sur dispose()
    const comp = mgr.createBimiCompanionProp();
    const mask = mgr.createKoglogMaskProp();
    expect(mgr._ownedProps.length).toBe(2);
    let matDisposeCount = 0;
    const trackMat = comp.userData._fadeRecords[0].mat;
    const origDispose = trackMat.dispose.bind(trackMat);
    trackMat.dispose = () => {
      matDisposeCount++;
      origDispose();
    };
    void mask;

    mgr.dispose();
    expect(matDisposeCount, 'Materiau de BimiCompanion nettoye une fois par dispose()').toBe(1);
    expect(mgr._ownedProps.length, '_ownedProps vide apres dispose()').toBe(0);
    expect(scene.children.includes(mgr.root)).toBe(false);
  });
});
