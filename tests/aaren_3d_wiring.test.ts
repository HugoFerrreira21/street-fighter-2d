/**
 * Garde-fous du cablage 3D d'Aaren, 100% sur modules TypeScript :
 *   - personnage VRM enregistre (SUPPORTED_VRM_CHARS, MODEL_PATHS de vrm_stage.ts),
 *   - coups agreges dans ALL_MOVES / MOVE_MOCAP_MAP via le registre TS,
 *   - moteur FX 3D Aaren instanciable (AarenFX3DManager),
 *   - HUD / audio / IA / entree main.ts references dans les modules TS.
 *
 * Les assertions textuelles restantes lisent les sources TS (src/render/vrm_stage.ts,
 * src/render/hud_overlay.ts, src/core/audio.ts, src/core/ai.ts, src/main.ts,
 * src/characters/registry.ts) — plus aucun fichier legacy src/*.js|*.mjs.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';

import { DEMO_CONFIG } from '../src/core/constants';
import { ALL_MOVES, CHARACTER_PLUGINS } from '../src/characters/registry';
import { AAREN_MOVES } from '../src/characters/aaren';
import {
  MOVE_CLIP_MAP as AAREN_CLIP_MAP,
  createAarenClips,
} from '../src/characters/aaren/clips';
import { AarenFX3DManager } from '../src/characters/aaren/fx3d';
import { FighterAI } from '../src/core/ai';
import { SoundFX } from '../src/core/audio';
import { drawHUD, HUDOverlay } from '../src/render/hud_overlay';

// vrm_stage.ts touche `window` au niveau module : stub avant import.
(globalThis as any).window = (globalThis as any).window || {};

const ROOT = path.resolve(import.meta.dirname, '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

const stage = await import('../src/render/vrm_stage');
const { SUPPORTED_VRM_CHARS, MOVE_MOCAP_MAP } = stage as any;

describe('Cablage 3D Aaren', () => {
  it('Assets Aaren sur disque (VRM, opt VRM, aaren_fx.glb, preview, portraits PNG/WebP)', () => {
    // Les assets servis sont sous public/assets (Vite), les sources sous assets_src.
    for (const rel of [
      'assets_src/models/Aaren.vrm',
      'public/assets/models/Aaren.opt.vrm',
      'public/assets/models/aaren_fx.glb',
      'assets_src/sprites/aaren_idle.png',
      'public/assets/sprites/aaren_idle.webp',
      'tools/aaren_fx_3d_preview.png',
      'tools/build_aaren_3d_fx.py',
      'tools/render_aaren_portrait.py',
    ]) {
      const full = path.join(ROOT, rel);
      expect(fs.existsSync(full), `Fichier manquant : ${rel}`).toBe(true);
      expect(fs.statSync(full).size > 1000, `Fichier vide : ${rel}`).toBe(true);
    }
  });

  it('Aaren est un personnage VRM 3D enregistre dans le registre et la stage TS', () => {
    // Personnage declare dans la config demo et le registre de plugins.
    expect(DEMO_CONFIG.roster).toContain('aaren');
    const meta = CHARACTER_PLUGINS.aaren.meta;
    expect(meta.id).toBe('aaren');
    expect(meta.maxHp).toBeGreaterThan(0);
    expect(meta.portraitUrl).toBe('./assets/sprites/aaren_idle.webp');

    // Aaren est un perso VRM supporte par la stage 3D.
    expect(SUPPORTED_VRM_CHARS.has('aaren'), 'aaren dans SUPPORTED_VRM_CHARS').toBe(true);

    // Ses coups sont agreges PAR REFERENCE depuis AAREN_MOVES (src/characters/aaren).
    const aarenMoveIds = Object.keys(ALL_MOVES).filter((id) => id.startsWith('aaren_'));
    expect(aarenMoveIds.length, 'aaren a ses coups dans ALL_MOVES').toBe(Object.keys(AAREN_MOVES).length);
    expect(aarenMoveIds.length).toBeGreaterThan(0);
    for (const id of aarenMoveIds) {
      expect(ALL_MOVES[id], `${id} agrege par reference`).toBe(AAREN_MOVES[id]);
    }

    // Ses clips mocap sont agreges par reference dans MOVE_MOCAP_MAP (vrm_stage).
    const aarenClipIds = Object.keys(AAREN_CLIP_MAP);
    expect(aarenClipIds.length).toBeGreaterThan(0);
    for (const id of aarenClipIds) {
      expect(MOVE_MOCAP_MAP[id], `${id} : spec mocap presente`).toBe(AAREN_CLIP_MAP[id]);
      expect(MOVE_MOCAP_MAP[id].clip, `${id} : clip Aaren dedie`).toMatch(/^Aaren_/);
    }
    expect(typeof createAarenClips, 'createAarenClips exporte').toBe('function');
  });

  it('Cablage 3D Aaren dans les modules VRM (moteurs, modeles, etats)', () => {
    const vrmStage = read('src/render/vrm_stage.ts');
    const vrmAnimation = read('src/render/vrm_stage_animation.ts');
    // Le moteur FX 3D d'Aaren est importe depuis le module TS du personnage.
    expect(vrmStage).toMatch(/import \{ AarenFX3DManager \} from '\.\.\/characters\/aaren\/fx3d'/);
    expect(vrmStage).toMatch(/new AarenFX3DManager\(/);
    // Modeles VRM d'Aaren (opt + repli).
    expect(vrmStage).toMatch(/aaren:\s*'assets\/models\/Aaren\.opt\.vrm'/);
    expect(vrmStage).toMatch(/aaren:\s*'assets\/models\/Aaren\.vrm'/);
    // Aaren enregistre dans les persos VRM supportes.
    expect(vrmStage).toMatch(/const SUPPORTED_VRM_CHARS = new Set<string>\(\[[^\]]*'aaren'[^\]]*\]\)/);
    // Ses clips sont fusionnes dans la table mocap globale.
    expect(vrmAnimation).toMatch(/Object\.assign\(MOVE_MOCAP_MAP,\s*AAREN_MOVE_MAP\)/);
    // Garde "FX prets" et boucle de rendu du moteur FX.
    expect(vrmStage).toMatch(/if \(charId === 'aaren'\) return Boolean\(this\.aarenFxReady\)/);
    expect(vrmStage).toMatch(/this\.aarenFx3d\.update\(/);
    expect(vrmStage).toMatch(/this\.aarenFx3d\.ingestEvents\(/);
    // Mode Koglog + materiaux d'origine restaures + etat SWALLOWED.
    expect(vrmStage).toMatch(/setKoglogMode/);
    expect(vrmStage).toMatch(/_origMaterials/);
    expect(vrmStage).toMatch(/SWALLOWED/);
    // Evenements specifiques Aaren consommes par la stage.
    expect(vrmStage).toMatch(/aaren_shield_start/);
    expect(vrmStage).toMatch(/aaren_koglog_start/);
  });

  it('Moteur FX 3D d Aaren instanciable et props Bimi/Koglog disponibles', () => {
    const mgr = new AarenFX3DManager(new THREE.Scene(), null);
    expect(typeof mgr.createBimiCompanionProp).toBe('function');
    const bimi = mgr.createBimiCompanionProp();
    expect(bimi, 'prop Bimi (compagnon symbiote)').toBeTruthy();
    expect(typeof (mgr as any).ingestEvents).toBe('function');
    expect(typeof (mgr as any).update).toBe('function');
    // Le module FX consomme les evenements Aaren (bouclier, Koglog).
    const fxSrc = read('src/characters/aaren/fx3d.ts');
    expect(fxSrc).toMatch(/aaren_shield_start/);
    expect(fxSrc).toMatch(/aaren_koglog_start/);
  });

  it('Cablage HUD / audio / IA / entree pour Aaren dans les modules TS', () => {
    // HUD : la jauge d'Aaren (bouclier 2 PV, KOGLOG, RALENTI) vit dans hud_overlay.ts.
    expect(typeof drawHUD).toBe('function');
    expect(typeof HUDOverlay).toBe('function');
    expect(typeof (HUDOverlay.prototype as any).drawHUD).toBe('function');
    const hud = read('src/render/hud_overlay.ts');
    expect(hud).toMatch(/f\.charId === 'aaren'/);
    expect(hud).toMatch(/KOGLOG/);
    expect(hud).toMatch(/RALENTI/);

    // Audio : les SFX Aaren sont des cases du SoundFX TS.
    expect(typeof SoundFX).toBe('function');
    const audio = read('src/core/audio.ts');
    expect(audio).toMatch(/case 'aaren_shield_start':/);
    expect(audio).toMatch(/case 'aaren_trampoline':/);
    expect(audio).toMatch(/case 'aaren_koglog_start':/);

    // IA : le plan Gatling specifique Aaren est une vraie methode du FighterAI TS.
    expect(typeof (FighterAI.prototype as any)._pickAarenGatlingPlan).toBe('function');
    const ai = read('src/core/ai.ts');
    expect(ai).toMatch(/isAaren/);
    expect(ai).toMatch(/_pickAarenGatlingPlan/);

    // Entree de l'app : index.html charge le point d'entree module Vite.
    const html = read('index.html');
    expect(html).toMatch(/<script\s+type="module"\s+src="\/src\/main\.ts"><\/script>/);

    // main.ts declare Aaren dans son roster UI et les vignettes _idle.webp.
    const main = read('src/main.ts');
    expect(main).toMatch(/aaren:\s*\{/);
    expect(main).toMatch(/_idle\.webp/);

    // Le set Aaren est enregistre via le registre TS : le module aaren est importe
    // AVANT la fusion dans ALL_MOVES (...AAREN_MOVES).
    const registry = read('src/characters/registry.ts');
    const posAaren = registry.indexOf("from './aaren'");
    const posMerge = registry.indexOf('...AAREN_MOVES');
    expect(
      posAaren !== -1 && posMerge !== -1 && posAaren < posMerge,
      "le module aaren doit etre importe avant la fusion dans ALL_MOVES (registry.ts)"
    ).toBe(true);
  });
});
