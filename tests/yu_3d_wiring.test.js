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

// Chaque personnage possede son propre module d'animations : c'est la seule
// source de verite de ses clips de combat.
const CLIP_MODULES = {
  sonya: fs.readFileSync(path.join(ROOT, 'src', 'clips_sonya.mjs'), 'utf8'),
  charlotte: fs.readFileSync(path.join(ROOT, 'src', 'clips_charlotte.mjs'), 'utf8'),
  yu: fs.readFileSync(path.join(ROOT, 'src', 'clips_yu.mjs'), 'utf8'),
};

/** Coups declares dans la table MOVE_CLIP_MAP d'un module personnage. */
function extractMoveKeys(source) {
  const start = source.indexOf('export const MOVE_CLIP_MAP = {');
  assert.ok(start > 0, 'MOVE_CLIP_MAP introuvable');
  const end = source.indexOf('\n};', start);
  assert.ok(end > start, 'fin de MOVE_CLIP_MAP introuvable');
  const keys = new Set();
  for (const line of source.slice(start, end).split('\n')) {
    const match = /^\s{2}([a-z0-9_]+):\s*\{/.exec(line);
    if (match) keys.add(match[1]);
  }
  return keys;
}

/** Clips references par la table MOVE_CLIP_MAP d'un module personnage. */
function extractClipNames(source) {
  const start = source.indexOf('export const MOVE_CLIP_MAP = {');
  const end = source.indexOf('\n};', start);
  const block = source.slice(start, end);
  return [...block.matchAll(/clip:\s*'([^']+)'/g)].map((m) => m[1]);
}

test("Chaque personnage declare ses propres clips dans son module d'animation", () => {
  // vrm_stage ne fabrique plus aucun clip de coup : il agrege les trois modules.
  assert.match(
    vrmStageSrc,
    /const MOVE_MOCAP_MAP = \{ \.\.\.SONYA_MOVE_MAP, \.\.\.CHARLOTTE_MOVE_MAP, \.\.\.YU_MOVE_MAP \}/,
    'MOVE_MOCAP_MAP agrege les trois jeux personnages'
  );
  assert.match(vrmStageSrc, /from '\.\/clips_sonya\.mjs'/, 'Sonya importe son module');
  assert.match(vrmStageSrc, /from '\.\/clips_charlotte\.mjs'/, 'Charlotte importe son module');
  assert.match(vrmStageSrc, /from '\.\/clips_yu\.mjs\?v=\d+'/, 'Yu importe son module (versionne, cache-busting)');
  assert.match(vrmStageSrc, /function createClipsForChar\(charId, vrm\)/, 'fabrique par personnage');
  assert.ok(!vrmStageSrc.includes('createYuBowClips'), 'plus de fabrique de clips mutualisee pour Yu');
  assert.ok(!vrmStageSrc.includes('createCharlotteThrowClips'), 'plus de fabrique de clips mutualisee');

  for (const [charId, src] of Object.entries(CLIP_MODULES)) {
    assert.match(src, /export const MOVE_CLIP_MAP = \{/, `${charId} : table de coups exportee`);
    assert.match(src, /export function create[A-Z][a-zA-Z]*Clips\(vrm\)/, `${charId} : fabrique de clips`);
  }
});

test('Les 33 coups de Yu ont tous un clip dedie, et aucun ne partage de clip', () => {
  const mapped = extractMoveKeys(CLIP_MODULES.yu);
  const yuMoves = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));

  assert.equal(yuMoves.length, 33, 'le moveset de Yu compte 33 entrees');
  const missing = yuMoves.filter((id) => !mapped.has(id));
  assert.deepEqual(missing, [], `coups sans clip VRM : ${missing.join(', ')}`);
  assert.equal(mapped.size, yuMoves.length, 'exactement une entree par coup de Yu');

  const clips = extractClipNames(CLIP_MODULES.yu);
  assert.equal(clips.length, 33, 'un clip declare par coup');
  assert.equal(new Set(clips).size, 33, 'aucun clip partage entre deux coups de Yu');
  for (const clip of clips) {
    assert.ok(clip.startsWith('Yu_'), `clip de Yu mal prefixe : ${clip}`);
    assert.ok(!/Bow_Shoot'|Bow_Shoot_Up'|Sword_Attack|Punch_Jab|Punch_Cross|Spell_Simple_Shoot/.test(clip), `clip mocap partage reintroduit : ${clip}`);
  }
});

test("Sonya et Charlotte ont elles aussi un clip unique par coup", () => {
  for (const [charId, src] of Object.entries({ sonya: CLIP_MODULES.sonya, charlotte: CLIP_MODULES.charlotte })) {
    const moves = Object.keys(MOVES).filter((id) => id.startsWith(`${charId}_`));
    const mapped = extractMoveKeys(src);
    const missing = moves.filter((id) => !mapped.has(id));
    assert.deepEqual(missing, [], `${charId} : coups sans clip (${missing.join(', ')})`);
    const clips = extractClipNames(src);
    assert.equal(new Set(clips).size, clips.length, `${charId} : aucun clip partage entre deux coups`);
    for (const clip of clips) {
      assert.ok(
        !/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot|Push_Loop|Dance_Loop)$/.test(clip),
        `${charId} : clip mocap generique reutilise (${clip})`
      );
    }
  }
});

test("Aucun clip de combat n'est partage entre deux personnages", () => {
  const sets = Object.entries(CLIP_MODULES).map(([charId, src]) => [charId, new Set(extractClipNames(src))]);
  for (let i = 0; i < sets.length; i++) {
    for (let j = i + 1; j < sets.length; j++) {
      const [aId, a] = sets[i];
      const [bId, b] = sets[j];
      const shared = [...a].filter((clip) => b.has(clip));
      assert.deepEqual(shared, [], `${aId} et ${bId} partagent : ${shared.join(', ')}`);
    }
  }
  // Et aucun clip de combat ne vient de la librairie mocap commune.
  const allClips = sets.flatMap(([, set]) => [...set]);
  for (const clip of allClips) {
    assert.ok(
      !/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot)$/.test(clip),
      `clip mocap generique utilise comme coup : ${clip}`
    );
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
  assert.match(
    rendererSrc,
    /if \(!yuFx3D && typeof Fighters2D\.drawYuEntities === 'function'\) \{/,
    "quand la 3D de Yu est active, les entites Renard 2D ne sont JAMAIS dessinees (aucun doublon)"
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

test('FX 3D de Yu : sens vertical, roue cardinale, mirage indiscernable, entites Renard, style neutre', () => {
  const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');

  // 1. Sens vertical des fleches : vy moteur (vers le bas) inverse pour Three.js (+Y vers le haut)
  assert.match(
    fxSrc,
    /Math\.atan2\(-\(p\.vy \|\| 0\), p\.vx \|\| 1\)/,
    'la pluie de fleches pique vers le sol et les tirs vers le ciel montent'
  );
  assert.ok(!fxSrc.includes('Math.atan2(p.vy || 0, p.vx || 1)'), 'ancienne orientation (vy non inverse) supprimee');

  // 2. Roue des masques alignee sur YU_MASK_WHEEL_SLOTS (0 en haut, puis horaire)
  assert.match(
    fxSrc,
    /const angle = Math\.PI \/ 2 - \(m \/ wheel\.rings\.length\) \* Math\.PI \* 2/,
    'Ours en haut, Loup a droite, Aigle en bas, Renard a gauche'
  );

  // 3. Mix-up du Tir Mirage : aucune illusion reperable (echelle identique, opacite >= 0,92)
  assert.ok(!fxSrc.includes('illusion ? 0.38'), 'plus de fausses fleches translucides');
  assert.ok(!fxSrc.includes('illusion ? 0.8 : 1'), 'plus de fausses fleches reduites');
  assert.match(fxSrc, /entry\.root\.scale\.setScalar\(baseScale\)/, 'meme echelle que les vraies fleches');
  assert.match(
    fxSrc,
    /Math\.max\(0\.92, Math\.min\(1, 0\.95 \+ 0\.03 \* shimmer\)\)/,
    'opacite quasi pleine avec un scintillement infime'
  );

  // 4. Entites du masque Renard : PLUS AUCUN bonhomme en capsules — uniquement des
  // anneaux d'aura orange pre-alloues au sol (les corps sont de vrais clones VRM 3D)
  assert.match(fxSrc, /_initFoxEntities\(\) \{/, 'anneaux pre-alloues (zero GC en combat)');
  assert.match(fxSrc, /this\._syncFoxEntities\(engine, C\)/, 'appelee depuis update()');
  assert.match(fxSrc, /group\.name = 'YuFoxAura3D'/, "anneaux d'aura orange au sol");
  assert.match(fxSrc, /this\._ringGeo/, "geometrie d'anneau partagee");
  const foxStart = fxSrc.indexOf('Entites du masque Renard');
  const foxEnd = fxSrc.indexOf('_initEagleMarks() {');
  const foxSection = foxStart > 0 && foxEnd > foxStart ? fxSrc.slice(foxStart, foxEnd) : '';
  assert.ok(foxSection.length > 0, 'section des entites Renard isolee');
  assert.ok(!foxSection.includes('CapsuleGeometry'), 'plus de torse/membres en capsules');
  assert.ok(!foxSection.includes('SphereGeometry'), 'plus de tete en sphere');
  assert.ok(!foxSection.includes('TorusGeometry'), "plus d'arc fantome en torus");
  assert.ok(!foxSection.includes('createMaskProp'), 'plus de masque porte par une silhouette');
  assert.ok(!fxSrc.includes('f.x - facing * 54'), 'le double ne suit plus les deplacements de Yu');
  for (const ev of [
    'yu_clone_spawn',
    'yu_decoy_spawn',
    'yu_decoy_burst',
    'yu_ghost_spawn',
    'yu_ghost_stun',
    'yu_mask_needed',
  ]) {
    assert.ok(fxSrc.includes(`case '${ev}'`), `${ev} traite par ingestEvents`);
  }

  // 5. Style neutre « sans masque » partout ou le masque est resolu
  assert.match(fxSrc, /const NORMAL_MASK = 'normal'/, 'constante du style neutre');
  assert.match(fxSrc, /normal: 0xe2e8f0/, 'acier clair #e2e8f0');
  assert.match(fxSrc, /normal: \{ scale: 1\.0, trailWidth: 0\.03 \}/, 'style de vol neutre');
  assert.match(fxSrc, /STYLE_KEYS\.indexOf\(p\.yuMask\) >= 0/, 'maskOfProjectile accepte normal');
  assert.match(fxSrc, /const next = STYLE_KEYS\.indexOf\(mask\) >= 0 \? mask : 'bear'/, 'applyBowMask accepte normal');
  // « sans masque » + GLB charges : le VRAI modele Blender re-teint bois naturel
  // (repli procedural uniquement si yu_bow.glb / yu_arrow.glb manquent)
  assert.match(fxSrc, /const glbBow =/, 'cascade des templates Blender pour l arc neutre');
  assert.match(fxSrc, /const glbArrow =/, 'cascade des templates Blender pour la fleche neutre');
  assert.match(fxSrc, /if \(neutral && tpl\) this\._tintNeutralBow\(arc\)/, 'arc Blender re-teint bois naturel');
  assert.match(fxSrc, /if \(neutral && tpl\) this\._tintNeutralArrow\(body\)/, 'fleche Blender re-teinte');
  assert.match(fxSrc, /_buildProceduralBow\(mask\)/, 'repli procedural de l arc si le GLB manque');
  assert.match(fxSrc, /0x9c7344/, 'bois naturel chaud #9c7344');
  assert.match(fxSrc, /0xe5dec9/, 'corde lin clair #e5dec9');
  assert.match(fxSrc, /0xcbd5e1/, 'garnitures acier #cbd5e1');
});

test('vrm_stage : style normal sans masque, masque aligne sur le repere de l os head, fleche encochee sur la corde', () => {
  // 5. Sans masque (yuMask < 0) : style neutre, mais init constructeur toujours 'bear'
  assert.match(vrmStageSrc, /const mask = wornMask \? masks\[maskIndex\] : 'normal'/, 'style normal sans masque');
  assert.match(vrmStageSrc, /applyBowMask\(this\.bowProp, mask\)/, "l'arc suit le masque resolu");
  assert.match(vrmStageSrc, /createBowProp\('bear'\)/, "initialisation constructeur en 'bear'");

  // Masque aligne DIRECTEMENT dans le repere reel de l'os head : plus d'annulation
  // du yaw du pivot (l'ancien bug posait le masque sur la joue, face camera)
  assert.ok(
    !vrmStageSrc.includes('-this.currentYaw + facing'),
    "l'annulation du yaw du pivot (-this.currentYaw) est supprimee"
  );
  assert.match(vrmStageSrc, /headBone\.getWorldQuaternion\(this\._tmpHeadQuat\)/, 'orientation reelle de la tete');
  assert.match(
    vrmStageSrc,
    /this\.pivot\.getWorldQuaternion\(this\._tmpPivotQuat\)\.invert\(\)/,
    'orientation convertie dans le repere du pivot'
  );
  assert.match(
    vrmStageSrc,
    /this\._tmpHeadQuat\.premultiply\(this\._tmpPivotQuat\)/,
    'le quaternion du masque EST le repere de l os head dans le pivot'
  );
  assert.match(vrmStageSrc, /headBone\.getWorldPosition\(this\._tmpMaskPos\)/, 'position reelle de la tete');
  assert.match(vrmStageSrc, /YU_MASK_FACE_FWD_M/, 'decalage avant vers le visage (axe +Z local de la tete)');
  assert.match(vrmStageSrc, /YU_MASK_FACE_UP_M/, 'decalage haut vers le nez/les yeux (axe +Y local de la tete)');

  // 6. Fleche encochee pendant l'armement, entre les mains, teintee selon le masque
  assert.match(vrmStageSrc, /this\.nockedArrowProp = this\._yuFx3d/, 'prop de fleche encochee cree');
  assert.match(vrmStageSrc, /createArrowProp\('normal'\)/, 'teinte neutre par defaut');
  assert.match(vrmStageSrc, /_updateYuNockedArrow\(f, atk, cfg, mask\)/, 'mise a jour chaque frame');
  assert.match(vrmStageSrc, /cfg\.bowDraw && f\.stateFrame < atk\.startup/, 'visible pendant le startup seulement');
  assert.match(
    vrmStageSrc,
    /setFromUnitVectors\(this\._nockAxis, this\._tmpNockB\)/,
    'alignee sur le vecteur rightHand -> leftHand'
  );
});

test('Cache-busting 3D a jour : yu_fx3d.mjs?v=6 dans vrm_stage, vrm_stage.mjs?v=14 dans index.html', () => {
  assert.match(vrmStageSrc, /from '\.\/yu_fx3d\.mjs\?v=6'/, 'version de yu_fx3d.mjs incrementee');
  assert.ok(!vrmStageSrc.includes("yu_fx3d.mjs?v=5"), 'ancienne version de yu_fx3d.mjs supprimee');
  const vrmVersion = Number((indexHtml.match(/src\/vrm_stage\.mjs\?v=(\d+)/) || [])[1]);
  assert.ok(vrmVersion >= 14, `version de vrm_stage.mjs a incrementer (actuelle: ${vrmVersion})`);
  const rendererVersion = Number((indexHtml.match(/src\/renderer\.js\?v=(\d+)/) || [])[1]);
  assert.ok(rendererVersion >= 6, `version de renderer.js a incrementer (actuelle: ${rendererVersion})`);
});

test('Lot C : vrais clones VRM orange du masque Renard dans vrm_stage (pattern Charles)', () => {
  // Chargement paresseux CALQUE sur _ensureDoubleActor : buffer YUV1 deja en cache
  assert.match(vrmStageSrc, /_ensureYuFoxActors\(slot\) \{/, 'chargement paresseux des 3 clones');
  assert.match(
    vrmStageSrc,
    /this\._getVrmArrayBuffer\(MODEL_PATHS\.yu, null, MODEL_FALLBACK_PATHS\.yu\)/,
    'reutilise le buffer VRM de Yu (aucun re-telechargement reseau)'
  );
  assert.match(
    vrmStageSrc,
    /if \(charId === 'yu'\) this\._ensureYuFoxActors\(slot\);/,
    'declenche par renderFrame des qu un yu joue'
  );
  assert.match(
    vrmStageSrc,
    /if \(p1CharId === 'yu'\) this\._ensureYuFoxActors\('p1'\);/,
    'precharge des la selection du matchup'
  );
  assert.match(vrmStageSrc, /export \{ VRMFighterActor, VRMYuFoxCloneActor, UAL_TO_VRM_BONES \};/, 'classe exportee');

  // Materiau hologramme orange transparent EXACT sur tous les meshes des clones
  assert.match(vrmStageSrc, /const YU_CLONE_HOLO = \{/, 'constante du hologramme orange');
  assert.match(vrmStageSrc, /color: 0xf97316/, 'orange #f97316');
  assert.match(vrmStageSrc, /emissive: 0xea580c/, 'emissive #ea580c');
  assert.match(vrmStageSrc, /emissiveIntensity: 0\.65/, 'emissiveIntensity 0.65');
  assert.match(vrmStageSrc, /opacity: 0\.52/, 'opacite 0.52');
  assert.match(
    vrmStageSrc,
    /vrm\.scene\.traverse\(\(obj\) => \{\s*if \(obj\.isMesh\) obj\.material = this\.holoMat;/,
    'applique a TOUS les meshes du clone'
  );
  assert.match(vrmStageSrc, /transparent: true,\s*opacity: YU_CLONE_HOLO\.opacity,\s*depthWrite: false/, 'transparent sans depthWrite');

  // Arc orange transparent en main gauche + masque Renard sur le visage
  assert.match(vrmStageSrc, /this\.bowProp = yuFx3d \? yuFx3d\.createBowProp\('fox'\)/, 'arc Renard tenu');
  assert.match(vrmStageSrc, /this\.maskProp = yuFx3d \? yuFx3d\.createMaskProp\('fox'\)/, 'masque Renard porte');

  // Placement des 3 entites : (x, y) moteur + facing de l'entite, jamais f.x
  assert.match(vrmStageSrc, /trio\.clone\.showAt\(\s*clone\.x,\s*clone\.y,/, 'clone de feinte a (clone.x, clone.y)');
  assert.match(vrmStageSrc, /trio\.decoy\.showAt\(\s*decoy\.x,\s*decoy\.y,\s*decoy\.facing/, 'leurre a (decoy.x, decoy.y) selon decoy.facing');
  assert.match(vrmStageSrc, /trio\.ghost\.showAt\(\s*ghost\.x,\s*ghost\.y,\s*ghost\.facing/, 'double IMMOBILE a (ghost.x, ghost.y) selon ghost.facing');
  assert.ok(!vrmStageSrc.includes('f.x - facing * 54'), 'le double ne suit JAMAIS les deplacements de Yu');
  assert.ok(!vrmStageSrc.includes('f.y - 150'), 'le double ne flotte plus a la position de Yu');

  // Tir du double anime salve par salve sur shotIn
  assert.match(vrmStageSrc, /1 - shotIn \/ Math\.max\(1, interval\)/, 'armement pilote par shotIn');

  // Fondu du clone sur framesLeft + pulse du leurre
  assert.match(vrmStageSrc, /0\.35 \+ 0\.65 \* left/, 'fondu du clone sur framesLeft');
  assert.match(vrmStageSrc, /0\.9 \+ 0\.1 \* Math\.sin\(trio\.decoy\._clock \* 6\.5\)/, 'leger pulse du leurre');

  // Cachage IMMEDIAT : fin de duree / reset / slot non-yu => visible = false
  assert.match(vrmStageSrc, /trio\.clone\.hide\(\)/, 'clone cache des que yuClone disparait');
  assert.match(vrmStageSrc, /trio\.decoy\.hide\(\)/, 'leurre cache des que yuDecoy disparait');
  assert.match(vrmStageSrc, /trio\.ghost\.hide\(\)/, 'double cache des que yuGhost disparait');
  assert.match(vrmStageSrc, /const isYu = Boolean\(f && f\.charId === 'yu'\)/, 'slot non-yu => tout cache');
  assert.match(vrmStageSrc, /this\._syncYuFoxClones\(engine, dt, C\);/, 'synchronise avant chaque rendu');
});

test('Lot B : yu_masks.glb charge au boot et passe au moteur FX de Yu', () => {
  assert.match(vrmStageSrc, /YU_MASKS_PATH = 'assets\/models\/yu_masks\.glb'/, 'chemin des masques declare');
  assert.match(vrmStageSrc, /loadAsync\(YU_MASKS_PATH\)/, 'GLB des masques telecharge au boot');
  assert.match(vrmStageSrc, /yu_masks\.glb indisponible, masques proceduraux/, 'repli propre si le GLB manque');
  assert.match(
    vrmStageSrc,
    /new YuFX3DManager\(this\.scene, yuBowGltf, yuArrowGltf, yuMasksGltf\)/,
    'le GLB des masques est le 4e argument du constructeur'
  );

  const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
  assert.match(fxSrc, /const MASK_MESH_RE = \/\^Mask_\(bear\|wolf\|eagle\|fox\)_\//, 'regex des meshes de masques');
  assert.match(
    fxSrc,
    /this\.maskTemplates = this\._extractMaskGroups\(masksGltf, MASK_MESH_RE\)/,
    'extraction des groupes de masques Blender'
  );
  assert.match(fxSrc, /holder\.add\(template\.clone\(true\)\)/, 'le vrai mesh Blender dans _fillMaskHolder');
  assert.match(fxSrc, /maskReady/, 'drapeau de disponibilite des masques');
  // Le repli procedural reste une coque galbee concave, pas une boule pleine
  assert.match(fxSrc, /SphereGeometry\(1, 22, 12, 0, Math\.PI \* 2, 0, Math\.PI \/ 2\)/, 'repli = calotte hemisphere avant');
  assert.match(fxSrc, /shellGeo\.rotateX\(Math\.PI \/ 2\)/, 'coque orientee face +Z');
});

test('Lot B : roue radiale 2D grise en 4 quartiers dans le HUD, roue 3D masquee', () => {
  const hudSrc = fs.readFileSync(path.join(ROOT, 'src', 'hud.js'), 'utf8');
  assert.match(hudSrc, /function drawYuMaskWheel\(ctx, engine\)/, 'fonction dediee dans le HUD');
  assert.match(hudSrc, /'rgba\(55, 65, 81, 0\.9\)'/, 'disque gris translucide');
  assert.match(hudSrc, /drawYuMaskWheel/, 'exportee par SF.HUD');
  assert.match(hudSrc, /f\.y - 115/, 'centree sur le buste de Yu');
  assert.match(hudSrc, /const R = 62/, 'rayon ~62 px');
  assert.match(hudSrc, /-Math\.PI \/ 4, Math\.PI \/ 4/, 'diagonales nettes a 45 degres et 135 degres');
  assert.match(hudSrc, /#ef4444/, 'croix rouge sur un masque brise');
  assert.match(hudSrc, /'rgba\(2, 6, 12, 0\.55\)'/, 'quartier brise tres assombri');
  assert.match(hudSrc, /'rgba\(255, 255, 255, 0\.7\)'/, 'anneau discret sur le masque porte');

  // Appel en espace monde juste avant drawDebugOverlay, uniquement pour Yu
  assert.match(
    rendererSrc,
    /HUD\.drawYuMaskWheel\(ctx, engine\);/,
    'renderer appelle la roue 2D des masques'
  );
  const wheelCall = rendererSrc.indexOf('HUD.drawYuMaskWheel(ctx, engine);');
  const debugCall = rendererSrc.indexOf('HUD.drawDebugOverlay(ctx, engine);');
  assert.ok(wheelCall > 0 && debugCall > wheelCall, 'la roue est dessinee avant l overlay de debug');

  // La vieille roue 3D flottante est masquee quand la roue 2D est utilisee
  const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
  assert.match(fxSrc, /this\.use2DMaskWheel = true/, 'roue 2D activee par defaut');
  assert.match(
    fxSrc,
    /wheel\.group\.visible = show && !this\.use2DMaskWheel/,
    'roue 3D jamais affichee en meme temps que la roue 2D'
  );
});

test('Lot B : marque au sol d Oeil de l Aigle (sceau runique blanc contractant)', () => {
  const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
  assert.match(fxSrc, /_initEagleMarks\(\) \{/, 'pool de sceaux pre-alloue');
  assert.match(fxSrc, /this\._syncEagleMarks\(engine, C\);/, 'appelee depuis update()');
  assert.match(fxSrc, /C && C\.YU_EAGLE_MARK_DELAY_FRAMES\) \|\| 48/, 'compte a rebours des 48 frames');
  assert.match(fxSrc, /1\.2 - 0\.6 \* p/, 'le sceau se contracte pendant le compte a rebours');
  assert.match(fxSrc, /0\.28 \+ 0\.72 \* p/, 'il brille de plus en plus fort');
  assert.match(fxSrc, /case 'yu_eagle_mark_spawn':/, 'burst blanc a la pose de la marque');
  assert.match(fxSrc, /case 'yu_eagle_mark_strike':/, 'burst blanc a la chute des fleches');
});
