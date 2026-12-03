/**
 * Garde-fous du cablage 3D de Yu : chaque coup de Yu doit avoir une configuration
 * mocap/procedurale dans vrm_stage.mjs, et le rendu 3D doit le traiter comme Sonya
 * et Charlotte (acteur VRM, FX 3D, fleches 3D au lieu du dessin 2D).
 *
 * Ces assertions lisent les sources car vrm_stage.mjs est un module ES (Three.js)
 * et les modules legacy de src/ sont des UMD CommonJS : on verifie donc le contrat,
 * pas le CPU.
 *
 * Porté de tests/yu_3d_wiring.test.js (node:test) vers Vitest.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

/** Charge un module UMD CommonJS legacy (src/*.js) comme le faisait require(). */
const cjsCache = new Map<string, any>();
function loadCjs(file: string): any {
  const resolved = fs.existsSync(file) && fs.statSync(file).isFile() ? file : `${file}.js`;
  if (cjsCache.has(resolved)) return cjsCache.get(resolved);
  const code = fs.readFileSync(resolved, 'utf8');
  const mod: any = { exports: {} };
  cjsCache.set(resolved, mod.exports);
  const req = (p: string) => loadCjs(path.resolve(path.dirname(resolved), p));
  new Function('module', 'exports', 'require', code)(mod, mod.exports, req);
  cjsCache.set(resolved, mod.exports);
  return mod.exports;
}

const MOVES = loadCjs(path.join(ROOT, 'src', 'moves'));

const vrmStageSrc = fs.readFileSync(path.join(ROOT, 'src', 'vrm_stage.mjs'), 'utf8');
const rendererSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// Chaque personnage possede son propre module d'animations : c'est la seule
// source de verite de ses clips de combat.
const CLIP_MODULES: Record<string, string> = {
  sonya: fs.readFileSync(path.join(ROOT, 'src', 'clips_sonya.mjs'), 'utf8'),
  charlotte: fs.readFileSync(path.join(ROOT, 'src', 'clips_charlotte.mjs'), 'utf8'),
  yu: fs.readFileSync(path.join(ROOT, 'src', 'clips_yu.mjs'), 'utf8'),
};

/** Coups declares dans la table MOVE_CLIP_MAP d'un module personnage. */
function extractMoveKeys(source: string) {
  const start = source.indexOf('export const MOVE_CLIP_MAP = {');
  expect(start).toBeGreaterThan(0);
  const end = source.indexOf('\n};', start);
  expect(end).toBeGreaterThan(start);
  const keys = new Set<string>();
  for (const line of source.slice(start, end).split('\n')) {
    const match = /^\s{2}([a-z0-9_]+):\s*\{/.exec(line);
    if (match) keys.add(match[1]);
  }
  return keys;
}

/** Clips references par la table MOVE_CLIP_MAP d'un module personnage. */
function extractClipNames(source: string) {
  const start = source.indexOf('export const MOVE_CLIP_MAP = {');
  const end = source.indexOf('\n};', start);
  const block = source.slice(start, end);
  return [...block.matchAll(/clip:\s*'([^']+)'/g)].map((m) => m[1]);
}

describe('Yu 3D — modules de clips par personnage', () => {
  it("Chaque personnage declare ses propres clips dans son module d'animation", () => {
    // vrm_stage ne fabrique plus aucun clip de coup : il agrege les trois modules.
    expect(vrmStageSrc).toMatch(
      /const MOVE_MOCAP_MAP = \{ \.\.\.SONYA_MOVE_MAP, \.\.\.CHARLOTTE_MOVE_MAP, \.\.\.YU_MOVE_MAP \}/
    );
    expect(vrmStageSrc).toMatch(/from '\.\/clips_sonya\.mjs'/);
    expect(vrmStageSrc).toMatch(/from '\.\/clips_charlotte\.mjs'/);
    expect(vrmStageSrc).toMatch(/from '\.\/clips_yu\.mjs\?v=\d+'/);
    expect(vrmStageSrc).toMatch(/function createClipsForChar\(charId, vrm\)/);
    expect(vrmStageSrc.includes('createYuBowClips')).toBe(false);
    expect(vrmStageSrc.includes('createCharlotteThrowClips')).toBe(false);

    for (const [charId, src] of Object.entries(CLIP_MODULES)) {
      expect(src).toMatch(/export const MOVE_CLIP_MAP = \{/);
      expect(src).toMatch(/export function create[A-Z][a-zA-Z]*Clips\(vrm\)/);
    }
  });

  it('Les 33 coups de Yu ont tous un clip dedie, et aucun ne partage de clip', () => {
    const mapped = extractMoveKeys(CLIP_MODULES.yu);
    const yuMoves = Object.keys(MOVES).filter((id) => id.startsWith('yu_'));

    expect(yuMoves).toHaveLength(33);
    const missing = yuMoves.filter((id) => !mapped.has(id));
    expect(missing).toEqual([]);
    expect(mapped.size).toBe(yuMoves.length);

    const clips = extractClipNames(CLIP_MODULES.yu);
    expect(clips).toHaveLength(33);
    expect(new Set(clips).size).toBe(33);
    for (const clip of clips) {
      expect(clip.startsWith('Yu_')).toBeTruthy();
      expect(/Bow_Shoot'|Bow_Shoot_Up'|Sword_Attack|Punch_Jab|Punch_Cross|Spell_Simple_Shoot/.test(clip)).toBe(false);
    }
  });

  it("Sonya et Charlotte ont elles aussi un clip unique par coup", () => {
    for (const [charId, src] of Object.entries({ sonya: CLIP_MODULES.sonya, charlotte: CLIP_MODULES.charlotte })) {
      const moves = Object.keys(MOVES).filter((id) => id.startsWith(`${charId}_`));
      const mapped = extractMoveKeys(src);
      const missing = moves.filter((id) => !mapped.has(id));
      expect(missing).toEqual([]);
      const clips = extractClipNames(src);
      expect(new Set(clips).size).toBe(clips.length);
      for (const clip of clips) {
        expect(/^(Punch_Jab|Punch_Cross|Sword_Attack|Spell_Simple_Shoot|Push_Loop|Dance_Loop)$/.test(clip)).toBe(false);
      }
    }
  });

  it("Aucun clip de combat n'est partage entre deux personnages", () => {
    const sets = Object.entries(CLIP_MODULES).map(([charId, src]) => [charId, new Set(extractClipNames(src))] as const);
    for (let i = 0; i < sets.length; i++) {
      for (let j = i + 1; j < sets.length; j++) {
        const [aId, a] = sets[i];
        const [bId, b] = sets[j];
        const shared = [...a].filter((clip) => b.has(clip));
        expect(shared).toEqual([]);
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
    expect(vrmStageSrc).toMatch(/SUPPORTED_VRM_CHARS = new Set\(\[[^\]]*'yu'/);
    expect(vrmStageSrc).toMatch(/if \(charId === 'yu'\) return Boolean\(this\.yuFxReady\)/);
    expect(vrmStageSrc).toMatch(/else if \(this\.charId === 'yu'\)/);
    expect(vrmStageSrc).toMatch(/_updateYuBow\(f, engine, C\)/);
    expect(vrmStageSrc).toMatch(/this\.yuFx3d = new YuFX3DManager/);
    expect(vrmStageSrc).toMatch(/yu_arrow\.glb|YU_ARROW_PATH/);
    expect(vrmStageSrc).toMatch(/yu_bow\.glb|YU_BOW_PATH/);
    expect(vrmStageSrc).toMatch(/yuFx3d\.update\(/);
    expect(vrmStageSrc).toMatch(/yuFx3d\.ingestEvents\(/);
  });

  it('Yu porte sa fleche lourde dans le dos une fois rechargee (masque Ours)', () => {
    expect(vrmStageSrc).toMatch(/createHeavyArrowProp\(\)/);
    expect(vrmStageSrc).toMatch(/createFallbackHeavyArrowProp/);
    expect(vrmStageSrc).toMatch(/this\.heavyArrowProp\.visible = charged/);
    expect(vrmStageSrc).toMatch(/YU_HEAVY_ARROW_RECHARGE_FRAMES/);
    expect(fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8')).toMatch(/createHeavyArrowProp\(\)/);
  });

  it('Yu porte un masque animal modelise sur le visage', () => {
    expect(vrmStageSrc).toMatch(/createMaskProp\('bear'\)/);
    expect(vrmStageSrc).toMatch(/createFallbackMaskProp/);
    expect(vrmStageSrc).toMatch(/_updateYuMaskProp\(f, C\)/);
    expect(vrmStageSrc).toMatch(/applyMaskToProp/);
    expect(vrmStageSrc).toMatch(/getRawBoneNode..head../);
    expect(vrmStageSrc).toMatch(/yuMaskProp\.visible = false/);

    const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
    for (const mask of ['bear', 'wolf', 'eagle']) {
      expect(fxSrc.includes(`mask === '${mask}'`)).toBeTruthy();
    }
    // Le Renard est la branche par defaut du constructeur de masques
    expect(fxSrc).toMatch(/Renard : oreilles hautes, museau fin/);
    // La roue affiche les masques modelises, plus de simples anneaux
    expect(fxSrc).toMatch(/const prop = this\.createMaskProp\(key\)/);
  });

  it('Rendu : Yu est couvert par la 3D et ses fleches ne sont plus dessinees en 2D', () => {
    expect(rendererSrc).toMatch(/this\._yuInMatch = /);
    expect(rendererSrc).toMatch(/const yu3D = this\._yuInMatch/);
    expect(rendererSrc).toMatch(/const yuFx3D = Boolean/);
    expect(rendererSrc).toMatch(/if \(charId === 'yu'\) return yuFx3D;/);
    expect(rendererSrc).toMatch(
      /if \(yuFx3D && typeof proj\.kind === 'string' && proj\.kind\.startsWith\('arrow'\)\)/
    );
    expect(rendererSrc).toMatch(
      /if \(!yuFx3D && typeof Fighters2D\.drawYuEntities === 'function'\) \{/
    );
    expect(rendererSrc).toMatch(/this\._ensureYuSheet\(\)/);
  });

  it('index.html charge le graphe 3D de Yu via main.ts, avec cache-busting a jour', () => {
    // Depuis la migration Vite, index.html ne reference plus chaque fichier avec
    // ?v= : il charge l'entry /src/main.ts et le cache-busting 3D vit dans les
    // imports versionnes de vrm_stage.mjs (ex: yu_fx3d.mjs?v=6).
    expect(indexHtml).toMatch(/<script type="module" src="\/src\/main\.ts"><\/script>/);
    expect(vrmStageSrc).toMatch(/from '\.\/yu_fx3d\.mjs\?v=\d+'/);
    const fxVersion = Number((vrmStageSrc.match(/from '\.\/yu_fx3d\.mjs\?v=(\d+)'/) || [])[1]);
    expect(fxVersion).toBeGreaterThanOrEqual(6);
    const clipsYuVersion = Number((vrmStageSrc.match(/from '\.\/clips_yu\.mjs\?v=(\d+)'/) || [])[1]);
    expect(clipsYuVersion).toBeGreaterThanOrEqual(2);
  });
});

describe('Yu 3D — moteur FX 3D (yu_fx3d.mjs) et vrm_stage', () => {
  it('FX 3D de Yu : sens vertical, roue cardinale, mirage indiscernable, entites Renard, style neutre', () => {
    const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');

    // 1. Sens vertical des fleches : vy moteur (vers le bas) inverse pour Three.js (+Y vers le haut)
    expect(fxSrc).toMatch(/Math\.atan2\(-\(p\.vy \|\| 0\), p\.vx \|\| 1\)/);
    expect(fxSrc.includes('Math.atan2(p.vy || 0, p.vx || 1)')).toBe(false);

    // 2. Roue des masques alignee sur YU_MASK_WHEEL_SLOTS (0 en haut, puis horaire)
    expect(fxSrc).toMatch(
      /const angle = Math\.PI \/ 2 - \(m \/ wheel\.rings\.length\) \* Math\.PI \* 2/
    );

    // 3. Mix-up du Tir Mirage : aucune illusion reperable (echelle identique, opacite >= 0,92)
    expect(fxSrc.includes('illusion ? 0.38')).toBe(false);
    expect(fxSrc.includes('illusion ? 0.8 : 1')).toBe(false);
    expect(fxSrc).toMatch(/entry\.root\.scale\.setScalar\(baseScale\)/);
    expect(fxSrc).toMatch(/Math\.max\(0\.92, Math\.min\(1, 0\.95 \+ 0\.03 \* shimmer\)\)/);

    // 4. Entites du masque Renard : PLUS AUCUN bonhomme en capsules — uniquement des
    // anneaux d'aura orange pre-alloues au sol (les corps sont de vrais clones VRM 3D)
    expect(fxSrc).toMatch(/_initFoxEntities\(\) \{/);
    expect(fxSrc).toMatch(/this\._syncFoxEntities\(engine, C\)/);
    expect(fxSrc).toMatch(/group\.name = 'YuFoxAura3D'/);
    expect(fxSrc).toMatch(/this\._ringGeo/);
    const foxStart = fxSrc.indexOf('Entites du masque Renard');
    const foxEnd = fxSrc.indexOf('_initEagleMarks() {');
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
      expect(fxSrc.includes(`case '${ev}'`)).toBeTruthy();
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

  it('vrm_stage : style normal sans masque, masque aligne sur le repere de l os head, fleche encochee sur la corde', () => {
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
    expect(vrmStageSrc).toMatch(/this\.nockedArrowProp = this\._yuFx3d/);
    expect(vrmStageSrc).toMatch(/createArrowProp\('normal'\)/);
    expect(vrmStageSrc).toMatch(/_updateYuNockedArrow\(f, atk, cfg, mask\)/);
    expect(vrmStageSrc).toMatch(/cfg\.bowDraw && f\.stateFrame < atk\.startup/);
    expect(vrmStageSrc).toMatch(/setFromUnitVectors\(this\._nockAxis, this\._tmpNockB\)/);
  });
});

describe('Yu 3D — cache-busting, clones Renard, masques GLB, roue 2D, marque Aigle', () => {
  it('Cache-busting 3D a jour : yu_fx3d.mjs?v=6 dans vrm_stage, entry Vite main.ts dans index.html', () => {
    expect(vrmStageSrc).toMatch(/from '\.\/yu_fx3d\.mjs\?v=6'/);
    expect(vrmStageSrc.includes("yu_fx3d.mjs?v=5")).toBe(false);
    // index.html charge desormais l'entry Vite (plus de balises <script> par fichier
    // versionnees dans le HTML) ; le cache-busting reste exige dans le graphe 3D.
    expect(indexHtml).toMatch(/<script type="module" src="\/src\/main\.ts"><\/script>/);
    const fxVersion = Number((vrmStageSrc.match(/from '\.\/yu_fx3d\.mjs\?v=(\d+)'/) || [])[1]);
    expect(fxVersion).toBeGreaterThanOrEqual(6);
    const clipsYuVersion = Number((vrmStageSrc.match(/from '\.\/clips_yu\.mjs\?v=(\d+)'/) || [])[1]);
    expect(clipsYuVersion).toBeGreaterThanOrEqual(2);
  });

  it('Lot C : vrais clones VRM orange du masque Renard dans vrm_stage (pattern Charles)', () => {
    // Chargement paresseux CALQUE sur _ensureDoubleActor : buffer YUV1 deja en cache
    expect(vrmStageSrc).toMatch(/_ensureYuFoxActors\(slot\) \{/);
    expect(vrmStageSrc).toMatch(
      /this\._getVrmArrayBuffer\(MODEL_PATHS\.yu, null, MODEL_FALLBACK_PATHS\.yu\)/
    );
    expect(vrmStageSrc).toMatch(/if \(charId === 'yu'\) this\._ensureYuFoxActors\(slot\);/);
    expect(vrmStageSrc).toMatch(/if \(p1CharId === 'yu'\) this\._ensureYuFoxActors\('p1'\);/);
    expect(vrmStageSrc).toMatch(/export \{ VRMFighterActor, VRMYuFoxCloneActor, UAL_TO_VRM_BONES \};/);

    // Materiau hologramme orange transparent EXACT sur tous les meshes des clones
    expect(vrmStageSrc).toMatch(/const YU_CLONE_HOLO = \{/);
    expect(vrmStageSrc).toMatch(/color: 0xf97316/);
    expect(vrmStageSrc).toMatch(/emissive: 0xea580c/);
    expect(vrmStageSrc).toMatch(/emissiveIntensity: 0\.65/);
    expect(vrmStageSrc).toMatch(/opacity: 0\.52/);
    expect(vrmStageSrc).toMatch(/vrm\.scene\.traverse\(\(obj\) => \{\s*if \(obj\.isMesh\) obj\.material = this\.holoMat;/);
    expect(vrmStageSrc).toMatch(/transparent: true,\s*opacity: YU_CLONE_HOLO\.opacity,\s*depthWrite: false/);

    // Arc orange transparent en main gauche + masque Renard sur le visage
    expect(vrmStageSrc).toMatch(/this\.bowProp = yuFx3d \? yuFx3d\.createBowProp\('fox'\)/);
    expect(vrmStageSrc).toMatch(/this\.maskProp = yuFx3d \? yuFx3d\.createMaskProp\('fox'\)/);

    // Placement des 3 entites : (x, y) moteur + facing de l'entite, jamais f.x
    expect(vrmStageSrc).toMatch(/trio\.clone\.showAt\(\s*clone\.x,\s*clone\.y,/);
    expect(vrmStageSrc).toMatch(/trio\.decoy\.showAt\(\s*decoy\.x,\s*decoy\.y,\s*decoy\.facing/);
    expect(vrmStageSrc).toMatch(/trio\.ghost\.showAt\(\s*ghost\.x,\s*ghost\.y,\s*ghost\.facing/);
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

    const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
    expect(fxSrc).toMatch(/const MASK_MESH_RE = \/\^Mask_\(bear\|wolf\|eagle\|fox\)_\//);
    expect(fxSrc).toMatch(/this\.maskTemplates = this\._extractMaskGroups\(masksGltf, MASK_MESH_RE\)/);
    expect(fxSrc).toMatch(/holder\.add\(template\.clone\(true\)\)/);
    expect(fxSrc).toMatch(/maskReady/);
    // Le repli procedural reste une coque galbee concave, pas une boule pleine
    expect(fxSrc).toMatch(/SphereGeometry\(1, 22, 12, 0, Math\.PI \* 2, 0, Math\.PI \/ 2\)/);
    expect(fxSrc).toMatch(/shellGeo\.rotateX\(Math\.PI \/ 2\)/);
  });

  it('Lot B : roue radiale 2D grise en 4 quartiers dans le HUD, roue 3D masquee', () => {
    const hudSrc = fs.readFileSync(path.join(ROOT, 'src', 'hud.js'), 'utf8');
    expect(hudSrc).toMatch(/function drawYuMaskWheel\(ctx, engine\)/);
    expect(hudSrc).toMatch(/'rgba\(55, 65, 81, 0\.9\)'/);
    expect(hudSrc).toMatch(/drawYuMaskWheel/);
    expect(hudSrc).toMatch(/f\.y - 115/);
    expect(hudSrc).toMatch(/const R = 62/);
    expect(hudSrc).toMatch(/-Math\.PI \/ 4, Math\.PI \/ 4/);
    expect(hudSrc).toMatch(/#ef4444/);
    expect(hudSrc).toMatch(/'rgba\(2, 6, 12, 0\.55\)'/);
    expect(hudSrc).toMatch(/'rgba\(255, 255, 255, 0\.7\)'/);

    // Appel en espace monde juste avant drawDebugOverlay, uniquement pour Yu
    expect(rendererSrc).toMatch(/HUD\.drawYuMaskWheel\(ctx, engine\);/);
    const wheelCall = rendererSrc.indexOf('HUD.drawYuMaskWheel(ctx, engine);');
    const debugCall = rendererSrc.indexOf('HUD.drawDebugOverlay(ctx, engine);');
    expect(wheelCall).toBeGreaterThan(0);
    expect(debugCall).toBeGreaterThan(wheelCall);

    // La vieille roue 3D flottante est masquee quand la roue 2D est utilisee
    const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
    expect(fxSrc).toMatch(/this\.use2DMaskWheel = true/);
    expect(fxSrc).toMatch(/wheel\.group\.visible = show && !this\.use2DMaskWheel/);
  });

  it("Lot B : marque au sol d Oeil de l Aigle (sceau runique blanc contractant)", () => {
    const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
    expect(fxSrc).toMatch(/_initEagleMarks\(\) \{/);
    expect(fxSrc).toMatch(/this\._syncEagleMarks\(engine, C\);/);
    expect(fxSrc).toMatch(/C && C\.YU_EAGLE_MARK_DELAY_FRAMES\) \|\| 48/);
    expect(fxSrc).toMatch(/1\.2 - 0\.6 \* p/);
    expect(fxSrc).toMatch(/0\.28 \+ 0\.72 \* p/);
    expect(fxSrc).toMatch(/case 'yu_eagle_mark_spawn':/);
    expect(fxSrc).toMatch(/case 'yu_eagle_mark_strike':/);
  });
});
