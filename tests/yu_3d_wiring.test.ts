/**
 * Garde-fous du cablage 3D de Yu, 100% sur modules TypeScript :
 * chaque coup de Yu a une configuration mocap/procedurale dans MOVE_MOCAP_MAP
 * (src/render/vrm_stage.ts, agregat des modules src/characters/<perso>/clips.ts), et le
 * rendu 3D le traite comme Sonya et Charlotte (acteur VRM, FX 3D, fleches 3D).
 *
 * Les assertions comportementales lisent les vrais exports TS (registry, clips,
 * vrm_stage, characters/yu/fx3d, render/hud_overlay) ; les assertions textuelles
 * restantes lisent les sources TS — plus aucun fichier legacy src/*.js|*.mjs.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';

import { CONSTANTS } from '../src/core/constants';
import { ALL_MOVES, ALL_MOVE_CLIP_MAP } from '../src/characters/registry';
import {
  MOVE_CLIP_MAP as SONYA_CLIP_MAP,
  createSonyaClips,
} from '../src/characters/sonya/clips';
import {
  MOVE_CLIP_MAP as CHARLOTTE_CLIP_MAP,
  createCharlotteClips,
} from '../src/characters/charlotte/clips';
import {
  MOVE_CLIP_MAP as YU_CLIP_MAP,
  createYuClips,
} from '../src/characters/yu/clips';
import { MOVE_CLIP_MAP as AAREN_CLIP_MAP } from '../src/characters/aaren/clips';
import {
  YuFX3DManager,
  MASK_KEYS,
  NORMAL_MASK,
  STYLE_KEYS,
} from '../src/characters/yu/fx3d';
import { drawYuMaskWheel, HUDOverlay } from '../src/render/hud_overlay';

// vrm_stage.ts touche `window` au niveau module : stub avant import.
(globalThis as any).window = (globalThis as any).window || {};

const ROOT = path.resolve(import.meta.dirname, '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const C = CONSTANTS;
const MOVES = ALL_MOVES;

const stage = await import('../src/render/vrm_stage');
const { SUPPORTED_VRM_CHARS, MOVE_MOCAP_MAP } = stage as any;

const vrmStageSrc = read('src/render/vrm_stage.ts');
const fxSrc = read('src/characters/yu/fx3d.ts');
const hudSrc = read('src/render/hud_overlay.ts');
const gameSrc = read('src/game.ts');
const indexHtml = read('index.html');

// Chaque personnage possede son propre module d'animations TS : c'est la seule
// source de verite de ses clips de combat.
const CLIP_MODULES: Record<string, { map: Record<string, any>; create: unknown }> = {
  sonya: { map: SONYA_CLIP_MAP as Record<string, any>, create: createSonyaClips },
  charlotte: { map: CHARLOTTE_CLIP_MAP as Record<string, any>, create: createCharlotteClips },
  yu: { map: YU_CLIP_MAP as Record<string, any>, create: createYuClips },
  aaren: { map: AAREN_CLIP_MAP as Record<string, any>, create: undefined },
};

/** Coups declares dans la table MOVE_CLIP_MAP d'un module personnage. */
const moveKeys = (map: Record<string, any>) => new Set(Object.keys(map));

/** Clips references par la table MOVE_CLIP_MAP d'un module personnage. */
const clipNames = (map: Record<string, any>) =>
  Object.values(map).map((cfg: any) => cfg.clip as string);

describe('Yu 3D — modules de clips par personnage (TS)', () => {
  it('Chaque personnage declare ses propres clips dans son module TS, agrege par vrm_stage', () => {
    // vrm_stage.ts agrege les modules TS des personnages (plus de clips fabriques
    // dans la stage elle-meme).
    expect(vrmStageSrc).toMatch(/from '\.\.\/characters\/sonya\/clips'/);
    expect(vrmStageSrc).toMatch(/from '\.\.\/characters\/charlotte\/clips'/);
    expect(vrmStageSrc).toMatch(/from '\.\.\/characters\/yu\/clips'/);
    expect(vrmStageSrc).toMatch(/from '\.\.\/characters\/aaren\/clips'/);
    expect(vrmStageSrc).toMatch(/MOVE_MOCAP_MAP/);
    expect(vrmStageSrc).toMatch(/Object\.assign\(MOVE_MOCAP_MAP,\s*AAREN_MOVE_MAP\)/);
    expect(vrmStageSrc).toMatch(/createClipsForChar\(charId/);
    expect(vrmStageSrc.includes('createYuBowClips')).toBe(false);
    expect(vrmStageSrc.includes('createCharlotteThrowClips')).toBe(false);

    // Agregation par reference : MOVE_MOCAP_MAP reutilise les specs des modules TS,
    // et ALL_MOVE_CLIP_MAP (registre) aussi.
    for (const [charId, { map }] of Object.entries(CLIP_MODULES)) {
      for (const [moveId, cfg] of Object.entries(map)) {
        expect(MOVE_MOCAP_MAP[moveId], `${moveId} present dans MOVE_MOCAP_MAP`).toBe(cfg);
        expect(ALL_MOVE_CLIP_MAP[moveId], `${moveId} present dans ALL_MOVE_CLIP_MAP`).toBe(cfg);
      }
    }

    // Chaque module exporte bien sa table MOVE_CLIP_MAP et son constructeur de clips.
    for (const [charId, { map, create }] of Object.entries(CLIP_MODULES)) {
      expect(Object.keys(map).length, `${charId} : MOVE_CLIP_MAP non vide`).toBeGreaterThan(0);
      if (create !== undefined) {
        expect(typeof create, `${charId} : create*Clips(vrm) exporte`).toBe('function');
      }
    }
  });

  it('Les 33 coups de Yu ont tous un clip dedie, et aucun ne partage de clip', () => {
    const mapped = moveKeys(CLIP_MODULES.yu.map);
    const yuMoves = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));

    expect(yuMoves).toHaveLength(33);
    const missing = yuMoves.filter((id) => !mapped.has(id));
    expect(missing).toEqual([]);
    expect(mapped.size).toBe(yuMoves.length);

    const clips = clipNames(CLIP_MODULES.yu.map);
    expect(clips).toHaveLength(33);
    expect(new Set(clips).size).toBe(33);
    for (const clip of clips) {
      expect(clip.startsWith('Yu_')).toBeTruthy();
      expect(/Bow_Shoot'|Bow_Shoot_Up'|Sword_Attack|Punch_Jab|Punch_Cross|Spell_Simple_Shoot/.test(clip)).toBe(false);
    }
  });

  it("Sonya et Charlotte ont elles aussi un clip unique par coup", () => {
    for (const charId of ['sonya', 'charlotte'] as const) {
      const { map } = CLIP_MODULES[charId];
      const moves = Object.keys(MOVES).filter((id) => id.startsWith(`${charId}_`));
      const mapped = moveKeys(map);
      const missing = moves.filter((id) => !mapped.has(id));
      expect(missing).toEqual([]);
      const clips = clipNames(map);
      expect(new Set(clips).size).toBe(clips.length);
      for (const clip of clips) {
        expect(/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot|Push_Loop|Dance_Loop)$/.test(clip)).toBe(false);
      }
    }
  });

  it("Aucun clip de combat n'est partage entre deux personnages", () => {
    const sets = Object.entries(CLIP_MODULES).map(
      ([charId, { map }]) => [charId, new Set(clipNames(map))] as const
    );
    for (let i = 0; i < sets.length; i++) {
      for (let j = i + 1; j < sets.length; j++) {
        const [aId, a] = sets[i];
        const [bId, b] = sets[j];
        const shared = [...a].filter((clip) => b.has(clip));
        expect(shared, `${aId}/${bId} partagent ${shared.join(', ')}`).toEqual([]);
      }
    }
    // Et aucun clip de combat ne vient de la librairie mocap commune.
    const allClips = sets.flatMap(([, set]) => [...set]);
    for (const clip of allClips) {
      expect(/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot)$/.test(clip)).toBe(false);
    }
  });
});

describe('Yu 3D — personnage VRM à part entière et rendu', () => {
  it('Yu est un personnage VRM 3D a part entiere (comme Sonya et Charlotte)', () => {
    expect(SUPPORTED_VRM_CHARS.has('yu'), 'yu dans SUPPORTED_VRM_CHARS').toBe(true);
    expect(vrmStageSrc).toMatch(/if \(charId === 'yu'\) return Boolean\(this\.yuFxReady\)/);
    expect(vrmStageSrc).toMatch(/charId === 'yu'/);
    expect(vrmStageSrc).toMatch(/_updateYuBow\(/);
    expect(vrmStageSrc).toMatch(/new YuFX3DManager\(/);
    expect(vrmStageSrc).toMatch(/yu_arrow\.glb|YU_ARROW_PATH/);
    expect(vrmStageSrc).toMatch(/yu_bow\.glb|YU_BOW_PATH/);
    expect(vrmStageSrc).toMatch(/yuFx3d\.update\(/);
    expect(vrmStageSrc).toMatch(/yuFx3d\.ingestEvents\(/);
    // Le moteur FX TS est un vrai export instanciable.
    expect(typeof YuFX3DManager).toBe('function');
    const mgr = new YuFX3DManager(new THREE.Scene());
    expect(typeof mgr.update).toBe('function');
    expect(typeof mgr.ingestEvents).toBe('function');
  });

  it('Yu porte sa fleche lourde dans le dos une fois rechargee (masque Ours)', () => {
    expect(vrmStageSrc).toMatch(/createHeavyArrowProp\(\)/);
    expect(vrmStageSrc).toMatch(/createFallbackHeavyArrowProp/);
    expect(vrmStageSrc).toMatch(/heavyArrowProp\.visible = charged/);
    expect(vrmStageSrc).toMatch(/YU_HEAVY_ARROW_RECHARGE_FRAMES/);
    expect(fxSrc).toMatch(/createHeavyArrowProp\(\)/);
    // Comportement : le prop existe vraiment sur le manager TS.
    const mgr = new YuFX3DManager(new THREE.Scene());
    expect(mgr.createHeavyArrowProp(), 'prop fleche lourde').toBeTruthy();
    expect(C.YU_HEAVY_ARROW_RECHARGE_FRAMES).toBeGreaterThan(0);
  });

  it('Yu porte un masque animal modelise sur le visage', () => {
    expect(vrmStageSrc).toMatch(/createMaskProp\('bear'\)/);
    expect(vrmStageSrc).toMatch(/createFallbackMaskProp/);
    expect(vrmStageSrc).toMatch(/_updateYuMaskProp\(/);
    expect(vrmStageSrc).toMatch(/applyMaskToProp/);
    expect(vrmStageSrc).toMatch(/getRawBoneNode\('head'\)/);
    expect(vrmStageSrc).toMatch(/yuMaskProp\.visible = false/);

    // Les 4 masques sont branches dans le constructeur de props du moteur TS.
    for (const mask of ['bear', 'wolf', 'eagle']) {
      expect(fxSrc.includes(`mask === '${mask}'`)).toBeTruthy();
    }
    // Le Renard est la branche par defaut du constructeur de masques :
    // bear/wolf/eagle en if/else-if, puis le else final (oreilles hautes du Renard).
    const iBear = fxSrc.indexOf("mask === 'bear'");
    const iWolf = fxSrc.indexOf("mask === 'wolf'");
    const iEagle = fxSrc.indexOf("mask === 'eagle'");
    expect(iBear !== -1 && iWolf > iBear && iEagle > iWolf, 'branches bear -> wolf -> eagle').toBe(true);
    const afterEagle = fxSrc.slice(iEagle);
    expect(/\} else \{/.test(afterEagle), 'branche par defaut = Renard').toBe(true);
    // La roue affiche les masques modelises, plus de simples anneaux
    expect(fxSrc).toMatch(/const prop = this\.createMaskProp\(key/);
    // Exports TS utilises : 4 masques + style neutre
    expect([...MASK_KEYS]).toEqual(['bear', 'wolf', 'eagle', 'fox']);
    expect(NORMAL_MASK).toBe('normal');
    expect([...STYLE_KEYS]).toEqual([...MASK_KEYS, NORMAL_MASK]);
  });

  it('Rendu : Yu est couvert par la 3D et ses fleches ne sont plus dessinees en 2D', () => {
    // La stage 3D detecte les projectiles fleches et pilote le moteur FX de Yu.
    expect(vrmStageSrc).toMatch(/hasArrowProjectiles/);
    expect(vrmStageSrc).toMatch(/p\.kind\.startsWith\('arrow'\)/);
    expect(vrmStageSrc).toMatch(/anyYu/);
    // Plus aucun dessin 2D des entites/fleches de Yu dans le graphe TS.
    expect(vrmStageSrc.includes('drawYuEntities')).toBe(false);
    expect(vrmStageSrc.includes('_ensureYuSheet')).toBe(false);
    expect(gameSrc.includes('drawYuEntities')).toBe(false);
    expect(gameSrc.includes('_ensureYuSheet')).toBe(false);
  });

  it('index.html charge le graphe 3D de Yu via main.ts (entry module Vite)', () => {
    // Depuis la migration Vite, index.html ne reference plus chaque fichier avec
    // ?v= : il charge l'entry /src/main.ts et le graphe 3D vit dans les imports TS
    // de vrm_stage.ts (Vite gere le cache-busting).
    expect(indexHtml).toMatch(/<script type="module" src="\/src\/main\.ts"><\/script>/);
    expect(indexHtml.includes('?v=')).toBe(false);
    expect(vrmStageSrc).toMatch(/from '\.\.\/characters\/yu\/fx3d'/);
    expect(vrmStageSrc).toMatch(/from '\.\.\/characters\/yu\/clips'/);
    expect(vrmStageSrc.includes('?v=')).toBe(false);
  });
});

describe('Yu 3D — moteur FX 3D (characters/yu/fx3d.ts) et vrm_stage.ts', () => {
  it('FX 3D de Yu : sens vertical, roue cardinale, mirage indiscernable, entites Renard, style neutre', () => {
    // 1. Sens vertical des fleches : vy moteur (vers le bas) inverse pour Three.js (+Y vers le haut)
    expect(fxSrc).toMatch(/Math\.atan2\(-\(p\.vy \|\| 0\), p\.vx \|\| 1\)/);
    expect(fxSrc.includes('Math.atan2(p.vy || 0, p.vx || 1)')).toBe(false);

    // 2. Roue des masques alignee sur YU_MASK_WHEEL_SLOTS (0 en haut, puis horaire)
    expect(fxSrc).toMatch(
      /const angle = Math\.PI \/ 2 - \(m \/ wheel\.rings\.length\) \* Math\.PI \* 2/
    );
    expect(C.YU_MASK_WHEEL_SLOTS).toEqual({ up: 0, right: 1, down: 2, left: 3 });

    // 3. Mix-up du Tir Mirage : aucune illusion reperable (echelle identique, opacite >= 0,92)
    expect(fxSrc.includes('illusion ? 0.38')).toBe(false);
    expect(fxSrc.includes('illusion ? 0.8 : 1')).toBe(false);
    expect(fxSrc).toMatch(/entry\.root\.scale\.setScalar\(baseScale\)/);
    expect(fxSrc).toMatch(/Math\.max\(0\.92, Math\.min\(1, 0\.95 \+ 0\.03 \* shimmer\)\)/);

    // 4. Entites du masque Renard : PLUS AUCUN bonhomme en capsules — uniquement des
    // anneaux d'aura orange pre-alloues au sol (les corps sont de vrais clones VRM 3D)
    expect(fxSrc).toMatch(/_initFoxEntities\(\)/);
    expect(fxSrc).toMatch(/this\._syncFoxEntities\(engine, C\)/);
    expect(fxSrc).toMatch(/group\.name = 'YuFoxAura3D'/);
    expect(fxSrc).toMatch(/this\._ringGeo/);
    const foxStart = fxSrc.indexOf('private _initFoxEntities');
    const foxEnd = fxSrc.indexOf('private _initEagleMarks');
    const foxSection = foxStart > 0 && foxEnd > foxStart ? fxSrc.slice(foxStart, foxEnd) : '';
    expect(foxSection.length).toBeGreaterThan(0);
    expect(foxSection.includes('CapsuleGeometry')).toBe(false);
    expect(foxSection.includes('SphereGeometry')).toBe(false);
    expect(foxSection.includes('TorusGeometry')).toBe(false);
    expect(foxSection.includes('createMaskProp')).toBe(false);
    expect(fxSrc.includes('f.x - facing * 54')).toBe(false);
    for (const ev of [
      'yu_clone_spawn',
      'yu_decoy_spawn',
      'yu_decoy_burst',
      'yu_ghost_spawn',
      'yu_ghost_stun',
      'yu_mask_needed',
    ]) {
      expect(fxSrc.includes(`case '${ev}':`), `evenement ${ev}`).toBeTruthy();
    }

    // 5. Style neutre « sans masque » partout ou le masque est resolu
    expect(fxSrc).toMatch(/const NORMAL_MASK = 'normal'/);
    expect(fxSrc).toMatch(/normal: 0xe2e8f0/);
    expect(fxSrc).toMatch(/normal: \{ scale: 1\.0, trailWidth: 0\.03 \}/);
    expect(fxSrc).toMatch(/STYLE_KEYS\.indexOf\(p\.yuMask\) >= 0/);
    expect(fxSrc).toMatch(/const next = STYLE_KEYS\.indexOf\(mask\) >= 0 \? mask : 'bear'/);
    // « sans masque » + GLB charges : le VRAI modele Blender re-teint bois naturel
    // (repli procedural uniquement si yu_bow.glb / yu_arrow.glb manquent)
    expect(fxSrc).toMatch(/const glbBow =/);
    expect(fxSrc).toMatch(/const glbArrow =/);
    expect(fxSrc).toMatch(/if \(neutral && tpl\) this\._tintNeutralBow\(arc\)/);
    expect(fxSrc).toMatch(/if \(neutral && tpl\) this\._tintNeutralArrow\(body\)/);
    expect(fxSrc).toMatch(/_buildProceduralBow\(mask\)/);
    expect(fxSrc).toMatch(/0x9c7344/);
    expect(fxSrc).toMatch(/0xe5dec9/);
    expect(fxSrc).toMatch(/0xcbd5e1/);
  });

  it('vrm_stage.ts : style normal sans masque, masque aligne sur le repere de l os head, fleche encochee sur la corde', () => {
    // 5. Sans masque (yuMask < 0) : style neutre, mais init constructeur toujours 'bear'
    expect(vrmStageSrc).toMatch(/const mask = wornMask \? masks\[maskIndex\] : 'normal'/);
    expect(vrmStageSrc).toMatch(/applyBowMask\(this\.bowProp, mask\)/);
    expect(vrmStageSrc).toMatch(/createBowProp\('bear'\)/);

    // Masque aligne DIRECTEMENT dans le repere reel de l'os head : plus d'annulation
    // du yaw du pivot (l'ancien bug posait le masque sur la joue, face camera)
    expect(vrmStageSrc.includes('-this.currentYaw + facing')).toBe(false);
    expect(vrmStageSrc).toMatch(/headBone\.getWorldQuaternion\(this\._tmpHeadQuat\)/);
    expect(vrmStageSrc).toMatch(/this\.pivot\.getWorldQuaternion\(this\._tmpPivotQuat\)\.invert\(\)/);
    expect(vrmStageSrc).toMatch(/this\._tmpHeadQuat\.premultiply\(this\._tmpPivotQuat\)/);
    expect(vrmStageSrc).toMatch(/headBone\.getWorldPosition\(this\._tmpMaskPos\)/);
    expect(vrmStageSrc).toMatch(/YU_MASK_FACE_FWD_M/);
    expect(vrmStageSrc).toMatch(/YU_MASK_FACE_UP_M/);

    // 6. Fleche encochee pendant l'armement, entre les mains, teintee selon le masque
    expect(vrmStageSrc.includes('this.nockedArrowProp = this._yuFx3d')).toBe(true);
    expect(vrmStageSrc).toMatch(/createArrowProp\('normal'\)/);
    expect(vrmStageSrc).toMatch(/this\._updateYuNockedArrow\(f, atk, cfg, mask\)/);
    expect(vrmStageSrc).toMatch(/cfg\.bowDraw && f\.stateFrame < atk\.startup/);
    expect(vrmStageSrc).toMatch(/setFromUnitVectors\(this\._nockAxis, this\._tmpNockB\)/);
  });
});

describe('Yu 3D — clones Renard, masques GLB, roue 2D HUD, marque Aigle', () => {
  it('Lot C : vrais clones VRM orange du masque Renard dans vrm_stage.ts', () => {
    // Chargement paresseux CALQUE sur _ensureDoubleActor : buffer YUV1 deja en cache
    expect(vrmStageSrc).toMatch(/_ensureYuFoxActors\(slot/);
    expect(vrmStageSrc).toMatch(
      /this\._getVrmArrayBuffer\(MODEL_PATHS\.yu, null, MODEL_FALLBACK_PATHS\.yu\)/
    );
    expect(vrmStageSrc).toMatch(/if \(charId === 'yu'\) this\._ensureYuFoxActors\(slot\);/);
    expect(vrmStageSrc).toMatch(/if \(p1CharId === 'yu'\) this\._ensureYuFoxActors\('p1'\);/);
    expect(vrmStageSrc).toMatch(/export \{ VRMFighterActor, VRMYuFoxCloneActor, UAL_TO_VRM_BONES \};/);
    expect((stage as any).VRMYuFoxCloneActor, 'VRMYuFoxCloneActor exporte').toBeTruthy();

    // Materiau hologramme orange transparent EXACT sur tous les meshes des clones
    expect(vrmStageSrc).toMatch(/const YU_CLONE_HOLO = \{/);
    expect(vrmStageSrc).toMatch(/color: 0xf97316/);
    expect(vrmStageSrc).toMatch(/emissive: 0xea580c/);
    expect(vrmStageSrc).toMatch(/emissiveIntensity: 0\.65/);
    expect(vrmStageSrc).toMatch(/opacity: 0\.52/);
    expect(vrmStageSrc).toMatch(/vrm\.scene\.traverse\(\(obj\) => \{/);
    expect(vrmStageSrc).toMatch(/if \(obj instanceof THREE\.Mesh\) obj\.material = this\.holoMat;/);
    expect(vrmStageSrc).toMatch(/transparent: true,\s*opacity: YU_CLONE_HOLO\.opacity,\s*depthWrite: false/);

    // Arc orange transparent en main gauche + masque Renard sur le visage
    expect(vrmStageSrc).toMatch(/this\.bowProp = yuFx3d \? yuFx3d\.createBowProp\('fox'\)/);
    expect(vrmStageSrc).toMatch(/this\.maskProp = yuFx3d \? yuFx3d\.createMaskProp\('fox'\)/);

    // Placement des 3 entites : (x, y) moteur + facing de l'entite, jamais f.x
    expect(vrmStageSrc).toMatch(/trio\.clone\.showAt\(\s*clone\.x,\s*clone\.y,/);
    expect(vrmStageSrc).toMatch(/trio\.decoy\.showAt\(\s*decoy\.x,\s*decoy\.y,/);
    expect(vrmStageSrc).toMatch(/trio\.ghost\.showAt\(\s*ghost\.x,\s*ghost\.y,/);
    expect(vrmStageSrc.includes('f.x - facing * 54')).toBe(false);
    expect(vrmStageSrc.includes('f.y - 150')).toBe(false);

    // Tir du double anime salve par salve sur shotIn
    expect(vrmStageSrc).toMatch(/1 - shotIn \/ Math\.max\(1, interval\)/);

    // Fondu du clone sur framesLeft + pulse du leurre
    expect(vrmStageSrc).toMatch(/0\.35 \+ 0\.65 \* left/);
    expect(vrmStageSrc).toMatch(/0\.9 \+ 0\.1 \* Math\.sin\(trio\.decoy\._clock \* 6\.5\)/);

    // Cachage IMMEDIAT : fin de duree / reset / slot non-yu => visible = false
    expect(vrmStageSrc).toMatch(/trio\.clone\.hide\(\)/);
    expect(vrmStageSrc).toMatch(/trio\.decoy\.hide\(\)/);
    expect(vrmStageSrc).toMatch(/trio\.ghost\.hide\(\)/);
    expect(vrmStageSrc).toMatch(/const isYu = Boolean\(f && f\.charId === 'yu'\)/);
    expect(vrmStageSrc).toMatch(/this\._syncYuFoxClones\(engine, dt, C\);/);
  });

  it('Lot B : yu_masks.glb charge au boot et passe au moteur FX de Yu', () => {
    expect(vrmStageSrc).toMatch(/YU_MASKS_PATH = 'assets\/models\/yu_masks\.glb'/);
    expect(vrmStageSrc).toMatch(/loadAsync\(YU_MASKS_PATH\)/);
    expect(vrmStageSrc).toMatch(/yu_masks\.glb indisponible, masques proceduraux/);
    expect(vrmStageSrc).toMatch(
      /new YuFX3DManager\(this\.scene, yuBowGltf, yuArrowGltf, yuMasksGltf\)/
    );

    expect(fxSrc).toMatch(/const MASK_MESH_RE = \/\^Mask_\(bear\|wolf\|eagle\|fox\)_\//);
    expect(fxSrc).toMatch(/this\.maskTemplates = this\._extractMaskGroups\(masksGltf, MASK_MESH_RE\)/);
    expect(fxSrc).toMatch(/holder\.add\(template\.clone\(true\)\)/);
    expect(fxSrc).toMatch(/maskReady/);
    // Le repli procedural reste une coque galbee concave, pas une boule pleine
    expect(fxSrc).toMatch(/SphereGeometry\(1, 22, 12, 0, Math\.PI \* 2, 0, Math\.PI \/ 2\)/);
    expect(fxSrc).toMatch(/shellGeo\.rotateX\(Math\.PI \/ 2\)/);
  });

  it('Lot B : roue radiale 2D grise en 4 quartiers dans le HUD TS, roue 3D masquee', () => {
    // La roue 2D est un vrai export du module HUD TS (fonction + methode HUDOverlay).
    expect(typeof drawYuMaskWheel).toBe('function');
    expect(typeof (HUDOverlay.prototype as any).drawYuMaskWheel).toBe('function');
    expect(hudSrc).toMatch(/export function drawYuMaskWheel\(/);
    expect(hudSrc).toMatch(/'rgba\(55, 65, 81, 0\.9\)'/);
    expect(hudSrc).toMatch(/drawYuMaskWheel/);
    expect(hudSrc).toMatch(/f\.y - 115/);
    expect(hudSrc).toMatch(/const R = 62/);
    expect(hudSrc).toMatch(/-Math\.PI \/ 4, Math\.PI \/ 4/);
    expect(hudSrc).toMatch(/#ef4444/);
    expect(hudSrc).toMatch(/'rgba\(2, 6, 12, 0\.55\)'/);
    expect(hudSrc).toMatch(/'rgba\(255, 255, 255, 0\.7\)'/);

    // La vieille roue 3D flottante est masquee quand la roue 2D est utilisee
    expect(fxSrc).toMatch(/use2DMaskWheel = true/);
    expect(fxSrc).toMatch(/wheel\.group\.visible = show && !this\.use2DMaskWheel/);
    // Comportement : roue 2D activee par defaut sur le manager TS
    const mgr = new YuFX3DManager(new THREE.Scene());
    expect(mgr.use2DMaskWheel).toBe(true);
  });

  it("Lot B : marque au sol d Oeil de l Aigle (sceau runique blanc contractant)", () => {
    expect(fxSrc).toMatch(/_initEagleMarks\(\)/);
    expect(fxSrc).toMatch(/this\._syncEagleMarks\(engine, C\)/);
    expect(fxSrc).toMatch(/C && C\.YU_EAGLE_MARK_DELAY_FRAMES\) \|\| 48/);
    expect(fxSrc).toMatch(/1\.2 - 0\.6 \* p/);
    expect(fxSrc).toMatch(/0\.28 \+ 0\.72 \* p/);
    expect(fxSrc).toMatch(/case 'yu_eagle_mark_spawn':/);
    expect(fxSrc).toMatch(/case 'yu_eagle_mark_strike':/);
  });
});
