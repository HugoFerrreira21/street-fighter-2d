/**
 * Garde-fous runtime des jeux d'animations 3D des personnages (port Vitest,
 * 100% sur imports TypeScript : src/core/*, src/characters/*, src/render/vrm_stage).
 *
 * Pour Sonya, Charlotte, Yù et Aaren on instancie le VRAI VRMFighterActor sur un
 * squelette UAL (ual_combat.glb) avec un faux humanoid VRM 1.0, puis on joue
 * TOUS leurs coups frame par frame. Objectifs :
 *   - chaque coup possede son propre clip, construit sans erreur ;
 *   - aucun clip de combat n'est partage entre deux personnages ;
 *   - les props (micro, lames, arc, Bimi) restent solidaires des mains.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import { CONSTANTS } from '../src/core/constants';
import { ALL_MOVES, CHARACTER_PLUGINS } from '../src/characters/registry';
import { FightEngine } from '../src/core/engine';
import { CharlotteFX3DManager } from '../src/characters/charlotte/fx3d';
import { YuFX3DManager } from '../src/characters/yu/fx3d';
import { AarenFX3DManager } from '../src/characters/aaren/fx3d';
import { MOVE_CLIP_MAP as SONYA_CLIP_MAP } from '../src/characters/sonya/clips';
import { MOVE_CLIP_MAP as CHARLOTTE_CLIP_MAP } from '../src/characters/charlotte/clips';
import { MOVE_CLIP_MAP as YU_CLIP_MAP, RECIPES as YU_RECIPES } from '../src/characters/yu/clips';
import {
  MOVE_CLIP_MAP as AAREN_CLIP_MAP,
  AAREN_STANCE,
  RECIPES as AAREN_RECIPES,
} from '../src/characters/aaren/clips';

await MeshoptDecoder.ready;

// vrm_stage.ts touche `window` au niveau module (expose window.SF.VRMStage) : stub avant import.
(globalThis as any).window = (globalThis as any).window || {};

const ROOT = path.resolve(import.meta.dirname, '..');

const C = CONSTANTS;
const MOVES = ALL_MOVES;

const stage = await import('../src/render/vrm_stage');
const { VRMFighterActor, MOVE_MOCAP_MAP, UAL_TO_VRM_BONES } = stage as any;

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

async function makeActor(charId: string): Promise<any> {
  const ual = await loadUalCombat();
  const vrm = createStubVrm(ual);
  const scene = new THREE.Scene();
  const options: Record<string, any> = {};
  // Sonya bascule sur son micro procedural si le manager FX n'est pas fourni
  // (son constructeur exige les GLB de studio, hors sujet ici).
  if (charId === 'charlotte') options.charlotteFx3d = new CharlotteFX3DManager(scene, null);
  if (charId === 'yu') options.yuFx3d = new YuFX3DManager(scene);
  if (charId === 'aaren') options.aarenFx3d = new AarenFX3DManager(scene, null);
  const actor = new VRMFighterActor(charId, vrm, ual, options);
  scene.add(actor.root);
  return actor;
}

function startFight(p1Char: string): any {
  const engine = new FightEngine({ p1Char, p2Char: 'ryu' });
  engine.phase = C.PHASE.FIGHT;
  engine.phaseFrame = 0;
  engine.roundTimerFrames = 60 * 99;
  return engine;
}

const fx = { scaleX: 1, scaleY: 1 };

const CHARS: Array<{ id: string; clips: Record<string, any>; count: number; prop: string }> = [
  { id: 'sonya', clips: SONYA_CLIP_MAP as Record<string, any>, count: 19, prop: 'micGroup' },
  { id: 'charlotte', clips: CHARLOTTE_CLIP_MAP as Record<string, any>, count: 20, prop: 'bladeCombined' },
  { id: 'yu', clips: YU_CLIP_MAP as Record<string, any>, count: 33, prop: 'bowProp' },
  { id: 'aaren', clips: AAREN_CLIP_MAP as Record<string, any>, count: 24, prop: 'bimiProp' },
];

describe('clips 3D des personnages', () => {
  it('Roster : metadonnees et coups de chaque personnage via CHARACTER_PLUGINS / ALL_MOVES', () => {
    for (const { id, count } of CHARS) {
      const meta = (CHARACTER_PLUGINS as Record<string, any>)[id].meta;
      expect(meta.id, `${id} : meta.id`).toBe(id);
      expect(meta.maxHp, `${id} : maxHp positif`).toBeGreaterThan(0);
      expect(meta.moveMap, `${id} : moveMap present`).toBeTruthy();
      expect(typeof meta.moveMap.super, `${id} : super declare`).toBe('string');
      const moveIds = Object.keys(MOVES).filter((moveId: string) => moveId.startsWith(`${id}_`));
      expect(moveIds, `${id} compte ${count} coups dans ALL_MOVES`).toHaveLength(count);
    }
  });

  for (const { id, clips: clipsMap, count, prop } of CHARS) {
    describe(`${id}`, () => {
      it(`${count} clips de combat dedies, un par coup`, () => {
        const moveIds = Object.keys(MOVES).filter((moveId: string) => moveId.startsWith(`${id}_`));
        expect(moveIds, `${id} compte ${count} coups`).toHaveLength(count);
        const clips = moveIds.map((moveId: string) => MOVE_MOCAP_MAP[moveId].clip);
        expect(new Set(clips).size, `${id} : aucun clip partage entre deux coups`).toBe(count);
        for (const clip of clips) {
          expect(
            /^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot)$/.test(clip),
            `${id} reutilise ${clip}`
          ).toBe(false);
        }
        // La table du module personnage est bien celle agregee par vrm_stage
        const moduleClips = new Set(Object.values(clipsMap).map((cfg: any) => cfg.clip));
        for (const clip of clips) {
          expect(moduleClips.has(clip), `${clip} doit venir du module ${id}`).toBe(true);
        }
        // Agregation par reference : MOVE_MOCAP_MAP reutilise les specs du module TS
        for (const moveId of moveIds) {
          expect(MOVE_MOCAP_MAP[moveId], `${moveId} : spec mocap`).toBe(clipsMap[moveId]);
        }
      });

      it('les clips sont construits et joues sans erreur sur tous ses coups', async () => {
        const actor = await makeActor(id);
        const engine = startFight(id);
        const ownClips = Object.keys(actor.actions).filter((name: string) =>
          /^(Sonya|Charlotte|Yu|Aaren)_/.test(name)
        );
        expect(ownClips, `${id} : ${count} clips enregistres dans le mixer`).toHaveLength(count);

        for (const moveId of Object.keys(MOVES).filter((m: string) => m.startsWith(`${id}_`))) {
          const move = MOVES[moveId];
          engine.p1.currentMove = move;
          engine.p1.state = C.STATE.ATTACK;
          engine.p1.stateFrame = 0;
          engine.p1.moveHasHit = false;
          engine.p1.projectileSpawned = false;
          const total = move.startup + move.active + move.recovery;
          for (let frame = 0; frame < total; frame++) {
            engine.p1.stateFrame = frame;
            expect(
              () => actor.update(engine.p1, engine.p2, engine, fx, 0, 1 / 60, C),
              `${moveId} frame ${frame}`
            ).not.toThrow();
          }
          expect(actor[prop], `${moveId} : prop ${prop} toujours present`).toBeTruthy();
        }
      });
    });
  }

  it('Yu : recettes conformes au moveset officiel (estoc, tirs verses, gestes du Renard)', () => {
    const map = YU_CLIP_MAP as Record<string, any>;

    // yu_side_2 (Coup de fleche en main) : estoc/taille, plus de balayage d'arc
    expect(map.yu_side_2.recipe, 'yu_side_2 = estoc de fleche en main').toBe('arrowSlash');
    expect(map.yu_side_2.bowDraw, "yu_side_2 : l'arc n'est pas arme (la fleche est tenue en main)").toBeFalsy();

    // Tirs plongeants : aim < 0 (la fleche de yu_jump_heavy part vers le bas, vy: 4.4)
    expect(map.yu_jump_heavy.recipe, 'yu_jump_heavy reste un tir').toBe('shot');
    expect(map.yu_jump_heavy.params.aim, 'yu_jump_heavy vise vers le bas').toBe(-0.55);
    expect(map.yu_jump_heavy.params.aim < 0, 'yu_jump_heavy : tir plongeant').toBe(true);

    // yu_eagle_side (Volee chercheuse) : tir vers le ciel, plus de coup de melee
    expect(map.yu_eagle_side.recipe, "yu_eagle_side = tir a l'arc").toBe('shot');
    expect(map.yu_eagle_side.bowDraw, "yu_eagle_side arme l'arc").toBeTruthy();
    expect(map.yu_eagle_side.params, "yu_eagle_side : volee montante du masque Aigle").toEqual({
      aim: 0.85,
      twist: 0.25,
      power: 0.9,
      flavor: 'eagle',
    });
    expect(map.yu_eagle_side.params.aim > 0, 'yu_eagle_side : tir vers le ciel').toBe(true);

    // yu_eagle_up (Tir saute en pique) : vise le sol, reste face a l'adversaire
    expect(map.yu_eagle_up.recipe, 'yu_eagle_up reste un tir').toBe('shot');
    expect(map.yu_eagle_up.params.aim, 'yu_eagle_up vise vers le bas').toBe(-0.75);
    expect(map.yu_eagle_up.params.aim < 0, 'yu_eagle_up : tir plongeant').toBe(true);
    expect(map.yu_eagle_up.yawSpin, 'yu_eagle_up : aucun demi-tour retourne').toBeUndefined();
    expect(map.yu_eagle_up.pitchUp, 'yu_eagle_up : plus de bascule vers le ciel').toBeUndefined();

    // Gestes dedies du Renard (dash cross-up, leurre, appel du double)
    expect(map.yu_fox_side.recipe, 'yu_fox_side = dash furtif du Renard').toBe('foxDash');
    expect(map.yu_fox_side.params.flavor, 'yu_fox_side : signature Renard').toBe('fox');
    expect(map.yu_fox_down.recipe, 'yu_fox_down = leurre projete, debout').toBe('foxDecoy');
    expect(map.yu_fox_down.params.flavor, 'yu_fox_down : signature Renard').toBe('fox');
    expect(map.yu_fox_down.trapSet, 'yu_fox_down : plus de pose de piege au sol').toBeUndefined();
    expect(map.yu_fox_down.crouchDrop, 'yu_fox_down : aucun agenouillement').toBeUndefined();
    expect(map.yu_fox_up.recipe, 'yu_fox_up = appel du double fantome').toBe('foxGhost');
    expect(map.yu_fox_up.params.flavor, 'yu_fox_up : signature Renard').toBe('fox');

    // La recette hors-spec "piege de corde" a disparu du module, avec son flag
    expect('trap' in YU_RECIPES, 'recette trap supprimee de RECIPES').toBe(false);
    const yuSrc = fs.readFileSync(path.join(ROOT, 'src', 'characters', 'yu', 'clips.ts'), 'utf8');
    expect(/trap/i.test(yuSrc), 'aucune reference a trap/trapSet dans characters/yu/clips.ts').toBe(false);
  });

  it('Les sets de clips des personnages sont disjoints et non vides', () => {
    const sets = CHARS.map(({ id, clips: clipsMap }) => [
      id,
      new Set(Object.values(clipsMap).map((cfg: any) => cfg.clip)),
    ]) as Array<[string, Set<string>]>;
    for (const [id, set] of sets) expect(set.size > 0, `${id} : set vide`).toBe(true);
    for (let i = 0; i < sets.length; i++) {
      for (let j = i + 1; j < sets.length; j++) {
        const shared = [...sets[i][1]].filter((clip) => sets[j][1].has(clip));
        expect(shared, `${sets[i][0]}/${sets[j][0]} partagent ${shared.join(', ')}`).toEqual([]);
      }
    }
  });

  it("Aucun clip du roster ne rejoue les poses d'un autre clip", async () => {
    const signatures = new Map<string, string>();
    for (const { id } of CHARS) {
      const actor = await makeActor(id);
      for (const [name, action] of Object.entries(actor.actions) as Array<[string, any]>) {
        if (!/^(Sonya|Charlotte|Yu|Aaren)_/.test(name)) continue;
        const clip = action.getClip();
        const signature = clip.tracks
          .map(
            (track: any) =>
              `${track.name}=${Array.from(track.values).map((v: any) => v.toFixed(3)).join(',')}`
          )
          .join('|');
        signatures.set(name, signature);
      }
    }

    expect(signatures.size, '96 clips de combat (19 Sonya + 20 Charlotte + 33 Yu + 24 Aaren)').toBe(96);
    const bySignature = new Map<string, string>();
    for (const [name, signature] of signatures) {
      const twin = bySignature.get(signature);
      expect(twin, `${name} duplique exactement les poses de ${twin}`).toBeUndefined();
      bySignature.set(signature, name);
    }
  });

  it('Chaque clip de combat est un vrai nom de clip unique avec une fenetre d impact valide', () => {
    const clips = CHARS.flatMap(({ clips: clipsMap }) =>
      Object.values(clipsMap).map((cfg: any) => cfg.clip)
    );
    expect(new Set(clips).size, 'noms de clips uniques dans tout le roster').toBe(clips.length);
    // Les fenetres d'impact restent des intervalles valides pour le time warping du moteur
    for (const [moveId, cfg] of Object.entries(MOVE_MOCAP_MAP) as Array<[string, any]>) {
      if (!/^(sonya|charlotte|yu|aaren)_/.test(moveId)) continue;
      expect(
        cfg.impactStart >= 0 && cfg.impactStart < cfg.impactEnd && cfg.impactEnd <= 1,
        `${moveId} : fenetre invalide`
      ).toBe(true);
      expect(typeof cfg.clip, `${moveId} : clip nomme`).toBe('string');
    }
  });

  it('Aaren : signes Z des bras abaisses sur AAREN_STANCE et tous ses coups (zero bras leves au ciel)', () => {
    const aarenMap = AAREN_CLIP_MAP as Record<string, any>;
    expect(
      (AAREN_STANCE as Record<string, any>).leftUpperArm[2] <= -0.5,
      `AAREN_STANCE leftUpperArm.rz <= -0.5 (recu ${(AAREN_STANCE as Record<string, any>).leftUpperArm[2]})`
    ).toBe(true);
    expect(
      (AAREN_STANCE as Record<string, any>).rightUpperArm[2] >= 0.5,
      `AAREN_STANCE rightUpperArm.rz >= 0.5 (recu ${(AAREN_STANCE as Record<string, any>).rightUpperArm[2]})`
    ).toBe(true);

    for (const [moveId, cfg] of Object.entries(aarenMap) as Array<[string, any]>) {
      const poses = (AAREN_RECIPES as Record<string, any>)[cfg.recipe](cfg.params || {});
      expect(poses, `${moveId} : 7 poses`).toHaveLength(7);
      for (let i = 0; i < poses.length; i++) {
        const b = poses[i].b;
        expect(
          b.leftUpperArm[2] <= 0,
          `${moveId} pose ${i} : leftUpperArm.rz doit etre <= 0 (recu ${b.leftUpperArm[2]})`
        ).toBe(true);
        expect(
          b.rightUpperArm[2] >= 0,
          `${moveId} pose ${i} : rightUpperArm.rz doit etre >= 0 (recu ${b.rightUpperArm[2]})`
        ).toBe(true);
        if (moveId.startsWith('aaren_up_') && i >= 1 && i <= 4) {
          expect(poses[i].hy < 0, `${moveId} pose ${i} : esquive basse protectrice (hy < 0)`).toBe(true);
          expect(b.leftUpperArm[2] <= -0.5, `${moveId} pose ${i} : bras gauche abaisse`).toBe(true);
          expect(b.rightUpperArm[2] >= 0.5, `${moveId} pose ${i} : bras droit abaisse`).toBe(true);
        }
      }
    }
  });
});
