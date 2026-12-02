const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('Assets Aaren sur disque (VRM, opt VRM, aaren_fx.glb, preview, portraits PNG/WebP)', () => {
  for (const rel of [
    'assets/models/Aaren.vrm',
    'assets/models/Aaren.opt.vrm',
    'assets/models/aaren_fx.glb',
    'assets/sprites/aaren_idle.png',
    'assets/sprites/aaren_idle.webp',
    'tools/aaren_fx_3d_preview.png',
    'tools/build_aaren_3d_fx.py',
    'tools/render_aaren_portrait.py',
  ]) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Fichier manquant : ${rel}`);
    assert.ok(fs.statSync(full).size > 1000, `Fichier vide : ${rel}`);
  }
});

test('Cablage 3D Aaren dans src/vrm_stage.mjs', () => {
  const vrmStage = read('src/vrm_stage.mjs');
  assert.match(vrmStage, /AarenFX3DManager/);
  assert.match(vrmStage, /clips_aaren\.mjs/);
  assert.match(vrmStage, /SUPPORTED_VRM_CHARS\s*=\s*new Set\([^)]*'aaren'[^)]*\)/);
  assert.match(vrmStage, /aaren:\s*'assets\/models\/Aaren\.opt\.vrm'/);
  assert.match(vrmStage, /aaren:\s*'assets\/models\/Aaren\.vrm'/);
  assert.match(vrmStage, /Object\.assign\(MOVE_MOCAP_MAP,\s*AAREN_MOVE_MAP\)/);
  assert.match(vrmStage, /if\s*\(charId === 'aaren'\)\s*return Boolean\(this\.aarenFxReady\)/);
  assert.match(vrmStage, /setKoglogMode/);
  assert.match(vrmStage, /_origMaterials/);
  assert.match(vrmStage, /STATE\.SWALLOWED/);
  assert.match(vrmStage, /this\.aarenFx3d\.update/);
});

test('Cablage renderer / vfx2d / hud / audio / ai / main / index.html pour Aaren', () => {
  const renderer = read('src/renderer.js');
  assert.match(renderer, /_aarenInMatch/);
  assert.match(renderer, /aarenFx3D/);
  assert.match(renderer, /assets\/sprites\/aaren_idle\.webp/);
  assert.match(renderer, /STATE\.SWALLOWED/);

  const vfx2d = read('src/vfx2d.js');
  assert.match(vfx2d, /aaren_shield_start/);
  assert.match(vfx2d, /aaren_koglog_start/);
  assert.match(vfx2d, /aarenTrail/);

  const hud = read('src/hud.js');
  assert.match(hud, /f\.charId === 'aaren'/);
  assert.match(hud, /KOGLOG/);
  assert.match(hud, /RALENTI/);

  const audio = read('src/audio.js');
  assert.match(audio, /aaren_shield_start/);
  assert.match(audio, /aaren_trampoline/);
  assert.match(audio, /aaren_koglog_start/);

  const ai = read('src/ai.js');
  assert.match(ai, /isAaren/);
  assert.match(ai, /_pickAarenGatlingPlan/);

  const main = read('src/main.js');
  assert.match(main, /assets\/sprites\/aaren_idle/);

  const html = read('index.html');
  const posMovesAaren = html.indexOf('src/moves_aaren.js');
  const posMoves = html.indexOf('src/moves.js');
  assert.ok(posMovesAaren !== -1 && posMoves !== -1 && posMovesAaren < posMoves, 'moves_aaren.js doit etre charge avant moves.js');
  assert.match(html, /vrm_stage\.mjs\?v=16/);
});
