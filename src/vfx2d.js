(function (root) {
  'use strict';

  const C = root.SF.CONSTANTS;
  const { STATE } = C;

  const INK = '#161026';

  function drawFourPointStar(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.quadraticCurveTo(0, 0, 0, r);
    ctx.quadraticCurveTo(0, 0, -r, 0);
    ctx.quadraticCurveTo(0, 0, 0, -r);
    ctx.fill();
    ctx.restore();
  }

  function createFighterFx() {
    return {
      scaleX: 1,
      scaleY: 1,
      squashHold: 0,
      wasGrounded: true,
      prevState: STATE.IDLE,
      prevMoveId: null,
      prevStateFrame: 0,
      hitShakeActive: false,
      lastRibbonKey: '',
      afterImages: [],
      afterImageTick: 0,
    };
  }

  function triggerSquash(fighterFxMap, fighterId, scaleX, scaleY, holdFrames = 3) {
    const fx = fighterFxMap && fighterFxMap[fighterId];
    if (!fx) return;
    fx.scaleX = scaleX;
    fx.scaleY = scaleY;
    fx.squashHold = Math.max(fx.squashHold, holdFrames);
  }

  function getHitstopJitterX(f, engine, fighterFxMap) {
    if (engine.hitstopFrames <= 0) return 0;
    const fx = fighterFxMap && fighterFxMap[f.id];
    const isStruck =
      (fx && fx.hitShakeActive) ||
      f.state === STATE.HITSTUN ||
      f.state === STATE.BLOCKSTUN;
    if (!isStruck) return 0;
    // Micro-vibration aleatoire +-3px sur l'axe X a chaque frame du hitstop
    return (Math.random() * 2 - 1) * 3;
  }

  function drawWhipRibbons(ctx, whipRibbons) {
    if (!whipRibbons || whipRibbons.length === 0) return;

    for (const r of whipRibbons) {
      const t = r.life / r.maxLife; // s'estompe en 5 frames
      const width = r.thickness * (0.45 + 0.65 * t);

      // Construire un ruban geometrique effile (bord superieur + bord inferieur) le long de la courbe
      const steps = 10;
      const upper = [];
      const lower = [];
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const inv = 1 - u;
        const x = inv * inv * r.p0x + 2 * inv * u * r.cx + u * u * r.p1x;
        const y = inv * inv * r.p0y + 2 * inv * u * r.cy + u * u * r.p1y;
        // Tangente de la quadratique
        const tx = 2 * inv * (r.cx - r.p0x) + 2 * u * (r.p1x - r.cx);
        const ty = 2 * inv * (r.cy - r.p0y) + 2 * u * (r.p1y - r.cy);
        const len = Math.hypot(tx, ty) || 1;
        const nx = -ty / len;
        const ny = tx / len;
        // Profil effile : fin a la main, large dans la zone active, pointe tranchante au bout
        const profile = Math.sin(u * Math.PI) * (0.65 + 0.55 * u);
        const halfW = width * profile * 0.55;
        upper.push({ x: x + nx * halfW, y: y + ny * halfW });
        lower.push({ x: x - nx * halfW * 0.55, y: y - ny * halfW * 0.55 });
      }

      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 0.92);

      // Degrade rose neon -> magenta sombre -> noir
      const grad = ctx.createLinearGradient(r.p0x, r.p0y, r.p1x, r.p1y);
      if (r.isSuper) {
        grad.addColorStop(0, 'rgba(9, 9, 11, 0.92)');
        grad.addColorStop(0.35, 'rgba(131, 24, 67, 0.92)');
        grad.addColorStop(0.75, 'rgba(236, 72, 153, 0.95)');
        grad.addColorStop(1, 'rgba(251, 207, 232, 0.98)');
      } else {
        grad.addColorStop(0, 'rgba(15, 10, 26, 0.85)');
        grad.addColorStop(0.45, 'rgba(190, 24, 93, 0.85)');
        grad.addColorStop(0.82, 'rgba(244, 114, 182, 0.92)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0.95)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(upper[0].x, upper[0].y);
      for (let i = 1; i <= steps; i++) ctx.lineTo(upper[i].x, upper[i].y);
      for (let i = steps; i >= 0; i--) ctx.lineTo(lower[i].x, lower[i].y);
      ctx.closePath();
      ctx.fill();

      // Lisere noir graphique + eclat rose vif sur l'arete d'attaque
      ctx.strokeStyle = 'rgba(15, 10, 26, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.strokeStyle = r.isSuper ? '#fdf2f8' : '#fbcfe8';
      ctx.lineWidth = Math.max(1.2, 3.2 * t);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(upper[0].x, upper[0].y);
      for (let i = 1; i <= steps; i++) ctx.lineTo(upper[i].x, upper[i].y);
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawPinkClouds(ctx, engine) {
    if (!engine.pinkClouds || engine.pinkClouds.length === 0) return;
    const frame = engine.frame;

    for (const cloud of engine.pinkClouds) {
      const lifeRatio = cloud.framesLeft / Math.max(1, cloud.maxFrames);
      const fade =
        cloud.framesLeft < 36
          ? cloud.framesLeft / 36
          : Math.min(1, (cloud.maxFrames - cloud.framesLeft + 1) / 10);

      ctx.save();
      ctx.globalAlpha = 0.94 * fade;

      // Brume rose opaque et dense (cache completement les combattants dedans)
      const baseGrad = ctx.createRadialGradient(
        cloud.x,
        cloud.y - cloud.height * 0.45,
        18,
        cloud.x,
        cloud.y - cloud.height * 0.45,
        cloud.radiusX * 1.15
      );
      baseGrad.addColorStop(0, 'rgba(244, 114, 182, 0.96)');
      baseGrad.addColorStop(0.55, 'rgba(219, 39, 119, 0.88)');
      baseGrad.addColorStop(1, 'rgba(131, 24, 67, 0.0)');
      ctx.fillStyle = baseGrad;
      ctx.beginPath();
      ctx.ellipse(
        cloud.x,
        cloud.y - cloud.height * 0.46,
        cloud.radiusX * 1.12,
        cloud.height * 0.62,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Volutes de nuages animees
      const puffOffsets = [
        [-0.72, -0.25, 42],
        [-0.38, -0.58, 52],
        [0.0, -0.68, 58],
        [0.42, -0.54, 50],
        [0.74, -0.24, 42],
        [-0.28, -0.22, 48],
        [0.26, -0.22, 48],
      ];
      for (let i = 0; i < puffOffsets.length; i++) {
        const [ox, oy, rad] = puffOffsets[i];
        const driftX = Math.sin(frame * 0.05 + i * 1.3) * 7;
        const driftY = Math.cos(frame * 0.06 + i * 1.1) * 5;
        const px = cloud.x + ox * cloud.radiusX + driftX;
        const py = cloud.y + oy * cloud.height + driftY;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(249, 168, 212, 0.86)' : 'rgba(236, 72, 153, 0.82)';
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ondulations / fremissements subtils quand un combattant invisible bouge ou attaque
      if (cloud.ripples && cloud.ripples.length > 0) {
        for (const rp of cloud.ripples) {
          const rt = rp.life / rp.maxLife;
          const rRad = rp.radius * (1.8 - rt * 0.9);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.lineWidth = 2.5 * rt;
          ctx.globalAlpha = rt * 0.7 * fade;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rRad, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // Barre discrete de duree restante (5s) au ras du sol
      ctx.globalAlpha = 0.85 * fade;
      const barW = 90;
      ctx.fillStyle = 'rgba(15, 10, 26, 0.7)';
      ctx.fillRect(cloud.x - barW / 2, cloud.y + 8, barW, 5);
      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(cloud.x - barW / 2, cloud.y + 8, barW * lifeRatio, 5);
      ctx.restore();
    }
  }

  class VFX2DManager {
    constructor() {
      this.particles = [];
      this.bursts = [];
      this.floatingTexts = [];
      this.whipRibbons = [];
      this.vrmAfterImages = [];
      this._vrmAfterImageTick = 0;
      this._vrmSnapPool = [];
      this._vrmSnapCursor = 0;

      // Etat procedural Game Feel par combattant (Squash & Stretch, Hitstop jitter, After-images)
      this._lastSimFrame = -1;
      this._animFrame = 0; // Horloge visuelle figee pendant le hitstop
      this.fighterFx = {
        p1: createFighterFx(),
        p2: createFighterFx(),
      };

      // Canvas offscreen reutilisable pour la teinte monochrome rose/violette des after-images
      this._tintCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
      this._tintCtx = this._tintCanvas ? this._tintCanvas.getContext('2d') : null;
    }

    reset() {
      this.fighterFx = {
        p1: createFighterFx(),
        p2: createFighterFx(),
      };
      this.whipRibbons = [];
      this.vrmAfterImages = [];
      this._vrmAfterImageTick = 0;
      this._animFrame = 0;
    }

    getAnimFrame() {
      return this._animFrame;
    }

    triggerSquash(fighterId, scaleX, scaleY, holdFrames = 3) {
      triggerSquash(this.fighterFx, fighterId, scaleX, scaleY, holdFrames);
    }

    getHitstopJitterX(f, engine) {
      return getHitstopJitterX(f, engine, this.fighterFx);
    }

    spawnStarburst(x, y, innerColor, outerColor, radius) {
      this.bursts.push({
        x,
        y,
        innerColor,
        outerColor,
        radius,
        rotation: Math.random() * Math.PI,
        life: 11,
        maxLife: 11,
      });
    }

    spawnSparks(x, y, color, count, shape = 'circle') {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = shape === 'smoke' ? 1.8 + Math.random() * 5.2 : 2.8 + Math.random() * 6.8;
        this.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (shape === 'heart' ? 1.5 : 0),
          size: shape === 'smoke' ? 12 + Math.random() * 14 : 4 + Math.random() * 5,
          color,
          shape,
          life: shape === 'smoke' ? 24 + Math.floor(Math.random() * 14) : 16 + Math.floor(Math.random() * 12),
          maxLife: shape === 'smoke' ? 38 : 28,
        });
      }
    }

    spawnWhipRibbon(f, move) {
      const wv = move.whipVisual;
      if (!wv || wv.arc === 'semicircle') return; // Dessine directement en demi-cercle 180 deg dans Fighters2D
      const hb = move.hitbox;
      const activeIdx = f.stateFrame - move.startup;
      const progress = Math.min(1, (activeIdx + 1) / Math.max(1, move.active));
      const isCrouching = move.id.includes('crouch_');
      const arcKind = wv.arc || 'horizontal';

      const handLocalX = 36;
      const handLocalY = isCrouching ? -44 : -106;
      const reach = hb ? Math.max(wv.reach, hb.offsetX + hb.width - handLocalX + 12) : wv.reach;
      const tipLocalX = handLocalX + reach * (0.62 + 0.38 * progress);
      const tipLocalY = wv.tipY;

      let ctrlLocalX = (handLocalX + tipLocalX) * 0.52;
      let ctrlLocalY = (handLocalY + tipLocalY) * 0.5;
      let thickness = move.category === 'super' ? 36 : 22;

      if (arcKind === 'up') {
        ctrlLocalX = handLocalX + reach * 0.85;
        ctrlLocalY = handLocalY - 40 - progress * 32;
        thickness = 28;
      } else if (arcKind === 'low') {
        ctrlLocalY = Math.min(handLocalY, tipLocalY) - 18 * Math.sin(progress * Math.PI);
        thickness = 20;
      } else if (arcKind === 'air') {
        ctrlLocalX = handLocalX + reach * 0.65;
        ctrlLocalY = handLocalY - 26;
        thickness = 24;
      } else if (arcKind === 'super') {
        ctrlLocalY = (handLocalY + tipLocalY) * 0.5 - 38 * Math.sin(progress * Math.PI + 0.4);
      } else {
        ctrlLocalY = (handLocalY + tipLocalY) * 0.5 - 28 * Math.sin(progress * Math.PI + 0.3);
      }

      const toWorldX = (lx) => f.x + f.facing * lx;
      const toWorldY = (ly) => f.y + ly;

      this.whipRibbons.push({
        p0x: toWorldX(handLocalX),
        p0y: toWorldY(handLocalY),
        cx: toWorldX(ctrlLocalX),
        cy: toWorldY(ctrlLocalY),
        p1x: toWorldX(tipLocalX),
        p1y: toWorldY(tipLocalY),
        thickness,
        arcKind,
        isSuper: move.category === 'super',
        life: 5,
        maxLife: 5,
      });
    }

    ingestEvents(events, use3DFX = false) {
      if (!events) return;
      for (const ev of events) {
        if (ev.type === 'hit') {
          if (!use3DFX) {
            this.spawnStarburst(
              ev.x,
              ev.y,
              ev.heavy ? '#fde047' : '#ffffff',
              ev.heavy ? '#f43f5e' : '#f472b6',
              ev.heavy ? 44 : 28
            );
            this.spawnSparks(ev.x, ev.y, ev.heavy ? '#facc15' : '#fbcfe8', ev.heavy ? 14 : 8, 'star');
          }
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this.triggerSquash(ev.defenderId, ev.heavy ? 0.8 : 0.86, ev.heavy ? 1.2 : 1.14, 3);
            this.fighterFx[ev.defenderId].hitShakeActive = true;
          }
          if (ev.attackerId && this.fighterFx[ev.attackerId]) {
            this.triggerSquash(ev.attackerId, ev.heavy ? 1.15 : 1.09, ev.heavy ? 0.88 : 0.93, 2);
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 18,
            text: ev.charlesAbsorbed ? 'ABSORBÉ' : `-${ev.damage}`,
            color: ev.charlesAbsorbed ? '#7dd3fc' : ev.heavy ? '#fde047' : '#ffffff',
            life: 26,
            maxLife: 26,
            scale: ev.charlesAbsorbed ? 0.95 : ev.heavy ? 1.25 : 1,
          });
        } else if (ev.type === 'block') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#e0f2fe', '#38bdf8', 26);
            this.spawnSparks(ev.x, ev.y, '#7dd3fc', 8, 'circle');
          }
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this.triggerSquash(ev.defenderId, 0.88, 1.1, 2);
            this.fighterFx[ev.defenderId].hitShakeActive = true;
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 20,
            text: 'GUARD!',
            color: '#93c5fd',
            life: 22,
            maxLife: 22,
            scale: 1,
          });
        } else if (ev.type === 'jump') {
          if (ev.ownerId) {
            this.triggerSquash(ev.ownerId, 0.84, 1.2, 3);
            this.spawnSparks(ev.x, ev.y - 4, '#fbcfe8', 5, 'circle');
          }
        } else if (ev.type === 'land_heavy') {
          if (ev.ownerId) {
            this.triggerSquash(ev.ownerId, 1.28, 0.72, 4);
            this.spawnSparks(ev.x, ev.y - 4, '#cbd5e1', 8, 'circle');
          }
        } else if (ev.type === 'clash') {
          this.spawnStarburst(ev.x, ev.y, '#ffffff', '#f472b6', 38);
          this.spawnSparks(ev.x, ev.y, '#ffffff', 12, 'star');
        } else if (ev.type === 'super_flash') {
          if (!use3DFX) {
            const isCharlotte = ev.charId === 'charlotte' || ev.ownerCharId === 'charlotte';
            this.spawnStarburst(
              ev.x,
              ev.y,
              '#ffffff',
              isCharlotte ? '#60a5fa' : '#ec4899',
              64
            );
            this.spawnSparks(ev.x, ev.y, isCharlotte ? '#38bdf8' : '#f472b6', 20, 'star');
          }
        } else if (ev.type === 'guard_break') {
          this.spawnStarburst(ev.x, ev.y, '#fde047', '#38bdf8', use3DFX ? 34 : 54);
          this.spawnSparks(ev.x, ev.y, '#fde047', use3DFX ? 8 : 14, 'star');
          this.spawnSparks(ev.x, ev.y, '#7dd3fc', use3DFX ? 6 : 12, 'star');
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this.triggerSquash(ev.defenderId, 0.76, 1.24, 4);
            this.fighterFx[ev.defenderId].hitShakeActive = true;
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 34,
            text: 'GUARD BREAK!',
            color: '#fde047',
            life: 38,
            maxLife: 38,
            scale: 1.32,
          });
        } else if (ev.type === 'counter_parry') {
          this.spawnStarburst(ev.x, ev.y, '#ffffff', '#38bdf8', use3DFX ? 30 : 48);
          this.spawnSparks(ev.x, ev.y, '#e0f2fe', use3DFX ? 8 : 14, 'star');
          this.spawnSparks(ev.x, ev.y, '#60a5fa', use3DFX ? 5 : 10, 'star');
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this.triggerSquash(ev.defenderId, 1.12, 0.9, 3);
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 34,
            text: 'COUNTER!',
            color: '#e0f2fe',
            life: 34,
            maxLife: 34,
            scale: 1.28,
          });
        } else if (ev.type === 'projectile_parry') {
          this.spawnStarburst(ev.x, ev.y, '#ffffff', '#60a5fa', use3DFX ? 24 : 36);
          this.spawnSparks(ev.x, ev.y, '#38bdf8', use3DFX ? 8 : 14, 'star');
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 28,
            text: 'PARRY!',
            color: '#7dd3fc',
            life: 30,
            maxLife: 30,
            scale: 1.2,
          });
        } else if (ev.type === 'duo_spawn') {
          if (!use3DFX) {
            this.spawnSparks(ev.x, ev.y - 10, '#38bdf8', 10, 'star');
          }
          if (ev.ownerId && this.fighterFx[ev.ownerId]) {
            this.triggerSquash(ev.ownerId, 0.9, 1.12, 2);
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 102,
            text: '✦ CHARLES !',
            color: '#bae6fd',
            life: 26,
            maxLife: 26,
            scale: 1.08,
          });
        } else if (ev.type === 'charles_shockwave') {
          this.spawnStarburst(ev.x, ev.y, '#ffffff', '#38bdf8', use3DFX ? 24 : 44);
          this.spawnSparks(ev.x, ev.y, '#7dd3fc', use3DFX ? 6 : 14, 'star');
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 38,
            text: 'SHOCKWAVE!',
            color: '#bae6fd',
            life: 26,
            maxLife: 26,
            scale: 1.18,
          });
        } else if (ev.type === 'charlotte_buff_broken') {
          this.spawnStarburst(ev.x, ev.y, '#ffffff', '#ef4444', 42);
          this.spawnSparks(ev.x, ev.y, '#7dd3fc', 12, 'star');
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 52,
            text: 'BUFF BRISÉ !',
            color: '#fca5a5',
            life: 36,
            maxLife: 36,
            scale: 1.24,
          });
        } else if (ev.type === 'duo_end') {
          this.spawnSparks(ev.x, ev.y, '#7dd3fc', 6, 'star');
        } else if (ev.type === 'duo_sync_hit') {
          this.spawnStarburst(ev.x, ev.y, '#e0f2fe', '#60a5fa', use3DFX ? 22 : 34);
          this.spawnSparks(ev.x, ev.y, '#7dd3fc', use3DFX ? 6 : 11, 'star');
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this.triggerSquash(ev.defenderId, 0.85, 1.15, 2);
            this.fighterFx[ev.defenderId].hitShakeActive = true;
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 28,
            text: 'DUO HIT!',
            color: '#e0f2fe',
            life: 24,
            maxLife: 24,
            scale: 1.12,
          });
        } else if (ev.type === 'blade_throw') {
          this.spawnSparks(ev.x, ev.y, '#fbcfe8', 4, 'star');
          if (ev.ownerId && this.fighterFx[ev.ownerId]) {
            this.triggerSquash(ev.ownerId, 1.1, 0.92, 2);
          }
        } else if (ev.type === 'bewitch') {
          if (!use3DFX) {
            this.spawnSparks(ev.x, ev.y, '#f472b6', 14, 'heart');
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 28,
            text: '♥ CHARMÉE / CONFUS !',
            color: '#f9a8d4',
            life: 38,
            maxLife: 38,
            scale: 1.05,
          });
        } else if (ev.type === 'immune') {
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 24,
            text: 'IMMUNE (NO NOSE)',
            color: '#e2e8f0',
            life: 34,
            maxLife: 34,
            scale: 1,
          });
        } else if (ev.type === 'lasso_pull') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fbcfe8', '#ec4899', 32);
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 34,
            text: 'WRAP & PULL!',
            color: '#fbcfe8',
            life: 26,
            maxLife: 26,
            scale: 1.1,
          });
        } else if (ev.type === 'pink_cloud_spawn') {
          if (!use3DFX) {
            this.spawnSparks(ev.x, ev.y, '#f472b6', 18, 'smoke');
            this.spawnSparks(ev.x, ev.y - 20, '#fbcfe8', 10, 'star');
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 54,
            text: 'NUAGE ROSE 5s !',
            color: '#f9a8d4',
            life: 32,
            maxLife: 32,
            scale: 1.05,
          });
        } else if (ev.type === 'spotlight_grapple') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#ffffff', '#f472b6', 30);
            this.spawnSparks(ev.x, ev.y, '#fde047', 10, 'star');
          }
        } else if (ev.type === 'love_song_stun') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#ffffff', '#ec4899', 62);
            this.spawnSparks(ev.x, ev.y, '#f472b6', 20, 'heart');
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 44,
            text: '♥ CHARM STUN 5s !',
            color: '#fbcfe8',
            life: 44,
            maxLife: 44,
            scale: 1.3,
          });
        } else if (ev.type === 'black_mist') {
          this.spawnStarburst(ev.x, ev.y, '#ec4899', '#09090b', 72);
          this.spawnSparks(ev.x, ev.y, '#181024', 24, 'smoke');
          this.spawnSparks(ev.x, ev.y, '#f472b6', 18, 'star');
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 48,
            text: 'BLACK MIST FINALE!',
            color: '#f472b6',
            life: 42,
            maxLife: 42,
            scale: 1.3,
          });
        } else if (ev.type === 'skid') {
          if (ev.ownerId) this.triggerSquash(ev.ownerId, 1.14, 0.88, 2);
          this.spawnSparks(ev.x, ev.y - 6, '#cbd5e1', 5, 'circle');
        } else if (ev.type === 'dodge') {
          if (ev.ownerId) this.triggerSquash(ev.ownerId, 1.18, 0.84, 2);
          this.spawnSparks(ev.x, ev.y, '#e0f2fe', 9, 'star');
        } else if (ev.type === 'yu_wheel_open') {
          // Roue crantée des masques : anneau doré qui s'ouvre autour de Yù
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fde68a', '#b45309', 24);
            this.spawnSparks(ev.x, ev.y, '#fbbf24', 7, 'circle');
          }
        } else if (ev.type === 'yu_mask_change') {
          const maskColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS[ev.mask]) || '#fbbf24';
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#ffffff', maskColor, 32);
            this.spawnSparks(ev.x, ev.y, maskColor, 10, 'star');
          }
          if (ev.ownerId) this.triggerSquash(ev.ownerId, 0.9, 1.12, 3);
        } else if (ev.type === 'yu_mask_break') {
          const maskColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS[ev.mask]) || '#fbbf24';
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#e2e8f0', maskColor, 40);
            this.spawnSparks(ev.x, ev.y, maskColor, 14, 'star');
            this.spawnSparks(ev.x, ev.y, '#94a3b8', 10, 'smoke');
          }
          if (ev.ownerId) this.triggerSquash(ev.ownerId, 1.16, 0.86, 3);
        } else if (ev.type === 'yu_mask_denied') {
          if (!use3DFX) this.spawnSparks(ev.x, ev.y, '#64748b', 6, 'smoke');
        } else if (ev.type === 'yu_heavy_fired') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fde68a', '#b45309', 30);
            this.spawnSparks(ev.x, ev.y, '#b45309', 10, 'star');
          }
          if (ev.ownerId) this.triggerSquash(ev.ownerId, 1.2, 0.84, 3);
        } else if (ev.type === 'yu_ground_burst') {
          const burstColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS.bear) || '#b45309';
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fde68a', burstColor, 44);
            this.spawnSparks(ev.x, ev.y - 6, burstColor, 16, 'circle');
            this.spawnSparks(ev.x, ev.y - 6, '#e2e8f0', 8, 'smoke');
          }
        } else if (ev.type === 'yu_clone_spawn' || ev.type === 'yu_decoy_spawn') {
          const foxColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS.fox) || '#f97316';
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fed7aa', foxColor, 26);
            this.spawnSparks(ev.x, ev.y, foxColor, 9, 'star');
          }
        } else if (ev.type === 'yu_decoy_burst') {
          const foxColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS.fox) || '#f97316';
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#ffffff', foxColor, 34);
            this.spawnSparks(ev.x, ev.y, foxColor, 12, 'star');
          }
        } else if (ev.type === 'yu_ghost_spawn') {
          const foxColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS.fox) || '#f97316';
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fff7ed', foxColor, 38);
            this.spawnSparks(ev.x, ev.y, foxColor, 14, 'star');
          }
        } else if (ev.type === 'yu_super_masks') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#ffffff', '#fbbf24', 58);
            this.spawnSparks(ev.x, ev.y, '#fbbf24', 22, 'star');
          }
        } else if (ev.type === 'yu_super_wave') {
          const waveColor = (C.YU_MASK_COLORS && C.YU_MASK_COLORS[ev.mask]) || '#fbbf24';
          if (!use3DFX) this.spawnSparks(ev.x, ev.y, waveColor, 6, 'star');
        } else if (ev.type === 'aaren_shield_start' || ev.type === 'aaren_shield_block') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#f3e8ff', '#a855f7', 34);
            this.spawnSparks(ev.x, ev.y, '#c084fc', 10, 'star');
          }
        } else if (ev.type === 'aaren_shield_break' || ev.type === 'aaren_shield_shatter') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#ffffff', '#9333ea', 48);
            this.spawnSparks(ev.x, ev.y, '#e879f9', 16, 'star');
          }
        } else if (ev.type === 'aaren_swallow' || ev.type === 'aaren_spit') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#d8b4fe', '#6b21a8', 46);
            this.spawnSparks(ev.x, ev.y, '#a855f7', 14, 'star');
          }
        } else if (ev.type === 'aaren_trampoline') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#e9d5ff', '#9333ea', 40);
            this.spawnSparks(ev.x, ev.y, '#c084fc', 12, 'star');
          }
        } else if (ev.type === 'aaren_koglog_start' || ev.type === 'aaren_koglog_end') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#fef08a', '#9333ea', ev.type === 'aaren_koglog_start' ? 64 : 42);
            this.spawnSparks(ev.x, ev.y, '#facc15', 18, 'star');
          }
        } else if (ev.type === 'aaren_slow') {
          if (!use3DFX) {
            this.spawnSparks(ev.x, ev.y, '#7e22ce', 12, 'star');
          }
        } else if (ev.type === 'aaren_spit_shot') {
          if (!use3DFX) {
            this.spawnStarburst(ev.x, ev.y, '#e9d5ff', '#7e22ce', 24);
            this.spawnSparks(ev.x, ev.y, '#a855f7', 8, 'circle');
          }
        }
      }
    }

    syncSimulationFx(engine, has3DFX, selectSonyaFrameFn) {
      if (engine.frame < this._lastSimFrame) {
        this.reset();
      }
      if (engine.frame === this._lastSimFrame) return;
      this._lastSimFrame = engine.frame;

      // Memes sur la frame d'entree en hitstop, s'assurer que le ruban 2D (fallback uniquement si pas de FX 3D Blender) apparait
      if (!has3DFX) {
        for (const f of [engine.p1, engine.p2]) {
          const fx = this.fighterFx[f.id] || (this.fighterFx[f.id] = createFighterFx());
          if (
            f.state === STATE.ATTACK &&
            f.currentMove &&
            f.currentMove.whipVisual &&
            f.stateFrame >= f.currentMove.startup &&
            f.stateFrame < f.currentMove.startup + f.currentMove.active
          ) {
            const rKey = `${f.currentMove.id}:${f.stateFrame}`;
            if (fx.lastRibbonKey !== rKey) {
              fx.lastRibbonKey = rKey;
              this.spawnWhipRibbon(f, f.currentMove);
            }
          } else if (f.state !== STATE.ATTACK) {
            fx.lastRibbonKey = '';
          }
        }
      }

      // Pendant le hitstop : figer la decroissance des rubans, l'horloge et le squash, garder le micro-tremblement actif !
      if (engine.hitstopFrames > 0) return;

      this._animFrame++;

      for (let i = this.whipRibbons.length - 1; i >= 0; i--) {
        this.whipRibbons[i].life--;
        if (this.whipRibbons[i].life <= 0) {
          this.whipRibbons.splice(i, 1);
        }
      }

      const sheetMeta = root.SF && root.SF.SONYA_SHEET;

      for (const f of [engine.p1, engine.p2]) {
        const fx = this.fighterFx[f.id] || (this.fighterFx[f.id] = createFighterFx());
        fx.hitShakeActive = false;

        // 1. Detection des transitions d'etat pour Squash & Stretch dynamique
        if (!fx.wasGrounded && f.grounded) {
          this.triggerSquash(f.id, 1.22, 0.78, 3);
          this.spawnSparks(f.x, C.GROUND_Y - 4, '#e2e8f0', 5, 'circle');
        } else if (fx.wasGrounded && !f.grounded) {
          this.triggerSquash(f.id, 0.84, 1.2, 3);
        }

        if (fx.prevState !== STATE.CROUCH && f.state === STATE.CROUCH) {
          this.triggerSquash(f.id, 1.14, 0.88, 2);
        }
        if (fx.prevState !== STATE.ROLL && f.state === STATE.ROLL) {
          this.triggerSquash(f.id, 1.18, 0.84, 2);
        }

        // Claquement sur la 1ere frame active d'une attaque
        if (f.state === STATE.ATTACK && f.currentMove && f.stateFrame === f.currentMove.startup) {
          const mid = f.currentMove.id || '';
          if (
            mid === 'sonya_special_star_whip' ||
            mid === 'special_uppercut' ||
            mid.indexOf('charlotte_up_') === 0 ||
            mid === 'charlotte_special_sky_blade'
          ) {
            this.triggerSquash(f.id, 0.84, 1.2, 3);
          } else if (mid.indexOf('charlotte_down_') === 0) {
            this.triggerSquash(f.id, 1.18, 0.84, 3);
          } else if (
            mid === 'charlotte_special_pierce' ||
            mid === 'charlotte_counter_riposte' ||
            f.currentMove.damage >= 70
          ) {
            this.triggerSquash(f.id, 1.17, 0.86, 3);
          } else {
            this.triggerSquash(f.id, 1.09, 0.93, 2);
          }
        }

        // Retour elastique progressif vers (1.0, 1.0)
        if (fx.squashHold > 0) {
          fx.squashHold--;
        } else {
          fx.scaleX += (1 - fx.scaleX) * 0.28;
          fx.scaleY += (1 - fx.scaleY) * 0.28;
          if (Math.abs(1 - fx.scaleX) < 0.004) fx.scaleX = 1;
          if (Math.abs(1 - fx.scaleY) < 0.004) fx.scaleY = 1;
        }

        // 2. Historique d'after-images (Roulade invincible, Air Dodge, Super Art & Speciaux)
        for (let i = fx.afterImages.length - 1; i >= 0; i--) {
          fx.afterImages[i].life--;
          if (fx.afterImages[i].life <= 0) {
            fx.afterImages.splice(i, 1);
          }
        }

        const wantAfterImage =
          f.state === STATE.ROLL ||
          f.state === STATE.AIR_DODGE ||
          (f.state === STATE.ATTACK &&
            f.currentMove &&
            (f.currentMove.category === 'super' || f.currentMove.category === 'special'));

        if (wantAfterImage) {
          fx.afterImageTick++;
          if (fx.afterImageTick === 1 || fx.afterImageTick % 2 === 0) {
            const frameIdx =
              f.charId === 'sonya' && sheetMeta && typeof selectSonyaFrameFn === 'function'
                ? selectSonyaFrameFn(f, engine, sheetMeta, this._animFrame)
                : 0;
            const isSuper =
              f.state === STATE.ATTACK && f.currentMove && f.currentMove.category === 'super';
            fx.afterImages.unshift({
              x: f.x,
              y: f.y,
              facing: f.facing,
              frameIdx,
              scaleX: fx.scaleX,
              scaleY: fx.scaleY,
              isSuper,
              isRoll: f.state === STATE.ROLL || f.state === STATE.AIR_DODGE,
              life: isSuper ? 10 : 8,
              maxLife: isSuper ? 10 : 8,
            });
            if (fx.afterImages.length > 3) {
              fx.afterImages.length = 3;
            }
          }
        } else {
          fx.afterImageTick = 0;
        }

        fx.wasGrounded = f.grounded;
        fx.prevState = f.state;
        fx.prevMoveId = f.currentMove ? f.currentMove.id : null;
        fx.prevStateFrame = f.stateFrame;
      }
    }

    drawWhipRibbons(ctx) {
      drawWhipRibbons(ctx, this.whipRibbons);
    }

    drawPinkClouds(ctx, engine) {
      drawPinkClouds(ctx, engine);
    }

    drawTintedAfterImage(ctx, sheetImg, sx, sy, sw, sh, drawSize, footOffset, ai, alpha, tintHex) {
      ctx.save();
      ctx.translate(ai.x, ai.y);
      ctx.scale(ai.facing * ai.scaleX, ai.scaleY);
      ctx.globalAlpha = alpha;

      if (this._tintCanvas && this._tintCtx) {
        if (this._tintCanvas.width !== sw || this._tintCanvas.height !== sh) {
          this._tintCanvas.width = sw;
          this._tintCanvas.height = sh;
        }
        const tctx = this._tintCtx;
        tctx.clearRect(0, 0, sw, sh);
        tctx.globalCompositeOperation = 'source-over';
        tctx.drawImage(sheetImg, sx, sy, sw, sh, 0, 0, sw, sh);
        tctx.globalCompositeOperation = 'source-atop';
        tctx.fillStyle = tintHex;
        tctx.fillRect(0, 0, sw, sh);
        tctx.globalCompositeOperation = 'source-over';

        ctx.drawImage(
          this._tintCanvas,
          0,
          0,
          sw,
          sh,
          -drawSize / 2,
          -drawSize + footOffset,
          drawSize,
          drawSize
        );
      } else {
        ctx.filter = 'sepia(1) hue-rotate(285deg) saturate(4)';
        ctx.drawImage(
          sheetImg,
          sx,
          sy,
          sw,
          sh,
          -drawSize / 2,
          -drawSize + footOffset,
          drawSize,
          drawSize
        );
      }
      ctx.restore();
    }

    _acquireVRMSnapCanvas() {
      if (this._vrmSnapPool.length < 4 && typeof document !== 'undefined') {
        const c = document.createElement('canvas');
        c.width = 480;
        c.height = 270;
        this._vrmSnapPool.push(c);
        return c;
      }
      const c = this._vrmSnapPool[this._vrmSnapCursor % this._vrmSnapPool.length];
      this._vrmSnapCursor++;
      return c;
    }

    updateAndDrawVRMAfterImages(ctx, webglCanvas, engine, vrmRendered, W, H, paused) {
      if (!paused && engine.hitstopFrames === 0) {
        for (let i = this.vrmAfterImages.length - 1; i >= 0; i--) {
          this.vrmAfterImages[i].life--;
          if (this.vrmAfterImages[i].life <= 0) {
            this.vrmAfterImages.splice(i, 1);
          }
        }
      }

      let wantCapture = false;
      let isSuper = false;
      let charlotteTrail = false;
      let sonyaTrail = false;
      let aarenTrail = false;
      let aarenKoglogTrail = false;
      let charlotteSuper = false;
      let sonyaSuper = false;
      for (const [slot, f] of [
        ['p1', engine.p1],
        ['p2', engine.p2],
      ]) {
        if (!vrmRendered[slot]) continue;
        if (engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(f)) continue;
        if (f.state === STATE.SWALLOWED) continue;
        const inKoglog = f.charId === 'aaren' && (f.aarenKoglogTimer || 0) > 0;
        const activeTrailState =
          f.state === STATE.ROLL ||
          f.state === STATE.AIR_DODGE ||
          inKoglog ||
          (f.state === STATE.ATTACK &&
            f.currentMove &&
            (f.currentMove.category === 'super' || f.currentMove.category === 'special'));
        if (activeTrailState) {
          wantCapture = true;
          const fSuper = Boolean(f.currentMove && f.currentMove.category === 'super');
          if (fSuper) isSuper = true;
          if (f.charId === 'charlotte') {
            charlotteTrail = true;
            if (fSuper) charlotteSuper = true;
          } else if (f.charId === 'aaren') {
            aarenTrail = true;
            if (fSuper || inKoglog) aarenKoglogTrail = true;
          } else {
            sonyaTrail = true;
            if (fSuper) sonyaSuper = true;
          }
        }
      }

      // Dessiner les 2-3 images remanentes monochromes derriere les combattants 3D
      if (this.vrmAfterImages.length > 0) {
        const alphas = [0.3, 0.18, 0.1];
        for (let i = this.vrmAfterImages.length - 1; i >= 0; i--) {
          const snap = this.vrmAfterImages[i];
          const fade = Math.min(1, snap.life / Math.max(1, snap.maxLife * 0.65));
          ctx.save();
          ctx.globalAlpha = (alphas[i] || 0.1) * fade;
          ctx.drawImage(snap.canvas, 0, 0, W, H);
          ctx.restore();
        }
      }

      // Capturer une nouvelle silhouette monochrome (bleu ciel pour Charlotte, rose/violette pour Sonya) toutes les 3 frames
      if (wantCapture && !paused && engine.hitstopFrames === 0 && typeof document !== 'undefined') {
        this._vrmAfterImageTick++;
        if (this._vrmAfterImageTick === 1 || this._vrmAfterImageTick % 3 === 0) {
          const snapCanvas = this._acquireVRMSnapCanvas();
          if (snapCanvas) {
            const useCharlotteTint =
              (charlotteTrail && !sonyaTrail && !aarenTrail) || (charlotteSuper && !sonyaSuper && !aarenKoglogTrail);
            const useAarenTint = aarenTrail && !charlotteSuper && !sonyaSuper;
            const tintColor = useCharlotteTint
              ? isSuper
                ? '#38bdf8'
                : '#60a5fa'
              : useAarenTint
                ? aarenKoglogTrail
                  ? '#facc15'
                  : '#a855f7'
                : isSuper
                  ? '#ec4899'
                  : '#c026d3';
            const sctx = snapCanvas.getContext('2d');
            sctx.clearRect(0, 0, 480, 270);
            sctx.globalCompositeOperation = 'source-over';
            sctx.drawImage(webglCanvas, 0, 0, 480, 270);
            sctx.globalCompositeOperation = 'source-atop';
            sctx.fillStyle = tintColor;
            sctx.fillRect(0, 0, 480, 270);
            sctx.globalCompositeOperation = 'source-over';
            this.vrmAfterImages.unshift({
              canvas: snapCanvas,
              life: isSuper ? 10 : 8,
              maxLife: isSuper ? 10 : 8,
            });
            if (this.vrmAfterImages.length > 3) {
              this.vrmAfterImages.length = 3;
            }
          }
        }
      } else if (!wantCapture) {
        this._vrmAfterImageTick = 0;
      }
    }

    updateAndDrawVFX(ctx, paused = false) {
      // Starbursts BD / Anime
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        if (!paused) {
          b.life--;
          if (b.life <= 0) {
            this.bursts.splice(i, 1);
            continue;
          }
        }
        const t = b.life / b.maxLife;
        const r = b.radius * (1.25 - t * 0.35);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rotation);
        ctx.globalAlpha = t;
        ctx.fillStyle = b.outerColor;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const spikes = 10;
        for (let s = 0; s < spikes * 2; s++) {
          const rad = s % 2 === 0 ? r : r * 0.42;
          const a = (s * Math.PI) / spikes;
          if (s === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = b.innerColor;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Particules
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        if (!paused) {
          pt.x += pt.vx;
          pt.y += pt.vy;
          pt.vx *= 0.92;
          pt.vy *= 0.92;
          pt.life--;
          if (pt.life <= 0) {
            this.particles.splice(i, 1);
            continue;
          }
        }
        ctx.save();
        ctx.globalAlpha = pt.life / pt.maxLife;
        if (pt.shape === 'star') {
          drawFourPointStar(ctx, pt.x, pt.y, pt.size, pt.color);
        } else if (pt.shape === 'heart') {
          ctx.fillStyle = pt.color;
          ctx.font = `bold ${Math.round(pt.size * 2.2)}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('♥', pt.x, pt.y);
        } else if (pt.shape === 'smoke') {
          ctx.fillStyle = pt.color;
          ctx.strokeStyle = '#ec4899';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Textes flottants contours noirs style arcade
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        if (!paused) {
          ft.y -= 1.3;
          ft.life--;
          if (ft.life <= 0) {
            this.floatingTexts.splice(i, 1);
            continue;
          }
        }
        ctx.save();
        ctx.globalAlpha = ft.life / ft.maxLife;
        ctx.font = `bold ${Math.round(16 * (ft.scale || 1))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 4;
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }
    }
  }

  root.SF = root.SF || {};
  root.SF.VFX2D = {
    INK,
    VFX2DManager,
    createFighterFx,
    triggerSquash,
    getHitstopJitterX,
    drawFourPointStar,
    drawWhipRibbons,
    drawPinkClouds,
  };
})(window);
