/**
 * Tests du moteur FX 3D de Yu (arc + fleches Blender par masque animal) — port Vitest.
 * Aucun DOM requis : Three.js et GLTFLoader tournent en Node, les GLB sont lus du disque.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

import { YuFX3DManager, MASK_KEYS, maskOfProjectile } from '../src/yu_fx3d.mjs';

await MeshoptDecoder.ready;

const ROOT = path.resolve(import.meta.dirname, '..');

// Constantes minimales esperaes par le manager (les tests integration utilisent REAL_C).
const C = { STAGE_WIDTH: 960, GROUND_Y: 460 };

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
const REAL_C = SF.CONSTANTS;
const { FightEngine, emptyInput } = SF.Engine;

function readGlb(relPath: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
}

async function loadGlb(relPath: string): Promise<any> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader.parseAsync(readGlb(relPath), '') as Promise<any>;
}

function sizeOf(object3d: THREE.Object3D): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(object3d);
  return box.getSize(new THREE.Vector3());
}

function centerOf(object3d: THREE.Object3D): THREE.Vector3 {
  const box = new THREE.Box3().setFromObject(object3d);
  return box.getCenter(new THREE.Vector3());
}

describe('YuFX3DManager (moteur FX 3D de Yu)', () => {
  it('GLB Blender : un arc et une fleche complets par masque animal', async () => {
    const bow = await loadGlb('public/assets/models/yu_bow.glb');
    const arrow = await loadGlb('public/assets/models/yu_arrow.glb');
    const mgr = new YuFX3DManager(new THREE.Scene(), bow, arrow);

    expect(mgr.bowReady, 'arc Blender charge').toBe(true);
    expect(mgr.arrowReady, 'fleche Blender chargee').toBe(true);

    for (const mask of MASK_KEYS) {
      expect(mgr.bowTemplates[mask], `arc ${mask} present`).toBeTruthy();
      expect(mgr.bowTemplates[mask].children.length >= 12, `arc ${mask} complet`).toBe(true);
      expect(mgr.arrowTemplates[mask], `fleche ${mask} presente`).toBeTruthy();
      // Hampe + pointe + encoche (les plumes du GLB mal pivotees sont ecartees)
      expect(mgr.arrowTemplates[mask].children.length, `fleche ${mask} : 3 meshes utiles`).toBe(3);
    }
  });

  it("Arc tenu en main : vertical, courbure vers l'avant, poignee a l'origine", async () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), await loadGlb('public/assets/models/yu_bow.glb'), null);
    const bow = mgr.createBowProp('bear');
    const size = sizeOf(bow);
    const center = centerOf(bow);

    expect(size.y > 1.3 && size.y < 1.8, `hauteur d'arc realiste (${size.y.toFixed(2)} m)`).toBe(true);
    expect(size.x < 0.2, `arc fin en largeur (${size.x.toFixed(2)} m)`).toBe(true);
    expect(size.z > 0.15, `courbure visible en profondeur (${size.z.toFixed(2)} m)`).toBe(true);
    expect(Math.abs(center.x) < 0.08, 'poignee centree sur la main en X').toBe(true);
    expect(center.z > 0, "la courbure part vers l'avant (+Z)").toBe(true);
  });

  it("Changement de masque : echange la geometrie de l'arc sans recreer le prop", async () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), await loadGlb('public/assets/models/yu_bow.glb'), null);
    const bow = mgr.createBowProp('bear');
    const before = bowMeshCount(bow);

    mgr.applyBowMask(bow, 'eagle');
    expect(bow.userData.yuMask).toBe('eagle');
    const after = bowMeshCount(bow);
    expect(before, "le masque Aigle a plus de decorations que l'Ours").not.toBe(after);

    // Reappliquer le meme masque ne reconstruit rien (zero travail par frame)
    const same = bow.children[0];
    mgr.applyBowMask(bow, 'eagle');
    expect(bow.children[0]).toBe(same);
  });

  it('Fleche 3D : pointe vers +X et de longueur realiste', async () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, await loadGlb('public/assets/models/yu_arrow.glb'));
    const arrow = mgr.createArrowProp('wolf');
    const size = sizeOf(arrow);

    expect(size.x > 0.45 && size.x < 0.85, `longueur de fleche (${size.x.toFixed(2)} m)`).toBe(true);
    expect(size.y < 0.12 && size.z < 0.12, 'hampe fine en section').toBe(true);

    arrow.updateMatrixWorld(true);
    const tip = arrow.getObjectByName('Arr_wolf_tip');
    expect(tip, 'pointe presente').toBeTruthy();
    const tipPos = new THREE.Vector3();
    tip.getWorldPosition(tipPos);
    expect(tipPos.x > 0.15, `la pointe est bien du cote +X (${tipPos.x.toFixed(2)})`).toBe(true);
  });

  it('Repli procedural : meme interface et memes proportions sans GLB', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    expect(mgr.bowReady).toBe(false);
    const bow = mgr.createBowProp('fox');
    const arrow = mgr.createArrowProp('fox');

    const bowSize = sizeOf(bow);
    expect(bowSize.y > 1.3).toBe(true);
    expect(arrow.children[0].children.length >= 4, 'hampe + pointe + encoche + plumes').toBe(true);

    const arrowSize = sizeOf(arrow);
    expect(arrowSize.x > 0.45 && arrowSize.x < 0.85).toBe(true);
  });

  it('Suivi des fleches en vol : position monde, orientation, recyclage du pool', () => {
    const scene = new THREE.Scene();
    const mgr = new YuFX3DManager(scene, null, null);

    const engine = {
      projectiles: [
        { id: 'p1_10', kind: 'arrow_wolf', ownerId: 'p1', x: 480, y: 380, vx: 12, vy: 0, yuMask: 'wolf' },
      ],
    };

    mgr.update(engine, {}, 1 / 60, C);
    expect(mgr._arrows.size).toBe(1);
    const entry = mgr._arrows.get('p1_10');
    expect(entry.root.visible).toBe(true);
    expect(entry.mask).toBe('wolf');
    // 480 px est le centre de l'ecran (960/2) -> x monde 0
    expect(Math.abs(entry.root.position.x) < 1e-6).toBe(true);
    expect(Math.abs(entry.root.position.y - (C.GROUND_Y - 380) / 114) < 1e-6).toBe(true);

    engine.projectiles = [];
    mgr.update(engine, {}, 1 / 60, C);
    expect(mgr._arrows.size).toBe(0);
    expect(mgr._freeArrows).toHaveLength(1);
    expect(entry.root.visible).toBe(false);

    // Reutilisation du pool pour une fleche du meme masque
    engine.projectiles = [{ id: 'p2_20', kind: 'arrow_wolf', ownerId: 'p2', x: 300, y: 300, vx: -9, vy: 0, yuMask: 'wolf' }];
    mgr.update(engine, {}, 1 / 60, C);
    expect(mgr._arrows.get('p2_20'), 'le pool est bien reutilise').toBe(entry);
  });

  it('Tir Mirage : les fausses fleches sont indiscernables (meme echelle, opacite >= 0,92)', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

    const engine = {
      projectiles: [
        { id: 'fox_1', kind: 'arrow_mirage', ownerId: 'p1', x: 400, y: 400, vx: -8, vy: 0, yuMask: 'fox', isIllusion: true },
        { id: 'fox_2', kind: 'arrow_mirage', ownerId: 'p1', x: 500, y: 400, vx: -8, vy: 0, yuMask: 'fox' },
      ],
    };
    mgr.update(engine, {}, 1 / 60, C);

    const illusion = mgr._arrows.get('fox_1');
    const real = mgr._arrows.get('fox_2');

    // Meme silhouette que la vraie fleche : la taille ne trahit jamais l'illusion
    expect(illusion.root.scale.x, 'meme echelle que la vraie fleche').toBe(real.root.scale.x);
    // Opacite quasi pleine : impossible de repere la fausse fleche au premier coup d'oeil
    expect(illusion.material.opacity >= 0.92, `illusion quasi opaque (${illusion.material.opacity})`).toBe(true);
    expect(illusion.material.opacity < 1, 'un scintillement infime subsiste').toBe(true);
    expect(real.material.opacity).toBe(1);
    expect(illusion.material.transparent).toBe(true);
    // Seule la traînee scintille tres legerement, jamais au point de se demarquer
    expect(illusion.trail.visible, "la trainee de l'illusion reste visible").toBe(true);
    expect(
      illusion.trailMat.opacity > real.trailMat.opacity * 0.8,
      "la traînee de l'illusion est du meme ordre que la vraie"
    ).toBe(true);
    expect(illusion.trailMat.opacity <= real.trailMat.opacity, 'jamais plus brillante que la vraie').toBe(true);
  });

  it('Fleches orientees dans le bon sens vertical (+Y Three.js = haut, vy moteur = bas)', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const engine = {
      projectiles: [
        // Pluie de fleches : vy moteur positif (vers le bas) -> la pointe pique vers le sol
        { id: 'rain', kind: 'arrow_rain', ownerId: 'p1', x: 480, y: 200, vx: 6, vy: 9, yuMask: 'eagle' },
        // Tir vers le ciel : vy moteur negatif (vers le haut) -> la pointe monte
        { id: 'sky', kind: 'arrow_sky', ownerId: 'p1', x: 480, y: 380, vx: 2, vy: -11, yuMask: 'eagle' },
        // Tir horizontal : aucune bascule
        { id: 'flat', kind: 'arrow_simple', ownerId: 'p1', x: 300, y: 380, vx: 12, vy: 0, yuMask: 'normal' },
      ],
    };
    mgr.update(engine, {}, 1 / 60, C);

    const rain = mgr._arrows.get('rain');
    const sky = mgr._arrows.get('sky');
    const flat = mgr._arrows.get('flat');

    // rotation.z = atan2(-vy, vx) : vy est inverse pour passer du repere moteur a Three.js
    expect(Math.abs(rain.root.rotation.z - Math.atan2(-9, 6)) < 1e-9, 'vy positif -> rotation negative').toBe(true);
    expect(Math.abs(sky.root.rotation.z - Math.atan2(11, 2)) < 1e-9, 'vy negatif -> rotation positive').toBe(true);
    expect(rain.root.rotation.z < 0, 'une fleche qui tombe pointe vers le bas').toBe(true);
    expect(sky.root.rotation.z > 0, 'une fleche vers le ciel pointe vers le haut').toBe(true);
    expect(Math.abs(flat.root.rotation.z) < 1e-9, 'un tir horizontal reste a plat').toBe(true);

    // La pointe locale (+X) part bien vers le sol pour la pluie et vers le haut pour le tir celeste
    const tipRain = new THREE.Vector3(1, 0, 0).applyEuler(rain.root.rotation);
    const tipSky = new THREE.Vector3(1, 0, 0).applyEuler(sky.root.rotation);
    expect(tipRain.y < 0, `la pointe de la pluie descend (${tipRain.y.toFixed(3)})`).toBe(true);
    expect(tipSky.y > 0, `la pointe du tir celeste monte (${tipSky.y.toFixed(3)})`).toBe(true);
  });

  it('GLB Masques Blender : 4 masques animaux galbes, fins, concaves a l arriere', async () => {
    const masks = await loadGlb('public/assets/models/yu_masks.glb');
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null, masks);

    expect(mgr.maskReady, 'masques Blender charges').toBe(true);
    for (const mask of MASK_KEYS) {
      const tpl = mgr.maskTemplates[mask];

      expect(tpl, `masque ${mask} present`).toBeTruthy();
      expect(tpl.children.length >= 12, `masque ${mask} : coque + features (${tpl.children.length} meshes)`).toBe(true);

      // Le vrai mesh Blender est utilise par le prop (pas le repli procedural)
      const prop = mgr.createMaskProp(mask);
      expect(prop.getObjectByName(`Mask_${mask}_shell`), `coque Blender du masque ${mask}`).toBeTruthy();

      const size = sizeOf(tpl);
      expect(size.x > 0.14 && size.x < 0.23, `largeur de masque pour ${mask} (${size.x.toFixed(3)} m)`).toBe(true);
      expect(size.y > 0.18 && size.y < 0.31, `hauteur de masque pour ${mask} (${size.y.toFixed(3)} m)`).toBe(true);

      // Epaisseur FINE et arriere CONCAVE : la coque seule fait 2,5-4 cm et ne
      // depasse jamais son rim vers l'arriere (une boule serait symetrique)
      const shell = tpl.getObjectByName(`Mask_${mask}_shell`);
      const shellBox = new THREE.Box3().setFromObject(shell);
      const shellSize = shellBox.getSize(new THREE.Vector3());
      expect(
        shellSize.z > 0.025 && shellSize.z < 0.04,
        `epaisseur fine de la coque ${mask} (${shellSize.z.toFixed(3)} m)`
      ).toBe(true);
      expect(shellBox.min.z > -0.002, `l arriere de la coque ${mask} reste au plan du rim (concave)`).toBe(true);
      expect(shellBox.max.z > 0.02, `face orientee +Z pour ${mask}`).toBe(true);
    }

    // Aucun mesh de masque partage entre deux animaux, prefixes imposes
    const names: string[] = [];
    for (const mask of MASK_KEYS) {
      mgr.maskTemplates[mask].traverse((o: any) => {
        if (o.isMesh) names.push(o.name);
      });
    }
    expect(new Set(names).size, 'aucun mesh partage entre deux masques').toBe(names.length);
    expect(
      names.every((n) => /^Mask_(bear|wolf|eagle|fox)_/.test(n)),
      'tous les meshes sont prefixes Mask_<animal>_'
    ).toBe(true);
  });

  it('Repli procedural des masques : coque galbee concave, jamais une boule', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    expect(mgr.maskReady, 'aucun GLB : repli actif').toBe(false);

    for (const mask of MASK_KEYS) {
      const prop = mgr.createMaskProp(mask);
      expect(prop.getObjectByName(`Mask_${mask}_shell`), 'pas de mesh Blender en repli').toBeFalsy();
      const size = sizeOf(prop);
      expect(size.x > 0.12 && size.x < 0.3, `largeur de visage pour ${mask} (${size.x.toFixed(2)} m)`).toBe(true);
      expect(size.y > 0.14 && size.y < 0.36, `hauteur de masque pour ${mask} (${size.y.toFixed(2)} m)`).toBe(true);
      expect(size.z > 0.04 && size.z < 0.2, `museau/bec en relief pour ${mask}`).toBe(true);
    }
  });

  it("Oeil de l'Aigle : sceau runique blanc au sol, contraction puis strike", () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const chars = { p1: 'yu', p2: 'ryu' };

    // Pose de la marque : burst blanc discret au sol
    mgr.ingestEvents(
      [{ type: 'yu_eagle_mark_spawn', ownerId: 'p1', x: 600, y: C.GROUND_Y, delay: 48, shots: 3 }],
      C,
      chars
    );
    expect(mgr.bursts.some((b: any) => b.active), 'la pose de marque declenche un burst blanc').toBe(true);

    const engine = {
      projectiles: [],
      p1: {
        id: 'p1',
        charId: 'yu',
        x: 480,
        y: C.GROUND_Y,
        yuEagleMark: { x: 600, y: C.GROUND_Y, framesLeft: 48, shots: 3 },
      },
      p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y },
    };
    mgr.update(engine, {}, 1 / 60, C);
    const slot = mgr._eagleMarks[0];
    expect(slot.group.visible, 'sceau visible au sol sous la marque').toBe(true);
    expect(
      Math.abs(slot.group.position.x - (600 - C.STAGE_WIDTH / 2) / 114) < 1e-6,
      'pose exactement a mark.x'
    ).toBe(true);
    expect(slot.ringMat.color.getHex(), 'anneau blanc lumineux').toBe(0xf8fafc);
    const firstScale = slot.ring.scale.x;
    const firstGlow = slot.ringMat.opacity;

    // Il se contracte et brille de plus en plus fort pendant les 48 frames
    engine.p1.yuEagleMark.framesLeft = 8;
    mgr.update(engine, {}, 1 / 60, C);
    expect(slot.ring.scale.x < firstScale, "le sceau se contracte a l'approche de la chute").toBe(true);
    expect(slot.ringMat.opacity > firstGlow, 'il brille de plus en plus fort').toBe(true);

    // La marque expire (chute des fleches) : le sceau disparait
    engine.p1.yuEagleMark = null;
    mgr.update(engine, {}, 1 / 60, C);
    expect(slot.group.visible, 'sceau efface apres la frappe celeste').toBe(false);

    // Chute des 3 fleches blanches : flash au sol + pilier + gerbe d eclats
    mgr.reset();
    mgr.ingestEvents(
      [{ type: 'yu_eagle_mark_strike', ownerId: 'p1', x: 600, y: C.GROUND_Y, shots: 3 }],
      C,
      chars
    );
    expect(mgr.bursts.some((b: any) => b.active), 'le strike declenche un burst').toBe(true);
    expect(mgr.bursts.some((b: any) => b.active && b.columnOn), 'avec un pilier lumineux').toBe(true);
    expect(mgr.sparks.some((s: any) => s.active), "et une gerbe d eclats").toBe(true);
  });

  it('Roue 3D : Ours en haut, Loup a droite, Aigle en bas, Renard a gauche', () => {
    const SLOTS = REAL_C.YU_MASK_WHEEL_SLOTS;
    expect(SLOTS, 'reference moteur des 4 directions').toEqual({ up: 0, right: 1, down: 2, left: 3 });

    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

    const engine = {
      projectiles: [],
      p1: {
        id: 'p1',
        charId: 'yu',
        x: 480,
        y: C.GROUND_Y,
        state: 'MASK_WHEEL',
        yuMask: -1,
        yuWheelHover: -1,
        yuMaskBroken: [false, false, false, false],
      },
      p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
    };
    mgr.update(engine, {}, 1 / 60, C);
    const wheel = mgr._maskWheels[0];
    const at = (m: number) => wheel.rings[m].ring.position;
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

    // Meme repere que YU_MASK_WHEEL_SLOTS : 0 Ours, 1 Loup, 2 Aigle, 3 Renard
    expect(near(at(SLOTS.up).x, 0) && near(at(SLOTS.up).y, 0.29), 'Ours (m=0) en HAUT').toBe(true);
    expect(near(at(SLOTS.right).x, 0.36) && near(at(SLOTS.right).y, 0), 'Loup (m=1) a DROITE').toBe(true);
    expect(near(at(SLOTS.down).x, 0) && near(at(SLOTS.down).y, -0.29), 'Aigle (m=2) en BAS').toBe(true);
    expect(near(at(SLOTS.left).x, -0.36) && near(at(SLOTS.left).y, 0), 'Renard (m=3) a GAUCHE').toBe(true);
    // Le masque modelise est superpose a son emplacement (decalage d'affichage en Z seul)
    for (let m = 0; m < 4; m++) {
      expect(near(wheel.rings[m].prop.position.x, wheel.rings[m].ring.position.x), `prop ${m} aligne en X`).toBe(true);
      expect(near(wheel.rings[m].prop.position.y, wheel.rings[m].ring.position.y), `prop ${m} aligne en Y`).toBe(true);
    }
  });

  it("Masque Renard : anneaux d'aura orange au sol uniquement (leurre + double), aucun bonhomme", () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    // Pre-alloue 2 joueurs x 2 anneaux : aucune allocation pendant le combat
    expect(mgr._foxEntities, '4 anneaux pre-alloues (leurre + double par joueur)').toHaveLength(4);

    // Plus AUCUN bonhomme en capsules/spheres/torus dans la section Renard :
    // les corps des 3 entites sont de vrais clones VRM dans vrm_stage.mjs.
    const fxSrc = fs.readFileSync(path.join(ROOT, 'src', 'yu_fx3d.mjs'), 'utf8');
    const foxStart = fxSrc.indexOf('Entites du masque Renard');
    const foxEnd = fxSrc.indexOf('_initEagleMarks() {');

    const foxSection = foxStart > 0 && foxEnd > foxStart ? fxSrc.slice(foxStart, foxEnd) : '';
    expect(foxSection.length > 0, 'section des entites Renard isolee').toBe(true);
    expect(foxSection.includes('CapsuleGeometry'), 'plus de torse/membres en capsules').toBe(false);
    expect(foxSection.includes('SphereGeometry'), 'plus de tete en sphere').toBe(false);
    expect(foxSection.includes('TorusGeometry'), "plus d'arc fantome en torus").toBe(false);
    expect(foxSection.includes('createMaskProp'), 'plus de masque sur une silhouette capsule').toBe(false);
    expect(foxSection).toMatch(/YuFoxAura3D/);

    const engine = {
      projectiles: [],
      p1: {
        id: 'p1',
        charId: 'yu',
        x: 400,
        y: C.GROUND_Y,
        facing: 1,
        state: 'ATTACK',
        yuClone: { x: 340, y: C.GROUND_Y, framesLeft: 42, shotIn: 12 },
        yuDecoy: { x: 470, y: C.GROUND_Y, framesLeft: 180, facing: 1 },
        yuGhost: { x: 500, y: 320, facing: 1, framesLeft: 300, shotIn: 20 },
      },
      p2: { id: 'p2', charId: 'ryu', x: 800, y: C.GROUND_Y, facing: -1, state: 'IDLE' },
    };
    mgr.update(engine, {}, 1 / 60, C);

    const toX = (px: number) => (px - C.STAGE_WIDTH / 2) / 114;
    const toY = (py: number) => (C.GROUND_Y - py) / 114;
    const [decoyRing, ghostRing] = mgr._foxEntities;

    // Leurre : anneau pulsant au sol sous (decoy.x, sol)
    expect(decoyRing.group.visible, "anneau du leurre visible au sol").toBe(true);
    expect(Math.abs(decoyRing.group.position.x - toX(470)) < 1e-6, 'anneau du leurre a decoy.x').toBe(true);
    expect(
      Math.abs(decoyRing.group.position.y - toY(C.GROUND_Y)) < 1e-6,
      'anneau du leurre pose au sol'
    ).toBe(true);
    expect(decoyRing.auraMat.opacity > 0, 'aura orange allumee').toBe(true);
    expect(decoyRing.auraMat.color.getHex(), 'orange #f97316').toBe(0xf97316);

    // Double fantomatique : anneau discret FIXE sous son point de spawn IMMOBILE
    // (f.yuGhost.x, C.GROUND_Y) — il ne suit jamais les deplacements de Yu.
    expect(ghostRing.group.visible, "anneau du double visible au sol").toBe(true);
    expect(Math.abs(ghostRing.group.position.x - toX(500)) < 1e-6, 'anneau du double a ghost.x').toBe(true);
    expect(
      Math.abs(ghostRing.group.position.y - toY(C.GROUND_Y)) < 1e-6,
      'anneau du double pose au sol (pas a ghost.y)'
    ).toBe(true);

    // Le clone de la feinte n'a plus de rendu ici : son corps est un vrai VRM
    // (vrm_stage.mjs) — aucun anneau ne lui est dedie dans ce moteur.

    // Miroir : le second joueur n'a aucune entite, ses anneaux restent caches
    expect(mgr._foxEntities[2].group.visible).toBe(false);
    expect(mgr._foxEntities[3].group.visible).toBe(false);

    // Entites expirees : tout disparait sans creer de nouvel objet
    engine.p1.yuClone = null;
    engine.p1.yuDecoy = null;
    engine.p1.yuGhost = null;
    mgr.update(engine, {}, 1 / 60, C);
    expect(decoyRing.group.visible, 'anneau du leurre efface apres expiration').toBe(false);
    expect(ghostRing.group.visible, 'anneau du double efface apres les 5 s').toBe(false);
    expect(mgr._foxEntities, 'le pool ne grandit jamais').toHaveLength(4);

    // reset() cache aussi tous les anneaux
    engine.p1.yuGhost = { x: 500, y: 320, facing: 1, framesLeft: 42, shotIn: 20 };
    mgr.update(engine, {}, 1 / 60, C);
    expect(ghostRing.group.visible).toBe(true);
    mgr.reset();
    expect(ghostRing.group.visible, 'reset cache les entites Renard').toBe(false);
  });

  it('Arc et fleche « sans masque » : vrai modele Blender re-teint bois naturel', async () => {
    const bow = await loadGlb('public/assets/models/yu_bow.glb');
    const arrow = await loadGlb('public/assets/models/yu_arrow.glb');
    const mgr = new YuFX3DManager(new THREE.Scene(), bow, arrow);

    // 1. Arc neutre = le vrai arc sculpte Blender (jamais le repli procedural)
    const neutral = mgr.createBowProp('normal');
    expect(neutral.userData.yuMask).toBe('normal');
    expect(neutral.name).toBe('YuBowProp_normal');
    const arcRoot = neutral.children[0].children[0].children[0];
    expect(arcRoot.name).toMatch(/^Yu_(bear|wolf|eagle|fox)$/);

    // 2. Re-teinte bois naturel chaud : #9c7344 (roughness 0.55), corde lin
    // clair #e5dec9, garnitures acier #cbd5e1 — sur TOUS les meshes
    const matsOf = (obj: THREE.Object3D) => {
      const set = new Set<any>();
      obj.traverse((o: any) => {
        if (o.isMesh && o.material) set.add(o.material);
      });
      return set;
    };
    const neutralMats = matsOf(neutral);

    expect(neutralMats.has(mgr._neutralWoodMat), 'bois naturel chaud').toBe(true);
    expect(neutralMats.has(mgr._neutralStringMat), 'corde lin clair').toBe(true);
    expect(neutralMats.has(mgr._neutralSteelMat), 'garnitures acier').toBe(true);
    expect(mgr._neutralWoodMat.color.getHex(), '#9c7344').toBe(0x9c7344);
    expect(mgr._neutralWoodMat.roughness, 'roughness 0.55').toBe(0.55);
    expect(mgr._neutralStringMat.color.getHex(), '#e5dec9').toBe(0xe5dec9);
    expect(mgr._neutralSteelMat.color.getHex(), '#cbd5e1').toBe(0xcbd5e1);
    // La corde du GLB porte bien le materiau lin, les branches le bois
    expect(arcRoot.getObjectByName('Bow_bear_str').material, 'corde re-teintee').toBe(mgr._neutralStringMat);
    expect(arcRoot.getObjectByName('Bow_bear_grip').material, 'poignee acier').toBe(mgr._neutralSteelMat);
    expect(arcRoot.getObjectByName('Bow_bear_l4').material, 'branche bois naturel').toBe(mgr._neutralWoodMat);

    // 3. Les arcs animaliers gardent leurs materiaux d'origine (zero mutation)
    const bearMats = matsOf(mgr.createBowProp('bear'));
    expect(bearMats.has(mgr._neutralWoodMat), "l'arc Ours n'est pas re-teint").toBe(false);

    // 4. Fleche neutre = vraie fleche Blender, pointe acier #e2e8f0
    const plain = mgr.createArrowProp('normal');
    expect(plain.name).toBe('YuArrow_normal');
    const tip = plain.getObjectByName('Arr_bear_tip');
    const shaft = plain.getObjectByName('Arr_bear_shaft');
    expect(tip && shaft, 'meshes Blender conserves (cascade bear)').toBeTruthy();
    expect(tip.material, 'pointe acier').toBe(mgr._neutralTipMat);
    expect(mgr._neutralTipMat.color.getHex(), '#e2e8f0').toBe(0xe2e8f0);
    expect(shaft.material, 'hampe bois naturel').toBe(mgr._neutralWoodMat);
    // Longueur realiste conservee du GLB
    const size = sizeOf(plain);
    expect(size.x > 0.45 && size.x < 0.85, `longueur de fleche (${size.x.toFixed(2)} m)`).toBe(true);

    // 5. Repli procedural si les GLB manquent (meme interface)
    const fallbackMgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const fbBow = fallbackMgr.createBowProp('normal');
    expect(fbBow.children[0].children[0].children[0].name, 'repli arc').toBe('YuProceduralBow_normal');
    const fbArrow = fallbackMgr.createArrowProp('normal');
    const fbColors = matsOf(fbArrow);
    let hasSteelTip = false;
    fbArrow.traverse((o: any) => {
      if (o.isMesh && o.material && o.material.color && o.material.color.getHex() === 0xe2e8f0) {
        hasSteelTip = true;
      }
    });
    expect(hasSteelTip, 'repli fleche : pointe acier #e2e8f0').toBe(true);
    expect(fbColors.size >= 2, 'repli fleche : palette distincte bois/acier').toBe(true);
  });

  it('Style neutre sans masque : bois naturel + pointe acier, jamais le marron Ours', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

    // 1. Le style neutre existe partout ou le masque est resolu
    expect(maskOfProjectile({ kind: 'arrow_simple', yuMask: 'normal' })).toBe('normal');
    expect(maskOfProjectile({ kind: 'arrow_heavy', yuMask: 'normal' })).toBe('normal');
    // Sans indication explicite, le masque reste deduit du type de fleche
    expect(maskOfProjectile({ kind: 'arrow_simple' })).toBe('bear');

    // 2. Arc neutre : prop dedie, jamais la version animale
    const bow = mgr.createBowProp('normal');
    expect(bow.userData.yuMask).toBe('normal');
    expect(bow.name).toBe('YuBowProp_normal');
    expect(bow.children[0].children[0].children[0].name).toBe('YuProceduralBow_normal');

    const bearBow = mgr.createBowProp('bear');
    expect(bearBow.children[0].children[0].children[0].name).toBe('YuProceduralBow_bear');
    mgr.applyBowMask(bearBow, 'normal');
    expect(bearBow.userData.yuMask, 'applyBowMask accepte le style neutre').toBe('normal');
    expect(bearBow.children[0].children[0].children[0].name).toBe('YuProceduralBow_normal');

    // 3. Fleche neutre : hampe de bois naturel et pointe acier #e2e8f0
    const colors = (object3d: THREE.Object3D) => {
      const out: number[] = [];
      object3d.traverse((o: any) => {
        if (o.isMesh && o.material && o.material.color) out.push(o.material.color.getHex());
      });
      return out;
    };
    const plain = mgr.createArrowProp('normal');
    expect(plain.name).toBe('YuArrow_normal');
    const plainColors = colors(plain);

    expect(plainColors.includes(0xe2e8f0), 'pointe acier #e2e8f0').toBe(true);
    expect(plainColors.includes(0xb08d57), 'hampe de bois naturel').toBe(true);
    expect(plainColors.includes(0xb45309), "aucun marron de l'Ours").toBe(false);
    expect(plainColors.includes(0x3b2314), 'aucun bois sombre animal').toBe(false);

    const heavy = mgr.createArrowProp('bear');
    expect(colors(heavy).includes(0xb45309), "l'arc/les plumes de l'Ours gardent leur marron").toBe(true);
  });

  it('Style par type de fleche : lourde massive, fine discrete, pluie legere', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const engine = {
      projectiles: [
        { id: 'h', kind: 'arrow_heavy', ownerId: 'p1', x: 300, y: 380, vx: 9, vy: 0, yuMask: 'bear' },
        { id: 't', kind: 'arrow_thin', ownerId: 'p1', x: 300, y: 380, vx: 22, vy: 0, yuMask: 'wolf' },
        { id: 'r', kind: 'arrow_rain', ownerId: 'p1', x: 300, y: 380, vx: 8, vy: 4, yuMask: 'eagle' },
      ],
    };
    mgr.update(engine, {}, 1 / 60, C);

    const heavy = mgr._arrows.get('h');
    const thin = mgr._arrows.get('t');
    const rain = mgr._arrows.get('r');
    expect(heavy.root.scale.x > thin.root.scale.x * 2, 'la fleche lourde domine la fine').toBe(true);
    expect(heavy.trail.scale.y > thin.trail.scale.y * 3, "trainee epaisse pour l'Ours").toBe(true);
    expect(heavy.trail.scale.y > thin.trail.scale.y, 'traînée plus large sur la lourde').toBe(true);
    expect(rain.root.scale.x < heavy.root.scale.x, 'la pluie reste discrete').toBe(true);
    expect(heavy.trail.scale.x > 0.4, "la traînee s'allonge avec la vitesse").toBe(true);
  });

  it("Double onde d'impact : chaque burst a un second anneau retarde qui s'eteint", () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    mgr.ingestEvents([{ type: 'yu_ground_burst', ownerId: 'p1', x: 480, y: C.GROUND_Y }], C, { p1: 'yu' });
    const burst = mgr.bursts.find((b: any) => b.active);
    expect(burst, 'un burst est cree').toBeTruthy();
    expect(burst.ring2.visible, 'second anneau affiche').toBe(true);
    expect(burst.ring2.scale.x < burst.ring.scale.x, 'il demarre plus petit (onde retardee)').toBe(true);

    const first = burst.ring2.scale.x;
    for (let i = 0; i < 6; i++) mgr.update({ projectiles: [] }, {}, 1 / 60, C);
    expect(burst.ring2.scale.x > first, "il s'etend apres la premiere onde").toBe(true);

    for (let i = 0; i < 90; i++) mgr.update({ projectiles: [] }, {}, 1 / 60, C);
    expect(mgr.bursts.filter((b: any) => b.active), "tout s'eteint").toHaveLength(0);
    expect(burst.ring2.visible).toBe(false);
  });

  it('Roue crantee 3D : medaillons synchronises, masquee par la roue 2D du HUD', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const engine = {
      projectiles: [],
      p1: { id: 'p1', charId: 'yu', x: 480, y: C.GROUND_Y, state: 'MASK_WHEEL', yuWheelHover: 2, yuMaskBroken: [false, true, false, false] },
      p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
    };

    // La roue 2D grise du HUD est la roue officielle : la roue 3D flottante
    // reste synchronisee mais n'est JAMAIS affichee en meme temps qu'elle.
    mgr.update(engine, {}, 1 / 60, C);
    const wheel = mgr._maskWheels[0];
    expect(mgr.use2DMaskWheel, 'roue 2D activee par defaut').toBe(true);
    expect(wheel.group.visible, 'la roue 3D reste masquee pendant MASK_WHEEL').toBe(false);

    // Reactivable pour le repli/debug : meme medaillon, meme synchro moteur
    mgr.use2DMaskWheel = false;
    mgr.update(engine, {}, 1 / 60, C);
    expect(wheel.group.visible, 'la roue 3D reapparait si la 2D est desactivee').toBe(true);
    expect(wheel.rings, 'un medaillon par masque').toHaveLength(4);
    expect(wheel.sel.visible, 'le masque visé est cerclé de blanc').toBe(true);

    // Les 4 medaillons occupent 4 positions distinctes autour du centre
    const positions = wheel.rings.map((r: any) => r.ring.position.clone());
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        expect(positions[i].distanceTo(positions[j]) > 0.15, 'medaillons espaces').toBe(true);
      }
    }
    // Le masque brisé (Loup) est grisé, le masque visé est mis en avant
    expect(wheel.rings[1].mat.opacity < 0.3, 'masque brise eteint').toBe(true);
    expect(wheel.rings[2].ring.scale.x > wheel.rings[0].ring.scale.x, 'masque visé agrandi').toBe(true);

    engine.p1.state = 'IDLE';
    mgr.update(engine, {}, 1 / 60, C);
    expect(wheel.group.visible, 'la roue se cache hors MASK_WHEEL').toBe(false);
  });

  it('Nouveaux evenements Yù : roue, bris, fleche lourde, clones, vagues du super', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const chars = { p1: 'yu', p2: 'ryu' };
    const cases = [
      { type: 'yu_wheel_open', ownerId: 'p1', x: 480, y: 340 },
      { type: 'yu_mask_break', ownerId: 'p1', mask: 'wolf', x: 480, y: 340 },
      { type: 'yu_mask_denied', ownerId: 'p1', mask: 'wolf', x: 480, y: 340 },
      { type: 'yu_heavy_fired', ownerId: 'p1', x: 480, y: 350 },
      { type: 'yu_ground_burst', ownerId: 'p1', x: 520, y: C.GROUND_Y },
      { type: 'yu_clone_spawn', ownerId: 'p1', x: 400, y: 360 },
      { type: 'yu_decoy_burst', ownerId: 'p1', x: 400, y: 360 },
      { type: 'yu_ghost_spawn', ownerId: 'p1', x: 430, y: 330 },
      { type: 'yu_super_wave', ownerId: 'p1', mask: 'eagle', x: 600, y: 300 },
      { type: 'yu_super_end', ownerId: 'p1', x: 480, y: 340 },
    ];

    for (const ev of cases) {
      mgr.reset();
      mgr.ingestEvents([ev], C, chars);
      expect(
        mgr.bursts.some((b: any) => b.active),
        `l'evenement ${ev.type} declenche un FX 3D`
      ).toBe(true);
    }
  });

  it('Evenements moteur -> FX 3D : tir, masque, piege, super, impacts, ignores si pas Yu', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const chars = { p1: 'yu', p2: 'sonya' };

    mgr.ingestEvents(
      [
        { type: 'arrow_shot', ownerId: 'p1', yuMask: 'bear', x: 300, y: 380 },
        { type: 'yu_mask_change', ownerId: 'p1', mask: 'wolf', x: 300, y: 350 },
      ],
      C,
      chars
    );
    expect(mgr.bursts.some((b: any) => b.active), 'un burst est declenche par le tir').toBe(true);

    mgr.reset();
    expect(mgr.bursts.filter((b: any) => b.active)).toHaveLength(0);
    expect(mgr.sparks.filter((s: any) => s.active)).toHaveLength(0);

    mgr.ingestEvents([{ type: 'yu_trap', ownerId: 'p1', x: 320, y: C.GROUND_Y }], C, chars);
    expect(mgr.bursts.filter((b: any) => b.active).length >= 1).toBe(true);

    mgr.reset();
    mgr.ingestEvents([{ type: 'yu_super_masks', ownerId: 'p1', x: 300, y: 340 }], C, chars);
    expect(mgr.bursts.filter((b: any) => b.active).length >= 4, '4 auras, une par masque').toBe(true);

    mgr.reset();
    // Un hit de Sonya ne doit rien declencher dans le moteur de Yu
    mgr.ingestEvents(
      [{ type: 'hit', attackerId: 'p2', defenderId: 'p1', moveId: 'sonya_neutral_1', x: 500, y: 400 }],
      C,
      chars
    );
    expect(mgr.bursts.filter((b: any) => b.active)).toHaveLength(0);

    // Le hit d'une fleche de Yu, lui, declenche un impact
    mgr.ingestEvents(
      [{ type: 'hit', attackerId: 'p1', defenderId: 'p2', moveId: 'yu_neutral_1', x: 500, y: 400 }],
      C,
      chars
    );
    expect(mgr.bursts.some((b: any) => b.active)).toBe(true);
  });

  it('Bursts : expansion puis extinction automatique (aucune fuite)', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    mgr.ingestEvents([{ type: 'yu_mask_change', ownerId: 'p1', mask: 'eagle', x: 480, y: 300 }], C, { p1: 'yu' });
    const burst = mgr.bursts.find((b: any) => b.active);
    expect(burst).toBeTruthy();
    const startScale = burst.ring.scale.x;

    for (let i = 0; i < 120; i++) mgr.update({ projectiles: [] }, {}, 1 / 60, C);
    expect(mgr.bursts.filter((b: any) => b.active)).toHaveLength(0);
    expect(burst.ring.visible).toBe(false);
    expect(burst.mat.opacity < 1e-6, `opacite retombee a zero (${burst.mat.opacity})`).toBe(true);
    expect(startScale >= 0).toBe(true);
  });

  it("Masque par defaut d'un projectile selon son type", () => {
    // Le masque explicite du projectile gagne toujours
    expect(maskOfProjectile({ kind: 'arrow', yuMask: 'fox' })).toBe('fox');
    // Loup : fines, anti-air fines et perce-bouclier
    expect(maskOfProjectile({ kind: 'arrow_pierce' })).toBe('wolf');
    expect(maskOfProjectile({ kind: 'arrow_thin' })).toBe('wolf');
    expect(maskOfProjectile({ kind: 'arrow_thin_antiair' })).toBe('wolf');
    // Aigle : guidees, cloche, pluie et tir celeste
    expect(maskOfProjectile({ kind: 'arrow_guided' })).toBe('eagle');
    expect(maskOfProjectile({ kind: 'arrow_arc' })).toBe('eagle');
    expect(maskOfProjectile({ kind: 'arrow_rain' })).toBe('eagle');
    expect(maskOfProjectile({ kind: 'arrow_sky' })).toBe('eagle');
    // Renard : mirage et fleches des clones / du double
    expect(maskOfProjectile({ kind: 'arrow_mirage' })).toBe('fox');
    // Ours : lourdes, launcher et onde de choc
    expect(maskOfProjectile({ kind: 'arrow_heavy' })).toBe('bear');
    expect(maskOfProjectile({ kind: 'arrow_launcher' })).toBe('bear');
    expect(maskOfProjectile({ kind: 'arrow_shockwave' })).toBe('bear');
    expect(maskOfProjectile({ kind: 'arrow' })).toBe('bear');
  });

  it('Integration moteur reel : la roue 3D et les impacts suivent une vraie session', async () => {
    const engine = new FightEngine({ p1Char: 'yu', p2Char: 'ryu' });
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

    const chars = { p1: 'yu', p2: 'ryu' };
    const actors = {};

    const tick = () => {
      engine.step(emptyInput(), emptyInput());
      mgr.ingestEvents(engine.events, REAL_C, chars);
      mgr.update(engine, actors, 1 / 60, REAL_C);
    };

    for (let i = 0; i < REAL_C.INTRO_FRAMES + 4; i++) {
      if (engine.phase === REAL_C.PHASE.FIGHT) break;
      tick();
    }
    expect(engine.phase).toBe(REAL_C.PHASE.FIGHT);

    // Roue reelle : la roue 2D grise du HUD prend le relais, la 3D reste masquee
    engine.step({ down: true, attackA: true }, emptyInput());
    mgr.ingestEvents(engine.events, REAL_C, chars);
    mgr.update(engine, actors, 1 / 60, REAL_C);
    expect(engine.p1.state).toBe(REAL_C.STATE.MASK_WHEEL);
    expect(mgr.use2DMaskWheel, 'roue 2D du HUD activee par defaut').toBe(true);
    expect(mgr._maskWheels[0].group.visible, 'roue 3D masquee pendant MASK_WHEEL (roue 2D)').toBe(false);

    for (let i = 0; i < 6; i++) tick();
    mgr.ingestEvents(engine.events, REAL_C, chars);
    expect(mgr.bursts.some((b: any) => b.active), 'ouverture de la roue = FX 3D').toBe(true);

    // On vise le Loup puis on tire : une fleche 3D nait et suit le projectile
    engine.step({ right: true }, emptyInput());
    for (let i = 0; i < 8; i++) tick();
    expect(engine.p1.yuMask, 'masque Loup equipe via la roue').toBe(1);
    expect(mgr._maskWheels[0].group.visible, 'roue 3D refermee').toBe(false);

    engine.p1.x = 260;
    engine.p2.x = 820;
    engine.step({ special: true }, emptyInput());
    let sawArrow = false;
    for (let i = 0; i < 20; i++) {
      tick();
      if (mgr._arrows.size > 0) sawArrow = true;
    }
    expect(sawArrow, 'les fleches 3D suivent les projectiles du moteur').toBe(true);
  });

  it('Masques modelises : 4 masques animaux poses sur le visage', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);

    for (const mask of MASK_KEYS) {
      const prop = mgr.createMaskProp(mask);
      expect(prop.userData.yuMask).toBe(mask);
      expect(prop.children.length >= 5, `masque ${mask} : plateau + yeux + signes de l'animal`).toBe(true);

      const size = sizeOf(prop);
      expect(size.x > 0.12 && size.x < 0.3, `largeur de visage pour ${mask} (${size.x.toFixed(2)} m)`).toBe(true);
      expect(size.y > 0.14 && size.y < 0.36, `hauteur de masque pour ${mask} (${size.y.toFixed(2)} m)`).toBe(true);

      // Le masque regarde l'avant (+Z) : la profondeur est faible mais non nulle
      expect(size.z > 0.04 && size.z < 0.2, `epaisseur de masque pour ${mask}`).toBe(true);
    }

    // Les 4 masques sont bien differents (signes distinctifs propres a chaque animal)
    const counts = MASK_KEYS.map((m) => mgr.createMaskProp(m).children.length);
    expect(new Set(counts).size >= 3, `silhouettes distinctes (${counts.join(', ')})`).toBe(true);
  });

  it('Masque : changement de geometrie sans recreer le prop (zero allocation)', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const prop = mgr.createMaskProp('bear');
    const before = prop.children.length;

    mgr.applyMaskToProp(prop, 'eagle');
    expect(prop.userData.yuMask).toBe('eagle');
    expect(prop.children.length, 'le masque Aigle a un bec et une aigrette').not.toBe(before);

    // Reappliquer le meme masque ne reconstruit rien
    const firstChild = prop.children[0];
    mgr.applyMaskToProp(prop, 'eagle');
    expect(prop.children[0]).toBe(firstChild);
  });

  it('Roue : chaque medaillon porte un masque 3D modelise', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const engine = {
      projectiles: [],
      p1: {
        id: 'p1',
        charId: 'yu',
        x: 480,
        y: C.GROUND_Y,
        state: 'MASK_WHEEL',
        yuMask: 1,
        yuWheelHover: -1,
        yuMaskBroken: [false, false, true, false],
      },
      p2: { id: 'p2', charId: 'ryu', x: 700, y: C.GROUND_Y, state: 'IDLE' },
    };
    mgr.update(engine, {}, 1 / 60, C);
    const wheel = mgr._maskWheels[0];

    for (let m = 0; m < 4; m++) {
      const slot = wheel.rings[m];
      expect(slot.prop, 'un prop de masque par emplacement').toBeTruthy();
      expect(slot.prop.userData.yuMask, 'le bon animal sur le bon emplacement').toBe(MASK_KEYS[m]);
    }
    // Masque brise (Aigle) : le modele disparait, l'emplacement reste lisible
    expect(wheel.rings[2].prop.visible, 'masque brise non affiche').toBe(false);
    expect(wheel.rings[0].prop.visible).toBe(true);
    // Le masque porte (Loup) est mis en avant
    expect(wheel.rings[1].ring.scale.x > wheel.rings[0].ring.scale.x, 'masque porte agrandi').toBe(true);
  });

  it('Fleche : trainee en comete (triangle degrade), aucun rectangle lumineux', () => {
    const mgr = new YuFX3DManager(new THREE.Scene(), null, null);
    const engine = {
      projectiles: [
        { id: 'a', kind: 'arrow_simple', ownerId: 'p1', x: 400, y: 380, vx: 12, vy: 0, yuMask: 'bear' },
      ],
    };
    mgr.update(engine, {}, 1 / 60, C);
    const entry = mgr._arrows.get('a');

    const positions = entry.trail.geometry.getAttribute('position');
    expect(positions.count, 'la traînee est un triangle (pas un quad)').toBe(3);
    const colors = entry.trail.geometry.getAttribute('color');
    expect(colors, 'degrade de couleur present').toBeTruthy();
    // La pointe de la queue est noire : le fondu ne laisse aucun bord visible
    const last = [colors.getX(2), colors.getY(2), colors.getZ(2)];
    expect(Math.max(...last) < 0.1, 'extremite de la traînee eteinte').toBe(true);
    expect(entry.trailMat.opacity <= 0.5, 'trainee discrete').toBe(true);
    expect(entry.trail.geometry.type).toBe('BufferGeometry');
  });
});

function bowMeshCount(bow: any): number {
  // holder -> oriented (Ry) -> upright (Rx) -> arc (clone du groupe Blender)
  return bow.children[0].children[0].children[0].children.length;
}
