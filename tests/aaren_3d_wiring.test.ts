import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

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

  it('Cablage 3D Aaren dans src/vrm_stage.mjs', () => {
    const vrmStage = read('src/vrm_stage.mjs');
    expect(vrmStage).toMatch(/AarenFX3DManager/);
    expect(vrmStage).toMatch(/clips_aaren\.mjs/);
    expect(vrmStage).toMatch(/SUPPORTED_VRM_CHARS\s*=\s*new Set\([^)]*'aaren'[^)]*\)/);
    expect(vrmStage).toMatch(/aaren:\s*'assets\/models\/Aaren\.opt\.vrm'/);
    expect(vrmStage).toMatch(/aaren:\s*'assets\/models\/Aaren\.vrm'/);
    expect(vrmStage).toMatch(/Object\.assign\(MOVE_MOCAP_MAP,\s*AAREN_MOVE_MAP\)/);
    expect(vrmStage).toMatch(/if\s*\(charId === 'aaren'\)\s*return Boolean\(this\.aarenFxReady\)/);
    expect(vrmStage).toMatch(/setKoglogMode/);
    expect(vrmStage).toMatch(/_origMaterials/);
    expect(vrmStage).toMatch(/STATE\.SWALLOWED/);
    expect(vrmStage).toMatch(/this\.aarenFx3d\.update/);
  });

  it('Cablage renderer / vfx2d / hud / audio / ai / main / entree pour Aaren', () => {
    const renderer = read('src/renderer.js');
    expect(renderer).toMatch(/_aarenInMatch/);
    expect(renderer).toMatch(/aarenFx3D/);
    expect(renderer).toMatch(/assets\/sprites\/aaren_idle\.webp/);
    expect(renderer).toMatch(/STATE\.SWALLOWED/);

    const vfx2d = read('src/vfx2d.js');
    expect(vfx2d).toMatch(/aaren_shield_start/);
    expect(vfx2d).toMatch(/aaren_koglog_start/);
    expect(vfx2d).toMatch(/aarenTrail/);

    const hud = read('src/hud.js');
    expect(hud).toMatch(/f\.charId === 'aaren'/);
    expect(hud).toMatch(/KOGLOG/);
    expect(hud).toMatch(/RALENTI/);

    const audio = read('src/audio.js');
    expect(audio).toMatch(/aaren_shield_start/);
    expect(audio).toMatch(/aaren_trampoline/);
    expect(audio).toMatch(/aaren_koglog_start/);

    const ai = read('src/ai.js');
    expect(ai).toMatch(/isAaren/);
    expect(ai).toMatch(/_pickAarenGatlingPlan/);

    const main = read('src/main.js');
    expect(main).toMatch(/assets\/sprites\/aaren_idle/);

    // Entree de l'app : index.html charge le point d'entree module, et le set
    // Aaren est enregistre via src/moves.js qui importe moves_aaren AVANT de
    // fusionner dans MOVES (Object.assign(MOVES, AAREN_MOVES)).
    const html = read('index.html');
    expect(html).toMatch(/<script\s+type="module"\s+src="\/src\/main\.ts"><\/script>/);
    const moves = read('src/moves.js');
    const posAaren = moves.indexOf("'./moves_aaren'");
    const posMerge = moves.indexOf('Object.assign(MOVES, AAREN_MOVES)');
    expect(
      posAaren !== -1 && posMerge !== -1 && posAaren < posMerge,
      'moves_aaren.js doit etre charge avant la fusion dans moves.js'
    ).toBe(true);
  });
});
