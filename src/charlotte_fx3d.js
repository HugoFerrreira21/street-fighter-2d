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

  const matSky = new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide });
  const matSkyLight = new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide });
  const matWhite = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
  const matSilver = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.72,
    roughness: 0.24,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.22,
    side: THREE.DoubleSide,
  });
  const matInk = new THREE.MeshBasicMaterial({ color: 0x18181b, side: THREE.DoubleSide });
  const matGold = new THREE.MeshBasicMaterial({ color: 0xfef08a, side: THREE.DoubleSide });
  const matSkyGlow = new THREE.MeshBasicMaterial({
    color: 0x60a5fa,
    transparent: true,
    opacity: 0.78,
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

    // Cristal losange bleu ciel a la garde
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

      const edge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.35, 0.015, 0.075), matSky);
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
      new THREE.RingGeometry(0.68, 1.04, 28, 1, -Math.PI * 0.46, Math.PI * 0.92),
      matSky
    );
    const arcCore = new THREE.Mesh(
      new THREE.RingGeometry(0.90, 1.03, 28, 1, -Math.PI * 0.42, Math.PI * 0.84),
      matWhite
    );
    arcCore.position.z = 0.014;
    const arcInk = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.72, 24, 1, -Math.PI * 0.44, Math.PI * 0.88),
      matInk
    );
    arcInk.position.z = -0.012;
    g.add(arcOuter, arcCore, arcInk);
  } else if (name === 'FX_PierceLance') {
    // Lance d'estoc brise-garde dirigee le long de +X (longueur ~1.4m)
    const coneOuter = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.35, 14, 1, true), matSkyGlow);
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
    const bar1 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.085, 0.04), matSky);
    bar1.rotation.z = Math.PI * 0.25;
    const bar2 = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.085, 0.04), matSky);
    bar2.rotation.z = -Math.PI * 0.25;
    const core1 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.036, 0.055), matWhite);
    core1.rotation.z = Math.PI * 0.25;
    const core2 = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.036, 0.055), matWhite);
    core2.rotation.z = -Math.PI * 0.25;
    const diamond = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.40, 4), matSkyLight);
    diamond.position.z = -0.02;
    g.add(bar1, bar2, core1, core2, diamond);
  } else if (name === 'FX_BladeSpinRing') {
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.032, 8, 32), matSkyGlow);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.015, 6, 28), matWhite);
    g.add(r1, r2);
  } else if (name === 'FX_LockReticle') {
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.30, 0.37, 4), matSky);
    const inner = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.19, 4), matWhite);
    inner.rotation.z = Math.PI * 0.25;
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.03, 0.02), matWhite);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.84, 0.02), matWhite);
    g.add(outer, inner, hBar, vBar);
  } else if (name === 'FX_DuoAuraRing') {
    // Anneau au sol dans le plan horizontal XZ
    const ringOuter = new THREE.Mesh(new THREE.RingGeometry(0.54, 0.72, 36), matSkyGlow);
    ringOuter.rotation.x = -Math.PI * 0.5;
    const ringInner = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.50, 32), matWhite);
    ringInner.rotation.x = -Math.PI * 0.5;
    ringInner.position.y = 0.008;
    g.add(ringOuter, ringInner);
  } else if (name === 'FX_WingOrnament') {
    const main = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), matWhite);
    main.scale.set(1.7, 0.65, 0.42);
    const feather = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 8), matSkyLight);
    feather.rotation.z = -Math.PI * 0.42;
    feather.position.set(0.18, 0.04, 0);
    g.add(main, feather);
  } else if (name === 'FX_ImpactBurst') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.055, i % 2 === 0 ? 0.52 : 0.36, 6),
        i % 2 === 0 ? matSky : matWhite
      );
      spike.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
      spike.rotation.z = a - Math.PI * 0.5;
      g.add(spike);
    }
    g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), matWhite));
  } else if (name === 'FX_Star4') {
    const v = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matWhite);
    v.scale.set(0.32, 1.55, 0.32);
    const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matSkyLight);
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
    this.projectilePool = [];
    for (let i = 0; i < 4; i++) {
      const grp = new THREE.Group();
      const bladeHolder = new THREE.Group();
      const blade = this._clone('FX_BladeHalfB');
      // Centrer le pivot visuel de la demi-lame pour un tournoiement propre
      blade.position.set(0, 0, -0.34);
      bladeHolder.add(blade);
      // Bascule la lame dans le plan XY camera pour qu'elle tournoie face a l'ecran
      bladeHolder.rotation.x = Math.PI * 0.5;
      grp.add(bladeHolder);

      const spinRing = this._clone('FX_BladeSpinRing');
      grp.add(spinRing);

      const lockReticle = this._clone('FX_LockReticle');
      lockReticle.visible = false;
      grp.add(lockReticle);

      const boostHalo = this._clone('FX_BladeSpinRing');
      boostHalo.visible = false;
      boostHalo.scale.setScalar(1.22);
      grp.add(boostHalo);

      const stars = [];
      for (let s = 0; s < 2; s++) {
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
        spinRing,
        lockReticle,
        boostHalo,
        stars,
      });
    }

    // Particules / explosions 3D transitoires (impacts, guard break, contre, duo)
    this.bursts = [];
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

    // Calibre materiaux + normalisation d'axes pour un rendu anime 3D lumineux et coherent
    for (const [name, tpl] of Object.entries(this.templates)) {
      const isAdditive =
        name === 'FX_BladeSpinRing' ||
        name === 'FX_DuoAuraRing' ||
        name === 'FX_LockReticle';

      tpl.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          m.side = THREE.DoubleSide;
          if (isAdditive || (name === 'FX_PierceLance' && m.transparent)) {
            m.transparent = true;
            m.depthWrite = false;
            m.blending = THREE.AdditiveBlending;
            if (name === 'FX_DuoAuraRing') m.opacity = Math.min(m.opacity || 0.85, 0.88);
          }
          if (m.emissive && m.emissiveIntensity !== undefined) {
            m.emissiveIntensity = Math.max(0.55, Math.min(1.8, m.emissiveIntensity));
          }
        }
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
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.20, ev.heavy ? 1.48 : 0.96, 0.22);
        const starCount = ev.heavy ? 6 : 3;
        for (let i = 0; i < starCount; i++) {
          const a = (i / starCount) * Math.PI * 2 + Math.random() * 0.5;
          const spd = 2.4 + Math.random() * 2.8;
          this._spawnBurst('FX_Star4', wx, wy, 0.18, ev.heavy ? 0.92 : 0.64, 0.30, {
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            vz: (Math.random() - 0.5) * 1.5,
            spin: 13,
          });
        }
      } else if (ev.type === 'block' && !isSonyaEvent) {
        this._spawnBurst('FX_BladeSpinRing', wx, wy, 0.20, 0.72, 0.20, { spin: 12 });
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.18, 0.52, 0.22, {
            vx: Math.cos(a) * 1.9,
            vy: Math.sin(a) * 1.9,
            spin: 10,
          });
        }
      } else if (ev.type === 'guard_break') {
        // Huge cyan/gold burst + expanding ring + flying stars!
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.26, 2.25, 0.38, { spin: 14 });
        this._spawnBurst('FX_LockReticle', wx, wy, 0.24, 1.75, 0.34, { spin: -10 });
        this._spawnBurst('FX_BladeSpinRing', wx, wy, 0.22, 1.9, 0.32, { spin: 16 });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const spd = 3.2 + (i % 2) * 1.6;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 1.05, 0.44, {
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            vz: (Math.random() - 0.5) * 1.8,
            spin: 16,
          });
        }
      } else if (ev.type === 'counter_parry' || ev.type === 'projectile_parry') {
        this._spawnBurst('FX_CounterCross', wx, wy, 0.26, ev.type === 'counter_parry' ? 1.55 : 1.25, 0.30, {
          spin: 3.5,
        });
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.22, 1.25, 0.24, { spin: 10 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 0.85, 0.36, {
            vx: Math.cos(a) * 2.9,
            vy: Math.sin(a) * 2.9,
            vz: (Math.random() - 0.5) * 1.2,
            spin: 14,
          });
        }
      } else if (ev.type === 'blade_throw') {
        this._spawnBurst('FX_BladeSpinRing', wx, wy, 0.18, 0.82, 0.20, { spin: 18 });
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.20, 0.62, 0.24, {
            vx: Math.cos(a) * 2.0,
            vy: Math.sin(a) * 2.0,
            spin: 12,
          });
        }
      } else if (ev.type === 'duo_spawn') {
        this._spawnBurst('FX_DuoAuraRing', wx, 0.04, 0.02, 1.85, 0.52, { spin: 6 });
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.24, 1.9, 0.36, { spin: 9 });
        for (const side of [-1, 1]) {
          this._spawnBurst('FX_WingOrnament', wx + side * 0.42, wy + 0.12, 0.20, 1.25, 0.56, {
            vx: side * 1.8,
            vy: 1.1,
            spin: side * 4,
          });
        }
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.24, 0.95, 0.48, {
            vx: Math.cos(a) * 2.8,
            vy: Math.sin(a) * 2.2 + 0.9,
            vz: (Math.random() - 0.5) * 1.4,
            spin: 14,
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

  _spawnBurst(tplName, x, y, z, scale, maxLife, vel = {}) {
    if (this.bursts.length >= 34) {
      const old = this.bursts.shift();
      this.root.remove(old.mesh);
    }
    const mesh = this._clone(tplName);
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(scale * 0.4);
    this.root.add(mesh);
    this.bursts.push({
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

      // A. Duo 10s Super (f.doubleTimer > 0) : Auras au sol, ailes & aura bleu ciel de Charles + Slash Miroir !
      const duoActive = (f.doubleTimer || 0) > 0;
      if (duoActive && !hidden) {
        const fadeOut = f.doubleTimer < 60 ? Math.max(0.15, f.doubleTimer / 60) : 1.0;
        const pulse = 1.0 + Math.sin(t * 7.0) * 0.06;

        // Anneau choregraphique sous Charlotte
        rig.duoAuraMain.visible = true;
        rig.duoAuraMain.position.set(fWorldX, 0.03, 0.0);
        rig.duoAuraMain.rotation.set(0, t * 2.4 * dir, 0);
        rig.duoAuraMain.scale.setScalar(1.02 * pulse * fadeOut);

        // Anneau choregraphique + halo bleu ciel autour de Charles
        const cX = this._toWorldX(f.doubleX !== undefined ? f.doubleX : f.x - dir * 44, C);
        const cY = this._toWorldY(f.doubleY !== undefined ? f.doubleY : f.y, C);
        const cZ = f.doubleAttacking ? -0.06 : -0.34;
        const cDir = (f.doubleFacing !== undefined ? f.doubleFacing : dir) >= 0 ? 1 : -1;

        rig.duoAuraCharles.visible = true;
        rig.duoAuraCharles.position.set(cX, 0.03, cZ);
        rig.duoAuraCharles.rotation.set(0, -t * 2.8 * cDir, 0);
        rig.duoAuraCharles.scale.setScalar(1.06 * pulse * fadeOut);

        // Aura bleu ciel nette derriere Charles (modele solide/opaque + contour lumineux)
        rig.charlesAuraHalo.visible = true;
        rig.charlesAuraHalo.position.set(cX, cY + 0.92, cZ - 0.08);
        rig.charlesAuraHalo.rotation.set(0.18, Math.sin(t * 2.5) * 0.25, t * 4.2);
        rig.charlesAuraHalo.scale.setScalar(1.38 * fadeOut);

        // Ornements ailes/nuages blancs en duo autour de Charlotte & Charles
        for (let i = 0; i < 2; i++) {
          const w = rig.wingOrnaments[i];
          const side = i === 0 ? -1 : 1;
          w.visible = true;
          w.position.set(
            (i === 0 ? fWorldX : cX) - (i === 0 ? dir : cDir) * 0.28 + side * 0.08,
            (i === 0 ? fWorldY : cY) + 1.18 + Math.sin(t * 5.0 + i * 2.1) * 0.09,
            (i === 0 ? -0.08 : cZ - 0.08)
          );
          w.rotation.set(0.1, (i === 0 ? dir : cDir) > 0 ? 0.25 : Math.PI - 0.25, Math.sin(t * 6 + i) * 0.18);
          w.scale.setScalar(0.88 * fadeOut);
        }

        // Etincelles 4 branches bleu ciel en danse
        for (let i = 0; i < 4; i++) {
          const st = rig.arcStars[i];
          const a = t * 3.8 + (i * Math.PI * 2) / 4;
          const anchorX = i < 2 ? fWorldX : cX;
          const anchorY = i < 2 ? fWorldY : cY;
          const anchorZ = i < 2 ? 0.14 : cZ + 0.12;
          st.visible = true;
          st.position.set(
            anchorX + Math.cos(a) * 0.56,
            anchorY + 0.45 + ((i * 0.37 + t * 0.45) % 1.05),
            anchorZ + Math.sin(a) * 0.16
          );
          st.scale.setScalar((0.46 + 0.20 * Math.sin(t * 8 + i)) * fadeOut);
          st.rotation.set(0, t * 5 + i, t * 9);
        }

        // Slash miroir 3D de Charles pendant l'encerclement sandwich !
        if (f.doubleAttacking && f.state === STATE.ATTACK && f.currentMove) {
          const m = f.currentMove;
          const echoRel = f.stateFrame - (m.startup + 2);
          if (echoRel >= -2 && echoRel < m.active + 8) {
            const prog = Math.max(0, Math.min(1, (echoRel + 2) / Math.max(1, m.active + 5)));
            const slashFade = echoRel < m.active + 4 ? 1.0 : Math.max(0.1, 1 - (echoRel - m.active - 3) / 5);
            const isDown = m.normalDir === 'down' || m.id.startsWith('charlotte_down_');
            const isUp = m.normalDir === 'up' || m.id.startsWith('charlotte_up_');

            rig.charlesSlashArc.visible = true;
            rig.charlesSlashArc.position.set(
              cX + cDir * 0.24,
              cY + (isDown ? 0.30 : isUp ? 1.06 : 0.92),
              cZ + 0.14
            );
            if (isUp) {
              rig.charlesSlashArc.rotation.set(0.2 * cDir, cDir > 0 ? 0 : Math.PI, Math.PI * 0.5 + (0.45 - prog * 0.7));
            } else if (isDown) {
              rig.charlesSlashArc.rotation.set(1.12, cDir > 0 ? 0 : Math.PI, -0.3 + prog * 0.6);
            } else {
              rig.charlesSlashArc.rotation.set(0.32, cDir > 0 ? 0 : Math.PI, -0.45 + prog * 0.95);
            }
            const sc = (0.98 + 0.22 * prog) * slashFade;
            rig.charlesSlashArc.scale.set(sc, sc, sc);
          }
        }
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
        // 2. Special Bas : Posture Defensive & Contre (FX_CounterCross pendant counterWindow)
        else if (id === 'charlotte_special_counter') {
          const cw = m.counterWindow;
          const inCounter = cw ? sf >= cw.start && sf < cw.end : inActive;
          if (inCounter) {
            const pulse = 0.94 + Math.sin(t * 16) * 0.08;
            rig.counterCross.visible = true;
            rig.counterCross.position.set(fWorldX + dir * 0.42, fWorldY + 0.94, 0.22);
            rig.counterCross.rotation.set(0, dir > 0 ? 0.18 : Math.PI - 0.18, Math.sin(t * 9) * 0.06);
            rig.counterCross.scale.setScalar(1.08 * pulse);

            rig.counterRing.visible = true;
            rig.counterRing.position.set(fWorldX + dir * 0.36, fWorldY + 0.94, 0.18);
            rig.counterRing.rotation.set(0, dir > 0 ? 0.22 : Math.PI - 0.22, t * 5.5);
            rig.counterRing.scale.setScalar(1.22 * pulse);

            for (let i = 0; i < 2; i++) {
              const st = rig.arcStars[i];
              const a = t * 6.5 + i * Math.PI;
              st.visible = true;
              st.position.set(
                fWorldX + dir * 0.42 + Math.cos(a) * 0.42,
                fWorldY + 0.94 + Math.sin(a) * 0.42,
                0.26
              );
              st.scale.setScalar(0.55);
              st.rotation.set(0, t * 8, t * 12);
            }
          }
        }
        // 3. Riposte Contre : Double Slash Lourd X-Cross lumineux !
        else if (id === 'charlotte_counter_riposte') {
          if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * 0.32, fWorldY + 0.96, 0.20);
            rig.slashArc.rotation.set(0.28, dir > 0 ? 0 : Math.PI, 0.55 - prog * 1.15);
            rig.slashArc.scale.setScalar(1.38 * fade);

            rig.slashArc2.visible = true;
            rig.slashArc2.position.set(fWorldX + dir * 0.36, fWorldY + 0.96, 0.24);
            rig.slashArc2.rotation.set(-0.28, dir > 0 ? 0 : Math.PI, -0.55 + prog * 1.15);
            rig.slashArc2.scale.setScalar(1.44 * fade);

            rig.counterCross.visible = true;
            rig.counterCross.position.set(fWorldX + dir * 0.62, fWorldY + 0.96, 0.26);
            rig.counterCross.rotation.set(0, dir > 0 ? 0 : Math.PI, prog * 0.4);
            rig.counterCross.scale.setScalar(1.25 * fade);

            for (let i = 0; i < 6; i++) {
              const st = rig.arcStars[i];
              const a = (i / 6) * Math.PI * 2 + prog * 2.2;
              st.visible = true;
              st.position.set(
                fWorldX + dir * 0.55 + Math.cos(a) * 0.65,
                fWorldY + 0.96 + Math.sin(a) * 0.58,
                0.28
              );
              st.scale.setScalar(0.75 * fade);
              st.rotation.set(0, t * 9, t * 14);
            }
          }
        }
        // 4. Special Cote (Boomerang) & Special Haut (Lame Celeste) : swirl de lancer
        else if (id === 'charlotte_special_boomerang' || id === 'charlotte_special_sky_blade') {
          if (rel >= -2 && rel < m.active + 4) {
            const fade = rel < m.active ? 1.0 : Math.max(0.1, 1 - (rel - m.active + 1) / 4);
            const isSky = id === 'charlotte_special_sky_blade';
            rig.slashArc.visible = true;
            rig.slashArc.position.set(
              fWorldX + dir * (isSky ? 0.14 : 0.28),
              fWorldY + (isSky ? 1.12 : 0.92),
              0.18
            );
            rig.slashArc.rotation.set(
              isSky ? 0.2 : 0.95,
              dir > 0 ? 0 : Math.PI,
              isSky ? Math.PI * 0.5 : -0.25 + rel * 0.22
            );
            rig.slashArc.scale.setScalar(0.95 * fade);

            rig.counterRing.visible = true;
            rig.counterRing.position.set(handPos.x, handPos.y, 0.20);
            rig.counterRing.rotation.set(0, 0, t * 14);
            rig.counterRing.scale.setScalar(0.68 * fade);
          }
        }
        // 5. Super Art Activation (charlotte_super_duo)
        else if (id === 'charlotte_super_duo') {
          const prog = Math.min(1, sf / Math.max(1, m.startup + m.active));
          rig.duoAuraMain.visible = true;
          rig.duoAuraMain.position.set(fWorldX, 0.04, 0.0);
          rig.duoAuraMain.rotation.set(0, t * 6.0, 0);
          rig.duoAuraMain.scale.setScalar(0.8 + prog * 1.1);

          if (inVisualWindow) {
            rig.impactFlash.visible = true;
            rig.impactFlash.position.set(fWorldX, fWorldY + 0.98, 0.22);
            rig.impactFlash.scale.setScalar(1.45);
            rig.impactFlash.rotation.set(0, 0, t * 10);
          }

          for (let i = 0; i < 2; i++) {
            const w = rig.wingOrnaments[i];
            const side = i === 0 ? -1 : 1;
            w.visible = true;
            w.position.set(fWorldX + side * (0.42 + prog * 0.25), fWorldY + 1.15, 0.16);
            w.rotation.set(0, side > 0 ? 0 : Math.PI, side * 0.22);
            w.scale.setScalar(1.15);
          }
        }
        // 6. Normal Haut 1/2/3 : Pirouette ascendante 180 deg anti-air !
        else if (m.normalDir === 'up' || id.startsWith('charlotte_up_')) {
          if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
            const radius = (0.90 + step * 0.14) * (0.80 + 0.22 * prog);

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * 0.10, fWorldY + 0.96, 0.16);
            const sweepRot = Math.PI * 0.56 - prog * Math.PI * 0.46;
            rig.slashArc.rotation.set(0.22 * dir, dir > 0 ? 0 : Math.PI, Math.PI * 0.5 + sweepRot * 0.42);
            rig.slashArc.scale.set(radius, radius, radius * fade);

            if (step === 3) {
              rig.slashArc2.visible = true;
              rig.slashArc2.position.set(fWorldX + dir * 0.08, fWorldY + 1.06, 0.20);
              rig.slashArc2.rotation.set(-0.35 * dir, dir > 0 ? 0 : Math.PI, Math.PI * 0.5 - prog * 0.7);
              rig.slashArc2.scale.setScalar(radius * 0.84 * fade);
            }

            const tipAngle = Math.PI * (0.90 - prog * 0.80);
            for (let i = 0; i < 4; i++) {
              const st = rig.arcStars[i];
              st.visible = true;
              const a = tipAngle + i * 0.26;
              st.position.set(
                fWorldX + dir * Math.cos(a) * radius * 0.92,
                fWorldY + 0.96 + Math.sin(a) * radius * 0.92,
                0.24
              );
              st.scale.setScalar((0.72 - i * 0.10) * fade);
              st.rotation.set(0, t * 9 + i, t * 13);
            }
          }
        }
        // 7. Normal Bas 1/2/3 : Glissade choregraphiee au ras du sol !
        else if (m.normalDir === 'down' || id.startsWith('charlotte_down_')) {
          if (inVisualWindow) {
            const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
            const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
            const reachScale = 0.92 + step * 0.18;

            rig.slashArc.visible = true;
            rig.slashArc.position.set(fWorldX + dir * (0.34 + step * 0.08), fWorldY + 0.22, 0.16);
            // Incline l'arc presque a l'horizontale pour un balayage ras du sol !
            rig.slashArc.rotation.set(1.22, dir > 0 ? 0 : Math.PI, -0.45 + prog * 0.92);
            rig.slashArc.scale.set(reachScale, reachScale * 0.88, reachScale * fade);

            for (let i = 0; i < 3; i++) {
              const st = rig.arcStars[i];
              st.visible = true;
              st.position.set(
                fWorldX + dir * (0.45 + i * 0.34),
                fWorldY + 0.14 + (i % 2) * 0.08,
                0.22
              );
              st.scale.setScalar(0.62 * fade);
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
            rig.slashArc.scale.setScalar((heavy ? 1.24 : 0.96) * fade);

            if (heavy) {
              rig.slashArc2.visible = true;
              rig.slashArc2.position.set(fWorldX + dir * 0.22, fWorldY + 0.84, 0.22);
              rig.slashArc2.rotation.set(-0.45, dir > 0 ? 0 : Math.PI, -0.5 + prog * 1.5);
              rig.slashArc2.scale.setScalar(1.06 * fade);
            }
          }
        }
        // 9. Normal Neutre 1/2/3 & Normal Cote 1/2/3 : Slashs horizontaux/diagonaux fluides
        else if (inVisualWindow) {
          const isSide = m.normalDir === 'side' || id.startsWith('charlotte_side_');
          const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
          const fade = rel < m.active ? 1.0 : Math.max(0.08, 1 - (rel - m.active + 1) / 5);
          const scaleBase = isSide ? 1.08 + step * 0.18 : 0.84 + step * 0.14;

          // Alterne l'inclinaison sur la chaine Gatling 1 -> 2 -> 3
          const tiltX = step === 1 ? 0.42 : step === 2 ? -0.42 : 0.24;
          const sweepZ = step === 2 ? -0.5 + prog * 1.0 : 0.5 - prog * 1.0;

          rig.slashArc.visible = true;
          rig.slashArc.position.set(fWorldX + dir * (isSide ? 0.34 : 0.24), fWorldY + 0.96, 0.18);
          rig.slashArc.rotation.set(tiltX, dir > 0 ? 0 : Math.PI, sweepZ);
          rig.slashArc.scale.set(scaleBase * (0.85 + 0.2 * prog), scaleBase * 0.92, scaleBase * fade);

          // Finisher 3 : double-lame croisee !
          if (step === 3) {
            rig.slashArc2.visible = true;
            rig.slashArc2.position.set(fWorldX + dir * (isSide ? 0.38 : 0.28), fWorldY + 0.96, 0.22);
            rig.slashArc2.rotation.set(-0.34, dir > 0 ? 0 : Math.PI, -sweepZ);
            rig.slashArc2.scale.setScalar(scaleBase * 0.88 * fade);

            rig.impactFlash.visible = inActive;
            rig.impactFlash.position.set(fWorldX + dir * (isSide ? 1.15 : 0.85), fWorldY + 0.96, 0.24);
            rig.impactFlash.scale.setScalar(0.95 * fade);
            rig.impactFlash.rotation.set(0, 0, t * 14);
          }

          for (let i = 0; i < 3; i++) {
            const st = rig.arcStars[i];
            st.visible = true;
            const a = -0.7 + i * 0.7 + prog * 0.5;
            st.position.set(
              fWorldX + dir * (0.30 + Math.cos(a) * scaleBase * 0.78),
              fWorldY + 0.96 + Math.sin(a) * scaleBase * 0.55,
              0.24
            );
            st.scale.setScalar(0.56 * fade);
            st.rotation.set(0, t * 9 + i, t * 13);
          }
        }
      } else if (f.state === STATE.BLOCKSTUN) {
        // Garde bleu ciel elegante (croix discrete + anneau rotatif)
        rig.counterRing.visible = true;
        rig.counterRing.position.set(fWorldX + dir * 0.34, fWorldY + 0.90, 0.18);
        rig.counterRing.rotation.set(0, dir > 0 ? 0.28 : Math.PI - 0.28, t * 5.0);
        rig.counterRing.scale.setScalar(0.92);

        rig.counterCross.visible = true;
        rig.counterCross.position.set(fWorldX + dir * 0.38, fWorldY + 0.90, 0.20);
        rig.counterCross.rotation.set(0, dir > 0 ? 0.28 : Math.PI - 0.28, 0);
        rig.counterCross.scale.setScalar(0.72);
      }
    }

    // 2. Projectiles lames 3D en vol (blade_boomerang & blade_homing)
    const bladeProjs = (engine.projectiles || []).filter(
      (p) => p && (p.kind === 'blade_boomerang' || p.kind === 'blade_homing')
    );

    for (let i = 0; i < this.projectilePool.length; i++) {
      const slot = this.projectilePool[i];
      if (i >= bladeProjs.length) {
        slot.group.visible = false;
        continue;
      }

      const p = bladeProjs[i];
      const wx = this._toWorldX(p.x, C);
      const wy = this._toWorldY(p.y, C);
      const isHoming = p.kind === 'blade_homing';
      const isLock = isHoming && p.phase === 'lock';
      const isDive = isHoming && p.phase === 'dive';
      const spin = (typeof p.spinAngle === 'number' ? p.spinAngle : 0) + t * (isLock ? 10 : 24);
      const scaleMult = p.duoBoosted ? 1.18 : 1.0;

      slot.group.visible = true;
      slot.group.position.set(wx, wy, 0.18);

      // Demi-lame tournoyante
      slot.bladeHolder.rotation.set(Math.PI * 0.5, 0, spin);
      slot.bladeHolder.scale.setScalar(0.84 * scaleMult);

      // Anneau de vitesse circulaire autour de la lame
      slot.spinRing.visible = true;
      slot.spinRing.rotation.set(0, 0, -spin * 1.25);
      slot.spinRing.scale.setScalar((isHoming ? 0.96 : 0.86) * scaleMult);

      // Halo supplementaire si lancee avec le boost Duo 10s
      slot.boostHalo.visible = Boolean(p.duoBoosted);
      if (slot.boostHalo.visible) {
        slot.boostHalo.rotation.set(0, 0, spin * 0.9);
      }

      // Verrouillage celeste brillant au sommet de la Lame Celeste (phase === 'lock') !
      if (isLock) {
        const lockPulse = 1.08 + Math.sin(t * 28) * 0.34;
        slot.lockReticle.visible = true;
        slot.lockReticle.rotation.set(0, 0, t * 7.5);
        slot.lockReticle.scale.setScalar(1.25 * lockPulse);
      } else {
        slot.lockReticle.visible = false;
      }

      // Etincelles de sillage / verrouillage
      for (let s = 0; s < slot.stars.length; s++) {
        const st = slot.stars[s];
        st.visible = true;
        if (isLock) {
          const a = t * 12 + s * Math.PI;
          st.position.set(Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0.08);
          st.scale.setScalar(0.75);
        } else {
          const trailDirX = isDive && p.vx ? -Math.sign(p.vx) * 0.25 : -(p.facing || 1) * 0.25;
          const trailDirY = isDive && p.vy ? Math.sign(p.vy) * 0.25 : 0;
          st.position.set(
            trailDirX * (s + 1) + Math.cos(t * 14 + s * 3) * 0.08,
            trailDirY * (s + 1) + Math.sin(t * 14 + s * 3) * 0.08,
            0.06
          );
          st.scale.setScalar(0.55 - s * 0.14);
        }
        st.rotation.set(0, t * 10, t * 16);
      }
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
        this.root.remove(b.mesh);
        this.bursts.splice(i, 1);
        continue;
      }
      const prog = 1 - b.life / b.maxLife;
      const sc = b.baseScale * (prog < 0.22 ? 0.5 + (prog / 0.22) * 0.75 : (1 - prog) / 0.78);
      b.mesh.scale.setScalar(Math.max(0.01, sc));
    }
  }
}
