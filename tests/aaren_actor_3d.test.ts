import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

await MeshoptDecoder.ready;

// vrm_stage.mjs touche `window` au niveau module (expose SF.VRMStage) : stub avant import.
(globalThis as any).window = (globalThis as any).window || {};

const ROOT = path.resolve(import.meta.dirname, '..');

// ---------------------------------------------------------------------------
// Modules UMD legacy : evaluation avec `module`/`require` indefinis -> branche
// globalThis.SF (identique au navigateur, une seule instance par module).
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
const { FightEngine } = SF.Engine;

const stage = await import('../src/vrm_stage.mjs');
const { AarenFX3DManager } = await import('../src/aaren_fx3d.mjs');

const { VRMFighterActor, UAL_TO_VRM_BONES, SUPPORTED_VRM_CHARS } = stage as any;

const VRM_TO_UAL: Record<string, string> = Object.create(null);
for (const [ualName, vrmName] of Object.entries(UAL_TO_VRM_BONES as Record<string, string>)) {
  if (!VRM_TO_UAL[vrmName]) VRM_TO_UAL[vrmName] = ualName;
}

function loadUalCombat(): Promise<any> {
  const buf = fs.readFileSync(path.join(ROOT, 'public/assets/animations/ual_combat.glb'));
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    ''
  ) as Promise<any>;
}

function createStubVrm(ualGltf: any): any {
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

  const boneOf = (vrmName: string) => {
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

describe('VRMFighterActor(aaren) 3D', () => {
  it('24 coups, prop Bimi derriere epaule, Koglog noir + yeux or + hit-flash sans fuite, et etats', async () => {
    expect(SUPPORTED_VRM_CHARS.has('aaren'), 'SUPPORTED_VRM_CHARS doit inclure aaren').toBe(true);

    const ual = await loadUalCombat();
    const vrm = createStubVrm(ual);
    const scene = new THREE.Scene();
    const aarenFx3d = new AarenFX3DManager(scene, null);

    const actor = new VRMFighterActor('aaren', vrm, ual, { aarenFx3d });
    scene.add(actor.root);

    expect(actor.bimiProp, 'actor.bimiProp doit exister').toBeTruthy();
    expect(actor.koglogMaskProp, 'actor.koglogMaskProp doit exister').toBeTruthy();
    expect(actor._origMaterials.size > 0, '_origMaterials doit memoriser les materiaux originaux').toBe(true);
    const origSnapshots = new Map(actor._origMaterials);

    const engine = new FightEngine({ p1Char: 'aaren', p2Char: 'ryu' });
    engine.phase = C.PHASE.FIGHT;
    const fx = { scaleX: 1, scaleY: 1 };

    // Tous les 24 coups d'Aaren s'executent sans erreur
    const aarenMoves = Object.keys(MOVES).filter((m: string) => m.startsWith('aaren_'));
    expect(aarenMoves).toHaveLength(24);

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
    expect(actor.bimiProp.visible).toBe(true);
    expect(actor.bimiProp.position.z < -0.1, `Bimi doit rester derriere le dos (z=${actor.bimiProp.position.z})`).toBe(true);
    expect(actor.koglogMaskProp.visible).toBe(false);

    // Test swap materiau Koglog Install : corps noir encre #140b20 + yeux or #facc15 + hit-flash preserve
    engine.p1.aarenKoglogTimer = 180;
    actor.setVisualFeedback(false, 0);
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor._koglogActive).toBe(true);
    expect(actor.bimiProp.visible, 'bimiProp masque pendant Koglog').toBe(false);
    expect(actor.koglogMaskProp.visible, 'koglogMaskProp visible pendant Koglog').toBe(true);
    expect(actor._koglogMat.color.getHex()).toBe(0x140b20);
    expect(actor._koglogEyeMat.color.getHex()).toBe(0xfacc15);

    const faceMesh = vrm.scene.getObjectByName('Face (merged)(Clone)');
    expect(Array.isArray(faceMesh.material), 'Face garde son tableau de materiaux').toBe(true);
    expect(faceMesh.material[0], 'Skin -> materiau noir encre Koglog').toBe(actor._koglogMat);
    expect(faceMesh.material[1], 'EyeIris -> materiau or Koglog').toBe(actor._koglogEyeMat);
    expect(faceMesh.material[2], 'EyeHighlight -> materiau or Koglog').toBe(actor._koglogEyeMat);

    // Hit flash en Koglog doit eclairer _koglogMat sans perdre les yeux puis restaurer a l'arret du flash
    actor.setVisualFeedback(true, 0);
    expect(actor._koglogMat.color.getHex()).toBe(0xffffff);
    actor.setVisualFeedback(false, 0);
    expect(actor._koglogMat.color.getHex()).toBe(0x140b20);

    engine.p1.aarenKoglogTimer = 0;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor._koglogActive).toBe(false);
    expect(actor.bimiProp.visible, 'bimiProp reapparait apres Koglog').toBe(true);
    expect(actor.koglogMaskProp.visible).toBe(false);
    for (const [mesh, mat] of origSnapshots) {
      expect(mesh.material, 'Materiau original restaure sans fuite').toBe(mat);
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
      expect(() => actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C)).not.toThrow();
    }

    aarenFx3d.dispose();
  });

  it('Bimi vivant : respiration volume-constant, trainee inertielle, clignement, KO/VICTORY et transitions continues', async () => {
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
    expect(actor.bimiProp.visible).toBe(true);
    expect(actor.bimiProp.position.z < -0.1, `dt=0 initial z < -0.1 (z=${actor.bimiProp.position.z})`).toBe(true);
    expect(Number.isFinite(actor.bimiProp.position.x) && Number.isFinite(actor.bimiProp.position.y)).toBe(true);

    // 2. Respiration organique conservant le volume + battement de queue
    const parts = actor.bimiProp.userData.bimiParts;
    expect(parts && parts.eyes.length > 0 && parts.tails.length > 0, 'Parties animees de Bimi referencees').toBeTruthy();
    const scaleYs: number[] = [];
    const tailRots: number[] = [];
    for (let i = 0; i < 45; i++) {
      actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
      const s = actor.bimiProp.scale;
      const vol = s.x * s.y * s.z;
      expect(Math.abs(vol - Math.pow(0.84, 3)) < 0.08, `Volume respiration conserve (vol=${vol.toFixed(3)})`).toBe(true);
      scaleYs.push(s.y);
      tailRots.push(parts.tails[0].mesh.rotation.z);
    }
    expect(Math.max(...scaleYs) - Math.min(...scaleYs) > 0.01, 'Respiration visible sur scaleY').toBe(true);
    expect(Math.max(...tailRots) - Math.min(...tailRots) > 0.05, 'Queue de Bimi oscille').toBe(true);

    // 3. Clignement periodique deterministe des yeux sur ~4 secondes
    const eyeScaleYs: number[] = [];
    for (let i = 0; i < 240; i++) {
      actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
      eyeScaleYs.push(parts.eyes[0].mesh.scale.y);
    }
    expect(
      Math.min(...eyeScaleYs) < parts.eyes[0].baseScaleY * 0.4,
      'Les yeux de Bimi clignent periodiquement'
    ).toBe(true);
    expect(
      Math.max(...eyeScaleYs) > parts.eyes[0].baseScaleY * 0.9,
      'Les yeux de Bimi se rouvrent apres clignement'
    ).toBe(true);

    // 4. Trainee inertielle quand Aaren avance rapidement
    const zBeforeRun = actor.bimiProp.position.z;
    for (let i = 0; i < 6; i++) {
      engine.p1.x += 12;
      actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    }
    expect(actor.bimiProp.position.z < zBeforeRun - 0.02, 'Bimi traine derriere pendant une course').toBe(true);

    // 5. Mouvement actif des attaques normales (ex: aaren_up_1 monte au-dessus, aaren_down_1 plonge au sol)
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.currentMove = MOVES.aaren_up_1;
    engine.p1.stateFrame = MOVES.aaren_up_1.startup + 1;
    for (let i = 0; i < 8; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    const upY = actor.bimiProp.position.y;
    engine.p1.currentMove = MOVES.aaren_down_1;
    engine.p1.stateFrame = MOVES.aaren_down_1.startup + 1;
    for (let i = 0; i < 15; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.position.y < upY - 0.4, 'Bimi descend vers le sol sur Flaque balayeuse').toBe(true);

    // 6. KO : Bimi se degonfle pres du sol ; VICTORY : Bimi orbite joyeusement
    engine.p1.currentMove = null;
    engine.p1.state = C.STATE.KO;
    for (let i = 0; i < 40; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.position.y < 0.35, `KO : Bimi pres du sol (y=${actor.bimiProp.position.y})`).toBe(true);
    expect(actor.bimiProp.scale.y < 0.55 && actor.bimiProp.scale.x > actor.bimiProp.scale.y, 'KO : Bimi aplati').toBe(true);

    engine.p1.state = C.STATE.VICTORY;
    const vicXs: number[] = [];
    for (let i = 0; i < 40; i++) {
      actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
      vicXs.push(actor.bimiProp.position.x);
    }
    expect(Math.max(...vicXs) - Math.min(...vicXs) > 0.08, "VICTORY : Bimi orbite autour d'Aaren").toBe(true);

    // 7. Transition Super Koglog : engloutissement startup -> fusion -> peel-out elastique a la sortie
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.currentMove = MOVES.aaren_super_koglog;
    engine.p1.aarenKoglogTimer = 0;
    for (let sf = 0; sf < 7; sf++) {
      engine.p1.stateFrame = sf;
      actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    }
    expect(actor.bimiProp.scale.x > 1.05, 'Super startup : Bimi gonfle pour engloutir Aaren').toBe(true);
    expect(actor.bimiProp.position.z > -0.1, 'Super startup : Bimi enveloppe le torse').toBe(true);

    engine.p1.aarenKoglogTimer = 260;
    engine.p1.state = C.STATE.IDLE;
    engine.p1.currentMove = null;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible).toBe(false);

    engine.p1.aarenKoglogTimer = 0;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible, 'Sortie Koglog : Bimi reapparait depuis la poitrine').toBe(true);
    expect(actor.bimiProp.position.z > -0.1, 'Sortie Koglog : Bimi part du torse avant de revenir').toBe(true);
    for (let i = 0; i < 30; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.position.z < -0.12, "Sortie Koglog : Bimi glisse de retour derriere l'epaule").toBe(true);

    // 8. Transitions des 4 speciaux : crachat, bouclier, contre -> morsure -> crachat, trampoline
    // 8a. Crachat visqueux : Bimi avance et gonfle au startup puis recule compresse au tir
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.currentMove = MOVES.aaren_special_spit;
    engine.p1.stateFrame = 4;
    for (let i = 0; i < 6; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.position.z > 0.05 && actor.bimiProp.scale.x > 0.95, 'Spit startup : Bimi avance et gonfle').toBe(true);
    engine.p1.stateFrame = MOVES.aaren_special_spit.startup + 1;
    for (let i = 0; i < 4; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.scale.z < 0.85, 'Spit release : Bimi se compresse en recul').toBe(true);

    // 8b. Bouclier -> fin bouclier : Bimi se fond dans le bouclier puis revient a l'epaule
    engine.p1.currentMove = MOVES.aaren_special_shield;
    engine.p1.stateFrame = 5;
    engine.p1.aarenShieldFrames = 20;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible, 'Shield actif : Bimi forme le dome').toBe(false);
    engine.p1.aarenShieldFrames = 0;
    engine.p1.state = C.STATE.IDLE;
    engine.p1.currentMove = null;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible, 'Fin shield : Bimi revient depuis le bouclier').toBe(true);

    // 8c. Contre -> Morsure -> SWALLOWED -> retour epaule
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.currentMove = MOVES.aaren_special_counter;
    engine.p1.stateFrame = 6;
    for (let i = 0; i < 8; i++) actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible, 'Counter : Bimi en orbe sur la main').toBe(true);
    engine.p1.currentMove = MOVES.aaren_counter_bite;
    engine.p1.stateFrame = 4;
    engine.p2.state = C.STATE.SWALLOWED;
    engine.p2.swallowOwnerId = 'p1';
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible, 'Bite/SWALLOWED : Bimi devient la gueule geante').toBe(false);
    engine.p2.state = C.STATE.KNOCKDOWN;
    engine.p2.swallowOwnerId = null;
    engine.p1.state = C.STATE.IDLE;
    engine.p1.currentMove = null;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible, "Fin morsure : Bimi revient vers l'epaule").toBe(true);

    // 8d. Trampoline -> saut : Bimi plonge au sol puis rebondit vers l'epaule
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.currentMove = MOVES.aaren_special_trampoline;
    engine.p1.stateFrame = 1;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible).toBe(true);
    engine.p1.state = C.STATE.JUMP;
    engine.p1.currentMove = null;
    engine.p1.grounded = false;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bimiProp.visible).toBe(true);
    expect(actor.bimiProp.position.y < 0.8, "Trampoline launch : Bimi decolle depuis les pieds vers l'epaule").toBe(true);

    // 9. refreshAarenProps recree bien bimiProp ET koglogMaskProp attaches au pivot
    actor.refreshAarenProps(aarenFx3d);
    expect(actor.bimiProp && actor.bimiProp.parent === actor.pivot, 'refreshAarenProps rattache bimiProp').toBeTruthy();
    expect(
      actor.koglogMaskProp && actor.koglogMaskProp.parent === actor.pivot,
      'refreshAarenProps rattache koglogMaskProp'
    ).toBeTruthy();

    aarenFx3d.dispose();
  });
});
