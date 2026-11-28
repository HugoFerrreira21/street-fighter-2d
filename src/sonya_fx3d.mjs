/**
 * Moteur FX 3D temps reel 100% Blender (assets/models/sonya_fx.glb) pour Sonya.
 *
 * ZERO effet 2D pour les attaques de Sonya : chaque Normal Gatling (1/2/3),
 * chaque Special (Heart Lasso, Vocal Wave, Pink Mist Cloud 5s, Spotlight Grapple),
 * le Super Art (Love Song Finale 5s) et les impacts utilisent des meshes 3D
 * sculptes dans Blender et animes a 60 FPS dans Three.js.
 */

import * as THREE from 'three';

const PIXELS_PER_METER = 114;

/**
 * Cable-fouet 3D dynamique (double tube : gaine noire + coeur rose neon emissif)
 * tendu en temps reel entre la vraie main 3D de Sonya et la pointe de l'attaque.
 */
class DynamicWhipCable3D {
  constructor(segments = 14) {
    this.segments = segments;
    this.group = new THREE.Group();
    this.group.visible = false;

    const outerGeo = new THREE.CylinderGeometry(0.022, 0.017, 1, 7, 1, false);
    const innerGeo = new THREE.CylinderGeometry(0.012, 0.009, 1, 6, 1, false);
    const matOuter = new THREE.MeshBasicMaterial({ color: 0x161026 });
    const matInner = new THREE.MeshBasicMaterial({ color: 0xf472b6 });

    // 2 InstancedMesh (2 draw calls au lieu de 28 Mesh individuels !)
    this.outerInst = new THREE.InstancedMesh(outerGeo, matOuter, segments);
    this.innerInst = new THREE.InstancedMesh(innerGeo, matInner, segments);
    this.outerInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.innerInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.outerInst.frustumCulled = false;
    this.innerInst.frustumCulled = false;
    this.group.add(this.outerInst, this.innerInst);

    this._up = new THREE.Vector3(0, 1, 0);
    this._pA = new THREE.Vector3();
    this._pB = new THREE.Vector3();
    this._mid = new THREE.Vector3();
    this._innerPos = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this._scale = new THREE.Vector3();
    this._mat4 = new THREE.Matrix4();
  }

  updateCurve(start, ctrl, end, thicknessScale = 1.0) {
    this.group.visible = true;
    const n = this.segments;
    for (let i = 0; i < n; i++) {
      const t0 = i / n;
      const t1 = (i + 1) / n;
      this._evalQuad(start, ctrl, end, t0, this._pA);
      this._evalQuad(start, ctrl, end, t1, this._pB);

      this._mid.addVectors(this._pA, this._pB).multiplyScalar(0.5);
      this._dir.subVectors(this._pB, this._pA);
      const len = Math.max(0.001, this._dir.length());
      this._dir.divideScalar(len);
      this._quat.setFromUnitVectors(this._up, this._dir);
      this._scale.set(thicknessScale, len * 1.06, thicknessScale);

      this._mat4.compose(this._mid, this._quat, this._scale);
      this.outerInst.setMatrixAt(i, this._mat4);

      this._innerPos.copy(this._mid);
      this._innerPos.z += 0.012;
      this._mat4.compose(this._innerPos, this._quat, this._scale);
      this.innerInst.setMatrixAt(i, this._mat4);
    }
    this.outerInst.instanceMatrix.needsUpdate = true;
    this.innerInst.instanceMatrix.needsUpdate = true;
  }

  _evalQuad(p0, p1, p2, t, out) {
    const inv = 1 - t;
    out.set(
      inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
      inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
      inv * inv * p0.z + 2 * inv * t * p1.z + t * t * p2.z
    );
  }

  hide() {
    this.group.visible = false;
  }
}

export class SonyaFX3DManager {
  constructor(scene, fxGltf) {
    this.scene = scene;
    this.templates = {};
    this._extractTemplates(fxGltf);

    this.root = new THREE.Group();
    this.root.name = 'SonyaFX3DRoot';
    this.scene.add(this.root);

    // Rig FX par combattant (supporte Sonya P1, Sonya P2 ou miroir !)
    this.rigs = {
      p1: this._createFighterRig(),
      p2: this._createFighterRig(),
    };

    // Pool de nuages roses 3D volumetriques (Special Bas 5s)
    this.cloudPool = [];
    for (let i = 0; i < 2; i++) {
      const grp = new THREE.Group();
      const mesh = this._clone('FX_PinkCloudCluster');
      grp.add(mesh);
      // 4 ondulations 3D (FX_CloudRipple) par nuage
      const ripples = [];
      for (let r = 0; r < 4; r++) {
        const rp = this._clone('FX_CloudRipple');
        rp.visible = false;
        grp.add(rp);
        ripples.push(rp);
      }
      // 4 etoiles 3D flottantes dans la brume
      const motes = [];
      for (let m = 0; m < 4; m++) {
        const st = this._clone('FX_Star4');
        grp.add(st);
        motes.push(st);
      }
      grp.visible = false;
      this.root.add(grp);
      this.cloudPool.push({ group: grp, mesh, ripples, motes });
    }

    // Statuts 3D sur les cibles (Lasso Coil 3D + 3 Coeurs 3D en orbite + Halo 5s)
    this.statusRigs = {
      p1: this._createTargetStatusRig(),
      p2: this._createTargetStatusRig(),
    };

    // Pool pre-alloue de particules / explosions 3D transitoires (zero clone/add/remove en combat !)
    this.bursts = [];
    this._burstPools = Object.create(null);
    this._initBurstPools({
      FX_ImpactBurst: 6,
      FX_Star4: 16,
      FX_SonicRing: 4,
      FX_CharmHeart: 8,
      FX_MusicNote: 6,
    });
    this._tmpStart = new THREE.Vector3();
    this._tmpCtrl = new THREE.Vector3();
    this._tmpEnd = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpXAxis = new THREE.Vector3(1, 0, 0);
    this._tmpQuat = new THREE.Quaternion();
    this._tmpSpinQuat = new THREE.Quaternion();
    this._time = 0;
  }

  _extractTemplates(fxGltf) {
    fxGltf.scene.traverse((obj) => {
      if (!obj.name || !obj.name.startsWith('FX_')) return;
      this.templates[obj.name] = obj;
    });

    // Calibrer les materiaux exportes depuis Blender pour un rendu anime 3D lumineux et net
    for (const [name, tpl] of Object.entries(this.templates)) {
      const isAdditive =
        name === 'FX_SpotlightBeam' ||
        name === 'FX_SonicCone' ||
        name === 'FX_CloudRipple';
      const isCloud = name === 'FX_PinkCloudCluster';

      tpl.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          m.side = THREE.DoubleSide;
          if (isAdditive) {
            m.transparent = true;
            m.depthWrite = false;
            m.blending = THREE.AdditiveBlending;
            if (name === 'FX_SpotlightBeam') m.opacity = 0.28;
            if (name === 'FX_SonicCone') m.opacity = 0.36;
          } else if (isCloud) {
            m.transparent = true;
            m.opacity = 0.96;
            m.depthWrite = true;
          }
          if (m.emissive && m.emissiveIntensity !== undefined) {
            m.emissiveIntensity = Math.max(0.65, Math.min(1.6, m.emissiveIntensity));
          }
        }
      });
    }
  }

  _clone(name) {
    const tpl = this.templates[name];
    if (!tpl) return new THREE.Group();
    const cloned = tpl.clone(true);
    cloned.position.set(0, 0, 0);
    cloned.rotation.set(0, 0, 0);
    cloned.scale.set(1, 1, 1);
    return cloned;
  }

  /** Cree une copie du vrai micro 3D sculpte Blender (avec etoile 5 branches doree) pour la main de Sonya. */
  createHandMicProp() {
    const holder = new THREE.Group();
    const mic = this._clone('FX_Mic3D');
    // Dans le GLB (Y-up), la tete du micro est vers +Z et le manche sur Z — exactement l'axe du poing !
    holder.add(mic);
    holder.position.set(-0.062, -0.026, 0.012);
    holder.rotation.set(0.06, -0.1, 0.0);
    holder.scale.setScalar(1.06);
    return holder;
  }

  _createFighterRig() {
    const g = new THREE.Group();
    this.root.add(g);

    const cable = new DynamicWhipCable3D(14);
    g.add(cable.group);

    const ribbon = this._clone('FX_WhipRibbon');
    ribbon.visible = false;
    g.add(ribbon);

    const spikedHeart = this._clone('FX_SpikedHeart');
    spikedHeart.visible = false;
    g.add(spikedHeart);

    const thrownMic = this._clone('FX_Mic3D');
    thrownMic.visible = false;
    g.add(thrownMic);

    const arcSlash = this._clone('FX_ArcSlash');
    arcSlash.visible = false;
    g.add(arcSlash);

    const arcStars = [];
    for (let i = 0; i < 4; i++) {
      const s = this._clone('FX_Star4');
      s.visible = false;
      g.add(s);
      arcStars.push(s);
    }

    // Vocal Wave (Special Cote) & Love Song Finale (Super Art)
    const sonicCone = this._clone('FX_SonicCone');
    sonicCone.visible = false;
    g.add(sonicCone);

    const sonicRings = [];
    for (let i = 0; i < 4; i++) {
      const r = this._clone('FX_SonicRing');
      r.visible = false;
      g.add(r);
      sonicRings.push(r);
    }

    const musicNotes = [];
    for (let i = 0; i < 5; i++) {
      const n = this._clone('FX_MusicNote');
      n.visible = false;
      g.add(n);
      musicNotes.push(n);
    }

    const superHearts = [];
    for (let i = 0; i < 6; i++) {
      const h = this._clone('FX_CharmHeart');
      h.visible = false;
      g.add(h);
      superHearts.push(h);
    }

    // Spotlight Grapple (Special Haut)
    const spotlightGroup = new THREE.Group();
    const spotFixture = this._clone('FX_SpotlightFixture');
    const spotBeam = this._clone('FX_SpotlightBeam');
    const spotStar = this._clone('FX_Star4');
    spotStar.position.set(0, -0.06, 0.08);
    spotlightGroup.add(spotFixture, spotBeam, spotStar);
    spotlightGroup.visible = false;
    g.add(spotlightGroup);

    // Impact punch burst (Normal Neutre 1/2/3)
    const punchBurst = this._clone('FX_ImpactBurst');
    punchBurst.visible = false;
    g.add(punchBurst);

    return {
      group: g,
      cable,
      ribbon,
      spikedHeart,
      thrownMic,
      arcSlash,
      arcStars,
      sonicCone,
      sonicRings,
      musicNotes,
      superHearts,
      spotlightGroup,
      spotFixture,
      spotBeam,
      spotStar,
      punchBurst,
    };
  }

  _createTargetStatusRig() {
    const g = new THREE.Group();
    this.root.add(g);

    const lassoCoil = this._clone('FX_LassoCoil');
    lassoCoil.visible = false;
    g.add(lassoCoil);

    const charmGroup = new THREE.Group();
    const haloRing = this._clone('FX_SonicRing');
    haloRing.rotation.z = Math.PI * 0.5;
    haloRing.scale.setScalar(0.68);
    charmGroup.add(haloRing);

    const hearts = [];
    for (let i = 0; i < 3; i++) {
      const h = this._clone('FX_CharmHeart');
      h.scale.setScalar(0.75);
      charmGroup.add(h);
      hearts.push(h);
    }
    charmGroup.visible = false;
    g.add(charmGroup);

    return { group: g, lassoCoil, charmGroup, haloRing, hearts };
  }

  _toWorldX(px, C) {
    return (px - C.STAGE_WIDTH * 0.5) / PIXELS_PER_METER;
  }

  _toWorldY(py, C) {
    return (C.GROUND_Y - py) / PIXELS_PER_METER;
  }

  ingestEvents(events, C) {
    if (!events || !C) return;
    for (const ev of events) {
      if (
        ev.type === 'hit' ||
        ev.type === 'block' ||
        ev.type === 'super_flash' ||
        ev.type === 'lasso_pull' ||
        ev.type === 'love_song_stun' ||
        ev.type === 'spotlight_grapple' ||
        ev.type === 'pink_cloud_spawn'
      ) {
        const wx = this._toWorldX(ev.x || C.STAGE_WIDTH / 2, C);
        const wy = this._toWorldY(ev.y || C.GROUND_Y - 80, C);

        if (ev.type === 'hit') {
          this._spawnBurst('FX_ImpactBurst', wx, wy, 0.18, ev.heavy ? 1.45 : 0.95, 0.22);
          const starCount = ev.heavy ? 6 : 3;
          for (let i = 0; i < starCount; i++) {
            const a = (i / starCount) * Math.PI * 2 + Math.random() * 0.5;
            const spd = 2.2 + Math.random() * 2.8;
            this._spawnBurst('FX_Star4', wx, wy, 0.16, ev.heavy ? 0.9 : 0.65, 0.30, {
              vx: Math.cos(a) * spd,
              vy: Math.sin(a) * spd,
              vz: (Math.random() - 0.5) * 1.6,
              spin: 12,
            });
          }
        } else if (ev.type === 'block') {
          this._spawnBurst('FX_SonicRing', wx, wy, 0.2, 0.75, 0.20, { spin: 10 });
          for (let i = 0; i < 3; i++) {
            const a = (i / 3) * Math.PI * 2;
            this._spawnBurst('FX_Star4', wx, wy, 0.18, 0.55, 0.22, {
              vx: Math.cos(a) * 1.8,
              vy: Math.sin(a) * 1.8,
              spin: 10,
            });
          }
        } else if (ev.type === 'super_flash') {
          this._spawnBurst('FX_ImpactBurst', wx, wy, 0.24, 2.0, 0.36);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            this._spawnBurst('FX_Star4', wx, wy, 0.22, 1.05, 0.44, {
              vx: Math.cos(a) * 3.2,
              vy: Math.sin(a) * 3.2,
              vz: (Math.random() - 0.5) * 1.4,
              spin: 14,
            });
          }
        } else if (ev.type === 'love_song_stun') {
          this._spawnBurst('FX_ImpactBurst', wx, wy, 0.22, 1.8, 0.34);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            this._spawnBurst('FX_CharmHeart', wx, wy, 0.2, 1.0, 0.52, {
              vx: Math.cos(a) * 2.6,
              vy: Math.sin(a) * 2.2 + 1.2,
              vz: (Math.random() - 0.5) * 1.4,
              spin: 8,
            });
          }
        } else if (ev.type === 'lasso_pull') {
          this._spawnBurst('FX_ImpactBurst', wx, wy, 0.2, 1.25, 0.24);
        } else if (ev.type === 'spotlight_grapple') {
          this._spawnBurst('FX_Star4', wx, wy, 0.18, 1.4, 0.32, { spin: 14 });
        } else if (ev.type === 'pink_cloud_spawn') {
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            this._spawnBurst('FX_MusicNote', wx + Math.cos(a) * 0.4, wy, 0.22, 0.95, 0.45, {
              vx: Math.cos(a) * 1.4,
              vy: 1.6 + Math.random() * 0.9,
              spin: 5,
            });
          }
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
    // Recyclage du plus ancien burst de ce meme template si le pool est plein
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
    if (this.bursts.length >= 28) {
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
    });
  }

  _hideRig(rig) {
    rig.cable.hide();
    rig.ribbon.visible = false;
    rig.spikedHeart.visible = false;
    rig.thrownMic.visible = false;
    rig.arcSlash.visible = false;
    for (const s of rig.arcStars) s.visible = false;
    rig.sonicCone.visible = false;
    for (const r of rig.sonicRings) r.visible = false;
    for (const n of rig.musicNotes) n.visible = false;
    for (const h of rig.superHearts) h.visible = false;
    rig.spotlightGroup.visible = false;
    rig.punchBurst.visible = false;
  }

  update(engine, actors, dt, C) {
    const STATE = C.STATE;
    const frozen = engine.hitstopFrames > 0 || engine.superFlashFrames > 0;
    if (!frozen) this._time += dt;
    const t = this._time;

    // 1. Mettre a jour les FX 3D d'attaque & projecteur pour chaque Sonya
    for (const [slot, f] of [
      ['p1', engine.p1],
      ['p2', engine.p2],
    ]) {
      const rig = this.rigs[slot];
      this._hideRig(rig);
      if (f.charId !== 'sonya') continue;

      const actor = actors[slot];
      const hidden = Boolean(engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(f));
      const fWorldX = this._toWorldX(f.x, C);
      const fWorldY = this._toWorldY(f.y, C);
      const dir = f.facing >= 0 ? 1 : -1;

      // Position reelle 3D de la main droite de Sonya (ou fallback propre si cachee dans le nuage)
      const handPos = this._tmpStart;
      const rightHand = actor && actor.vrm && actor.vrm.humanoid.getRawBoneNode('rightHand');
      if (rightHand && !hidden) {
        rightHand.getWorldPosition(handPos);
        handPos.z = Math.max(0.06, handPos.z);
      } else {
        const crouchY = f.currentMove && f.currentMove.normalDir === 'down' ? 0.44 : 1.02;
        handPos.set(fWorldX + dir * 0.28, fWorldY + crouchY, 0.10);
      }

      // A. Spotlight Grapple (projecteur 3D de concert + faisceau volumetrique + cable tendu !)
      if (f.spotlightAnchor && f.spotlightAnchor.life > 0) {
        const anc = f.spotlightAnchor;
        const ax = this._toWorldX(anc.x, C);
        const ay = this._toWorldY(anc.y, C);
        rig.spotlightGroup.visible = true;
        rig.spotlightGroup.position.set(ax, ay, 0.04);
        const pop = Math.min(1, (anc.maxLife - anc.life + 2) / 4);
        const fade = Math.min(1, anc.life / 8);
        rig.spotlightGroup.scale.setScalar(0.95 * pop * fade);
        rig.spotStar.rotation.z = t * 9.0;
        rig.spotFixture.rotation.y = Math.sin(t * 5.0) * 0.25;

        // Cable-fouet 3D tendu de la main au crochet dore du projecteur !
        this._tmpEnd.set(ax, ay + 0.14, 0.04);
        this._tmpCtrl.lerpVectors(handPos, this._tmpEnd, 0.5);
        this._tmpCtrl.x -= dir * 0.10;
        rig.cable.updateCurve(handPos, this._tmpCtrl, this._tmpEnd, 1.0);
        rig.spikedHeart.visible = true;
        rig.spikedHeart.position.set(ax, ay + 0.06, 0.09);
        rig.spikedHeart.scale.setScalar(0.75 * fade);
        rig.spikedHeart.rotation.set(0, t * 8, t * 4);
      }

      // Si Sonya est totalement cachee dans le Nuage Rose, ses propres FX d'attaque restent caches
      // (seules les ondulations 3D du nuage trahissent le mouvement — invisibilite hardcore !)
      if (hidden) continue;

      if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const rel = f.stateFrame - m.startup;
        const inActive = rel >= 0 && rel < m.active;
        const inVisualWindow = rel >= 0 && rel < m.active + 5;

        // B. Normal Neutre (Mic Punch 1/2/3) : Impact Burst 3D + Etoiles 3D + Onde sur Finisher 3
        if (m.normalDir === 'neutral' && inActive) {
          const step = m.gatlingStep || 1;
          const pX = fWorldX + dir * (0.62 + step * 0.12);
          const pY = fWorldY + 0.96;
          rig.punchBurst.visible = true;
          rig.punchBurst.position.set(pX, pY, 0.16);
          rig.punchBurst.scale.setScalar(0.72 + step * 0.28);
          rig.punchBurst.rotation.set(0.2, dir * 0.4, t * 14);

          if (step === 3) {
            const sr = rig.sonicRings[0];
            sr.visible = true;
            sr.position.set(pX, pY, 0.14);
            sr.rotation.set(0, dir > 0 ? 0 : Math.PI, t * 8);
            const u = (rel + 1) / Math.max(1, m.active);
            sr.scale.setScalar(0.65 + u * 0.85);
          }
        }

        // C. Normal Haut (Arc Whip 1/2/3) : Lame Croissant 3D 180 deg + Coeur a pointes + Etoiles 3D
        if (m.whipVisual && m.whipVisual.arc === 'semicircle' && inVisualWindow) {
          const step = m.gatlingStep || 1;
          const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
          const fade = rel < m.active ? 1.0 : Math.max(0.05, 1 - (rel - m.active + 1) / 5);
          const radius = (0.86 + step * 0.16) * (0.75 + 0.25 * prog);

          rig.arcSlash.visible = true;
          rig.arcSlash.position.set(fWorldX + dir * 0.08, fWorldY + 0.92, 0.14);
          // Oriente la lame en demi-cercle au-dessus de Sonya (balayage arriere -> dessus -> avant)
          // Note: Ry(PI) miroir deja le balayage horizontalement quand dir < 0
          const sweepRot = Math.PI * 0.55 - prog * Math.PI * 0.42;
          rig.arcSlash.rotation.set(0.22 * dir, dir > 0 ? 0 : Math.PI, Math.PI * 0.5 + sweepRot * 0.35);
          rig.arcSlash.scale.set(radius, radius, radius * fade);

          // Coeur 3D a pointes sur la pointe avant du demi-cercle !
          const tipAngle = Math.PI * (0.92 - prog * 0.82);
          const tipX = fWorldX + dir * Math.cos(tipAngle) * radius * 0.95;
          const tipY = fWorldY + 0.92 + Math.sin(tipAngle) * radius * 0.95;
          rig.spikedHeart.visible = true;
          rig.spikedHeart.position.set(tipX, tipY, 0.22);
          rig.spikedHeart.scale.setScalar((0.75 + step * 0.12) * fade);
          rig.spikedHeart.rotation.set(0.2, t * 10, t * 6);

          for (let i = 0; i < 4; i++) {
            const st = rig.arcStars[i];
            st.visible = true;
            const a = tipAngle + (i + 1) * 0.28;
            st.position.set(
              fWorldX + dir * Math.cos(a) * radius * 0.92,
              fWorldY + 0.92 + Math.sin(a) * radius * 0.92,
              0.24 + (i % 2) * 0.08
            );
            st.scale.setScalar((0.75 - i * 0.12) * fade);
            st.rotation.set(0, t * 8 + i, t * 12);
          }
        }

        // D. Normal Cote (Mic Throw 1/2/3), Normal Bas (Whip Trip 1/2/3), Special Neutre (Heart Lasso), Aerial Whip
        if (m.whipVisual && m.whipVisual.arc !== 'semicircle' && inVisualWindow) {
          const wv = m.whipVisual;
          const isThrow = Boolean(wv.micTip);
          const extProg =
            rel < m.active
              ? Math.min(1, (rel + 1) / Math.max(1, m.active))
              : Math.max(0.18, 1 - (rel - m.active + 1) * 0.22); // Traction retour !

          const reachMeters = (wv.reach / PIXELS_PER_METER) * extProg;
          const tipWorldX = handPos.x + dir * reachMeters;
          const tipWorldY = fWorldY + (-wv.tipY / PIXELS_PER_METER);
          const waveY = 0.22 * Math.sin(extProg * Math.PI + t * 16);

          this._tmpEnd.set(tipWorldX, tipWorldY, 0.14);
          this._tmpCtrl.set(
            (handPos.x + tipWorldX) * 0.5,
            (handPos.y + tipWorldY) * 0.5 + (wv.arc === 'low' ? 0.12 : waveY),
            0.20
          );

          // 1. Cable-fouet 3D courbe dynamique
          rig.cable.updateCurve(handPos, this._tmpCtrl, this._tmpEnd, m.category === 'special' ? 1.25 : 1.0);

          // 2. Ruban d'energie 3D + double helice Blender aligne exactement de la main a la pointe !
          const dx = tipWorldX - handPos.x;
          const dy = tipWorldY - handPos.y;
          const dz = this._tmpEnd.z - handPos.z;
          const dist = Math.max(0.15, Math.hypot(dx, dy, dz));
          this._tmpDir.set(dx / dist, dy / dist, dz / dist);
          this._tmpQuat.setFromUnitVectors(this._tmpXAxis, this._tmpDir);
          this._tmpSpinQuat.setFromAxisAngle(this._tmpXAxis, t * 14 * dir);
          rig.ribbon.visible = true;
          rig.ribbon.position.copy(handPos);
          rig.ribbon.quaternion.copy(this._tmpQuat).multiply(this._tmpSpinQuat);
          rig.ribbon.scale.set(dist, 1.05, 1.05);

          // 3. Pointe 3D : vrai micro 3D qui tourne (Mic Throw) OU Coeur 3D a pointes (Whip Trip / Heart Lasso)
          if (isThrow) {
            rig.thrownMic.visible = true;
            rig.thrownMic.position.copy(this._tmpEnd);
            rig.thrownMic.scale.setScalar(1.38);
            rig.thrownMic.rotation.set(t * 18, dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, t * 22);
          } else {
            rig.spikedHeart.visible = true;
            rig.spikedHeart.position.copy(this._tmpEnd);
            rig.spikedHeart.scale.setScalar(m.category === 'special' ? 1.25 : 0.95);
            rig.spikedHeart.rotation.set(0.15, dir > 0 ? 0.3 : Math.PI - 0.3, t * 10);
          }

          // Etincelles 3D au ras du sol sur Normal Bas (Whip Trip) ou en sillage sur Mic Throw
          for (let i = 0; i < 3; i++) {
            const st = rig.arcStars[i];
            st.visible = true;
            const u = 0.35 + i * 0.3;
            st.position.set(
              handPos.x + dx * u,
              wv.arc === 'low' ? fWorldY + 0.14 + (i % 2) * 0.10 : handPos.y + dy * u + Math.sin(t * 20 + i) * 0.08,
              0.20
            );
            st.scale.setScalar(0.62 + (i === 2 ? 0.25 : 0));
            st.rotation.set(0, t * 9 + i, t * 14);
          }
        }

        // E. Special Cote (Vocal Wave — 3 mini-hits) : Cone sonore 3D + 3 Anneaux de frequence 3D + Notes 3D !
        if (m.vocalWaveVisual && inVisualWindow) {
          const rangeM = m.vocalWaveVisual.range / PIXELS_PER_METER;
          const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
          const fade = rel < m.active ? 1.0 : Math.max(0.05, 1 - (rel - m.active + 1) / 5);
          const originX = fWorldX + dir * 0.28;
          const originY = fWorldY + 1.05;

          rig.sonicCone.visible = true;
          rig.sonicCone.position.set(originX, originY, 0.12);
          rig.sonicCone.rotation.set(t * 9, dir > 0 ? 0 : Math.PI, 0);
          rig.sonicCone.scale.set(rangeM * (0.65 + 0.4 * prog), 1.05 * fade, 1.05 * fade);

          // 3 anneaux d'onde sonore 3D pulses (synchro avec les 3 mini-hits !)
          for (let i = 0; i < 3; i++) {
            const sr = rig.sonicRings[i];
            const p = (prog + i * 0.33) % 1;
            sr.visible = true;
            sr.position.set(originX + dir * (0.22 + p * (rangeM - 0.15)), originY, 0.14);
            sr.rotation.set(t * (10 + i * 3) * (i % 2 === 0 ? 1 : -1), dir > 0 ? 0 : Math.PI, 0);
            const s = (0.45 + p * 0.95) * fade;
            sr.scale.set(0.8, s, s);
          }

          // 4 notes de musique 3D qui tourbillonnent dans le cone !
          for (let i = 0; i < 4; i++) {
            const note = rig.musicNotes[i];
            const p = (prog + i * 0.24) % 1;
            const ang = t * 8 + i * 1.6;
            note.visible = true;
            note.position.set(
              originX + dir * (0.3 + p * rangeM * 0.95),
              originY + Math.sin(ang) * (0.18 + p * 0.34),
              0.22 + Math.cos(ang) * 0.18
            );
            note.rotation.set(0, Math.sin(t * 6 + i) * 0.6, Math.cos(t * 8 + i) * 0.25);
            note.scale.setScalar((0.75 + p * 0.35) * fade);
          }
        }

        // F. Incantation 0.2s du Nuage Rose (Special Bas) : Anneau sonore 3D + Notes 3D qui montent !
        if (m.spawnsPinkCloud && f.stateFrame < m.startup) {
          const castU = f.stateFrame / Math.max(1, m.startup);
          const sr = rig.sonicRings[0];
          sr.visible = true;
          sr.position.set(fWorldX, fWorldY + 0.85, 0.12);
          sr.rotation.set(0, 0, Math.PI * 0.5);
          const ringScale = 0.55 + castU * 1.45;
          sr.scale.set(0.6, ringScale, ringScale);

          for (let i = 0; i < 3; i++) {
            const note = rig.musicNotes[i];
            const a = t * 10 + (i * Math.PI * 2) / 3;
            note.visible = true;
            note.position.set(
              fWorldX + Math.cos(a) * (0.45 + castU * 0.35),
              fWorldY + 0.65 + castU * 0.85 + Math.sin(a) * 0.12,
              0.16 + Math.sin(a) * 0.35
            );
            note.rotation.set(0, a, 0);
            note.scale.setScalar(0.85);
          }
        }

        // G. Super Art : Love Song Finale (Grande vague sonore 3D + 4 Anneaux + 6 Coeurs 3D + Notes 3D !)
        if (m.loveSongSuperWave && inVisualWindow) {
          const rangeM = 260 / PIXELS_PER_METER;
          const prog = Math.min(1, (rel + 1) / Math.max(1, m.active));
          const fade = rel < m.active ? 1.0 : Math.max(0.05, 1 - (rel - m.active + 1) / 5);
          const originX = fWorldX + dir * 0.25;
          const originY = fWorldY + 1.02;

          rig.sonicCone.visible = true;
          rig.sonicCone.position.set(originX, originY, 0.15);
          rig.sonicCone.rotation.set(t * 11, dir > 0 ? 0 : Math.PI, 0);
          rig.sonicCone.scale.set(rangeM * (0.55 + 0.5 * prog), 1.65 * fade, 1.65 * fade);

          for (let i = 0; i < 4; i++) {
            const sr = rig.sonicRings[i];
            const p = (prog + i * 0.25) % 1;
            sr.visible = true;
            sr.position.set(originX + dir * (0.25 + p * rangeM), originY, 0.16);
            sr.rotation.set(t * (9 + i * 2), dir > 0 ? 0 : Math.PI, 0);
            const s = (0.65 + p * 1.55) * fade;
            sr.scale.set(0.9, s, s);
          }

          for (let i = 0; i < 6; i++) {
            const h = rig.superHearts[i];
            const p = (prog + i * 0.16) % 1;
            const ang = t * 7 + (i * Math.PI * 2) / 6;
            h.visible = true;
            h.position.set(
              originX + dir * (0.35 + p * rangeM * 0.96),
              originY + Math.sin(ang) * (0.25 + p * 0.58),
              0.24 + Math.cos(ang) * 0.28
            );
            h.rotation.set(0, t * 8 + i, Math.sin(ang) * 0.3);
            h.scale.setScalar((0.85 + p * 0.5) * fade);
          }

          for (let i = 0; i < 5; i++) {
            const n = rig.musicNotes[i];
            const p = (prog + i * 0.2) % 1;
            n.visible = true;
            n.position.set(
              originX + dir * (0.4 + p * rangeM * 0.9),
              originY + Math.cos(t * 9 + i * 1.3) * 0.52,
              0.26
            );
            n.rotation.set(0, t * 6 + i, 0);
            n.scale.setScalar(0.95 * fade);
          }
        }
      } else if (f.state === STATE.BLOCKSTUN) {
        // Anneaux de garde sonore 3D pendant le blockstun (zero bouclier statique)
        const ratio = 0.78;
        const sr0 = rig.sonicRings[0];
        const sr1 = rig.sonicRings[1];
        sr0.visible = true;
        sr0.position.set(fWorldX + dir * 0.34, fWorldY + 0.86, 0.16);
        sr0.rotation.set(t * 4.5, dir > 0 ? 0.35 : Math.PI - 0.35, 0);
        sr0.scale.setScalar(1.18 * ratio);

        sr1.visible = true;
        sr1.position.set(fWorldX, fWorldY + 0.86, 0.14);
        sr1.rotation.set(0.45, t * 3.8, Math.PI * 0.5);
        sr1.scale.setScalar(1.08 * ratio);

        for (let i = 0; i < 3; i++) {
          const st = rig.arcStars[i];
          const a = t * 5 + (i * Math.PI * 2) / 3;
          st.visible = true;
          st.position.set(
            fWorldX + Math.cos(a) * 0.62 * ratio,
            fWorldY + 0.86 + Math.sin(a) * 0.62 * ratio,
            0.22
          );
          st.scale.setScalar(0.48 * ratio);
          st.rotation.set(0, t * 7 + i, t * 10);
        }
      }
    }

    // 2. Nuages Roses 3D Volumetriques (Special Bas 5s + Ondulations 3D de mouvement !)
    const clouds = engine.pinkClouds || [];
    for (let i = 0; i < this.cloudPool.length; i++) {
      const slot = this.cloudPool[i];
      if (i >= clouds.length) {
        slot.group.visible = false;
        continue;
      }
      const c = clouds[i];
      slot.group.visible = true;
      const cx = this._toWorldX(c.x, C);
      const cy = this._toWorldY(c.y, C);
      const radiusM = c.radiusX / PIXELS_PER_METER;
      const heightM = c.height / PIXELS_PER_METER;

      const fadeIn = Math.min(1, (c.maxFrames - c.framesLeft + 1) / 8);
      const fadeOut = c.framesLeft < 36 ? c.framesLeft / 36 : 1.0;
      const scaleAnim = fadeIn * (0.65 + 0.35 * fadeOut);
      const breathe = 1.0 + Math.sin(t * 3.8 + i) * 0.045;

      slot.group.position.set(cx, cy, 0.28);
      slot.mesh.scale.set(
        radiusM * 1.04 * scaleAnim * breathe,
        heightM * 0.92 * scaleAnim * (2 - breathe),
        radiusM * 0.85 * scaleAnim
      );
      slot.mesh.rotation.y = Math.sin(t * 1.1 + i) * 0.18;

      // Ondulations 3D (FX_CloudRipple) quand quelqu'un bouge ou attaque a l'interieur !
      for (let r = 0; r < slot.ripples.length; r++) {
        const rpMesh = slot.ripples[r];
        const rpData = c.ripples && c.ripples[r];
        if (!rpData) {
          rpMesh.visible = false;
          continue;
        }
        const rt = rpData.life / rpData.maxLife;
        rpMesh.visible = true;
        rpMesh.position.set(
          this._toWorldX(rpData.x, C) - cx,
          this._toWorldY(rpData.y, C) - cy,
          0.32
        );
        const rScale = (1.6 - rt * 0.9) * (rpData.radius / 22);
        rpMesh.scale.setScalar(rScale);
        rpMesh.rotation.set(0, 0, t * 5 + r);
      }

      // Etoiles 3D scintillantes flottant dans la brume
      for (let m = 0; m < slot.motes.length; m++) {
        const st = slot.motes[m];
        const a = t * 1.8 + m * 1.57;
        st.position.set(
          Math.cos(a) * radiusM * 0.72,
          0.35 + ((m * 0.3 + t * 0.25) % 0.9) * heightM * 0.7,
          0.42 + Math.sin(a) * 0.18
        );
        st.scale.setScalar((0.45 + 0.25 * Math.sin(t * 6 + m)) * scaleAnim);
        st.rotation.set(0, t * 4 + m, t * 5);
      }
    }

    // 3. Statuts 3D sur les cibles (Lasso Coil 3D + Coeurs 3D en orbite sur Stun 5s)
    for (const [slot, f] of [
      ['p1', engine.p1],
      ['p2', engine.p2],
    ]) {
      const sr = this.statusRigs[slot];
      const hidden = Boolean(engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(f));
      const fx = this._toWorldX(f.x, C);
      const fy = this._toWorldY(f.y, C);

      if (!hidden && f.wrappedFrames > 0) {
        sr.lassoCoil.visible = true;
        sr.lassoCoil.position.set(fx, fy + 0.62, 0.14);
        sr.lassoCoil.rotation.y = t * 11;
        sr.lassoCoil.scale.setScalar(1.0 + Math.sin(t * 18) * 0.06);
      } else {
        sr.lassoCoil.visible = false;
      }

      if (!hidden && (f.charmStunActive || f.charmComboBonus || f.bewitchedFrames > 0)) {
        sr.charmGroup.visible = true;
        sr.charmGroup.position.set(fx, fy + 1.56, 0.12);
        sr.haloRing.rotation.y = t * 4;
        for (let i = 0; i < sr.hearts.length; i++) {
          const a = t * 4.5 + (i * Math.PI * 2) / sr.hearts.length;
          const h = sr.hearts[i];
          h.position.set(Math.cos(a) * 0.34, Math.sin(t * 6 + i) * 0.05, Math.sin(a) * 0.24);
          h.rotation.y = -a + Math.PI * 0.5;
        }
      } else {
        sr.charmGroup.visible = false;
      }
    }

    // 4. Particules / Explosions d'impact 3D transitoires
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      if (!frozen) {
        b.life -= dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y += b.vy * dt;
        b.mesh.position.z += b.vz * dt;
        b.vx *= 0.92;
        b.vy *= 0.92;
        b.mesh.rotation.z += b.spin * dt;
        b.mesh.rotation.y += b.spin * 0.6 * dt;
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
