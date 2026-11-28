/**
 * Moteur FX 3D temps reel Blender (assets/models/charlotte_fx.glb) pour Charlotte (Apollon).
 *
 * - Charge les 12 templates 3D depuis assets/models/charlotte_fx.glb avec repli procedural
 *   Three.js automatique si un template manque (ne crashe jamais).
 * - Fournit les props d'arme 3D (FX_BladeCombined, FX_BladeHalfA, FX_BladeHalfB) attaches
 *   aux mains de Charlotte et Charles.
 * - Gere les slashs 3D bleu ciel / blanc / encre noire sur les 4 chaines Gatling + Aeriens,
 *   le telegraph + lance Brise-Garde (Special Neutre), la croix de Contre & Riposte (Special Bas),
 *   les projectiles lames tournoyantes 3D (Boomerang & Lame Celeste + Lock Reticle au sommet),
 *   et l'aura choregraphique + slashs miroir de Charles pendant les 10s du Super Art Duo !
 */

import * as THREE from 'three';

const PIXELS_PER_METER = 114;

const TEMPLATE_NAMES = [
  'FX_BladeHalfA',
  'FX_BladeHalfB',
  'FX_BladeCombined',
  'FX_SlashArc',
  'FX_PierceLance',
  'FX_CounterCross',
  'FX_BladeSpinRing',
  'FX_LockReticle',
  'FX_DuoAuraRing',
  'FX_WingOrnament',
  'FX_ImpactBurst',
  'FX_Star4',
];

function createProceduralFallback(name) {
  const g = new THREE.Group();
  g.name = name;

  // Palette authentique Charlotte (VRM) : rose pastel jupe, blanc perle chemise, encre noire gilet, argent lame
  const matRose = new THREE.MeshBasicMaterial({ color: 0xf48fb1, side: THREE.DoubleSide });
  const matBlush = new THREE.MeshBasicMaterial({ color: 0xfbcfe8, side: THREE.DoubleSide });
  const matSky = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide });
  const matWhite = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const matSilver = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.72,
    roughness: 0.24,
    emissive: 0x94a3b8,
    emissiveIntensity: 0.18,
    side: THREE.DoubleSide,
  });
  const matInk = new THREE.MeshBasicMaterial({ color: 0x18181b, side: THREE.DoubleSide });
  const matGold = new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide });
  const matRoseGlow = new THREE.MeshBasicMaterial({
    color: 0xf9a8d4,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const buildHalfBlade = (mirrorCurve = 1) => {
    const grp = new THREE.Group();
    // Manche carbone noir le long de Z (poing = origine)
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.014, 0.20, 10), matInk);
    grip.rotation.x = Math.PI * 0.5;
    grp.add(grip);

    // Cristal losange bleu ciel a la garde (fidele a l'arme)
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), matSky);
    gem.scale.set(0.75, 0.55, 1.35);
    gem.position.set(0, 0, 0.115);
    grp.add(gem);

    // Ornement blanc aile/nuage sur la garde
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matWhite);
    wing.scale.set(1.6, 0.55, 0.9);
    wing.position.set(0.03 * mirrorCurve, 0.01, 0.095);
    grp.add(wing);

    // Lame courbe en croissant vers +Z (~0.75m)
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const u = i / (segs - 1);
      const z = 0.14 + u * 0.62;
      const curveX = mirrorCurve * Math.sin(u * Math.PI * 0.85) * 0.095;
      const w = 0.055 * (1 - u * 0.62) * (0.45 + 0.55 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5));
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.012, 0.075), matSilver);
      seg.position.set(curveX, 0, z);
      seg.rotation.y = mirrorCurve * (0.14 - u * 0.42);
      grp.add(seg);

      const edge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.35, 0.015, 0.075), matWhite);
      edge.position.set(curveX + mirrorCurve * w * 0.42, 0, z);
      edge.rotation.y = seg.rotation.y;
      grp.add(edge);
    }
    return grp;
  };

  if (name === 'FX_BladeHalfA') {
    g.add(buildHalfBlade(1));
  } else if (name === 'FX_BladeHalfB') {
    g.add(buildHalfBlade(-1));
  } else if (name === 'FX_BladeCombined') {
    const a = buildHalfBlade(1);
    a.position.z = 0.06;
    const b = buildHalfBlade(1);
    b.rotation.y = Math.PI;
    b.position.z = -0.06;
    g.add(a, b);
  } else if (name === 'FX_SlashArc') {
    const arcOuter = new THREE.Mesh(
      new THREE.RingGeometry(0.955, 1.03, 32, 1, -Math.PI * 0.44, Math.PI * 0.88),
      matRose
    );
    const arcCore = new THREE.Mesh(
      new THREE.RingGeometry(1.016, 1.05, 32, 1, -Math.PI * 0.42, Math.PI * 0.84),
      matWhite
    );
    arcCore.position.z = 0.010;
    const arcInk = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 0.96, 28, 1, -Math.PI * 0.40, Math.PI * 0.80),
      matInk
    );
    arcInk.position.z = -0.008;
    const arcEcho = new THREE.Mesh(
      new THREE.RingGeometry(0.875, 0.902, 24, 1, -Math.PI * 0.32, Math.PI * 0.64),
      matBlush
    );
    arcEcho.position.z = -0.012;
    g.add(arcOuter, arcCore, arcInk, arcEcho);
  } else if (name === 'FX_PierceLance') {
    // Lance d'estoc brise-garde dirigee le long de +X (longueur ~1.4m)
    const coneOuter = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.35, 14, 1, true), matRoseGlow);
    coneOuter.rotation.z = -Math.PI * 0.5;
    coneOuter.position.x = 0.68;
    const coneCore = new THREE.Mesh(new THREE.ConeGeometry(0.10, 1.42, 10), matWhite);
    coneCore.rotation.z = -Math.PI * 0.5;
    coneCore.position.x = 0.71;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 8, 24), matGold);
    ring.rotation.y = Math.PI * 0.5;
    ring.position.x = 0.22;
    g.add(coneOuter, coneCore, ring);
  } else if (name === 'FX_CounterCross') {
    // Croix defensive lumineuse X dans le plan XY
    const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.085, 0.04), matRose);
    bar1.rotation.z = Math.PI * 0.25;
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.085, 0.04), matRose);
    bar2.rotation.z = -Math.PI * 0.25;
    const core1 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.036, 0.055), matWhite);
    core1.rotation.z = Math.PI * 0.25;
    const core2 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.036, 0.055), matWhite);
    core2.rotation.z = -Math.PI * 0.25;
    const diamond = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.40, 4), matBlush);
    diamond.position.z = -0.02;
    g.add(bar1, bar2, core1, core2, diamond);
  } else if (name === 'FX_BladeSpinRing') {
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 8, 32), matRoseGlow);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.015, 6, 28), matWhite);
    g.add(r1, r2);
  } else if (name === 'FX_LockReticle') {
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.37, 4), matRose);
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.19, 4), matWhite);
    inner.rotation.z = Math.PI * 0.25;
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.03, 0.02), matWhite);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.84, 0.02), matWhite);
    g.add(outer, inner, hBar, vBar);
  } else if (name === 'FX_DuoAuraRing') {
    // Anneau au sol dans le plan horizontal XZ
    const ringOuter = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.72, 36), matRoseGlow);
    ringOuter.rotation.x = -Math.PI * 0.5;
    const ringInner = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.50, 32), matWhite);
    ringInner.rotation.x = -Math.PI * 0.5;
    ringInner.position.y = 0.008;
    g.add(ringOuter, ringInner);
  } else if (name === 'FX_WingOrnament') {
    const main = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), matWhite);
    main.scale.set(1.7, 0.65, 0.42);
    const feather = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 8), matBlush);
    feather.rotation.z = -Math.PI * 0.42;
    feather.position.set(0.18, 0.04, 0);
    g.add(main, feather);
  } else if (name === 'FX_ImpactBurst') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, i % 2 === 0 ? 0.52 : 0.36, 6),
        i % 2 === 0 ? matRose : matWhite
      );
      spike.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
      spike.rotation.z = a - Math.PI * 0.5;
      g.add(spike);
    }
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), matWhite));
  } else if (name === 'FX_Star4') {
    const v = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matWhite);
    v.scale.set(0.32, 1.55, 0.32);
    const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matBlush);
    h.scale.set(1.55, 0.32, 0.32);
    g.add(v, h);
  }

  return g;
}

export class CharlotteFX3DManager {
  constructor(scene, fxGltf = null) {
    this.scene = scene;
    this.templates = {};
    this._extractTemplates(fxGltf);

    this.root = new THREE.Group();
    this.root.name = 'CharlotteFX3DRoot';
    this.scene.add(this.root);

    // Rigs FX par combattant (supporte P1, P2 et miroir Charlotte vs Charlotte)
    this.rigs = {
      p1: this._createFighterRig(),
      p2: this._createFighterRig(),
    };

    // Pool de 4 projectiles lames 3D en vol (blade_boomerang & blade_homing)
    // Utilise le modele 3D sculpte de la demi-lame (FX_BladeHalfB) + FX fins colles directement sur la lame !
    this.projectilePool = [];
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const bladeHolder = new THREE.Group();
      const bladeTilt = new THREE.Group();
      const blade = this._clone('FX_BladeHalfB');
      // Centre le pivot visuel de la demi-lame courbe (FX_BladeHalfB : X ~ -0.08, Z ~ +0.36)
      blade.position.set(0.08, 0, -0.36);
      bladeTilt.add(blade);
      // Bascule la lame a plat dans le plan XY face a la camera ; bladeHolder tournera proprement sur Z !
      bladeTilt.rotation.set(Math.PI * 0.5, 0, 0);
      bladeHolder.add(bladeTilt);

      // FX fins attaches directement sur la lame tournoyante (trainees de fil + reflet sur la gemme, zero anneau ferme !)
      const bladeEdgeTrail = this._createBladeEdgeTrailFX();
      bladeHolder.add(bladeEdgeTrail);

      const bladeGemGlint = this._clone('FX_Star4');
      bladeGemGlint.position.set(0.06, -0.14, 0.05);
      bladeGemGlint.scale.setScalar(0.32);
      bladeHolder.add(bladeGemGlint);

      grp.add(bladeHolder);

      // Lignes de vitesse directionnelles fines dans le sillage de la lame en vol
      const motionStreaks = this._createBladeMotionStreaksFX();
      grp.add(motionStreaks);

      const spinRing = this._clone('FX_BladeSpinRing');
      spinRing.visible = false;
      grp.add(spinRing);

      const lockReticle = this._clone('FX_LockReticle');
      lockReticle.visible = false;
      grp.add(lockReticle);

      const boostHalo = this._clone('FX_BladeSpinRing');
      boostHalo.visible = false;
      grp.add(boostHalo);

      const stars = [];
      for (let s = 0; s < 3; s++) {
        const st = this._clone('FX_Star4');
        st.visible = false;
        grp.add(st);
        stars.push(st);
      }

      grp.visible = false;
      this.root.add(grp);
      this.projectilePool.push({
        group: grp,
        bladeHolder,
        bladeEdgeTrail,
        bladeGemGlint,
        motionStreaks,
        spinRing,
        lockReticle,
        boostHalo,
        stars,
      });
    }

    // Pool pre-alloue de particules / explosions 3D transitoires (zero clone/add/remove en combat !)
    this.bursts = [];
    this._burstPools = Object.create(null);
    this._initBurstPools({
      FX_ImpactBurst: 8,
      FX_Star4: 20,
      FX_CounterCross: 4,
      FX_LockReticle: 3,
      FX_DuoAuraRing: 3,
      FX_BladeSpinRing: 3,
      FX_SlashArc: 3,
    });
    this._tmpHand = new THREE.Vector3();
    this._tmpBox = new THREE.Box3();
    this._tmpSize = new THREE.Vector3();
    this._time = 0;
  }

  _extractTemplates(fxGltf) {
    if (fxGltf && fxGltf.scene) {
      fxGltf.scene.traverse((obj) => {
        if (!obj.name || !obj.name.startsWith('FX_')) return;
        this.templates[obj.name] = obj;
      });
    }

    // Remplit tout template absent par son equivalent procedural Three.js
    for (const name of TEMPLATE_NAMES) {
      if (!this.templates[name]) {
        this.templates[name] = createProceduralFallback(name);
      }
    }

    // Calibre materiaux + palette fidele au modele 3D de Charlotte (blanc perle, rose pastel jupe, encre noire gilet)
    // Sans toucher aux 3 meshes d'arme (FX_BladeHalfA/B/Combined) qui gardent leur acier/carbone/gemme saphir !
    const isWeaponTemplate = (n) =>
      n === 'FX_BladeHalfA' || n === 'FX_BladeHalfB' || n === 'FX_BladeCombined';

    for (const [name, tpl] of Object.entries(this.templates)) {
      const isAdditive =
        name === 'FX_BladeSpinRing' ||
        name === 'FX_DuoAuraRing' ||
        name === 'FX_LockReticle';
      const recolorToPalette = !isWeaponTemplate(name);

      tpl.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const origMats = Array.isArray(child.material) ? child.material : [child.material];
        const clonedMats = origMats.map((orig) => {
          const m = recolorToPalette ? orig.clone() : orig;
          m.side = THREE.DoubleSide;

          if (recolorToPalette) {
            const matName = (m.name || '').toLowerCase();
            if (matName.includes('skyneon') || matName.includes('crystal')) {
              // Rose pastel fidele a la jupe plissee de Charlotte (finit le cyan fluo !)
              if (m.color) m.color.setHex(0xf48fb1);
              if (m.emissive) m.emissive.setHex(0xf9a8d4);
              if (m.emissiveIntensity !== undefined) m.emissiveIntensity = 0.62;
            } else if (matName.includes('skypastel') || matName.includes('skyglow') || matName.includes('auradisc')) {
              // Blanc-rose perle doux
              if (m.color) m.color.setHex(0xfce7f3);
              if (m.emissive) m.emissive.setHex(0xfbcfe8);
              if (m.emissiveIntensity !== undefined) m.emissiveIntensity = 0.52;
            } else if (matName.includes('whitecore')) {
              // Blanc pur chemise/collants, lumineux sans eblouir
              if (m.color) m.color.setHex(0xf8fafc);
              if (m.emissive) m.emissive.setHex(0xffffff);
              if (m.emissiveIntensity !== undefined) m.emissiveIntensity = 0.78;
            } else if (matName.includes('darkink') || matName.includes('carbon')) {
              // Encre noire nette fidele au gilet/chaussures
              if (m.color) m.color.setHex(0x18181b);
              if (m.emissive) m.emissive.setHex(0x09090b);
              if (m.emissiveIntensity !== undefined) m.emissiveIntensity = 0.14;
            } else if (m.emissive && m.emissiveIntensity !== undefined) {
              m.emissiveIntensity = Math.max(0.35, Math.min(1.0, m.emissiveIntensity));
            }
          } else if (m.emissive && m.emissiveIntensity !== undefined) {
            m.emissiveIntensity = Math.max(0.4, Math.min(1.25, m.emissiveIntensity));
          }

          if (isAdditive || (name === 'FX_PierceLance' && m.transparent)) {
            m.transparent = true;
            m.depthWrite = false;
            m.blending = THREE.AdditiveBlending;
            if (name === 'FX_DuoAuraRing') m.opacity = Math.min(m.opacity || 0.75, 0.72);
          }
          return m;
        });
        child.material = Array.isArray(child.material) ? clonedMats : clonedMats[0];
      });

      // Normalisation automatique d'axe si un mesh Blender differe de la convention attendue
      this._normalizeTemplateOrientation(name, tpl);
    }
  }

  _normalizeTemplateOrientation(name, tpl) {
    const box = new THREE.Box3().setFromObject(tpl);
    if (box.isEmpty()) return;
    const size = new THREE.Vector3();
    box.getSize(size);

    // FX_PierceLance doit pointer le long de +X
    if (name === 'FX_PierceLance' && size.z > size.x * 1.4) {
      const wrapper = new THREE.Group();
      wrapper.name = name;
      const inner = tpl.clone(true);
      inner.position.set(0, 0, 0);
      inner.rotation.set(0, Math.PI * 0.5, 0);
      wrapper.add(inner);
      this.templates[name] = wrapper;
    }

    // FX_DuoAuraRing doit etre a plat sur le sol (plan XZ -> Y tres fin)
    if (name === 'FX_DuoAuraRing' && size.y > size.z * 1.4 && size.y > 0.25) {
      const wrapper = new THREE.Group();
      wrapper.name = name;
      const inner = tpl.clone(true);
      inner.position.set(0, 0, 0);
      inner.rotation.set(Math.PI * 0.5, 0, 0);
      wrapper.add(inner);
      this.templates[name] = wrapper;
    }

    // FX_BladeSpinRing / FX_CounterCross / FX_LockReticle doivent faire face a la camera (plan XY -> Z fin)
    if (
      (name === 'FX_BladeSpinRing' || name === 'FX_CounterCross' || name === 'FX_LockReticle') &&
      size.z > size.y * 1.4 &&
      size.z > 0.2
    ) {
      const wrapper = new THREE.Group();
      wrapper.name = name;
      const inner = tpl.clone(true);
      inner.position.set(0, 0, 0);
      inner.rotation.set(Math.PI * 0.5, 0, 0);
      wrapper.add(inner);
      this.templates[name] = wrapper;
    }
  }

  _createBladeEdgeTrailFX() {
    // Deux fines trainees d'energie effilees collees a la pointe et au fil de la demi-lame (tournent AVEC la lame !)
    const grp = new THREE.Group();
    const makeTaperedArc = (rOuter, width, startAngle, spanAngle, colorHex, opacity, zOff) => {
      const segs = 20;
      const positions = [];
      const indices = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = startAngle + u * spanAngle;
        // Pointe ultra-fine aux deux extremites, legerement plus large pres du fil de la lame
        const taper = Math.pow(Math.sin(u * Math.PI), 0.85) * (0.35 + 0.65 * u);
        const rOut = rOuter;
        const rIn = rOuter - width * taper;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        positions.push(ca * rOut, sa * rOut, zOff);
        positions.push(ca * rIn, sa * rIn, zOff);
        if (i < segs) {
          const base = i * 2;
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
        }
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geom.setIndex(indices);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      return new THREE.Mesh(geom, mat);
    };

    // Trainee principale qui file dans le sillage de la pointe courbe de la lame (rose pastel + fil blanc pur)
    grp.add(makeTaperedArc(0.42, 0.048, -Math.PI * 0.92, Math.PI * 0.62, 0xf9a8d4, 0.68, 0.018));
    grp.add(makeTaperedArc(0.425, 0.018, -Math.PI * 0.84, Math.PI * 0.52, 0xffffff, 0.88, 0.026));
    // Contre-trainee fine cote pommeau pour equilibrer la rotation rapide sans fermer de cercle !
    grp.add(makeTaperedArc(0.36, 0.032, Math.PI * 0.14, Math.PI * 0.44, 0xfbcfe8, 0.46, 0.012));
    return grp;
  }

  _createBladeMotionStreaksFX() {
    // 3 fines aiguilles de vitesse orientees selon la trajectoire (vx, vy) derriere la lame
    const grp = new THREE.Group();
    const specs = [
      { y: 0.16, len: 0.52, w: 0.016, col: 0xffffff, op: 0.72 },
      { y: 0.0, len: 0.68, w: 0.022, col: 0xf9a8d4, op: 0.64 },
      { y: -0.15, len: 0.44, w: 0.014, col: 0xfbcfe8, op: 0.56 },
    ];
    for (const sp of specs) {
      const geom = new THREE.BufferGeometry();
      // Triangle tres effile pointant vers +X (la lame) avec queue fine vers -X
      const verts = new Float32Array([
        0.04, sp.y + sp.w * 0.5, 0.02,
        0.04, sp.y - sp.w * 0.5, 0.02,
        -sp.len, sp.y, 0.02,
      ]);
      geom.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      const mat = new THREE.MeshBasicMaterial({
        color: sp.col,
        transparent: true,
        opacity: sp.op,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      grp.add(new THREE.Mesh(geom, mat));
    }
    return grp;
  }

  _clone(name) {
    const tpl = this.templates[name];
    if (!tpl) return createProceduralFallback(name);
    const cloned = tpl.clone(true);
    cloned.position.set(0, 0, 0);
    cloned.rotation.set(0, 0, 0);
    cloned.scale.set(1, 1, 1);
    return cloned;
  }

  /**
   * Cree le prop 3D de la double-lame complete (FX_BladeCombined) pour la main droite de Charlotte.
   */
  createCombinedBladeProp() {
    const holder = new THREE.Group();
    holder.name = 'CharlotteBladeCombinedProp';
    const blade = this._clone('FX_BladeCombined');
    holder.add(blade);
    // Alignement anatomique sur l'axe du poing droit (+Z = axe de prise)
    holder.position.set(-0.062, -0.024, 0.014);
    holder.rotation.set(0.06, -0.08, 0.0);
    holder.scale.setScalar(1.0);
    return holder;
  }

  /**
   * Cree le prop 3D d'une demi-lame courbe (FX_BladeHalfA ou FX_BladeHalfB)
   * pour la main droite ou gauche de Charlotte / Charles.
   */
  createHalfBladeProp(which = 'A', hand = 'right') {
    const holder = new THREE.Group();
    const tplName = which === 'B' ? 'FX_BladeHalfB' : 'FX_BladeHalfA';
    holder.name = `CharlotteBladeHalf${which}_${hand}`;
    const blade = this._clone(tplName);
    holder.add(blade);

    if (hand === 'left') {
      holder.position.set(0.062, -0.024, 0.014);
      holder.rotation.set(0.06, 0.08, 0.0);
    } else {
      holder.position.set(-0.062, -0.024, 0.014);
      holder.rotation.set(0.06, -0.08, 0.0);
    }
    holder.scale.setScalar(1.0);
    return holder;
  }

  _createFighterRig() {
    const g = new THREE.Group();
    this.root.add(g);

    const slashArc = this._clone('FX_SlashArc');
    slashArc.visible = false;
    g.add(slashArc);

    const slashArc2 = this._clone('FX_SlashArc');
    slashArc2.visible = false;
    g.add(slashArc2);

    const pierceLance = this._clone('FX_PierceLance');
    pierceLance.visible = false;
    g.add(pierceLance);

    // Glint de telegraph Brise-Garde pendant le startup de charlotte_special_pierce
    const pierceGlintGroup = new THREE.Group();
    const glintReticle = this._clone('FX_LockReticle');
    const glintStar = this._clone('FX_Star4');
    const glintCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    pierceGlintGroup.add(glintReticle, glintStar, glintCore);
    pierceGlintGroup.visible = false;
    g.add(pierceGlintGroup);

    const counterCross = this._clone('FX_CounterCross');
    counterCross.visible = false;
    g.add(counterCross);

    const counterRing = this._clone('FX_BladeSpinRing');
    counterRing.visible = false;
    g.add(counterRing);

    // Duo 10s Super : auras choregraphiques au sol + aura corps Charles + slash miroir
    const duoAuraMain = this._clone('FX_DuoAuraRing');
    duoAuraMain.visible = false;
    g.add(duoAuraMain);

    const duoAuraCharles = this._clone('FX_DuoAuraRing');
    duoAuraCharles.visible = false;
    g.add(duoAuraCharles);

    const charlesAuraHalo = this._clone('FX_BladeSpinRing');
    charlesAuraHalo.visible = false;
    g.add(charlesAuraHalo);

    const charlesSlashArc = this._clone('FX_SlashArc');
    charlesSlashArc.visible = false;
    g.add(charlesSlashArc);

    const wingOrnaments = [];
    for (let i = 0; i < 2; i++) {
      const w = this._clone('FX_WingOrnament');
      w.visible = false;
      g.add(w);
      wingOrnaments.push(w);
    }

    const arcStars = [];
    for (let i = 0; i < 6; i++) {
      const s = this._clone('FX_Star4');
      s.visible = false;
      g.add(s);
      arcStars.push(s);
    }

    const impactFlash = this._clone('FX_ImpactBurst');
    impactFlash.visible = false;
    g.add(impactFlash);

    return {
      group: g,
      slashArc,
      slashArc2,
      pierceLance,
      pierceGlintGroup,
      glintReticle,
      glintStar,
      glintCore,
      counterCross,
      counterRing,
      duoAuraMain,
      duoAuraCharles,
      charlesAuraHalo,
      charlesSlashArc,
      wingOrnaments,
      arcStars,
      impactFlash,
    };
  }

  _toWorldX(px, C) {
    return (px - C.STAGE_WIDTH * 0.5) / PIXELS_PER_METER;
  }

  _toWorldY(py, C) {
    return (C.GROUND_Y - py) / PIXELS_PER_METER;
  }

  ingestEvents(events, C, matchChars = null) {
    if (!events || !C) return;
    for (const ev of events) {
      const wx = this._toWorldX(ev.x || C.STAGE_WIDTH / 2, C);
      const wy = this._toWorldY(ev.y || C.GROUND_Y - 80, C);
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
      const isSonyaEvent =
        moveId.startsWith('sonya_') ||
        Boolean(matchChars && ev.attackerId && matchChars[ev.attackerId] === 'sonya') ||
        Boolean(matchChars && ev.ownerId && matchChars[ev.ownerId] === 'sonya');

      if (ev.type === 'hit' && !isSonyaEvent) {
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.20, ev.heavy ? 0.86 : 0.54, 0.20);
        const starCount = ev.heavy ? 4 : 2;
        for (let i = 0; i < starCount; i++) {
          const a = (i / starCount) * Math.PI * 2 + Math.random() * 0.5;
          const spd = 2.2 + Math.random() * 2.4;
          this._spawnBurst('FX_Star4', wx, wy, 0.18, ev.heavy ? 0.46 : 0.30, 0.26, {
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            vz: (Math.random() - 0.5) * 1.2,
            spin: 12,
          });
        }
      } else if (ev.type === 'block' && !isSonyaEvent) {
        this._spawnBurst('FX_CounterCross', wx, wy, 0.20, 0.42, 0.18, { spin: 5 });
        for (let i = 0; i < 2; i++) {
          const a = (i / 2) * Math.PI * 2 + 0.4;
          this._spawnBurst('FX_Star4', wx, wy, 0.18, 0.28, 0.20, {
            vx: Math.cos(a) * 1.6,
            vy: Math.sin(a) * 1.6,
            spin: 10,
          });
        }
      } else if (ev.type === 'guard_break') {
        // Eclat brise-garde net sans cercle encombrant
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.26, 1.45, 0.34, { spin: 14 });
        this._spawnBurst('FX_LockReticle', wx, wy, 0.24, 1.05, 0.30, { spin: -10 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const spd = 2.8 + (i % 2) * 1.4;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 0.62, 0.38, {
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            vz: (Math.random() - 0.5) * 1.4,
            spin: 15,
          });
        }
      } else if (ev.type === 'counter_parry' || ev.type === 'projectile_parry') {
        this._spawnBurst('FX_CounterCross', wx, wy, 0.26, ev.type === 'counter_parry' ? 0.92 : 0.72, 0.26, {
          spin: 3.5,
        });
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.22, 0.78, 0.22, { spin: 10 });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 0.48, 0.30, {
            vx: Math.cos(a) * 2.5,
            vy: Math.sin(a) * 2.5,
            vz: (Math.random() - 0.5) * 1.0,
            spin: 14,
          });
        }
      } else if (ev.type === 'blade_throw') {
        // Lancer epure : zero anneau moche, uniquement 2 fines etincelles au depart de la lame
        for (let i = 0; i < 2; i++) {
          const a = (i / 2) * Math.PI * 2 + 0.5;
          this._spawnBurst('FX_Star4', wx, wy, 0.20, 0.28, 0.20, {
            vx: Math.cos(a) * 1.6,
            vy: Math.sin(a) * 1.6,
            spin: 11,
          });
        }
      } else if (ev.type === 'duo_spawn') {
        // Effet d'invocation propre et lisible (anneau plat au sol + etincelles sans masquer le visage)
        this._spawnBurst('FX_DuoAuraRing', wx, 0.03, 0.0, 1.35, 0.42, { spin: 5 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx + Math.cos(a) * 0.45, 0.28, 0.16, 0.65, 0.36, {
            vx: Math.cos(a) * 1.9,
            vy: 1.8 + Math.random() * 0.8,
            spin: 12,
          });
        }
      } else if (ev.type === 'charles_shockwave') {
        // Onde de choc puissante sur le 3e coup de Gatling de Charles (repousse loin l'ennemi)
        this._spawnBurst('FX_BladeSpinRing', wx, wy, 0.24, 1.85, 0.28, { spin: 18 });
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.26, 1.95, 0.26, { spin: 14 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 0.88, 0.34, {
            vx: Math.cos(a) * 3.4,
            vy: Math.sin(a) * 2.6,
            spin: 16,
          });
        }
      } else if (ev.type === 'charlotte_buff_broken') {
        // Buff brise (Charlotte touchee en retrait) : eclat net !
        this._spawnBurst('FX_CounterCross', wx, wy, 0.24, 1.45, 0.32, { spin: 6 });
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.26, 1.65, 0.28, { spin: 12 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 0.8, 0.36, {
            vx: Math.cos(a) * 2.8,
            vy: Math.sin(a) * 2.4 + 0.6,
            spin: 14,
          });
        }
      } else if (ev.type === 'duo_end') {
        this._spawnBurst('FX_DuoAuraRing', wx, 0.03, 0.0, 1.15, 0.34, { spin: -5 });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy + 0.15, 0.2, 0.6, 0.3, {
            vx: Math.cos(a) * 1.6,
            vy: 1.5,
            spin: 10,
          });
        }
      } else if (ev.type === 'duo_sync_hit') {
        const dx = this._toWorldX(ev.doubleX !== undefined ? ev.doubleX : ev.x || C.STAGE_WIDTH / 2, C);
        const dy = this._toWorldY(ev.doubleY !== undefined ? ev.doubleY - 78 : ev.y || C.GROUND_Y - 80, C);
        this._spawnBurst('FX_SlashArc', dx, dy, 0.20, 1.18, 0.22, { spin: 9 });
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.24, 1.35, 0.24, { spin: 12 });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.4;
          this._spawnBurst('FX_Star4', wx, wy, 0.22, 0.78, 0.30, {
            vx: Math.cos(a) * 2.6,
            vy: Math.sin(a) * 2.6,
            spin: 14,
          });
        }
      } else if (ev.type === 'super_flash' && !isSonyaEvent) {
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.26, 2.1, 0.38, { spin: 10 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 1.05, 0.44, {
            vx: Math.cos(a) * 3.1,
            vy: Math.sin(a) * 3.1,
            vz: (Math.random() - 0.5) * 1.4,
            spin: 14,
          });
        }
      }
    }
  }

  _initBurstPools(capacities) {
    for (const [tplName, count] of Object.entries(capacities)) {
      const pool = [];
      for (let i = 0; i < count; i++) {
        const mesh = this._clone(tplName);
        mesh.visible = false;
        this.root.add(mesh);
        pool.push({ mesh, tplName, inUse: false });
      }
      this._burstPools[tplName] = pool;
    }
  }

  _acquireBurstSlot(tplName) {
    let pool = this._burstPools[tplName];
    if (!pool) {
      pool = [];
      this._burstPools[tplName] = pool;
    }
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].inUse) {
        pool[i].inUse = true;
        return pool[i];
      }
    }
    for (let i = 0; i < this.bursts.length; i++) {
      if (this.bursts[i].slot.tplName === tplName) {
        const recycled = this.bursts.splice(i, 1)[0];
        return recycled.slot;
      }
    }
    const mesh = this._clone(tplName);
    mesh.visible = false;
    this.root.add(mesh);
    const slot = { mesh, tplName, inUse: true };
    pool.push(slot);
    return slot;
  }

  _releaseBurstSlot(slot) {
    slot.inUse = false;
    slot.mesh.visible = false;
  }

  _spawnBurst(tplName, x, y, z, scale, maxLife, vel = {}) {
    if (this.bursts.length >= 34) {
      const old = this.bursts.shift();
      this._releaseBurstSlot(old.slot);
    }
    const slot = this._acquireBurstSlot(tplName);
    const mesh = slot.mesh;
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.setScalar(scale * 0.4);
    this.bursts.push({
      slot,
      mesh,
      baseScale: scale,
      life: maxLife,
      maxLife,
      vx: vel.vx || 0,
      vy: vel.vy || 0,
      vz: vel.vz || 0,
      spin: vel.spin || 6,
      flatGround: tplName === 'FX_DuoAuraRing',
    });
  }

  _hideRig(rig) {
    rig.slashArc.visible = false;
    rig.slashArc2.visible = false;
    rig.pierceLance.visible = false;
    rig.pierceGlintGroup.visible = false;
    rig.counterCross.visible = false;
    rig.counterRing.visible = false;
    rig.duoAuraMain.visible = false;
    rig.duoAuraCharles.visible = false;
    rig.charlesAuraHalo.visible = false;
    rig.charlesSlashArc.visible = false;
    for (const w of rig.wingOrnaments) w.visible = false;
    for (const s of rig.arcStars) s.visible = false;
    rig.impactFlash.visible = false;
  }

  update(engine, actors, doubleActors, dt, C) {
    const STATE = C.STATE;
    const frozen = engine.hitstopFrames > 0 || engine.superFlashFrames > 0;
    if (!frozen) this._time += dt;
    const t = this._time;

    // 1. Mettre a jour les FX 3D d'attaque, Contre, Brise-Garde & Duo 10s pour chaque Charlotte
    for (const [slot, f] of [
      ['p1', engine.p1],
      ['p2', engine.p2],
    ]) {
      const rig = this.rigs[slot];
      this._hideRig(rig);
      if (f.charId !== 'charlotte') continue;

      const actor = actors && actors[slot];
      const hidden = Boolean(engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(f));
      const fWorldX = this._toWorldX(f.x, C);
      const fWorldY = this._toWorldY(f.y, C);
      const dir = f.facing >= 0 ? 1 : -1;

      // Position reelle 3D de la main droite de Charlotte
      const handPos = this._tmpHand;
      const rightHand = actor && actor.vrm && actor.vrm.humanoid.getRawBoneNode('rightHand');
      if (rightHand && !hidden) {
        rightHand.getWorldPosition(handPos);
        handPos.z = Math.max(0.08, handPos.z);
      } else {
        handPos.set(fWorldX + dir * 0.30, fWorldY + 1.0, 0.12);
      }

      // A. Mode Invocation Charles (10s) : visibilite epuree — uniquement deux discrets anneaux plats au sol !
      //    (Zero gros anneau vertical ou ailes devant les visages !)
      const duoActive = (f.doubleTimer || 0) > 0;
      if (duoActive && !hidden) {
        const fadeOut = f.doubleTimer < 60 ? Math.max(0.2, f.doubleTimer / 60) : 1.0;
        const pulse = 1.0 + Math.sin(t * 5.0) * 0.04;

        // Discret anneau plat au sol sous Charles (combattant controle a f.x, f.y)
        rig.duoAuraMain.visible = true;
        rig.duoAuraMain.position.set(fWorldX, 0.02, 0.0);
        rig.duoAuraMain.rotation.set(0, t * 2.0 * dir, 0);
        rig.duoAuraMain.scale.setScalar(0.72 * pulse * fadeOut);

        // Discret anneau plat au sol sous Charlotte en retrait (danse de buff a f.doubleX)
        const charX = this._toWorldX(f.doubleX !== undefined ? f.doubleX : f.x - dir * 150, C);
        rig.duoAuraCharles.visible = true;
        rig.duoAuraCharles.position.set(charX, 0.025, 0.0);
        rig.duoAuraCharles.rotation.set(0, -t * 2.4, 0);
        rig.duoAuraCharles.scale.setScalar(0.82 * pulse * fadeOut);
      }

      if (hidden) continue;

      // B. FX d'attaques de Charlotte
      if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const sf = f.stateFrame;
        const rel = sf - m.startup;
        const inActive = rel >= 0 && rel < m.active;
        const inVisualWindow = rel >= 0 && rel < m.active + 5;
        const step = m.gatlingStep || 1;
        const id = m.id || '';

        // 1. Special Neutre : Double Estoc Lourd (Unblockable Guard Break)
        if (id === 'charlotte_special_pierce') {
          if (sf < m.startup) {
            // Telegraph brillant sur l'arme (avertissement visuel clair brise-garde)
            const u = sf / Math.max(1, m.startup);
            const pulse = 0.65 + 0.45 * Math.sin(u * Math.PI * 5);
            rig.pierceGlintGroup.visible = true;
            rig.pierceGlintGroup.position.set(handPos.x + dir * 0.14, handPos.y + 0.04, 0.22);
            rig.pierceGlintGroup.scale.setScalar((0.55 + u * 0.72) * pulse);
            rig.glintReticle.rotation.z = t * 8.0 * dir;
            rig.glintStar.rotation.z = -t * 14.0;
            rig.glintCore.rotation.set(t * 7, t * 9, 0);
          } else if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
            const thrustOriginX = fWorldX + dir * 0.34;
            const thrustOriginY = fWorldY + 0.96;

            rig.pierceLance.visible = true;
            rig.pierceLance.position.set(thrustOriginX, thrustOriginY, 0.18);
            rig.pierceLance.rotation.set(t * 18 * dir, dir > 0 ? 0 : Math.PI, 0);
            const lenScale = (0.95 + prog * 0.72) * (rel < m.active ? 1.0 : fade);
            rig.pierceLance.scale.set(lenScale, 1.18 * fade, 1.18 * fade);

            rig.impactFlash.visible = true;
            rig.impactFlash.position.set(thrustOriginX + dir * (0.95 + prog * 0.45), thrustOriginY, 0.22);
            rig.impactFlash.scale.setScalar(1.25 * fade);
            rig.impactFlash.rotation.set(0, 0, t * 14);

            for (let i = 0; i < 4; i++) {
              const st = rig.arcStars[i];
              st.visible = true;
              const u = 0.25 + i * 0.26;
              st.position.set(
                thrustOriginX + dir * (u * 1.45),
                thrustOriginY + Math.sin(t * 22 + i * 1.7) * 0.18,
                0.24
              );
              st.scale.setScalar(0.72 * fade);
              st.rotation.set(0, t * 10 + i, t * 16);
            }
          }
        }
        // 2. Special Bas : Posture Defensive & Contre — pose lames croisees epuree (juste un micro-reflet discret)
        else if (id === 'charlotte_special_counter') {
          const cw = m.counterWindow;
          const inCounter = cw ? sf >= cw.start && sf < cw.end : inActive;
          if (inCounter) {
            const pulse = 0.88 + Math.sin(t * 14) * 0.14;
            const st = rig.arcStars[0];
            st.visible = true;
            st.position.set(fWorldX + dir * 0.26, fWorldY + 1.00, 0.24);
            st.scale.setScalar(0.28 * pulse);
            st.rotation.set(0, 0, t * 4.5);
          }
        }
        // 3. Riposte Contre : Double Slash X-Cross vif et proportionne
        else if (id === 'charlotte_counter_riposte') {
          if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * 0.28, fWorldY + 0.94, 0.20);
            rig.slashArc.rotation.set(0.28, dir > 0 ? 0 : Math.PI, 0.55 - prog * 1.15);
            rig.slashArc.scale.setScalar(0.74 * fade);

            rig.slashArc2.visible = true;
            rig.slashArc2.position.set(fWorldX + dir * 0.32, fWorldY + 0.94, 0.24);
            rig.slashArc2.rotation.set(-0.28, dir > 0 ? 0 : Math.PI, -0.55 + prog * 1.15);
            rig.slashArc2.scale.setScalar(0.78 * fade);

            rig.counterCross.visible = true;
            rig.counterCross.position.set(fWorldX + dir * 0.52, fWorldY + 0.94, 0.26);
            rig.counterCross.rotation.set(0, dir > 0 ? 0 : Math.PI, prog * 0.35);
            rig.counterCross.scale.setScalar(0.58 * fade);

            for (let i = 0; i < 3; i++) {
              const st = rig.arcStars[i];
              const a = (i / 3) * Math.PI * 2 + prog * 2.0;
              st.visible = true;
              st.position.set(
                fWorldX + dir * 0.46 + Math.cos(a) * 0.42,
                fWorldY + 0.94 + Math.sin(a) * 0.38,
                0.28
              );
              st.scale.setScalar(0.36 * fade);
              st.rotation.set(0, t * 9, t * 14);
            }
          }
        }
        // 4. Special Cote (Boomerang) & Special Haut (Lame Celeste) : petit coup de poignet fin (zero cercle!)
        else if (id === 'charlotte_special_boomerang' || id === 'charlotte_special_sky_blade') {
          if (rel >= -1 && rel < m.active + 3) {
            const fade = rel < m.active ? 1.0 : Math.max(0.1, 1 - (rel - m.active + 1) / 3);
            const isSky = id === 'charlotte_special_sky_blade';
            rig.slashArc.visible = true;
            rig.slashArc.position.set(
              fWorldX + dir * (isSky ? 0.14 : 0.26),
              fWorldY + (isSky ? 1.10 : 0.92),
              0.18
            );
            rig.slashArc.rotation.set(
              isSky ? 0.2 : 0.95,
              dir > 0 ? 0 : Math.PI,
              isSky ? Math.PI * 0.5 : -0.25 + rel * 0.22
            );
            rig.slashArc.scale.setScalar(0.40 * fade);
          }
        }
        // 5. Super Art Activation (charlotte_super_duo) : anneau au sol propre sans masquer le modele
        else if (id === 'charlotte_super_duo') {
          const prog = Math.min(1, sf / Math.max(1, m.startup + m.active));
          rig.duoAuraMain.visible = true;
          rig.duoAuraMain.position.set(fWorldX, 0.03, 0.0);
          rig.duoAuraMain.rotation.set(0, t * 5.0, 0);
          rig.duoAuraMain.scale.setScalar(0.65 + prog * 0.45);
        }
        // 6. Normal Haut 1/2/3 : Grande pirouette ascendante a traits fins et tranchants !
        else if (m.normalDir === 'up' || id.startsWith('charlotte_up_')) {
          if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
            const radius = (0.82 + step * 0.11) * (0.86 + 0.18 * prog);

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * 0.10, fWorldY + 0.96, 0.16);
            const sweepRot = Math.PI * 0.56 - prog * Math.PI * 0.46;
            rig.slashArc.rotation.set(0.22 * dir, dir > 0 ? 0 : Math.PI, Math.PI * 0.5 + sweepRot * 0.42);
            rig.slashArc.scale.set(radius, radius, radius * fade);

            if (step === 3) {
              rig.slashArc2.visible = true;
              rig.slashArc2.position.set(fWorldX + dir * 0.08, fWorldY + 1.04, 0.20);
              rig.slashArc2.rotation.set(-0.35 * dir, dir > 0 ? 0 : Math.PI, Math.PI * 0.5 - prog * 0.7);
              rig.slashArc2.scale.setScalar(radius * 0.86 * fade);
            }

            const tipAngle = Math.PI * (0.88 - prog * 0.76);
            for (let i = 0; i < 2; i++) {
              const st = rig.arcStars[i];
              st.visible = true;
              const a = tipAngle + i * 0.28;
              st.position.set(
                fWorldX + dir * Math.cos(a) * radius * 0.96,
                fWorldY + 0.96 + Math.sin(a) * radius * 0.96,
                0.22
              );
              st.scale.setScalar((0.28 - i * 0.06) * fade);
              st.rotation.set(0, t * 9 + i, t * 13);
            }
          }
        }
        // 7. Normal Bas 1/2/3 : Grand balayage ras du sol a traits fins et elegants
        else if (m.normalDir === 'down' || id.startsWith('charlotte_down_')) {
          if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
            const reachScale = 0.84 + step * 0.13;

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * (0.32 + step * 0.06), fWorldY + 0.22, 0.16);
            rig.slashArc.rotation.set(1.22, dir > 0 ? 0 : Math.PI, -0.45 + prog * 0.92);
            rig.slashArc.scale.set(reachScale, reachScale * 0.88, reachScale * fade);

            for (let i = 0; i < 2; i++) {
              const st = rig.arcStars[i];
              st.visible = true;
              st.position.set(
                fWorldX + dir * (0.44 + i * 0.32),
                fWorldY + 0.14 + (i % 2) * 0.06,
                0.22
              );
              st.scale.setScalar(0.24 * fade);
              st.rotation.set(0, t * 8 + i, t * 12);
            }
          }
        }
        // 8. Aeriens (charlotte_jump_light / charlotte_jump_heavy)
        else if (id === 'charlotte_jump_light' || id === 'charlotte_jump_heavy') {
          if (inVisualWindow) {
            const heavy = id === 'charlotte_jump_heavy';
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * 0.20, fWorldY + 0.84, 0.18);
            rig.slashArc.rotation.set(0.35, dir > 0 ? 0 : Math.PI, 0.7 - prog * 1.7);
            rig.slashArc.scale.setScalar((heavy ? 1.08 : 0.86) * fade);

            if (heavy) {
              rig.slashArc2.visible = true;
              rig.slashArc2.position.set(fWorldX + dir * 0.22, fWorldY + 0.84, 0.22);
              rig.slashArc2.rotation.set(-0.45, dir > 0 ? 0 : Math.PI, -0.5 + prog * 1.5);
              rig.slashArc2.scale.setScalar(0.94 * fade);
            }
          }
        }
        // 9. Normal Neutre 1/2/3 & Normal Cote 1/2/3 : Grande amplitude mais traits fins ultra-tranchants !
        else if (inVisualWindow) {
          const isSide = m.normalDir === 'side' || id.startsWith('charlotte_side_');
          const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
          const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
          const scaleBase = isSide ? 0.96 + step * 0.12 : 0.78 + step * 0.10;

          // Alterne l'inclinaison sur la chaine Gatling 1 -> 2 -> 3
          const tiltX = step === 1 ? 0.42 : step === 2 ? -0.42 : 0.24;
          const sweepZ = step === 2 ? -0.5 + prog * 1.0 : 0.5 - prog * 1.0;

          rig.slashArc.visible = true;
          rig.slashArc.position.set(fWorldX + dir * (isSide ? 0.34 : 0.24), fWorldY + 0.95, 0.18);
          rig.slashArc.rotation.set(tiltX, dir > 0 ? 0 : Math.PI, sweepZ);
          rig.slashArc.scale.set(scaleBase * (0.88 + 0.16 * prog), scaleBase * 0.92, scaleBase * fade);

          // Finisher 3 : double-lame croisee propre (sans gros flash parasite)
          if (step === 3) {
            rig.slashArc2.visible = true;
            rig.slashArc2.position.set(fWorldX + dir * (isSide ? 0.38 : 0.28), fWorldY + 0.95, 0.22);
            rig.slashArc2.rotation.set(-0.34, dir > 0 ? 0 : Math.PI, -sweepZ);
            rig.slashArc2.scale.setScalar(scaleBase * 0.86 * fade);
          }

          for (let i = 0; i < 2; i++) {
            const st = rig.arcStars[i];
            st.visible = true;
            const a = -0.45 + i * 0.9 + prog * 0.45;
            st.position.set(
              fWorldX + dir * (0.28 + Math.cos(a) * scaleBase * 0.94),
              fWorldY + 0.95 + Math.sin(a) * scaleBase * 0.62,
              0.22
            );
            st.scale.setScalar(0.24 * fade);
            st.rotation.set(0, t * 9 + i, t * 13);
          }
        }
      } else if (f.state === STATE.BLOCKSTUN) {
        // Garde discrete sans anneau encombrant
        rig.counterCross.visible = true;
        rig.counterCross.position.set(fWorldX + dir * 0.34, fWorldY + 0.90, 0.20);
        rig.counterCross.rotation.set(0, dir > 0 ? 0.28 : Math.PI - 0.28, 0);
        rig.counterCross.scale.setScalar(0.36);
      }
    }

    // 2. Projectiles lames 3D en vol (blade_boomerang & blade_homing) — zero allocation de tableau
    const allProjs = engine.projectiles || [];
    let bladeSlotIdx = 0;
    for (let pi = 0; pi < allProjs.length && bladeSlotIdx < this.projectilePool.length; pi++) {
      const p = allProjs[pi];
      if (!p || (p.kind !== 'blade_boomerang' && p.kind !== 'blade_homing')) continue;
      const slot = this.projectilePool[bladeSlotIdx++];
      const wx = this._toWorldX(p.x, C);
      const wy = this._toWorldY(p.y, C);
      const isHoming = p.kind === 'blade_homing';
      const isLock = isHoming && p.phase === 'lock';
      const isDive = isHoming && p.phase === 'dive';
      const spinDir = (p.facing || 1) >= 0 ? -1 : 1;
      const spin =
        ((typeof p.spinAngle === 'number' ? p.spinAngle : 0) + t * (isLock ? 8 : 22)) * spinDir;
      const scaleMult = p.duoBoosted ? 1.14 : 1.0;

      slot.group.visible = true;
      slot.group.position.set(wx, wy, 0.20);

      // Modele 3D de la demi-lame + ses trainees fines tournoient proprement a plat face camera !
      slot.bladeHolder.rotation.set(
        isLock ? 0.06 : 0.14 * Math.sin(spin * 0.5),
        isLock ? 0.06 : 0.12 * Math.cos(spin * 0.5),
        spin
      );
      slot.bladeHolder.scale.setScalar(1.22 * scaleMult);

      // FX sur la lame elle-meme : trainees d'air collees au fil + reflet scintillant sur la gemme
      slot.bladeEdgeTrail.visible = !isLock;
      slot.bladeEdgeTrail.scale.setScalar(isDive || p.duoBoosted ? 1.14 : 1.0);
      slot.bladeGemGlint.visible = true;
      const gemPulse = isLock ? 1.15 + Math.sin(t * 28) * 0.32 : 0.72 + Math.sin(t * 20) * 0.22;
      slot.bladeGemGlint.scale.setScalar((isLock ? 0.44 : 0.26) * gemPulse);
      slot.bladeGemGlint.rotation.set(0, 0, -spin * 0.6 + t * 8);

      // Fines lignes de vitesse dans le sillage (orientees selon le vecteur vitesse en monde 3D)
      const vx = typeof p.vx === 'number' ? p.vx : (p.facing || 1) * 8;
      const vyWorld = typeof p.vy === 'number' ? -p.vy : 0; // Y ecran inverse par rapport a Y monde
      const speedMag = Math.hypot(vx, vyWorld);
      if (!isLock && speedMag > 0.6) {
        slot.motionStreaks.visible = true;
        slot.motionStreaks.rotation.set(0, 0, Math.atan2(vyWorld, vx));
        const streakLen = Math.min(1.55, Math.max(0.75, (isDive ? 1.45 : 0.95) * scaleMult));
        slot.motionStreaks.scale.set(streakLen, 1.0, 1.0);
      } else {
        slot.motionStreaks.visible = false;
      }

      // Aucun cercle ni anneau ferme autour de la lame !
      slot.spinRing.visible = false;
      slot.boostHalo.visible = false;
      slot.lockReticle.visible = false;

      // Etincelles fines de sillage ou eclat de verrouillage au sommet
      for (let s = 0; s < slot.stars.length; s++) {
        const st = slot.stars[s];
        if (isLock) {
          st.visible = s < 2;
          const a = t * 10 + s * Math.PI;
          const r = 0.22 + Math.sin(t * 18) * 0.04;
          st.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.10);
          st.scale.setScalar(0.32 - s * 0.06);
          st.rotation.set(0, 0, t * 10);
        } else {
          st.visible = s < 2;
          const dirX = speedMag > 0.1 ? -vx / speedMag : -(p.facing || 1);
          const dirY = speedMag > 0.1 ? -vyWorld / speedMag : 0;
          const dist = 0.26 + s * 0.22;
          st.position.set(
            dirX * dist + Math.cos(t * 16 + s * 2.5) * 0.09,
            dirY * dist + Math.sin(t * 16 + s * 2.5) * 0.09,
            0.08
          );
          st.scale.setScalar(0.24 - s * 0.06);
          st.rotation.set(0, t * 10, t * 16);
        }
      }
    }
    for (let i = bladeSlotIdx; i < this.projectilePool.length; i++) {
      this.projectilePool[i].group.visible = false;
    }

    // 3. Particules / Explosions d'impact 3D transitoires
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      if (!frozen) {
        b.life -= dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y += b.vy * dt;
        b.mesh.position.z += b.vz * dt;
        b.vx *= 0.92;
        b.vy *= 0.92;
        if (b.flatGround) {
          b.mesh.rotation.y += b.spin * dt;
        } else {
          b.mesh.rotation.z += b.spin * dt;
          b.mesh.rotation.y += b.spin * 0.6 * dt;
        }
      }
      if (b.life <= 0) {
        this._releaseBurstSlot(b.slot);
        this.bursts.splice(i, 1);
        continue;
      }
      const prog = 1 - b.life / b.maxLife;
      const sc = b.baseScale * (prog < 0.22 ? 0.5 + (prog / 0.22) * 0.75 : (1 - prog) / 0.78);
      b.mesh.scale.setScalar(Math.max(0.01, sc));
    }
  }
}
