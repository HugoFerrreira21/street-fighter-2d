/**
 * Test d'integration headless de l'acteur VRM 3D de Yu (port Vitest).
 *
 * On instancie le vrai VRMFighterActor sur un squelette UAL (ual_combat.glb, sans texture
 * ni materiau -> parfaitement parsable en Node), avec un faux humanoid VRM 1.0 mappe sur
 * les os DEF-*. On pilote ensuite le vrai FightEngine sur les 33 coups de Yu et on verifie
 * a chaque frame que l'arc reste solidaire de la main gauche (aucune exception, aucune
 * derive de prop, changement de masque effectif).
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

await MeshoptDecoder.ready;

// vrm_stage.mjs expose une instance partagee sur window (script navigateur) : on fournit le global.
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

loadUmd('src/moves_yu.js');
loadUmd('src/moves_aaren.js');
loadUmd('src/constants.js');
loadUmd('src/moves.js');
loadUmd('src/characters.js');
loadUmd('src/engine.js');

const SF = (globalThis as any).SF;
const C = SF.CONSTANTS;
const MOVES = SF.MOVES;
const CHARACTERS = SF.CHARACTERS;
const { FightEngine } = SF.Engine;

const stage = await import('../src/vrm_stage.mjs');
const { YuFX3DManager } = await import('../src/yu_fx3d.mjs');

const { VRMFighterActor, VRMYuFoxCloneActor, UAL_TO_VRM_BONES, MOVE_MOCAP_MAP } = stage as any;

function loadUalCombat(): Promise<any> {
  const buf = fs.readFileSync(path.join(ROOT, 'public/assets/animations/ual_combat.glb'));
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(arrayBuffer, '') as Promise<any>;
}

const VRM_TO_UAL: Record<string, string> = Object.create(null);
for (const [ualName, vrmName] of Object.entries(UAL_TO_VRM_BONES as Record<string, string>)) {
  if (!VRM_TO_UAL[vrmName]) VRM_TO_UAL[vrmName] = ualName;
}

/** Faux VRM 1.0 adosse au squelette UAL : assez fidele pour le mixer, les os et le lookAt. */
function createStubVrm(ualGltf: any): any {
  const scene = ualGltf.scene;
  // GLTFLoader assainit les noms de noeuds comme PropertyBinding ('DEF-hand.L' -> 'DEF-handL')
  const boneOf = (vrmName: string) => {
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

function makeActor(yuFx3d: any): Promise<any> {
  return loadUalCombat().then((ual) => {
    const vrm = createStubVrm(ual);
    const actor = new VRMFighterActor('yu', vrm, ual, { yuFx3d });
    new THREE.Scene().add(actor.root);
    return actor;
  });
}

function startFight(): any {
  const engine = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
  engine.phase = C.PHASE.FIGHT;
  engine.phaseFrame = 0;
  engine.roundTimerFrames = 60 * 99;
  return engine;
}

const fx = { scaleX: 1, scaleY: 1 };

describe('VRMFighterActor Yu 3D', () => {
  it('les 33 clips de son set exclusif sont enregistres dans le mixer', async () => {
    const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
    const yuClips = Object.keys(actor.actions).filter((name: string) => name.startsWith('Yu_'));
    const moves = Object.keys(MOVES).filter((id: string) => id.startsWith('yu_'));
    const expected = new Set(moves.map((id: string) => MOVE_MOCAP_MAP[id].clip));

    expect(yuClips.sort(), 'un clip par coup de Yu, et rien de plus').toEqual([...expected].sort());
    expect(new Set(expected).size, '33 clips distincts pour 33 coups').toBe(33);
    // Aucun clip de combat generique partage avec les autres personnages
    for (const clip of yuClips) {
      expect(/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot)$/.test(clip), `${clip} est un clip partage`).toBe(
        false
      );
    }
    expect(actor.bowProp, "arc attache a l'acteur").toBeTruthy();
    expect(actor.bowProp.userData.yuMask).toBe('bear');
  });

  it('L\'arc reste solidaire de la main gauche pendant les 33 coups de Yu', async () => {
    const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
    const engine = startFight();
    const sceneRoot = actor.root;
    const hand = actor.vrm.humanoid.getRawBoneNode('leftHand');
    const handWorld = new THREE.Vector3();
    const bowWorld = new THREE.Vector3();
    let worstGap = 0;

    for (const [moveId, move] of Object.entries(MOVES) as Array<[string, any]>) {
      if (!moveId.startsWith('yu_')) continue;
      expect(MOVE_MOCAP_MAP[moveId], `${moveId} doit avoir une config mocap`).toBeTruthy();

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
        expect(
          Number.isFinite(bowWorld.x) && Number.isFinite(bowWorld.y),
          `${moveId} frame ${frame} : position d'arc invalide`
        ).toBe(true);
      }
    }

    // La poignee est posee sur la main : l'ecart reste de l'ordre de la paume (< 25 cm)
    expect(worstGap < 0.25, `ecart main/arc trop grand (${worstGap.toFixed(3)} m)`).toBe(true);
  });

  it('Changement de masque en combat : la geometrie de l\'arc suit yuMask', async () => {
    const bowBuf = fs.readFileSync(path.join(ROOT, 'public/assets/models/yu_bow.glb'));
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const bowGltf = (await loader.parseAsync(
      bowBuf.buffer.slice(bowBuf.byteOffset, bowBuf.byteOffset + bowBuf.byteLength),
      ''
    )) as any;
    const yuFx = new YuFX3DManager(new THREE.Scene(), bowGltf, null);
    const actor = await makeActor(yuFx);
    const engine = startFight();
    const meshes = () => actor.bowProp.children[0].children[0].children[0].children.length;

    const bearCount = meshes();
    engine.p1.yuMask = 2; // Aigle
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    const eagleCount = meshes();
    expect(actor.bowProp.userData.yuMask).toBe('eagle');
    expect(bearCount, "le masque Aigle change bien le mesh de l'arc").not.toBe(eagleCount);

    engine.p1.yuMask = 3; // Renard
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bowProp.userData.yuMask).toBe('fox');
  });

  it('Etats non offensifs de Yu : idle, marche, saut, hitstun, KO, victoire', async () => {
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
        expect(
          () => actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C),
          `etat ${state} frame ${i}`
        ).not.toThrow();
      }
    }
  });

  it('Miroir : Yu P1 et Yu P2 partagent le meme modele mais des arcs independants', async () => {
    const yuFx = new YuFX3DManager(new THREE.Scene());
    const [a1, a2] = await Promise.all([makeActor(yuFx), makeActor(yuFx)]);
    const engine = new FightEngine({ p1Char: 'yu', p2Char: 'yu' });
    engine.phase = C.PHASE.FIGHT;

    a1.setMirrorTint(false);
    a2.setMirrorTint(true);
    expect(a1.bowProp, 'chaque acteur possede son propre arc').not.toBe(a2.bowProp);

    // Juste apres creation : arc de l'Ours (avant toute mise a jour)
    expect(a1.bowProp.userData.yuMask).toBe('bear');

    a1.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    a2.update(engine.p2, engine.p1, engine, fx, 0, 1 / 60, C);
    // Aucun masque porte (yuMask = -1) : les deux arcs passent en style neutre « normal »
    expect(a1.bowProp.userData.yuMask, 'P1 sans masque = arc neutre').toBe('normal');
    expect(a2.bowProp.userData.yuMask, 'P2 sans masque = arc neutre').toBe('normal');

    // Puis chacun suit SES masques, sans contaminer le miroir
    engine.p1.yuMask = 0; // Ours
    engine.p2.yuMask = 3; // Renard
    a1.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    a2.update(engine.p2, engine.p1, engine, fx, 0, 1 / 60, C);
    expect(a1.bowProp.userData.yuMask).toBe('bear');
    expect(a2.bowProp.userData.yuMask).toBe('fox');
  });

  it('Sans masque : arc et fleche encochee en style neutre, puis retour au masque animal', async () => {
    const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
    const engine = startFight();
    expect(engine.p1.yuMask, 'Yu ne porte aucun masque au depart').toBe(-1);

    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bowProp.userData.yuMask, 'arc de bois neutre sans masque').toBe('normal');

    engine.p1.yuMask = 1; // Loup
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bowProp.userData.yuMask, 'le masque porte reprend la main').toBe('wolf');

    engine.p1.yuMask = -1;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.bowProp.userData.yuMask, 'masque brise : retour au style neutre').toBe('normal');

    // La fleche encochee suit le meme style : elle existe et est teintee en neutre
    expect(actor.nockedArrowProp, 'fleche encochee attachee a Yu').toBeTruthy();
    expect(actor.nockedArrowProp.parent, 'portee par le pivot de Yu').toBe(actor.pivot);
  });

  it("Fleche encochee visible sur l'arc pendant l'armement (startup) des coups a arc", async () => {
    const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
    const engine = startFight();
    const move = MOVES.yu_neutral_1;
    const cfg = MOVE_MOCAP_MAP[move.id];
    expect(cfg && cfg.bowDraw, "yu_neutral_1 est bien un coup qui arme l'arc").toBeTruthy();

    engine.p1.currentMove = move;
    engine.p1.state = C.STATE.ATTACK;
    engine.p1.stateFrame = 0;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.nockedArrowProp.visible, 'fleche encochee visible pendant le startup').toBe(true);

    // Posee entre les deux mains, alignee sur le vecteur rightHand -> leftHand
    actor.root.updateMatrixWorld(true);
    const right = actor.vrm.humanoid.getRawBoneNode('rightHand');
    const left = actor.vrm.humanoid.getRawBoneNode('leftHand');
    const rightWorld = right.getWorldPosition(new THREE.Vector3());
    const leftWorld = left.getWorldPosition(new THREE.Vector3());
    const midWorld = rightWorld.clone().lerp(leftWorld, 0.5);
    const nockWorld = actor.nockedArrowProp.getWorldPosition(new THREE.Vector3());
    expect(
      nockWorld.distanceTo(midWorld) < 0.02,
      `fleche encochee au milieu de la corde (${nockWorld.distanceTo(midWorld).toFixed(3)} m)`
    ).toBe(true);

    const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(
      actor.nockedArrowProp.getWorldQuaternion(new THREE.Quaternion())
    );
    const handVec = leftWorld.clone().sub(rightWorld);
    expect(handVec.length() > 0.01, 'les deux mains sont bien ecartees').toBe(true);
    handVec.normalize();
    expect(
      axis.dot(handVec) > 0.99,
      `alignee sur main droite -> main gauche (${axis.dot(handVec).toFixed(3)})`
    ).toBe(true);

    // Des le debut des frames actives (stateFrame >= startup), la fleche est partie
    engine.p1.stateFrame = move.startup;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.nockedArrowProp.visible, 'fleche cachee des le relachement').toBe(false);

    // Hors coup a arc, jamais de fleche encochee
    engine.p1.currentMove = MOVES.yu_neutral_4 || move;
    engine.p1.stateFrame = 0;
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    const otherCfg = MOVE_MOCAP_MAP[engine.p1.currentMove.id];
    expect(
      actor.nockedArrowProp.visible,
      'seuls les coups a armement montrent une fleche encochee'
    ).toBe(Boolean(otherCfg && otherCfg.bowDraw));
  });

  it("Masque solidaire de la tete : aligne sur le repere de l'os head, il suit sa position ET son orientation", async () => {
    const actor = await makeActor(new YuFX3DManager(new THREE.Scene()));
    const engine = startFight();
    engine.p1.yuMask = 0; // Ours equipe
    actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C);
    expect(actor.yuMaskProp.visible, 'masque pose sur le visage').toBe(true);

    const headBone = actor.vrm.humanoid.getRawBoneNode('head');
    actor.root.updateMatrixWorld(true);
    const restPos = actor.yuMaskProp.getWorldPosition(new THREE.Vector3());
    const restQuat = actor.yuMaskProp.getWorldQuaternion(new THREE.Quaternion());

    // Alignement DIRECT dans le repere de l'os head : l'axe +Z du masque (sa face)
    // pointe comme le +Z de la tete, sans annulation du yaw du pivot
    const headQuat = headBone.getWorldQuaternion(new THREE.Quaternion());
    const maskFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(restQuat);
    const headFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(headQuat);
    expect(
      maskFwd.dot(headFwd) > 0.98,
      `la face du masque suit le +Z de l'os head (${maskFwd.dot(headFwd).toFixed(4)})`
    ).toBe(true);

    // Pose sur le centre du visage (pas le cou) : avance le long du +Z local de
    // la tete (~0,15 m) et monte le long du +Y local (~0,066 m)
    const headPos = headBone.getWorldPosition(new THREE.Vector3());
    const toMask = restPos.clone().sub(headPos);
    const upLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(headQuat);
    expect(
      toMask.dot(maskFwd) > 0.05,
      `le masque est devant la tete (${toMask.dot(maskFwd).toFixed(3)} m vers l'avant)`
    ).toBe(true);
    expect(
      toMask.dot(upLocal) > 0.03,
      `le masque est au niveau du nez/yeux, pas du cou (${toMask.dot(upLocal).toFixed(3)} m vers le haut)`
    ).toBe(true);

    // Yu penche la tete et tire vers le ciel : le masque doit suivre le visage
    headBone.rotateX(0.5);
    headBone.rotateY(0.35);
    actor._updateYuMaskProp(engine.p1, C);
    actor.root.updateMatrixWorld(true);
    const tiltedPos = actor.yuMaskProp.getWorldPosition(new THREE.Vector3());
    const tiltedQuat = actor.yuMaskProp.getWorldQuaternion(new THREE.Quaternion());

    expect(restPos.distanceTo(tiltedPos) > 0.015, 'le masque suit la position de la tete').toBe(true);
    expect(
      Math.abs(restQuat.dot(tiltedQuat)) < 0.999,
      `le masque suit l'orientation de la tete (${Math.abs(restQuat.dot(tiltedQuat)).toFixed(4)})`
    ).toBe(true);
    // Et il reste aligne sur le nouveau repere de la tete apres rotation
    const tiltedHeadFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(
      headBone.getWorldQuaternion(new THREE.Quaternion())
    );
    const tiltedMaskFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(tiltedQuat);
    expect(
      tiltedMaskFwd.dot(tiltedHeadFwd) > 0.98,
      `aligne sur l'os head apres rotation (${tiltedMaskFwd.dot(tiltedHeadFwd).toFixed(4)})`
    ).toBe(true);

    // Aucun masque porte : prop cache, aucun calcul d'orientation
    engine.p1.yuMask = -1;
    actor._updateYuMaskProp(engine.p1, C);
    expect(actor.yuMaskProp.visible, 'masque cache quand Yu ne porte rien').toBe(false);
  });

  it('Le roster de Yu reste coherent avec le moteur', () => {
    expect(CHARACTERS.yu.id).toBe('yu');
    expect(CHARACTERS.yu.maxHealth).toBe(880);
    expect(C.YU_MASKS).toHaveLength(4);
  });
});

/** Fabrique un clone VRM de Yu sur un squelette UAL frais (un par clone : rigs independants). */
async function makeFoxClone(kind: string, yuFx: any): Promise<any> {
  const actor = new VRMYuFoxCloneActor(kind, createStubVrm(await loadUalCombat()), yuFx);
  new THREE.Scene().add(actor.root);
  return actor;
}

describe('Clones VRM du masque Renard', () => {
  it("hologramme orange transparent, arc en main, pose d'archeresse", async () => {
    const yuFx = new YuFX3DManager(new THREE.Scene());
    const clone = await makeFoxClone('clone', yuFx);
    const decoy = await makeFoxClone('decoy', yuFx);
    const ghost = await makeFoxClone('ghost', yuFx);

    // Materiau hologramme orange transparent EXACT sur TOUS les meshes des 3 clones
    for (const actor of [clone, decoy, ghost]) {
      expect(actor.holoMat.color.getHex(), 'orange #f97316').toBe(0xf97316);
      expect(actor.holoMat.emissive.getHex(), 'emissive #ea580c').toBe(0xea580c);
      expect(actor.holoMat.emissiveIntensity, 'emissiveIntensity 0.65').toBe(0.65);
      expect(actor.holoMat.transparent, 'transparent').toBe(true);
      expect(actor.holoMat.opacity, 'opacity 0.52').toBe(0.52);
      expect(actor.holoMat.depthWrite, 'depthWrite false').toBe(false);
      actor.vrm.scene.traverse((obj: any) => {
        if (obj.isMesh) {
          expect(obj.material, 'hologramme applique a tous les meshes').toBe(actor.holoMat);
        }
      });
      expect(actor.bowProp, 'arc orange transparent tenu').toBeTruthy();
      expect(actor.maskProp, 'masque Renard porte').toBeTruthy();
    }
    expect(clone.holoMat, 'un materiau PAR clone (opacites independantes)').not.toBe(decoy.holoMat);

    // Placement pixels moteur -> metres, orientation selon le facing
    clone.showAt(340, C.GROUND_Y, 1, 0.52, 1, 1 / 60, C);
    expect(clone.root.visible, 'clone visible').toBe(true);
    expect(
      Math.abs(clone.root.position.x - (340 - C.STAGE_WIDTH / 2) / 114) < 1e-6,
      'x moteur -> metres'
    ).toBe(true);
    expect(Math.abs(clone.root.position.y - 0) < 1e-6, 'GROUND_Y -> sol').toBe(true);
    expect(clone.pivot.rotation.y > 0, 'facing droite = +BASE_YAW').toBe(true);
    clone.showAt(340, C.GROUND_Y, -1, 0.52, 1, 1 / 60, C);
    expect(clone.pivot.rotation.y < 0, 'facing gauche = -BASE_YAW').toBe(true);

    // Pose d'archeresse MENACANTE (draw = 1) : bras d'arc tendu vers l'avant,
    // main de corde ramenee pres de la joue, arc solidaire de la main gauche.
    clone.showAt(340, C.GROUND_Y, 1, 0.52, 1, 1 / 60, C);
    clone.root.updateMatrixWorld(true);
    const wp = (actor: any, bone: string) =>
      actor.vrm.humanoid.getRawBoneNode(bone).getWorldPosition(new THREE.Vector3());
    const L = wp(clone, 'leftHand').sub(clone.root.position);
    const R = wp(clone, 'rightHand').sub(clone.root.position);
    const H = wp(clone, 'head').sub(clone.root.position);
    expect(L.x > 0.3, `bras d'arc tendu vers l'avant (${L.x.toFixed(2)} m)`).toBe(true);
    expect(R.distanceTo(H) < 0.35, `main de corde pres de la joue (${R.distanceTo(H).toFixed(2)} m)`).toBe(true);
    expect(R.x < L.x - 0.4, "main de corde tiree vers l'arriere (arc plein armement)").toBe(true);
    const bowWorld = clone.bowProp.getWorldPosition(new THREE.Vector3());
    expect(
      bowWorld.distanceTo(wp(clone, 'leftHand')) < 0.05,
      `arc solidaire de la main gauche (${bowWorld.distanceTo(wp(clone, 'leftHand')).toFixed(3)} m)`
    ).toBe(true);
    const maskWorld = clone.maskProp.getWorldPosition(new THREE.Vector3());
    expect(maskWorld.distanceTo(wp(clone, 'head')) < 0.25, 'masque Renard colle au visage').toBe(true);

    // Pose EN GARDE (draw ~ 0.15) : les deux mains vers l'avant, pres de l'arc
    decoy.showAt(470, C.GROUND_Y, 1, 0.52, 0.15, 1 / 60, C);
    decoy.root.updateMatrixWorld(true);
    const Lg = wp(decoy, 'leftHand').sub(decoy.root.position);
    const Rg = wp(decoy, 'rightHand').sub(decoy.root.position);
    expect(
      Rg.distanceTo(Lg) < 0.6,
      `garde : main de corde pres de l'arc (${Rg.distanceTo(Lg).toFixed(2)} m)`
    ).toBe(true);
    expect(Lg.x > 0.3, "garde : bras d'arc tendu vers l'avant").toBe(true);

    // Le double s'anime sur shotIn (testeur au niveau stage ci-dessous)

    // Cachage immediat
    clone.hide();
    expect(clone.root.visible, 'clone cache immediatement').toBe(false);
  });

  it('Sync stage des clones Renard : placement moteur, double IMMOBILE, tir par salve, cachage', async () => {
    // WebGL est absent en Node : la scene echoue proprement, on branche les champs a la main
    const stageInst = new (stage as any).SonyaVRMStage(960, 540);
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
    const toX = (px: number) => (px - C.STAGE_WIDTH / 2) / 114;
    const toY = (py: number) => (C.GROUND_Y - py) / 114;

    for (const actor of [trio.clone, trio.decoy, trio.ghost]) {
      expect(actor.root.visible, 'les 3 clones sont affiches').toBe(true);
    }
    expect(Math.abs(trio.clone.root.position.x - toX(340)) < 1e-6, 'clone a (clone.x, clone.y)').toBe(true);
    expect(Math.abs(trio.decoy.root.position.x - toX(470)) < 1e-6, 'leurre a (decoy.x, decoy.y)').toBe(true);
    expect(
      Math.abs(trio.ghost.root.position.x - toX(500)) < 1e-6 &&
        Math.abs(trio.ghost.root.position.y - toY(320)) < 1e-6,
      'double a son point de spawn (ghost.x, ghost.y)'
    ).toBe(true);
    // facing de chaque entite respecte
    expect(trio.decoy.pivot.rotation.y > 0, 'leurre oriente selon decoy.facing').toBe(true);

    // Yu se deplace : le double reste strictement IMMOBILE (jamais f.x / f.y)
    engine.p1.x = 800;
    engine.p1.y = 300;
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    expect(
      Math.abs(trio.ghost.root.position.x - toX(500)) < 1e-6 &&
        Math.abs(trio.ghost.root.position.y - toY(320)) < 1e-6,
      'le double ne suit JAMAIS les deplacements de Yu'
    ).toBe(true);

    // Tir par salve : shotIn pilote l'armement de la pose de tir a l'arc
    const rightHand = trio.ghost.vrm.humanoid.getRawBoneNode('rightHand');
    trio.ghost.root.updateMatrixWorld(true);
    const relaxed = rightHand.getWorldPosition(new THREE.Vector3()).clone();
    engine.p1.yuGhost.shotIn = 1; // juste avant la salve : plein armement
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    trio.ghost.root.updateMatrixWorld(true);
    const drawn = rightHand.getWorldPosition(new THREE.Vector3());
    expect(drawn.x < relaxed.x, "la main de corde recule a l'armement (shotIn baisse = draw monte)").toBe(true);
    expect(drawn.distanceTo(relaxed) > 0.05, 'la pose de tir se declenche a chaque salve').toBe(true);

    // Fondu du clone de feinte sur framesLeft
    engine.p1.yuGhost.shotIn = 20;
    engine.p1.yuClone.framesLeft = 8; // ~19 % de la duree restante
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    expect(trio.clone.holoMat.opacity < 0.5, `fondu sur framesLeft (${trio.clone.holoMat.opacity.toFixed(2)})`).toBe(
      true
    );
    expect(trio.clone.holoMat.opacity > 0.02, 'toujours lisible en fin de fondu').toBe(true);

    // Expiration : cachage IMMEDIAT, aucun clone fige a l'ecran
    engine.p1.yuClone = null;
    engine.p1.yuDecoy = null;
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    expect(trio.clone.root.visible, 'clone cache des que yuClone disparait').toBe(false);
    expect(trio.decoy.root.visible, 'leurre cache des que yuDecoy disparait').toBe(false);
    expect(trio.ghost.root.visible, 'le double dure encore (framesLeft > 0)').toBe(true);

    engine.p1.yuGhost = null; // fin des 5 s
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    expect(trio.ghost.root.visible, 'double cache apres les 5 s').toBe(false);

    // Slot non-yu (changement de personnage) : rien ne s'affiche
    engine.p1.charId = 'ryu';
    engine.p1.yuClone = { x: 340, y: C.GROUND_Y, framesLeft: 42, shotIn: 12 };
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    expect(trio.clone.root.visible, 'slot non-yu : clones immediatement caches').toBe(false);

    // Miroir : chaque slot a son propre trio, p2 reste independant
    const p2Trio = {
      clone: await makeFoxClone('clone', yuFx),
      decoy: await makeFoxClone('decoy', yuFx),
      ghost: await makeFoxClone('ghost', yuFx),
    };
    stageInst.yuFoxActors.p2 = p2Trio;
    engine.p1.charId = 'yu';
    stageInst._syncYuFoxClones(engine, 1 / 60, C);
    expect(trio.clone.root.visible, 'p1 retrouve ses clones').toBe(true);
    expect(p2Trio.clone.root.visible, 'p2 sans entite : ses clones restent caches').toBe(false);
    expect(p2Trio.decoy.root.visible).toBe(false);
    expect(p2Trio.ghost.root.visible).toBe(false);
  });
});
