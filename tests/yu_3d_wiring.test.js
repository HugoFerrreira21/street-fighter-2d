'use strict';

/**
 * Garde-fous du cablage 3D de Yu : chaque coup de Yu doit avoir une configuration
 * mocap/procedurale dans vrm_stage.mjs, et le rendu 3D doit le traiter comme Sonya
 * et Charlotte (acteur VRM, FX 3D, fleches 3D au lieu du dessin 2D).
 *
 * Ces assertions lisent les sources car vrm_stage.mjs est un module ES (Three.js)
 * et le projet est en CommonJS pour les tests : on verifie donc le contrat, pas le CPU.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const MOVES = require('../src/moves');

const vrmStageSrc = fs.readFileSync(path.join(ROOT, 'src', 'vrm_stage.mjs'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const YU_CLIPS = [
  'Yu_Bow_Shoot',
  'Yu_Bow_Shoot_Up',
  'Yu_Bow_Shoot_Low',
  'Yu_Mask_Switch',
  'Yu_Trap',
  'Yu_Super_Masks',
  'Yu_Bow_Swing',
  'Yu_Bow_Point_Blank',
];

function extractMoveMocapKeys(source) {
  const start = source.indexOf('const MOVE_MOCAP_MAP = {');
  assert.ok(start > 0, 'MOVE_MOCAP_MAP introuvable');
  const end = source.indexOf('\n};', start);
  assert.ok(end > start, 'fin de MOVE_MOCAP_MAP introuvable');
  const block = source.slice(start, end);
  const keys = new Set();
  for (const line of block.split('\n')) {
    const match = /^\s{2}([a-z0-9_]+):\s*\{/.exec(line);
    if (match) keys.add(match[1]);
  }
  return keys;
}

test('Les 33 coups de Yu ont tous une configuration de clip VRM dediee', () => {
  const mapped = extractMoveMocapKeys(vrmStageSrc);
  const yuMoves = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));

  assert.equal(yuMoves.length, 33, 'le moveset de Yu compte 33 entrees');
  const missing = yuMoves.filter((id) => !mapped.has(id));
  assert.deepEqual(missing, [], `coups sans clip VRM : ${missing.join(', ')}`);
});

test('Les clips utilises par Yu existent vraiment (proceduraux ou librairie mocap)', () => {
  const needed = (vrmStageSrc.match(/const NEEDED_CLIPS = \[([\s\S]*?)\];/) || [])[1] || '';
  for (const clip of YU_CLIPS) {
    assert.ok(vrmStageSrc.includes(`buildProceduralVRMClip('${clip}'`), `clip procedural ${clip} construit`);
    assert.ok(
      vrmStageSrc.includes(`action = this.mixer.clipAction(yuClip)`) ||
        vrmStageSrc.includes(`clipAction`),
      'les clips Yu sont enregistres dans le mixer'
    );
  }
  // Les coups aeriens et le tir accroupi reutilisent les clips Yu, pas des clips absents
  const mapStart = vrmStageSrc.indexOf('yu_jump_light:');
  const mapEnd = vrmStageSrc.indexOf('};', mapStart);
  const yuBlock = vrmStageSrc.slice(mapStart, mapEnd);
  for (const clip of new Set([...yuBlock.matchAll(/clip:\s*'([^']+)'/g)].map((m) => m[1]))) {
    const known = YU_CLIPS.includes(clip) || needed.includes(`'${clip}'`);
    assert.ok(known, `clip inconnu reference par un coup de Yu : ${clip}`);
  }
});

test('Yu est un personnage VRM 3D a part entiere (comme Sonya et Charlotte)', () => {
  assert.match(
    vrmStageSrc,
    /SUPPORTED_VRM_CHARS = new Set\(\[[^\]]*'yu'/,
    'yu doit etre dans SUPPORTED_VRM_CHARS'
  );
  assert.match(vrmStageSrc, /if \(charId === 'yu'\) return Boolean\(this\.yuFxReady\)/, 'has3DFXFor(yu)');
  assert.match(vrmStageSrc, /else if \(this\.charId === 'yu'\)/, 'arc attache a la main de Yu');
  assert.match(vrmStageSrc, /_updateYuBow\(f, engine, C\)/, 'arc repositionne chaque frame');
  assert.match(vrmStageSrc, /this\.yuFx3d = new YuFX3DManager/, 'moteur FX 3D de Yu instancie');
  assert.match(vrmStageSrc, /yu_arrow\.glb|YU_ARROW_PATH/, 'fleches GLB chargees');
  assert.match(vrmStageSrc, /yu_bow\.glb|YU_BOW_PATH/, 'arc GLB charge');
  assert.match(vrmStageSrc, /yuFx3d\.update\(/, 'FX 3D de Yu mis a jour dans la boucle de rendu');
  assert.match(vrmStageSrc, /yuFx3d\.ingestEvents\(/, 'evenements de Yu routes vers son moteur FX');
});

test('Yu porte sa fleche lourde dans le dos une fois rechargee (masque Ours)', () => {
  assert.match(vrmStageSrc, /createHeavyArrowProp()/, 'prop 3D de la fleche lourde cree');
  assert.match(vrmStageSrc, /createFallbackHeavyArrowProp/, 'repli procedural si le GLB manque');
  assert.match(vrmStageSrc, /this.heavyArrowProp.visible = charged/, 'visibilite pilotee par la recharge');
  assert.match(vrmStageSrc, /YU_HEAVY_ARROW_RECHARGE_FRAMES/, 'seuil de recharge lu depuis les constantes');
  assert.match(fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8'), /createHeavyArrowProp()/, 'YuFX3DManager expose le prop');
});

test('Yu porte un masque animal modelise sur le visage', () => {
  assert.match(vrmStageSrc, /createMaskProp\('bear'\)/, 'masque 3D cree pour le visage');
  assert.match(vrmStageSrc, /createFallbackMaskProp/, 'repli procedural du masque');
  assert.match(vrmStageSrc, /_updateYuMaskProp\(f, C\)/, 'masque repositionne chaque frame');
  assert.match(vrmStageSrc, /applyMaskToProp/, 'changement de masque sans reallocation');
  assert.match(vrmStageSrc, /getRawBoneNode..head../, "le masque suit l os tete");
  assert.match(vrmStageSrc, /yuMaskProp\.visible = false/, 'cache quand aucun masque');

  const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
  for (const mask of ['bear', 'wolf', 'eagle']) {
    assert.ok(fxSrc.includes(`mask === '${mask}'`), `geometrie propre au masque ${mask}`);
  }
  // Le Renard est la branche par defaut du constructeur de masques
  assert.match(fxSrc, /Renard : oreilles hautes, museau fin/, 'geometrie propre au masque fox');
  // La roue affiche les masques modelises, plus de simples anneaux
  assert.match(fxSrc, /const prop = this\.createMaskProp\(key\)/, 'medaillons = masques 3D');
});

test('Rendu : Yu est couvert par la 3D et ses fleches ne sont plus dessinees en 2D', () => {
  assert.match(rendererSrc, /this\._yuInMatch = /, 'renderer suit la presence de Yu');
  assert.match(rendererSrc, /const yu3D = this\._yuInMatch/, 'ingestEvents prend Yu en compte');
  assert.match(rendererSrc, /const yuFx3D = Boolean/, 'couverture 3D de Yu calculee');
  assert.match(
    rendererSrc,
    /if \(charId === 'yu'\) return yuFx3D;/,
    'isCovered3D renvoie yuFx3D pour Yu'
  );
  assert.match(
    rendererSrc,
    /if \(yuFx3D && typeof proj\.kind === 'string' && proj\.kind\.startsWith\('arrow'\)\)/,
    'les fleches 2D sont sautees quand la 3D de Yu les rend'
  );
  assert.match(rendererSrc, /this\._ensureYuSheet\(\)/, 'la sprite sheet reste le repli 2D');
});

test('index.html charge le moteur FX 3D de Yu et une version de cache a jour', () => {
  assert.match(indexHtml, /src\/vrm_stage\.mjs\?v=\d+/, 'vrm_stage charge avec cache-busting');
  const vrmVersion = Number((indexHtml.match(/src\/vrm_stage\.mjs\?v=(\d+)/) || [])[1]);
  assert.ok(vrmVersion >= 5, `version de vrm_stage.mjs a incrementer (actuelle: ${vrmVersion})`);
  const rendererVersion = Number((indexHtml.match(/src\/renderer\.js\?v=(\d+)/) || [])[1]);
  assert.ok(rendererVersion >= 3, `version de renderer.js a incrementer (actuelle: ${rendererVersion})`);
});
