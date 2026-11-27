(function (root) {
  'use strict';

  const C = root.SF.CONSTANTS;
  const { STATE, PHASE } = C;

  const INK = '#161026';

  class FightRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.showDebug = false;
      this.particles = [];
      this.bursts = [];
      this.floatingTexts = [];
      this.whipRibbons = [];
      this.vrmAfterImages = [];
      this._vrmAfterImageTick = 0;

      // Etat procedural Game Feel par combattant (Squash & Stretch, Hitstop jitter, After-images)
      this._lastSimFrame = -1;
      this._animFrame = 0; // Horloge visuelle figee pendant le hitstop
      this.fighterFx = {
        p1: this._createFighterFx(),
        p2: this._createFighterFx(),
      };

      // Canvas offscreen reutilisable pour la teinte monochrome rose/violette des after-images
      this._tintCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
      this._tintCtx = this._tintCanvas ? this._tintCanvas.getContext('2d') : null;

      // Camera dynamique facon Smash Bros (pan + zoom fluide)
      this.camX = C.STAGE_WIDTH / 2;
      this.camY = 300;
      this.camZoom = 1.0;

      // Chargement des sprites illustres 2D, sprite sheet Blender & decor
      this.assets = {
        stageBg: this._loadImage('assets/stage_bg.jpg'),
        sonyaSheet: this._loadImage('assets/sprites/sonya_sheet.png'),
        sonya: this._loadImage('assets/sprites/sonya_idle.png'),
        ryu: this._loadImage('assets/sprites/ryu_idle.png'),
      };
    }

    _createFighterFx() {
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

    _triggerSquash(fighterId, scaleX, scaleY, holdFrames = 3) {
      const fx = this.fighterFx[fighterId];
      if (!fx) return;
      fx.scaleX = scaleX;
      fx.scaleY = scaleY;
      fx.squashHold = Math.max(fx.squashHold, holdFrames);
    }

    _loadImage(src) {
      const img = new Image();
      img.ready = false;
      img.onload = () => {
        img.ready = true;
      };
      img.src = src;
      return img;
    }

    ingestEvents(events) {
      if (!events) return;
      const vrmStage = root.SF && root.SF.vrmStage;
      const use3DFX = Boolean(vrmStage && vrmStage.fxReady && this._sonyaInMatch !== false);
      if (use3DFX) {
        vrmStage.ingestEvents(events, C);
      }
      for (const ev of events) {
        if (ev.type === 'hit') {
          if (!use3DFX) {
            this._spawnStarburst(ev.x, ev.y, ev.heavy ? '#fde047' : '#ffffff', ev.heavy ? '#f43f5e' : '#f472b6', ev.heavy ? 44 : 28);
            this._spawnSparks(ev.x, ev.y, ev.heavy ? '#facc15' : '#fbcfe8', ev.heavy ? 14 : 8, 'star');
          }
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this._triggerSquash(ev.defenderId, ev.heavy ? 0.80 : 0.86, ev.heavy ? 1.20 : 1.14, 3);
            this.fighterFx[ev.defenderId].hitShakeActive = true;
          }
          if (ev.attackerId && this.fighterFx[ev.attackerId]) {
            this._triggerSquash(ev.attackerId, ev.heavy ? 1.15 : 1.09, ev.heavy ? 0.88 : 0.93, 2);
          }
          this.floatingTexts.push({
            x: ev.x,
            y: ev.y - 18,
            text: `-${ev.damage}`,
            color: ev.heavy ? '#fde047' : '#ffffff',
            life: 28,
            maxLife: 28,
            scale: ev.heavy ? 1.25 : 1,
          });
        } else if (ev.type === 'block') {
          if (!use3DFX) {
            this._spawnStarburst(ev.x, ev.y, '#e0f2fe', '#38bdf8', 26);
            this._spawnSparks(ev.x, ev.y, '#7dd3fc', 8, 'circle');
          }
          if (ev.defenderId && this.fighterFx[ev.defenderId]) {
            this._triggerSquash(ev.defenderId, 0.88, 1.10, 2);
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
            this._triggerSquash(ev.ownerId, 0.84, 1.20, 3);
            this._spawnSparks(ev.x, ev.y - 4, '#fbcfe8', 5, 'circle');
          }
        } else if (ev.type === 'land_heavy') {
          if (ev.ownerId) {
            this._triggerSquash(ev.ownerId, 1.28, 0.72, 4);
            this._spawnSparks(ev.x, ev.y - 4, '#cbd5e1', 8, 'circle');
          }
        } else if (ev.type === 'clash') {
          this._spawnStarburst(ev.x, ev.y, '#ffffff', '#f472b6', 38);
          this._spawnSparks(ev.x, ev.y, '#ffffff', 12, 'star');
        } else if (ev.type === 'super_flash') {
          if (!use3DFX) {
            this._spawnStarburst(ev.x, ev.y, '#ffffff', '#ec4899', 64);
            this._spawnSparks(ev.x, ev.y, '#f472b6', 20, 'star');
          }
        } else if (ev.type === 'bewitch') {
          if (!use3DFX) {
            this._spawnSparks(ev.x, ev.y, '#f472b6', 14, 'heart');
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
            this._spawnStarburst(ev.x, ev.y, '#fbcfe8', '#ec4899', 32);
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
            this._spawnSparks(ev.x, ev.y, '#f472b6', 18, 'smoke');
            this._spawnSparks(ev.x, ev.y - 20, '#fbcfe8', 10, 'star');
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
            this._spawnStarburst(ev.x, ev.y, '#ffffff', '#f472b6', 30);
            this._spawnSparks(ev.x, ev.y, '#fde047', 10, 'star');
          }
        } else if (ev.type === 'love_song_stun') {
          if (!use3DFX) {
            this._spawnStarburst(ev.x, ev.y, '#ffffff', '#ec4899', 62);
            this._spawnSparks(ev.x, ev.y, '#f472b6', 20, 'heart');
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
          this._spawnStarburst(ev.x, ev.y, '#ec4899', '#09090b', 72);
          this._spawnSparks(ev.x, ev.y, '#181024', 24, 'smoke');
          this._spawnSparks(ev.x, ev.y, '#f472b6', 18, 'star');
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
          if (ev.ownerId) this._triggerSquash(ev.ownerId, 1.14, 0.88, 2);
          this._spawnSparks(ev.x, ev.y - 6, '#cbd5e1', 5, 'circle');
        } else if (ev.type === 'dodge') {
          if (ev.ownerId) this._triggerSquash(ev.ownerId, 1.18, 0.84, 2);
          this._spawnSparks(ev.x, ev.y, '#e0f2fe', 9, 'star');
        }
      }
    }

    _spawnStarburst(x, y, innerColor, outerColor, radius) {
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

    _spawnSparks(x, y, color, count, shape = 'circle') {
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

    _updateCamera(engine, W, H) {
      const p1 = engine.p1;
      const p2 = engine.p2;

      const distX = Math.abs(p1.x - p2.x);
      const distY = Math.abs(p1.y - p2.y);

      // Plus les joueurs sont proches, plus on zoome (1.35x) ; plus ils s'eloignent, plus on dezoome (0.64x)
      const neededW = distX + 380;
      const neededH = distY + 340;
      const zoomX = W / neededW;
      const zoomY = H / neededH;
      const targetZoom = Math.max(0.64, Math.min(1.35, Math.min(zoomX, zoomY)));

      const midX = (p1.x + p2.x) * 0.5;
      const midY = Math.min(C.GROUND_Y - 110, (p1.y + p2.y) * 0.5 - 95);

      // Garder la camera dans les limites du decor elargi
      const halfVisW = W / (2 * targetZoom);
      const minCamX = C.WORLD_LEFT + halfVisW;
      const maxCamX = C.WORLD_RIGHT - halfVisW;
      const clampedX =
        minCamX >= maxCamX
          ? (C.WORLD_LEFT + C.WORLD_RIGHT) * 0.5
          : Math.max(minCamX, Math.min(maxCamX, midX));

      // Garder le sol bien visible en bas de l'ecran quel que soit le zoom
      const halfVisH = H / (2 * targetZoom);
      const maxCamY = C.GROUND_Y + 80 - halfVisH;
      const clampedY = Math.min(maxCamY, Math.max(180, midY));

      // Lissage fluide (lerp)
      this.camX += (clampedX - this.camX) * 0.12;
      this.camY += (clampedY - this.camY) * 0.12;
      this.camZoom += (targetZoom - this.camZoom) * 0.10;
    }

    _syncSimulationFx(engine) {
      if (engine.frame < this._lastSimFrame) {
        this.fighterFx = {
          p1: this._createFighterFx(),
          p2: this._createFighterFx(),
        };
        this.whipRibbons = [];
        this.vrmAfterImages = [];
        this._vrmAfterImageTick = 0;
        this._animFrame = 0;
      }
      if (engine.frame === this._lastSimFrame) return;
      this._lastSimFrame = engine.frame;

      // Memes sur la frame d'entree en hitstop, s'assurer que le ruban 2D (fallback uniquement si pas de FX 3D Blender) apparait
      const has3DFX = Boolean(root.SF && root.SF.vrmStage && root.SF.vrmStage.fxReady);
      if (!has3DFX) {
        for (const f of [engine.p1, engine.p2]) {
          const fx = this.fighterFx[f.id] || (this.fighterFx[f.id] = this._createFighterFx());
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
              this._spawnWhipRibbon(f, f.currentMove);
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

      const sheetMeta = root.SF.SONYA_SHEET;

      for (const f of [engine.p1, engine.p2]) {
        const fx = this.fighterFx[f.id] || (this.fighterFx[f.id] = this._createFighterFx());
        fx.hitShakeActive = false;

        // 1. Detection des transitions d'etat pour Squash & Stretch dynamique
        if (!fx.wasGrounded && f.grounded) {
          // Atterrissage : squash horizontal (1.22 / 0.78) tenu 3 frames puis retour progressif
          this._triggerSquash(f.id, 1.22, 0.78, 3);
          this._spawnSparks(f.x, C.GROUND_Y - 4, '#e2e8f0', 5, 'circle');
        } else if (fx.wasGrounded && !f.grounded) {
          // Decollage saut : stretch vertical
          this._triggerSquash(f.id, 0.84, 1.20, 3);
        }

        if (fx.prevState !== STATE.CROUCH && f.state === STATE.CROUCH) {
          this._triggerSquash(f.id, 1.14, 0.88, 2);
        }
        if (fx.prevState !== STATE.ROLL && f.state === STATE.ROLL) {
          this._triggerSquash(f.id, 1.18, 0.84, 2);
        }

        // Claquement sur la 1ere frame active d'une attaque
        if (
          f.state === STATE.ATTACK &&
          f.currentMove &&
          f.stateFrame === f.currentMove.startup
        ) {
          if (
            f.currentMove.id === 'sonya_special_star_whip' ||
            f.currentMove.id === 'special_uppercut'
          ) {
            this._triggerSquash(f.id, 0.86, 1.18, 2);
          } else if (f.currentMove.damage >= 70) {
            this._triggerSquash(f.id, 1.15, 0.88, 2);
          } else {
            this._triggerSquash(f.id, 1.09, 0.93, 2);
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
              f.charId === 'sonya' && sheetMeta
                ? this._selectSonyaFrame(f, engine, sheetMeta)
                : 0;
            const isSuper =
              f.state === STATE.ATTACK &&
              f.currentMove &&
              f.currentMove.category === 'super';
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

    _spawnWhipRibbon(f, move) {
      const wv = move.whipVisual;
      if (wv.arc === 'semicircle') return; // Dessine directement en demi-cercle 180 deg dans _drawSonyaWhipAndGuardOverlay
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

    _drawWhipRibbons(ctx) {
      if (this.whipRibbons.length === 0) return;

      for (const r of this.whipRibbons) {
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

        // Liseré noir graphique + eclat rose vif sur l'arete d'attaque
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

    _getHitstopJitterX(f, engine) {
      if (engine.hitstopFrames <= 0) return 0;
      const fx = this.fighterFx[f.id];
      const isStruck =
        (fx && fx.hitShakeActive) ||
        f.state === STATE.HITSTUN ||
        f.state === STATE.BLOCKSTUN;
      if (!isStruck) return 0;
      // Micro-vibration aleatoire ±3px sur l'axe X a chaque frame du hitstop
      return (Math.random() * 2 - 1) * 3;
    }

    _drawTintedAfterImage(ctx, sheetImg, sx, sy, sw, sh, drawSize, footOffset, ai, alpha, tintHex) {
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

    _drawSonyaWhipAndGuardOverlay(ctx, f, engine) {
      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK &&
          f.currentMove &&
          (f.currentMove.id.includes('crouch_') || f.currentMove.normalDir === 'down'));

      // 1. Spotlight Grapple (projecteur neon au-dessus + faisceau + cable fouet tendu !)
      if (f.spotlightAnchor && f.spotlightAnchor.life > 0) {
        const anc = f.spotlightAnchor;
        const alpha = Math.min(1, anc.life / Math.max(1, anc.maxLife * 0.45));
        ctx.save();
        ctx.globalAlpha = alpha;

        // Faisceau lumineux du projecteur
        const beamGrad = ctx.createLinearGradient(anc.x, anc.y, anc.x, C.GROUND_Y);
        beamGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
        beamGrad.addColorStop(0.55, 'rgba(244, 114, 182, 0.16)');
        beamGrad.addColorStop(1, 'rgba(244, 114, 182, 0)');
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(anc.x - 16, anc.y + 8);
        ctx.lineTo(anc.x + 16, anc.y + 8);
        ctx.lineTo(anc.x + 86, C.GROUND_Y);
        ctx.lineTo(anc.x - 86, C.GROUND_Y);
        ctx.closePath();
        ctx.fill();

        // Cable-fouet tendu de la main de Sonya au projecteur
        const handWorldX = f.x + f.facing * 24;
        const handWorldY = f.y - 114;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(handWorldX, handWorldY);
        ctx.lineTo(anc.x, anc.y + 6);
        ctx.stroke();

        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(handWorldX, handWorldY);
        ctx.lineTo(anc.x, anc.y + 6);
        ctx.stroke();

        // Boitier projecteur de scene neon
        ctx.fillStyle = '#1e1635';
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(anc.x - 24, anc.y - 16, 48, 22, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.ellipse(anc.x, anc.y + 6, 16, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        this._drawFourPointStar(ctx, anc.x, anc.y + 6, 11, '#ffffff');
        ctx.restore();
      }

      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(f.facing, 1);

      // 2. Effets d'attaques actives (Mic Throw, Arc Whip demi-cercle, Whip Trip, Heart Lasso, Vocal Wave, Super)
      if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 4;

        if (m.whipVisual && active) {
          const wv = m.whipVisual;
          const relFrame = f.stateFrame - m.startup;
          const inActiveWindow = relFrame < m.active;
          const progress = inActiveWindow
            ? Math.min(1, (relFrame + 1) / Math.max(1, m.active))
            : Math.max(0.25, 1 - (relFrame - m.active + 1) * 0.22); // Retour du micro sur recovery !
          const handX = 34;
          const handY = isCrouching ? -44 : -106;

          if (wv.arc === 'semicircle') {
            // Normal Haut (Arc Whip) : demi-cercle complet au-dessus de Sonya !
            const radius = wv.reach * 0.68;
            const cx = 6;
            const cy = -94;
            const startA = -Math.PI * 0.92;
            const endA = startA + Math.PI * 0.86 * progress;

            ctx.save();
            const grad = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy - radius);
            grad.addColorStop(0, 'rgba(15, 10, 26, 0.85)');
            grad.addColorStop(0.55, 'rgba(236, 72, 153, 0.92)');
            grad.addColorStop(1, 'rgba(255, 255, 255, 0.98)');
            ctx.strokeStyle = grad;
            ctx.lineWidth = 18;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.arc(cx, cy, radius, startA, endA);
            ctx.stroke();

            ctx.strokeStyle = INK;
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, startA, endA);
            ctx.stroke();

            ctx.strokeStyle = '#fbcfe8';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, startA, endA);
            ctx.stroke();

            const tipX = cx + Math.cos(endA) * radius;
            const tipY = cy + Math.sin(endA) * radius;
            this._drawSpikedHeart(ctx, tipX, tipY, 12);
            ctx.restore();
          } else {
            // Mic Throw / Whip Trip / Heart Lasso / Aerial Whip
            const tipX = handX + wv.reach * progress;
            const tipY = wv.tipY;
            const ctrlX = (handX + tipX) / 2;
            const ctrlY = (handY + tipY) / 2 - 22 * Math.sin(progress * Math.PI);

            ctx.save();
            ctx.strokeStyle = INK;
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(handX, handY);
            ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
            ctx.stroke();

            ctx.strokeStyle = '#f472b6';
            ctx.lineWidth = 2.6;
            ctx.beginPath();
            ctx.moveTo(handX, handY);
            ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
            ctx.stroke();

            if (wv.micTip) {
              // Normal Cote : le micro vole au bout du fouet puis est tire en arriere !
              ctx.save();
              ctx.translate(tipX, tipY);
              ctx.rotate(1.1 + progress * 1.4);
              this._drawMicHandle(ctx, 0, 0);
              ctx.restore();
              this._drawFourPointStar(ctx, tipX + 8, tipY - 6, 8, '#fde047');
            } else {
              this._drawSpikedHeart(ctx, tipX, tipY, m.category === 'special' ? 14 : 11);
            }
            ctx.restore();
          }
        }

        // 3. Special Cote : Vocal Wave (cone de vibrations 3 mini-hits devant elle)
        if (m.vocalWaveVisual && active) {
          const vw = m.vocalWaveVisual;
          const prog = Math.min(1, (f.stateFrame - m.startup + 1) / Math.max(1, m.active));
          ctx.save();
          // Cone lumineux rose/dore
          const coneGrad = ctx.createLinearGradient(24, -92, 24 + vw.range, -92);
          coneGrad.addColorStop(0, 'rgba(244, 114, 182, 0.42)');
          coneGrad.addColorStop(0.65, 'rgba(250, 204, 21, 0.22)');
          coneGrad.addColorStop(1, 'rgba(244, 114, 182, 0)');
          ctx.fillStyle = coneGrad;
          ctx.beginPath();
          ctx.moveTo(26, -96);
          ctx.lineTo(26 + vw.range, -96 - vw.height * 0.56);
          ctx.lineTo(26 + vw.range, -96 + vw.height * 0.56);
          ctx.closePath();
          ctx.fill();

          // 3 anneaux de vibrations sonores progressifs
          for (let ring = 0; ring < 3; ring++) {
            const p = (prog + ring * 0.32) % 1;
            const rx = 34 + p * (vw.range - 26);
            const ry = 18 + p * (vw.height * 0.44);
            ctx.strokeStyle = ring % 2 === 0 ? '#f472b6' : '#fde047';
            ctx.lineWidth = 4 - p * 2;
            ctx.globalAlpha = 1 - p * 0.7;
            ctx.beginPath();
            ctx.arc(rx - ry * 0.5, -96, ry, -0.68, 0.68);
            ctx.stroke();
          }
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 18px sans-serif';
          ctx.fillText('♪', 68 + prog * 60, -112 + Math.sin(engine.frame * 0.6) * 8);
          ctx.fillStyle = '#fde047';
          ctx.fillText('♫', 110 + prog * 55, -78 + Math.cos(engine.frame * 0.6) * 8);
          ctx.restore();
        }

        // 4. Super Art : Love Song Finale (grande onde vocale charmante 260px)
        if (m.loveSongSuperWave && active) {
          const prog = Math.min(1, (f.stateFrame - m.startup + 1) / Math.max(1, m.active));
          ctx.save();
          const waveGrad = ctx.createLinearGradient(20, -90, 290, -90);
          waveGrad.addColorStop(0, 'rgba(236, 72, 153, 0.72)');
          waveGrad.addColorStop(0.6, 'rgba(244, 114, 182, 0.45)');
          waveGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = waveGrad;
          ctx.beginPath();
          ctx.moveTo(22, -92);
          ctx.lineTo(285, -172);
          ctx.lineTo(285, -16);
          ctx.closePath();
          ctx.fill();

          for (let r = 0; r < 4; r++) {
            const p = (prog + r * 0.25) % 1;
            const rad = 32 + p * 110;
            ctx.strokeStyle = r % 2 === 0 ? '#ffffff' : '#f472b6';
            ctx.lineWidth = 5 - p * 2.5;
            ctx.globalAlpha = 1 - p * 0.65;
            ctx.beginPath();
            ctx.arc(36 + p * 150, -92, rad, -0.78, 0.78);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          ctx.fillStyle = '#fbcfe8';
          ctx.font = 'bold 24px sans-serif';
          ctx.fillText('♥', 115 + prog * 95, -124);
          ctx.fillStyle = '#fde047';
          ctx.fillText('♪', 165 + prog * 70, -64);
          ctx.restore();
        }

        // 5. Incantation 0.2s du Nuage Rose (Special Bas) : onde musicale d'invocation autour d'elle
        if (m.spawnsPinkCloud && f.stateFrame < m.startup) {
          const castProg = f.stateFrame / Math.max(1, m.startup);
          ctx.save();
          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(0, -82, 24 + castProg * 44, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#fbcfe8';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('♪', 0, -138 - castProg * 14);
          ctx.restore();
        }
      }

      if (f.state === STATE.BLOCKSTUN) {
        this._drawGuardShield(ctx, 42, -94, '#f472b6');
      }
      ctx.restore();
    }

    _drawPinkClouds(ctx, engine) {
      if (!engine.pinkClouds || engine.pinkClouds.length === 0) return;
      const frame = engine.frame;

      for (const cloud of engine.pinkClouds) {
        const lifeRatio = cloud.framesLeft / Math.max(1, cloud.maxFrames);
        const fade = cloud.framesLeft < 36 ? cloud.framesLeft / 36 : Math.min(1, (cloud.maxFrames - cloud.framesLeft + 1) / 10);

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
        ctx.ellipse(cloud.x, cloud.y - cloud.height * 0.46, cloud.radiusX * 1.12, cloud.height * 0.62, 0, 0, Math.PI * 2);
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

        // Ondulations / fremissements subtils quand un combattant invisible bouge ou attaque !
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

    _updateAndDrawVRMAfterImages(ctx, webglCanvas, engine, vrmRendered, W, H, paused) {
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
      for (const [slot, f] of [
        ['p1', engine.p1],
        ['p2', engine.p2],
      ]) {
        if (!vrmRendered[slot]) continue;
        if (engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(f)) continue;
        const activeTrailState =
          f.state === STATE.ROLL ||
          f.state === STATE.AIR_DODGE ||
          (f.state === STATE.ATTACK &&
            f.currentMove &&
            (f.currentMove.category === 'super' || f.currentMove.category === 'special'));
        if (activeTrailState) {
          wantCapture = true;
          if (f.currentMove && f.currentMove.category === 'super') isSuper = true;
        }
      }

      // Dessiner les 2-3 images remanentes monochromes rose/violette derriere Sonya 3D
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

      // Capturer une nouvelle silhouette monochrome rose/violette toutes les 3 frames
      if (wantCapture && !paused && engine.hitstopFrames === 0 && typeof document !== 'undefined') {
        this._vrmAfterImageTick++;
        if (this._vrmAfterImageTick === 1 || this._vrmAfterImageTick % 3 === 0) {
          const snapCanvas = document.createElement('canvas');
          snapCanvas.width = 480;
          snapCanvas.height = 270;
          const sctx = snapCanvas.getContext('2d');
          sctx.drawImage(webglCanvas, 0, 0, 480, 270);
          sctx.globalCompositeOperation = 'source-atop';
          sctx.fillStyle = isSuper ? '#ec4899' : '#c026d3';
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
      } else if (!wantCapture) {
        this._vrmAfterImageTick = 0;
      }
    }

    render(engine, paused) {
      const ctx = this.ctx;
      const W = C.STAGE_WIDTH;
      const H = C.STAGE_HEIGHT;
      this._sonyaInMatch = engine.p1.charId === 'sonya' || engine.p2.charId === 'sonya';

      this._syncSimulationFx(engine);
      this._updateCamera(engine, W, H);

      ctx.save();

      let shakeX = 0;
      let shakeY = 0;
      if (engine.shakeFrames > 0) {
        shakeX = (Math.random() - 0.5) * engine.shakeIntensity * 2;
        shakeY = (Math.random() - 0.5) * engine.shakeIntensity * 2;
      }

      // 1. Decor Pop-Rock / Y2K elargi (espace monde)
      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);
      this._drawCartoonStage(ctx, W, H, engine.frame);
      ctx.restore();

      // 2. Fond sombre & lignes de vitesse du Super Flash en ESPACE ECRAN (couvre 100% du viewport sans jamais se couper)
      if (engine.superFlashFrames > 0) {
        this._drawSuperFlashBackdrop(ctx, W, H, engine);
      }

      // 3a. Ombres au sol + Combattants 2D (ex: Ryu-Proto ou fallback Sonya pendant le chargement 3D)
      const vrmStage = root.SF && root.SF.vrmStage;
      const vrmRendered =
        vrmStage && vrmStage.ready
          ? vrmStage.renderFrame(
              engine,
              paused,
              { camX: this.camX, camY: this.camY, camZoom: this.camZoom, shakeX, shakeY },
              this.fighterFx,
              (f, eng) => this._getHitstopJitterX(f, eng),
              C
            )
          : { p1: false, p2: false };

      const p1Hidden = Boolean(engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(engine.p1));
      const p2Hidden = Boolean(engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(engine.p2));

      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);

      if (!p1Hidden) this._drawShadow(ctx, engine.p1);
      if (!p2Hidden) this._drawShadow(ctx, engine.p2);

      if (!vrmRendered.p1 && !p1Hidden) this._drawFighter(ctx, engine.p1, engine);
      if (!vrmRendered.p2 && !p2Hidden) this._drawFighter(ctx, engine.p2, engine);
      ctx.restore();

      // 3b. Composite 3D temps reel Three.js + @pixiv/three-vrm (Sonya 2.5D + after-images)
      if ((vrmRendered.p1 || vrmRendered.p2) && vrmStage && vrmStage.domElement) {
        this._updateAndDrawVRMAfterImages(ctx, vrmStage.domElement, engine, vrmRendered, W, H, paused);

        const anySonyaHitFlash =
          (vrmRendered.p1 && !p1Hidden && engine.p1.state === STATE.HITSTUN && engine.frame % 4 < 2) ||
          (vrmRendered.p2 && !p2Hidden && engine.p2.state === STATE.HITSTUN && engine.frame % 4 < 2);
        const anySonyaInvuln =
          (vrmRendered.p1 && !p1Hidden && engine.p1.invulnFrames > 0) ||
          (vrmRendered.p2 && !p2Hidden && engine.p2.invulnFrames > 0);

        ctx.save();
        if (anySonyaInvuln) {
          ctx.shadowColor = '#f472b6';
          ctx.shadowBlur = 18;
        }
        if (anySonyaHitFlash) {
          ctx.filter = 'brightness(2.2)';
        }
        ctx.drawImage(vrmStage.domElement, 0, 0, W, H);
        ctx.restore();
      }

      // 3c. Overlays 2D UNIQUEMENT si les FX 3D Blender ne sont pas encore prets (+ statuts texte HUD)
      const use3DFX = Boolean(vrmStage && vrmStage.fxReady);
      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);

      if (!use3DFX) {
        if (vrmRendered.p1 && !p1Hidden) {
          this._drawSonyaWhipAndGuardOverlay(ctx, engine.p1, engine);
        } else if (vrmRendered.p1 && engine.p1.spotlightAnchor) {
          this._drawSonyaWhipAndGuardOverlay(ctx, engine.p1, engine);
        }
        if (vrmRendered.p2 && !p2Hidden) {
          this._drawSonyaWhipAndGuardOverlay(ctx, engine.p2, engine);
        } else if (vrmRendered.p2 && engine.p2.spotlightAnchor) {
          this._drawSonyaWhipAndGuardOverlay(ctx, engine.p2, engine);
        }
        this._drawWhipRibbons(ctx);
        this._drawPinkClouds(ctx, engine);
      }

      if (vrmRendered.p1 && !p1Hidden) {
        this._drawFighterStatuses(ctx, engine.p1, engine.frame, use3DFX);
      }
      if (vrmRendered.p2 && !p2Hidden) {
        this._drawFighterStatuses(ctx, engine.p2, engine.frame, use3DFX);
      }

      for (const proj of engine.projectiles) {
        this._drawProjectile(ctx, proj, engine.frame);
      }

      this._updateAndDrawVFX(ctx);

      if (this.showDebug) {
        this._drawDebugOverlay(ctx, engine);
      }
      ctx.restore();

      // --- ESPACE ECRAN (HUD, Banniere Super & Bannieres de phase fixes) ---
      this._drawHUD(ctx, W, H, engine);
      if (engine.superFlashFrames > 0) {
        this._drawSuperFlashBanner(ctx, W, H, engine);
      }
      this._drawPhaseBanner(ctx, W, H, engine, paused);

      ctx.restore();
    }

    // =========================================================
    // 1. DECOR POP-ROCK Y2K ILLUSTRE ELARGI + LUMIERES ANIMEES
    // =========================================================
    _drawCartoonStage(ctx, W, H, frame) {
      const worldX = C.WORLD_LEFT - 120;
      const worldW = C.WORLD_RIGHT - C.WORLD_LEFT + 240;
      const worldTop = -260;
      const worldBot = C.GROUND_Y + 260;
      const worldH = worldBot - worldTop;

      const bgImg = this.assets && this.assets.stageBg;
      if (bgImg && bgImg.ready) {
        // Etirer proprement le decor sur toute l'arene elargie tout en gardant le sol sur GROUND_Y
        const bgDrawH = (C.GROUND_Y - worldTop) / 0.85;
        ctx.drawImage(bgImg, worldX, worldTop, worldW, bgDrawH);

        // Prolongation du sol reflechissant en bas si grand dezoom
        ctx.fillStyle = '#090616';
        ctx.fillRect(worldX, worldTop + bgDrawH - 2, worldW, 300);

        // Ligne neon discrete sur les bords jouables (barrieres invisibles)
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.28)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(C.STAGE_LEFT, C.GROUND_Y - 220);
        ctx.lineTo(C.STAGE_LEFT, C.GROUND_Y);
        ctx.moveTo(C.STAGE_RIGHT, C.GROUND_Y - 220);
        ctx.lineTo(C.STAGE_RIGHT, C.GROUND_Y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Projecteurs animes
        const sweep1 = Math.sin(frame * 0.02) * 180;
        const sweep2 = Math.cos(frame * 0.017) * 180;
        this._drawSpotlight(ctx, 180, worldTop, 320 + sweep1, C.GROUND_Y + 20, 'rgba(244, 114, 182, 0.09)');
        this._drawSpotlight(ctx, W - 180, worldTop, W - 320 + sweep2, C.GROUND_Y + 20, 'rgba(56, 189, 248, 0.09)');
        ctx.restore();
        return;
      }

      // Fallback vectoriel elargi si l'image est encore en chargement
      ctx.fillStyle = '#120a24';
      ctx.fillRect(worldX, worldTop, worldW, worldH);
      // Ciel nocturne cel-shaded
      const sky = ctx.createLinearGradient(0, 0, 0, C.GROUND_Y);
      sky.addColorStop(0, '#120a24');
      sky.addColorStop(0.55, '#251344');
      sky.addColorStop(1, '#4a1d5a');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, C.GROUND_Y);

      // Halo lune / projecteur central rose
      const moonGrad = ctx.createRadialGradient(W / 2, 165, 20, W / 2, 165, 220);
      moonGrad.addColorStop(0, 'rgba(244, 114, 182, 0.35)');
      moonGrad.addColorStop(0.5, 'rgba(192, 132, 252, 0.14)');
      moonGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = moonGrad;
      ctx.fillRect(0, 0, W, C.GROUND_Y);

      // Etoiles vectorielles scintillantes
      const starCoords = [
        [95, 95, 5], [210, 128, 7], [340, 88, 4], [480, 110, 6],
        [625, 92, 7], [770, 124, 5], [875, 90, 6], [150, 195, 4], [815, 188, 5],
      ];
      for (let i = 0; i < starCoords.length; i++) {
        const [sx, sy, sr] = starCoords[i];
        const pulse = 0.75 + 0.35 * Math.sin(frame * 0.08 + i * 1.4);
        this._drawFourPointStar(ctx, sx, sy, sr * pulse, i % 2 === 0 ? '#fbcfe8' : '#fde047');
      }

      // Faisceaux de projecteurs de concert qui balayent doucement
      ctx.save();
      const sweep1 = Math.sin(frame * 0.018) * 140;
      const sweep2 = Math.cos(frame * 0.015) * 140;
      this._drawSpotlight(ctx, 130, 0, 290 + sweep1, C.GROUND_Y, 'rgba(244, 114, 182, 0.11)');
      this._drawSpotlight(ctx, W - 130, 0, W - 290 + sweep2, C.GROUND_Y, 'rgba(56, 189, 248, 0.11)');
      ctx.restore();

      // Silhouette de ville / scene de concert cel-shaded
      ctx.fillStyle = '#1b1133';
      ctx.strokeStyle = '#3b2463';
      ctx.lineWidth = 2;
      const buildings = [
        [0, 270, 95], [85, 235, 78], [155, 290, 86], [235, 250, 74],
        [650, 255, 82], [725, 228, 84], [800, 275, 85], [875, 245, 90],
      ];
      for (const [bx, by, bw] of buildings) {
        ctx.fillRect(bx, by, bw, C.GROUND_Y - by);
        ctx.strokeRect(bx, by, bw, C.GROUND_Y - by);
      }

      // Ecran geant central "LOVE SONG" + egaliseur anime
      const screenX = W / 2 - 155;
      const screenY = 205;
      const screenW = 310;
      const screenH = 148;
      ctx.fillStyle = '#120b24';
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(screenX, screenY, screenW, screenH, 12);
      ctx.fill();
      ctx.stroke();

      // Barres d'egaliseur musicales animees
      const barCount = 14;
      const barW = 14;
      const gap = 6;
      const startX = screenX + 20;
      for (let i = 0; i < barCount; i++) {
        const wave = 0.35 + 0.65 * Math.abs(Math.sin(frame * 0.09 + i * 0.55));
        const bh = 18 + wave * 68;
        const bx = startX + i * (barW + gap);
        const by = screenY + screenH - 16 - bh;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(244, 114, 182, 0.45)' : 'rgba(56, 189, 248, 0.4)';
        ctx.beginPath();
        ctx.roundRect(bx, by, barW, bh, 4);
        ctx.fill();
      }

      // Logo neon discret sur l'ecran central
      ctx.fillStyle = 'rgba(251, 207, 232, 0.32)';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('★ LOVE SONG STAGE ★', W / 2, screenY + 34);

      // Barriere de scene en avant-plan
      ctx.fillStyle = '#160d29';
      ctx.fillRect(0, C.GROUND_Y - 26, W, 26);
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, C.GROUND_Y - 26);
      ctx.lineTo(W, C.GROUND_Y - 26);
      ctx.stroke();

      // Sol de scene brillant en perspective cartoon
      const floorGrad = ctx.createLinearGradient(0, C.GROUND_Y, 0, H);
      floorGrad.addColorStop(0, '#23163d');
      floorGrad.addColorStop(0.5, '#160e2a');
      floorGrad.addColorStop(1, '#0b0718');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, C.GROUND_Y, W, H - C.GROUND_Y);

      // Lignes de perspective neon au sol
      ctx.strokeStyle = 'rgba(244, 114, 182, 0.22)';
      ctx.lineWidth = 1.5;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(W / 2 + i * 95, C.GROUND_Y);
        ctx.lineTo(W / 2 + i * 165, H);
        ctx.stroke();
      }

      // Bordure neon principale du sol
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, C.GROUND_Y);
      ctx.lineTo(W, C.GROUND_Y);
      ctx.stroke();
    }

    _drawSpotlight(ctx, topX, topY, botX, botY, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(topX - 16, topY);
      ctx.lineTo(topX + 16, topY);
      ctx.lineTo(botX + 95, botY);
      ctx.lineTo(botX - 95, botY);
      ctx.closePath();
      ctx.fill();
    }

    _drawFourPointStar(ctx, x, y, r, color) {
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

    _drawSuperFlashBackdrop(ctx, W, H, engine) {
      const owner = engine.superFlashOwner === 'p1' ? engine.p1 : engine.p2;
      const isSonya = owner.charId === 'sonya';

      // Voile sombre couvrant 100% du viewport (espace ecran)
      ctx.fillStyle = 'rgba(10, 6, 22, 0.78)';
      ctx.fillRect(0, 0, W, H);

      // Position du lanceur projetee en coordonnees ecran pour centrer les speed lines
      const screenX = (owner.x - this.camX) * this.camZoom + W / 2;
      const screenY = (owner.y - 84 - this.camY) * this.camZoom + H / 2;

      ctx.save();
      ctx.translate(screenX, screenY);
      for (let i = 0; i < 24; i++) {
        const a = (i * Math.PI * 2) / 24 + engine.frame * 0.08;
        ctx.strokeStyle = isSonya
          ? i % 2 === 0 ? 'rgba(244, 114, 182, 0.7)' : 'rgba(255, 255, 255, 0.5)'
          : i % 2 === 0 ? 'rgba(250, 204, 21, 0.75)' : 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = i % 3 === 0 ? 4 : 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 55, Math.sin(a) * 55);
        ctx.lineTo(Math.cos(a) * 1100, Math.sin(a) * 1100);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawSuperFlashBanner(ctx, W, H, engine) {
      const owner = engine.superFlashOwner === 'p1' ? engine.p1 : engine.p2;
      const isSonya = owner.charId === 'sonya';
      const bannerY = 92; // Proprement sous le HUD (barres de vie + noms + rounds)

      ctx.save();
      ctx.fillStyle = isSonya ? '#ec4899' : '#facc15';
      ctx.fillRect(0, bannerY, W, 38);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, bannerY);
      ctx.lineTo(W, bannerY);
      ctx.moveTo(0, bannerY + 38);
      ctx.lineTo(W, bannerY + 38);
      ctx.stroke();

      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      const text = isSonya ? '★ LOVE SONG FINALE — 5s CHARM STUN ! ★' : '★ SUPER HADOUKEN ! ★';
      ctx.strokeText(text, W / 2, bannerY + 26);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, W / 2, bannerY + 26);
      ctx.restore();
    }

    _drawShadow(ctx, f) {
      const heightAbove = Math.max(0, C.GROUND_Y - f.y);
      const scale = Math.max(0.42, 1 - heightAbove / 280);
      ctx.fillStyle = 'rgba(10, 5, 22, 0.55)';
      ctx.beginPath();
      ctx.ellipse(f.x, C.GROUND_Y + 4, 38 * scale, 9 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // =========================================================
    // 2. COMBATTANTS : SPRITE SHEET 3D BLENDER / SPRITES ILLUSTRES
    // =========================================================
    _drawFighter(ctx, f, engine) {
      if (f.charId === 'sonya' && this.assets.sonyaSheet && this.assets.sonyaSheet.ready && root.SF.SONYA_SHEET) {
        this._drawSonyaSpriteSheet(ctx, f, engine, this.assets.sonyaSheet, root.SF.SONYA_SHEET);
      } else {
        const sprite = f.charId === 'sonya' ? this.assets.sonya : this.assets.ryu;
        if (sprite && sprite.ready) {
          this._drawIllustratedFighter(ctx, f, engine, sprite);
        } else if (f.charId === 'sonya') {
          this._drawSonyaCartoon(ctx, f, engine);
        } else {
          this._drawRyuCartoon(ctx, f, engine);
        }
      }
      const use3DFX = Boolean(
        root.SF && root.SF.vrmStage && root.SF.vrmStage.fxReady && this._sonyaInMatch
      );
      this._drawFighterStatuses(ctx, f, engine.frame, use3DFX);
    }

    _resolveMoveSpriteIndex(move, stateFrame, animations) {
      // Indexation explicite par phase (spriteTimeline) — jamais lineaire
      if (move.spriteTimeline && move.spriteTimeline.length > 0) {
        let localIdx = move.spriteTimeline[0].spriteIndex;
        for (let i = 0; i < move.spriteTimeline.length; i++) {
          if (stateFrame >= move.spriteTimeline[i].fromFrame) {
            localIdx = move.spriteTimeline[i].spriteIndex;
          } else {
            break;
          }
        }
        const animFrames = move.spriteAnim && animations[move.spriteAnim];
        if (animFrames && animFrames.length > 0) {
          return animFrames[Math.min(localIdx, animFrames.length - 1)];
        }
        return localIdx;
      }

      // Fallback par phase startup / active / recovery si un coup n'a pas de timeline explicite
      const animKey =
        move.id === 'sonya_special_mist'
          ? 'sing'
          : move.id === 'sonya_special_star_whip' && animations.attack_up
            ? 'attack_up'
            : move.category === 'air' && animations.attack_air
              ? 'attack_air'
              : move.id.includes('crouch_')
                ? 'attack_low'
                : move.id === 'sonya_stand_light'
                  ? 'attack_light'
                  : 'attack_heavy';
      const frames = animations[animKey] || animations.attack_heavy;
      if (stateFrame < move.startup) {
        return frames[stateFrame < Math.ceil(move.startup * 0.45) ? 0 : Math.min(1, frames.length - 1)];
      }
      if (stateFrame < move.startup + move.active) {
        return frames[Math.min(2, frames.length - 1)];
      }
      const recFrame = stateFrame - (move.startup + move.active);
      const recRatio = recFrame / Math.max(1, move.recovery);
      const recSlot = recRatio < 0.35 ? 3 : recRatio < 0.7 ? 4 : 5;
      return frames[Math.min(recSlot, frames.length - 1)];
    }

    _selectSonyaFrame(f, engine, sheetMeta) {
      const a = sheetMeta.animations;
      const animTick = this._animFrame;

      if (f.state === STATE.KNOCKDOWN || f.state === STATE.KO) {
        const slot = f.stateFrame < 3 ? 0 : f.stateFrame < 8 ? 1 : f.stateFrame < 14 ? 2 : 3;
        return a.ko[Math.min(slot, a.ko.length - 1)];
      }
      if (f.state === STATE.HITSTUN) {
        // Claque d'impact immediate tenue pendant tout le hitstop puis recul
        const slot = f.stateFrame < 4 ? 0 : f.stateFrame < 9 ? 1 : f.stateFrame < 14 ? 2 : 3;
        return a.hit[Math.min(slot, a.hit.length - 1)];
      }
      if (f.state === STATE.BLOCKSTUN || f.state === STATE.SHIELD) {
        return a.guard[Math.floor(animTick / 7) % a.guard.length];
      }
      if (f.state === STATE.ROLL && a.roll) {
        // Roulade rapide sur la phase invincible, sortie plus lente
        const sf = f.stateFrame;
        const slot = sf < 2 ? 0 : sf < 5 ? 1 : sf < 8 ? 2 : sf < 11 ? 3 : sf < 15 ? 4 : 5;
        return a.roll[Math.min(slot, a.roll.length - 1)];
      }
      if (f.state === STATE.AIR_DODGE) {
        if (a.roll) {
          const sf = f.stateFrame;
          const slot = sf < 3 ? 0 : sf < 6 ? 1 : sf < 9 ? 2 : sf < 12 ? 3 : sf < 15 ? 4 : 5;
          return a.roll[Math.min(slot, a.roll.length - 1)];
        }
        return a.jump[0];
      }
      if (f.state === STATE.ATTACK && f.currentMove) {
        return this._resolveMoveSpriteIndex(f.currentMove, f.stateFrame, a);
      }
      if (f.state === STATE.JUMP) {
        const slot =
          f.vy < -12 ? 0 : f.vy < -5 ? 1 : f.vy < 2 ? 2 : f.vy < 8 ? 3 : f.vy < 14 ? 4 : 5;
        return a.jump[Math.min(slot, a.jump.length - 1)];
      }
      if (f.state === STATE.CROUCH) {
        return a.crouch[Math.floor(animTick / 8) % a.crouch.length];
      }
      if (f.state === STATE.WALK_FWD) {
        return a.walk[Math.floor(animTick / 4) % a.walk.length];
      }
      if (f.state === STATE.WALK_BACK) {
        const idx = Math.floor(animTick / 4) % a.walk.length;
        return a.walk[a.walk.length - 1 - idx];
      }
      return a.idle[Math.floor(animTick / 6) % a.idle.length];
    }

    _drawSonyaSpriteSheet(ctx, f, engine, sheetImg, sheetMeta) {
      const fx = this.fighterFx[f.id] || this._createFighterFx();
      const frameIdx = this._selectSonyaFrame(f, engine, sheetMeta);
      const col = frameIdx % sheetMeta.cols;
      const row = Math.floor(frameIdx / sheetMeta.cols);
      const sx = col * sheetMeta.frameWidth;
      const sy = row * sheetMeta.frameHeight;

      const drawSize = 250;
      const footOffset = 18; // Aligne les pieds du rendu ortho 3D sur GROUND_Y
      const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;
      const invulnGlow = f.invulnFrames > 0;
      const isMirrorP2 = f.id === 'p2' && engine.p1CharId === engine.p2CharId;
      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.includes('crouch_'));

      // 1. After-images (2 a 3 positions precedentes, opacité decroissante 0.30 / 0.18 / 0.10, teinte monochrome rose/violette)
      if (fx.afterImages && fx.afterImages.length > 0) {
        const alphas = [0.3, 0.18, 0.1];
        const tints = ['#ec4899', '#c026d3', '#7e22ce'];
        for (let i = fx.afterImages.length - 1; i >= 0; i--) {
          const ai = fx.afterImages[i];
          const aCol = ai.frameIdx % sheetMeta.cols;
          const aRow = Math.floor(ai.frameIdx / sheetMeta.cols);
          const aSx = aCol * sheetMeta.frameWidth;
          const aSy = aRow * sheetMeta.frameHeight;
          const fade = Math.min(1, ai.life / Math.max(1, ai.maxLife * 0.65));
          const alpha = (alphas[i] || 0.1) * fade;
          const tint = ai.isSuper ? (i === 0 ? '#f472b6' : '#6b21a8') : tints[i] || '#a855f7';
          this._drawTintedAfterImage(
            ctx,
            sheetImg,
            aSx,
            aSy,
            sheetMeta.frameWidth,
            sheetMeta.frameHeight,
            drawSize,
            footOffset,
            ai,
            alpha,
            tint
          );
        }
      }

      // 2. Micro-vibration ±3px sur X pendant le hitstop + Squash & Stretch autour du point d'ancrage au sol
      const hitJitterX = this._getHitstopJitterX(f, engine);

      ctx.save();
      ctx.translate(f.x + hitJitterX, f.y);
      ctx.scale(f.facing * fx.scaleX, fx.scaleY);

      ctx.save();
      if (invulnGlow) {
        ctx.shadowColor = '#f472b6';
        ctx.shadowBlur = 22;
      }
      const filters = [];
      if (hitFlash) filters.push('brightness(2.4)');
      if (isMirrorP2) filters.push('hue-rotate(55deg)');
      if (filters.length > 0) ctx.filter = filters.join(' ');

      ctx.drawImage(
        sheetImg,
        sx,
        sy,
        sheetMeta.frameWidth,
        sheetMeta.frameHeight,
        -drawSize / 2,
        -drawSize + footOffset,
        drawSize,
        drawSize
      );
      ctx.restore();

      // 3. Cable Mic Whip + Coeur a pointes sur les frames actives (complete les rubans rose/noir)
      if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.whipVisual) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 3;
        if (active) {
          const wv = m.whipVisual;
          const progress = Math.min(1, (f.stateFrame - m.startup + 1) / Math.max(1, m.active));
          const handX = 40;
          const handY = isCrouching ? -46 : -108;
          const tipX = handX + wv.reach * progress;
          const tipY = wv.tipY;
          const ctrlX = (handX + tipX) / 2;
          const ctrlY = (handY + tipY) / 2 - 24 * Math.sin(progress * Math.PI);

          ctx.save();
          ctx.strokeStyle = INK;
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();

          ctx.strokeStyle = m.id === 'sonya_super_black_mist' ? '#ec4899' : '#f472b6';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();

          this._drawSpikedHeart(ctx, tipX, tipY, m.id === 'sonya_super_black_mist' ? 17 : 12);
          ctx.restore();
        }
      }

      if (f.state === STATE.BLOCKSTUN) {
        this._drawGuardShield(ctx, 42, -94, '#f472b6');
      }

      ctx.restore();
    }

    _drawIllustratedFighter(ctx, f, engine, sprite) {
      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.includes('crouch_')) ||
        (f.state === STATE.BLOCKSTUN && f.prevInput.down);
      const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
      const invulnGlow = f.invulnFrames > 0;
      const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;
      const isMirrorP2 = f.id === 'p2' && engine.p1CharId === engine.p2CharId;

      // Taille cible du sprite sur l'arene 960x540
      const baseHeight = f.charId === 'sonya' ? 196 : 194;
      const aspect = sprite.naturalWidth / sprite.naturalHeight;
      const drawW = baseHeight * aspect;
      const drawH = baseHeight;

      // Animations procedurales fluides (respiration, marche, fente d'attaque, saut, recul)
      let scaleX = 1;
      let scaleY = 1;
      let offsetX = 0;
      let offsetY = 0;
      let rotation = 0;

      if (isDown) {
        rotation = -Math.PI / 2;
        offsetY = -22;
        offsetX = -32;
      } else if (f.state === STATE.IDLE) {
        const b = Math.sin(engine.frame * 0.11);
        scaleY = 1 + b * 0.022;
        scaleX = 1 - b * 0.014;
      } else if (f.state === STATE.WALK_FWD || f.state === STATE.WALK_BACK) {
        const stride = Math.sin(engine.frame * 0.32);
        offsetY = -Math.abs(stride) * 7;
        rotation = f.state === STATE.WALK_FWD ? 0.065 : -0.055;
        scaleY = 1 + Math.abs(stride) * 0.02;
      } else if (isCrouching) {
        scaleY = 0.72;
        scaleX = 1.12;
        rotation = 0.05;
      } else if (f.state === STATE.JUMP) {
        scaleY = 1.04;
        scaleX = 0.96;
        rotation = f.vx * f.facing > 1 ? 0.12 : f.vx * f.facing < -1 ? -0.1 : 0;
      } else if (f.state === STATE.BLOCKSTUN) {
        rotation = -0.1;
        offsetX = -8;
        scaleX = 0.96;
        scaleY = 0.97;
      } else if (f.state === STATE.HITSTUN) {
        rotation = -0.22;
        offsetX = -14;
        scaleX = 0.94;
        scaleY = 1.04;
      } else if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 4;
        if (m.id === 'sonya_special_mist') {
          // Pose de chant dramatique
          rotation = -0.06;
          scaleY = 1.04;
          offsetY = -4;
        } else if (m.id === 'sonya_special_star_whip' || m.id === 'special_uppercut') {
          rotation = -0.14;
          scaleY = 1.08;
          offsetX = 10;
        } else if (active) {
          rotation = 0.13;
          offsetX = m.category === 'super' ? 28 : 20;
          scaleX = 1.07;
          scaleY = 0.96;
        } else {
          // Wind-up / recovery
          rotation = f.stateFrame < m.startup ? -0.08 : 0.04;
          offsetX = f.stateFrame < m.startup ? -8 : 6;
        }
      }

      const fx = this.fighterFx[f.id] || this._createFighterFx();
      const hitJitterX = this._getHitstopJitterX(f, engine);

      ctx.save();
      ctx.translate(f.x + hitJitterX, f.y);
      ctx.scale(f.facing * fx.scaleX, fx.scaleY);

      // Image fantome (afterimage) sur les coups lourds / speciaux / super / roulade
      if (
        (f.state === STATE.ROLL ||
          f.state === STATE.AIR_DODGE ||
          (f.state === STATE.ATTACK &&
            f.currentMove &&
            (f.currentMove.category === 'special' || f.currentMove.category === 'super'))) &&
        !isDown
      ) {
        const ghostAlphas = [0.3, 0.15];
        for (let g = 0; g < ghostAlphas.length; g++) {
          ctx.save();
          ctx.globalAlpha = ghostAlphas[g];
          ctx.translate(offsetX - (g + 1) * 16, offsetY);
          ctx.rotate(rotation * 0.7);
          ctx.scale(scaleX, scaleY);
          ctx.filter = f.charId === 'sonya' ? 'sepia(1) hue-rotate(285deg) saturate(4)' : 'saturate(1.6)';
          ctx.drawImage(sprite, -drawW / 2, -drawH, drawW, drawH);
          ctx.restore();
        }
      }

      // Dessin principal du sprite illustre
      ctx.save();
      ctx.translate(offsetX, offsetY);
      ctx.rotate(rotation);
      ctx.scale(scaleX, scaleY);

      if (invulnGlow) {
        ctx.shadowColor = f.charId === 'sonya' ? '#f472b6' : '#facc15';
        ctx.shadowBlur = 22;
      }

      const filters = [];
      if (hitFlash) filters.push('brightness(2.4)');
      if (isMirrorP2) filters.push('hue-rotate(42deg)');
      if (f.confusedFrames > 0) filters.push('saturate(1.35)');
      if (filters.length > 0) ctx.filter = filters.join(' ');

      ctx.drawImage(sprite, -drawW / 2, -drawH, drawW, drawH);
      ctx.restore();

      // Effet Mic Whip (cable + trainee rose + coeur a pointes) par-dessus Sonya en attaque
      if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.whipVisual) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 5;
        if (active) {
          const wv = m.whipVisual;
          const progress = Math.min(1, (f.stateFrame - m.startup + 1) / Math.max(1, m.active));
          const handX = 34;
          const handY = isCrouching ? -44 : -106;
          const tipX = handX + wv.reach * progress;
          const tipY = wv.tipY;
          const ctrlX = (handX + tipX) / 2;
          const ctrlY = (handY + tipY) / 2 - 26 * Math.sin(progress * Math.PI);

          ctx.save();
          ctx.strokeStyle =
            m.id === 'sonya_super_black_mist'
              ? 'rgba(236, 72, 153, 0.6)'
              : 'rgba(244, 114, 182, 0.38)';
          ctx.lineWidth = m.id === 'sonya_super_black_mist' ? 24 : 13;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY - 8, tipX, tipY);
          ctx.stroke();

          ctx.strokeStyle = INK;
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();

          ctx.strokeStyle = m.id === 'sonya_super_black_mist' ? '#ec4899' : '#f472b6';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();

          this._drawSpikedHeart(ctx, tipX, tipY, m.id === 'sonya_super_black_mist' ? 17 : 12);
          ctx.restore();
        }
      } else if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.hitbox && !isDown) {
        // Arc d'impact lumineux sur les coups au corps-a-corps
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 2;
        if (active) {
          const hb = m.hitbox;
          ctx.save();
          ctx.strokeStyle = f.charId === 'sonya' ? 'rgba(244, 114, 182, 0.7)' : 'rgba(56, 189, 248, 0.7)';
          ctx.lineWidth = m.damage >= 80 ? 10 : 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(hb.offsetX + hb.width * 0.35, hb.offsetY + hb.height * 0.5, hb.width * 0.45, -0.75, 0.75);
          ctx.stroke();
          ctx.restore();
        }
      }

      if (f.state === STATE.BLOCKSTUN) {
        this._drawGuardShield(ctx, 42, -92, f.charId === 'sonya' ? '#f472b6' : '#38bdf8');
      }

      ctx.restore();
    }

    _drawFighterStatuses(ctx, f, frame, skip3DCovered = false) {
      // Bulle de Bouclier Smash Bros (retrecit avec la jauge shieldHealth)
      // Pour Sonya, le bouclier est rendu en 3D Blender (anneaux sonores 3D) quand FX 3D actif
      if (f.state === STATE.SHIELD && f.shieldHealth > 0 && !(skip3DCovered && f.charId === 'sonya')) {
        const ratio = Math.max(0.28, f.shieldHealth / C.MAX_SHIELD);
        const radius = 84 * ratio;
        ctx.save();
        ctx.fillStyle = f.charId === 'sonya' ? 'rgba(244, 114, 182, 0.24)' : 'rgba(56, 189, 248, 0.24)';
        ctx.strokeStyle = f.charId === 'sonya' ? '#fbcfe8' : '#7dd3fc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(f.x, f.y - 84, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Halo translucide d'esquive (Roll / Air Dodge)
      if (!skip3DCovered && (f.state === STATE.ROLL || f.state === STATE.AIR_DODGE)) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.ellipse(f.x, f.y - 76, 44, 62, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      if (!skip3DCovered && f.wrappedFrames > 0) {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.ellipse(f.x, f.y - 46 - i * 22, 30, 9, -0.18, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = '#f472b6';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(f.x, f.y - 46 - i * 22, 30, 9, -0.18, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (f.confusedFrames > 0 || f.bewitchedFrames > 0 || f.charmStunActive || f.charmComboBonus) {
        ctx.save();
        const topY = f.y - 154;
        if (!skip3DCovered) {
          for (let i = 0; i < 3; i++) {
            const angle = frame * 0.14 + (i * Math.PI * 2) / 3;
            const hx = f.x + Math.cos(angle) * 26;
            const hy = topY + Math.sin(angle) * 8;
            ctx.strokeStyle = INK;
            ctx.lineWidth = 3;
            ctx.font = 'bold 16px sans-serif';
            ctx.textAlign = 'center';
            ctx.strokeText('♥', hx, hy);
            ctx.fillStyle = i % 2 === 0 ? '#f472b6' : '#fbcfe8';
            ctx.fillText('♥', hx, hy);
          }
        }
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3.5;
        let label = 'CONFUS ⇄';
        if (f.charmStunActive) {
          const sec = (Math.max(0, f.stunFrames) / C.FPS).toFixed(1);
          label = `♥ STUN ${sec}s`;
        } else if (f.charmComboBonus) {
          label = '★ +25% COMBO !';
        } else if (f.bewitchedFrames > 0) {
          label = 'CHARMÉ !';
        }
        ctx.strokeText(label, f.x, topY - 14);
        ctx.fillStyle = f.charmComboBonus ? '#fde047' : '#f9a8d4';
        ctx.fillText(label, f.x, topY - 14);
        ctx.restore();
      }
    }

    /**
     * Sonya ("Love Song") en dessin anime vectoriel cel-shaded :
     * - Longs cheveux blonds ondules avec meches dynamiques
     * - Peau chaude + lunettes teintees roses Y2K + expression faciale
     * - Crop top rose avec coeur & manches/col duveteux rose pale
     * - Chaine doree a la taille
     * - Jean cargo flare bleu nuit avec etoiles roses + grosses bottes plateformes roses
     * - Mic Whip detaille (micro bleu/or/argent + cable noir + coeur rose a pointes)
     */
    _drawSonyaCartoon(ctx, f, engine) {
      const fx = this.fighterFx[f.id] || this._createFighterFx();
      const hitJitterX = this._getHitstopJitterX(f, engine);
      ctx.save();
      ctx.translate(f.x + hitJitterX, f.y);
      ctx.scale(f.facing * fx.scaleX, fx.scaleY);

      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.includes('crouch_')) ||
        (f.state === STATE.BLOCKSTUN && f.prevInput.down);
      const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
      const invulnGlow = f.invulnFrames > 0;
      const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;

      if (isDown) {
        // Pose au sol cel-shaded
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.8;
        ctx.fillStyle = '#24344d';
        ctx.beginPath();
        ctx.roundRect(-50, -24, 78, 22, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.roundRect(-16, -24, 28, 20, 6);
        ctx.fill();
        ctx.stroke();

        // Cheveux + tete
        ctx.fillStyle = f.hairColor;
        ctx.beginPath();
        ctx.arc(-56, -15, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = f.skinColor;
        ctx.beginPath();
        ctx.arc(-52, -16, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Inclinaison dynamique (squash/lean cartoon)
      let lean = 0;
      if (f.state === STATE.WALK_FWD) lean = 0.08;
      else if (f.state === STATE.WALK_BACK) lean = -0.07;
      else if (f.state === STATE.HITSTUN) lean = -0.18;
      else if (f.state === STATE.ATTACK && f.currentMove) lean = 0.1;

      const breath = f.state === STATE.IDLE ? Math.sin(engine.frame * 0.13) * 2.5 : 0;
      const walkPhase =
        f.state === STATE.WALK_FWD || f.state === STATE.WALK_BACK
          ? Math.sin(engine.frame * 0.3) * 15
          : 0;
      const hairSway = Math.sin(engine.frame * 0.15) * 6 - f.vx * 1.4;

      const hipY = isCrouching ? -36 : -58 + breath;
      const shoulderY = isCrouching ? -72 : -104 + breath;
      const headY = shoulderY - 21;

      if (invulnGlow) {
        ctx.shadowColor = '#f472b6';
        ctx.shadowBlur = 18;
      }

      ctx.strokeStyle = INK;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      // --- 1. CHEVEUX ARRIERE (longues meches blondes ondulees) ---
      ctx.fillStyle = hitFlash ? '#ffffff' : '#deb466';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-12, headY - 12);
      ctx.bezierCurveTo(-36, headY + 10, -40 + hairSway, hipY - 10, -28 + hairSway, hipY + 18);
      ctx.quadraticCurveTo(-12 + hairSway * 0.5, hipY + 26, -2, hipY + 12);
      ctx.quadraticCurveTo(14, shoulderY + 14, 12, headY - 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Reflet clair cheveux arriere
      ctx.fillStyle = hitFlash ? '#ffffff' : f.hairColor;
      ctx.beginPath();
      ctx.moveTo(-10, headY - 10);
      ctx.bezierCurveTo(-28, headY + 14, -30 + hairSway * 0.8, hipY - 10, -20 + hairSway * 0.8, hipY + 8);
      ctx.quadraticCurveTo(-6, shoulderY + 20, 4, headY - 4);
      ctx.closePath();
      ctx.fill();

      // --- 2. JAMBES — JEAN CARGO FLARE BLEU NUIT + BOTTES PLATEFORMES ROSES ---
      let frontFootX = 16 + walkPhase;
      let frontFootY = -6;
      let backFootX = -17 - walkPhase;
      let backFootY = -6;

      if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id === 'sonya_crouch_light') {
        const active = f.stateFrame >= f.currentMove.startup && f.stateFrame < f.currentMove.startup + f.currentMove.active;
        if (active) {
          frontFootX = 64;
          frontFootY = -14;
        }
      }

      // Jambe arriere (flare)
      this._drawFlareLeg(ctx, -8, hipY, backFootX, backFootY, hitFlash ? '#ffffff' : '#1a273b', f.color, false);
      // Jambe avant (flare + etoiles roses)
      this._drawFlareLeg(ctx, 7, hipY, frontFootX, frontFootY, hitFlash ? '#ffffff' : '#263854', f.color, true);

      // --- 3. BUSTE (incline selon le mouvement) ---
      ctx.save();
      ctx.translate(0, hipY);
      ctx.rotate(lean);
      ctx.translate(0, -hipY);

      // Taille peau + chaine doree
      ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(-12, hipY - 18, 24, 20, 5);
      ctx.fill();
      ctx.stroke();

      // Chaine doree Y2K a la taille
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, hipY - 5);
      ctx.quadraticCurveTo(0, hipY + 1, 12, hipY - 5);
      ctx.stroke();
      ctx.strokeStyle = INK;

      // Crop top rose Y2K avec petit coeur
      const topMain = hitFlash ? '#ffffff' : f.state === STATE.BLOCKSTUN ? '#93c5fd' : f.color;
      ctx.fillStyle = topMain;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-15, shoulderY + 2);
      ctx.lineTo(15, shoulderY + 2);
      ctx.lineTo(13, hipY - 14);
      ctx.quadraticCurveTo(0, hipY - 10, -13, hipY - 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Reflet cel-shaded du haut
      ctx.fillStyle = hitFlash ? '#ffffff' : '#fbcfe8';
      ctx.beginPath();
      ctx.ellipse(4, shoulderY + 11, 6, 4, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Col / epaules duveteuses rose pale (signature de la planche!)
      ctx.fillStyle = hitFlash ? '#ffffff' : '#fce7f3';
      ctx.lineWidth = 2.2;
      for (const [fx, fy, fr] of [[-14, shoulderY + 3, 8], [-5, shoulderY + 1, 7], [7, shoulderY + 1, 7], [15, shoulderY + 4, 8]]) {
        ctx.beginPath();
        ctx.arc(fx, fy, fr, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // --- 4. TETE & VISAGE EXPRESSIF ---
      ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(2, headY, 15.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Meche / frange blonde encadrant le visage
      ctx.fillStyle = hitFlash ? '#ffffff' : f.hairColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, headY - 4, 16, Math.PI * 0.92, Math.PI * 2.08);
      ctx.quadraticCurveTo(8, headY - 8, 2, headY - 13);
      ctx.quadraticCurveTo(-8, headY - 6, -15, headY + 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Meche avant tombante (style planche)
      ctx.beginPath();
      ctx.moveTo(-12, headY - 6);
      ctx.quadraticCurveTo(-18, headY + 12, -10, headY + 24);
      ctx.quadraticCurveTo(-5, headY + 12, -7, headY - 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lunettes teintees roses Y2K avec reflet blanc
      ctx.fillStyle = '#ec4899';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(1, headY - 5, 14, 7, 3);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(4, headY - 3);
      ctx.lineTo(7, headY);
      ctx.stroke();
      ctx.strokeStyle = INK;

      // Bouche expressive
      ctx.lineWidth = 1.8;
      if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id === 'sonya_special_mist') {
        // Chante !
        ctx.fillStyle = '#be185d';
        ctx.beginPath();
        ctx.ellipse(8, headY + 6, 3.5, 4.2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (f.state === STATE.HITSTUN) {
        ctx.beginPath();
        ctx.arc(8, headY + 8, 3, Math.PI, 0);
        ctx.stroke();
      } else {
        // Sourire confiant "baddie"
        ctx.beginPath();
        ctx.arc(7, headY + 5, 4, 0.15, Math.PI * 0.78);
        ctx.stroke();
      }

      // --- 5. BRAS AVANT + MICRO + MIC WHIP ---
      let handX = 28;
      let handY = shoulderY + 18;
      if (f.state === STATE.BLOCKSTUN) {
        handX = 24;
        handY = shoulderY + 2;
      } else if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active;
        if (m.id === 'sonya_stand_light' && active) {
          handX = 72;
          handY = shoulderY + 4;
        } else if (m.id === 'sonya_special_mist') {
          handX = 18;
          handY = headY + 8;
        } else if (m.whipVisual) {
          handX = active ? 42 : -8;
          handY = shoulderY + 8;
        }
      }

      // Manche duveteuse + bras
      ctx.strokeStyle = INK;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(9, shoulderY + 10);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      ctx.strokeStyle = hitFlash ? '#ffffff' : '#fce7f3';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.moveTo(9, shoulderY + 10);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      // Main
      ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(handX, handY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Micro bleu + col etoile doree + tete argentee (fidele a la planche)
      this._drawMicHandle(ctx, handX, handY);

      // Animation du Mic Whip (cable souple + trainee cartoon + coeur a pointes)
      if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.whipVisual) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 5;
        if (active) {
          const wv = m.whipVisual;
          const progress = Math.min(1, (f.stateFrame - m.startup + 1) / Math.max(1, m.active));
          const tipX = handX + wv.reach * progress;
          const tipY = wv.tipY;
          const ctrlX = (handX + tipX) / 2;
          const ctrlY = (handY + tipY) / 2 - 26 * Math.sin(progress * Math.PI);

          // Trainee de mouvement (smear arc rose anime)
          ctx.save();
          ctx.strokeStyle = m.id === 'sonya_super_black_mist' ? 'rgba(236, 72, 153, 0.55)' : 'rgba(244, 114, 182, 0.35)';
          ctx.lineWidth = m.id === 'sonya_super_black_mist' ? 22 : 12;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY - 8, tipX, tipY);
          ctx.stroke();
          ctx.restore();

          // Cable noir avec contour + reflet rose
          ctx.strokeStyle = INK;
          ctx.lineWidth = 6.5;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();

          ctx.strokeStyle = m.id === 'sonya_super_black_mist' ? '#ec4899' : '#f472b6';
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(handX, handY);
          ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
          ctx.stroke();

          this._drawSpikedHeart(ctx, tipX, tipY, m.id === 'sonya_super_black_mist' ? 16 : 11);
        }
      }

      ctx.restore(); // fin inclinaison buste

      if (f.state === STATE.BLOCKSTUN) {
        this._drawGuardShield(ctx, 32, shoulderY + 18, '#f472b6');
      }

      ctx.restore();
    }

    _drawFlareLeg(ctx, hipX, hipY, footX, footY, jeansColor, bootColor, withStars) {
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillStyle = jeansColor;

      // Pantalon flare (etroit en haut, large en bas)
      ctx.beginPath();
      ctx.moveTo(hipX - 8, hipY);
      ctx.lineTo(hipX + 8, hipY);
      ctx.lineTo(footX + 15, footY - 8);
      ctx.lineTo(footX - 13, footY - 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Etoile rose Y2K sur le jean
      if (withStars) {
        this._drawFourPointStar(ctx, (hipX + footX) * 0.5 + 3, (hipY + footY) * 0.5 + 4, 6.5, '#f472b6');
      }

      // Grosse botte plateforme rose + semelle claire
      ctx.fillStyle = bootColor;
      ctx.beginPath();
      ctx.roundRect(footX - 12, footY - 10, 28, 12, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fbcfe8';
      ctx.fillRect(footX - 10, footY - 2, 24, 4);
      ctx.restore();
    }

    _drawMicHandle(ctx, handX, handY) {
      ctx.save();
      ctx.translate(handX, handY);
      ctx.rotate(0.35);

      // Manche bleu ciel avec contour encre
      ctx.fillStyle = '#60a5fa';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-3.5, -10, 7, 18, 3);
      ctx.fill();
      ctx.stroke();

      // Collier etoile doree
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(0, -10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tete micro argentee
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.ellipse(0, -17, 5.5, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    _drawSpikedHeart(ctx, x, y, size) {
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;

      // Pointes metalliques
      ctx.fillStyle = '#fbcfe8';
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * (size * 0.65), Math.sin(a) * (size * 0.65));
        ctx.lineTo(Math.cos(a) * (size * 1.5), Math.sin(a) * (size * 1.5));
        ctx.lineTo(Math.cos(a + 0.28) * (size * 0.65), Math.sin(a + 0.28) * (size * 0.65));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Coeur rose central avec reflet
      ctx.fillStyle = '#ec4899';
      ctx.beginPath();
      ctx.moveTo(0, size * 0.9);
      ctx.bezierCurveTo(-size * 1.1, size * 0.2, -size * 0.9, -size * 0.9, 0, -size * 0.25);
      ctx.bezierCurveTo(size * 0.9, -size * 0.9, size * 1.1, size * 0.2, 0, size * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(-size * 0.3, -size * 0.2, size * 0.18, size * 0.12, -0.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    /**
     * Ryu-Proto en style dessin anime vectoriel cel-shaded (coherent avec Sonya)
     */
    _drawRyuCartoon(ctx, f, engine) {
      const fx = this.fighterFx[f.id] || this._createFighterFx();
      const hitJitterX = this._getHitstopJitterX(f, engine);
      ctx.save();
      ctx.translate(f.x + hitJitterX, f.y);
      ctx.scale(f.facing * fx.scaleX, fx.scaleY);

      const isCrouching =
        f.state === STATE.CROUCH ||
        (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.includes('crouch_')) ||
        (f.state === STATE.BLOCKSTUN && f.prevInput.down);
      const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
      const invulnGlow = f.invulnFrames > 0;
      const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;

      ctx.strokeStyle = INK;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      if (isDown) {
        ctx.lineWidth = 2.8;
        ctx.fillStyle = f.accent;
        ctx.beginPath();
        ctx.roundRect(-52, -26, 84, 24, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#f3d0b5';
        ctx.beginPath();
        ctx.arc(-58, -15, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }

      const breath = f.state === STATE.IDLE ? Math.sin(engine.frame * 0.12) * 2.5 : 0;
      const walkSwing =
        f.state === STATE.WALK_FWD || f.state === STATE.WALK_BACK
          ? Math.sin(engine.frame * 0.28) * 14
          : 0;

      const hipY = isCrouching ? -36 : -58 + breath;
      const shoulderY = isCrouching ? -72 : -104 + breath;
      const headY = shoulderY - 20;

      if (invulnGlow) {
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 18;
      }

      const giColor = hitFlash ? '#ffffff' : f.state === STATE.BLOCKSTUN ? '#93c5fd' : '#e2e8f0';
      const giShadow = hitFlash ? '#ffffff' : '#94a3b8';

      // Jambes kimono
      let frontFootX = 16 + walkSwing;
      let frontFootY = -6;
      let backFootX = -18 - walkSwing;
      let backFootY = -6;

      if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active;
        if (m.id === 'crouch_heavy' && active) {
          frontFootX = 88;
          frontFootY = -10;
        } else if (m.id === 'crouch_light' && active) {
          frontFootX = 68;
          frontFootY = -12;
        } else if (m.id === 'jump_heavy' && active) {
          frontFootX = 66;
          frontFootY = -28;
        } else if (m.id === 'special_kick' && active) {
          const spin = Math.sin(engine.frame * 0.7) * 56;
          frontFootX = spin;
          frontFootY = -74;
          backFootX = -spin * 0.6;
          backFootY = -52;
        }
      }

      for (const [hx, fx, fy, col] of [[-7, backFootX, backFootY, giShadow], [7, frontFootX, frontFootY, giColor]]) {
        ctx.strokeStyle = INK;
        ctx.lineWidth = 17;
        ctx.beginPath();
        ctx.moveTo(hx, hipY);
        ctx.lineTo(fx, fy);
        ctx.stroke();

        ctx.strokeStyle = col;
        ctx.lineWidth = 11.5;
        ctx.beginPath();
        ctx.moveTo(hx, hipY);
        ctx.lineTo(fx, fy);
        ctx.stroke();
      }

      // Torse kimono + col en V
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.fillStyle = giColor;
      ctx.beginPath();
      ctx.roundRect(-18, shoulderY, 36, hipY - shoulderY + 8, 8);
      ctx.fill();
      ctx.stroke();

      // Ceinture noire flottante
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-18, hipY - 8, 36, 8);
      ctx.strokeRect(-18, hipY - 8, 36, 8);

      // Tete + cheveux + bandeau colore anime
      ctx.fillStyle = hitFlash ? '#ffffff' : '#f3d0b5';
      ctx.beginPath();
      ctx.arc(2, headY, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cheveux en pics cartoon
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(0, headY - 5, 15, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Bandeau
      ctx.fillStyle = f.color;
      ctx.fillRect(-13, headY - 7, 29, 6);
      ctx.strokeRect(-13, headY - 7, 29, 6);

      ctx.strokeStyle = INK;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-13, headY - 4);
      ctx.lineTo(-32, headY + Math.sin(engine.frame * 0.25) * 5);
      ctx.stroke();
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-13, headY - 4);
      ctx.lineTo(-32, headY + Math.sin(engine.frame * 0.25) * 5);
      ctx.stroke();

      // Yeux determines
      ctx.fillStyle = INK;
      ctx.fillRect(7, headY - 1, 5, 3);

      // Bras + gants de combat
      let handX = 28;
      let handY = shoulderY + 20;
      if (f.state === STATE.BLOCKSTUN) {
        handX = 24;
        handY = shoulderY + 2;
      } else if (f.state === STATE.ATTACK && f.currentMove) {
        const m = f.currentMove;
        const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active;
        if (m.id === 'stand_light' && active) {
          handX = 76;
          handY = shoulderY + 6;
        } else if (m.id === 'stand_heavy' && active) {
          handX = 92;
          handY = shoulderY + 10;
        } else if (m.id === 'jump_light' && active) {
          handX = 62;
          handY = shoulderY + 26;
        } else if (m.id === 'special_fireball' || m.id === 'super_beam') {
          handX = f.stateFrame >= m.startup ? 52 : -10;
          handY = shoulderY + 16;
        } else if (m.id === 'special_uppercut') {
          handX = 32;
          handY = shoulderY - 44;
        }
      }

      ctx.strokeStyle = INK;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(8, shoulderY + 10);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      ctx.strokeStyle = hitFlash ? '#ffffff' : '#f3d0b5';
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(8, shoulderY + 10);
      ctx.lineTo(handX, handY);
      ctx.stroke();

      ctx.fillStyle = invulnGlow ? '#facc15' : f.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(handX, handY, 9.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (f.state === STATE.BLOCKSTUN) {
        this._drawGuardShield(ctx, 32, shoulderY + 18, '#38bdf8');
      }

      ctx.restore();
    }

    _drawGuardShield(ctx, x, y, color) {
      ctx.save();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, 28, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, 28, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    // =========================================================
    // 3. PROJECTILES & VFX CARTOON / ANIME
    // =========================================================
    _drawProjectile(ctx, p, frame) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.facing, 1);

      if (p.kind === 'pink_mist') {
        const pulse = 1 + Math.sin(frame * 0.22) * 0.08;
        const puffs = [
          { x: -16, y: -6, r: 22 },
          { x: 8, y: -12, r: 24 },
          { x: 16, y: 6, r: 20 },
          { x: -8, y: 12, r: 21 },
        ];
        // Contour cartoon doux + remplissage rose pastel
        ctx.fillStyle = 'rgba(244, 114, 182, 0.48)';
        ctx.strokeStyle = 'rgba(251, 207, 232, 0.85)';
        ctx.lineWidth = 2;
        for (const pf of puffs) {
          ctx.beginPath();
          ctx.arc(pf.x, pf.y, pf.r * pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('♪', -8, Math.sin(frame * 0.3) * 6);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillText('♥', 12, Math.cos(frame * 0.3) * 6);
        this._drawFourPointStar(ctx, 2, -16, 6, '#fde047');
        ctx.restore();
        return;
      }

      // Hadouken / Super Hadouken cartoon cel-shaded
      const pulse = 1 + Math.sin(frame * 0.5) * 0.1;
      const rx = (p.width / 2) * pulse;
      const ry = (p.height / 2) * pulse;

      ctx.fillStyle = p.isSuper ? '#facc15' : p.color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(-4, 0, rx * 1.25, ry * 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(5, 0, rx * 0.6, ry * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _updateAndDrawVFX(ctx) {
      // Starbursts BD / Anime
      for (let i = this.bursts.length - 1; i >= 0; i--) {
        const b = this.bursts[i];
        b.life--;
        if (b.life <= 0) {
          this.bursts.splice(i, 1);
          continue;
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
        pt.x += pt.vx;
        pt.y += pt.vy;
        pt.vx *= 0.92;
        pt.vy *= 0.92;
        pt.life--;
        if (pt.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = pt.life / pt.maxLife;
        if (pt.shape === 'star') {
          this._drawFourPointStar(ctx, pt.x, pt.y, pt.size, pt.color);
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
        ft.y -= 1.3;
        ft.life--;
        if (ft.life <= 0) {
          this.floatingTexts.splice(i, 1);
          continue;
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

    _drawDebugOverlay(ctx, engine) {
      for (const f of [engine.p1, engine.p2]) {
        const pb = engine.getPushbox(f);
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pb.x, pb.y, pb.width, pb.height);
        ctx.restore();

        const hurt = engine.getHurtbox(f);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.18)';
        ctx.strokeStyle = '#22c55e';
        ctx.lineWidth = 1.5;
        ctx.fillRect(hurt.x, hurt.y, hurt.width, hurt.height);
        ctx.strokeRect(hurt.x, hurt.y, hurt.width, hurt.height);

        const hit = engine.getActiveHitbox(f);
        if (hit) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 2;
          ctx.fillRect(hit.x, hit.y, hit.width, hit.height);
          ctx.strokeRect(hit.x, hit.y, hit.width, hit.height);
        }

        const moveInfo = f.currentMove
          ? `${f.currentMove.name} (${f.stateFrame}/${
              f.currentMove.startup + f.currentMove.active + f.currentMove.recovery
            })`
          : f.state;
        const advText =
          f.frameAdvantage !== 0
            ? ` | Adv ${f.frameAdvantage > 0 ? '+' : ''}${f.frameAdvantage}f`
            : '';

        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(f.x - 94, C.GROUND_Y + 26, 188, 22);
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${moveInfo}${advText}`, f.x, C.GROUND_Y + 41);
      }

      for (const p of engine.projectiles) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.3)';
        ctx.strokeStyle = '#ef4444';
        ctx.strokeRect(p.x - p.width / 2, p.y - p.height / 2, p.width, p.height);
      }
    }

    // =========================================================
    // 4. HUD ARCADE VECTORIEL BISEAUTE
    // =========================================================
    _drawHUD(ctx, W, H, engine) {
      const barWidth = 365;
      const barHeight = 24;
      const topY = 22;
      const centerX = W / 2;

      // Timer central style arcade
      const seconds = Math.ceil(engine.roundTimerFrames / C.FPS);
      ctx.save();
      ctx.fillStyle = '#160e2a';
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(centerX - 34, topY - 6, 68, 44, 10);
      ctx.fill();
      ctx.stroke();

      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 4;
      const secStr = String(seconds).padStart(2, '0');
      ctx.strokeText(secStr, centerX, topY + 25);
      ctx.fillStyle = seconds <= 15 ? '#fb7185' : '#ffffff';
      ctx.fillText(secStr, centerX, topY + 25);
      ctx.restore();

      this._drawHealthBar(ctx, centerX - 44 - barWidth, topY, barWidth, barHeight, engine.p1, true);
      this._drawHealthBar(ctx, centerX + 44, topY, barWidth, barHeight, engine.p2, false);

      this._drawSuperBar(ctx, 28, H - 30, 260, 14, engine.p1, true, engine.frame);
      this._drawSuperBar(ctx, W - 28 - 260, H - 30, 260, 14, engine.p2, false, engine.frame);

      if (engine.p1.comboCount >= 2) {
        this._drawCombo(ctx, 102, 134, engine.p1.comboCount, engine.p1.color);
      }
      if (engine.p2.comboCount >= 2) {
        this._drawCombo(ctx, W - 102, 134, engine.p2.comboCount, engine.p2.color);
      }
    }

    _drawSlantedBar(ctx, x, y, w, h, skew) {
      ctx.beginPath();
      ctx.moveTo(x + skew, y);
      ctx.lineTo(x + w + skew, y);
      ctx.lineTo(x + w - skew, y + h);
      ctx.lineTo(x - skew, y + h);
      ctx.closePath();
    }

    _drawHealthBar(ctx, x, y, w, h, f, rightAligned) {
      const skew = rightAligned ? -8 : 8;
      const maxHp = f.maxHealth || C.MAX_HEALTH;
      const dmgRatio = Math.max(0, f.displayHealth / maxHp);
      const hpRatio = Math.max(0, f.health / maxHp);

      ctx.save();
      this._drawSlantedBar(ctx, x, y, w, h, skew);
      ctx.fillStyle = '#120b24';
      ctx.fill();
      ctx.clip();

      // Degats rouges retardes
      ctx.fillStyle = '#ef4444';
      if (rightAligned) {
        ctx.fillRect(x - 12 + (w + 24) * (1 - dmgRatio), y, (w + 24) * dmgRatio, h);
      } else {
        ctx.fillRect(x - 12, y, (w + 24) * dmgRatio, h);
      }

      // Vie actuelle + reflet cel-shaded en haut
      ctx.fillStyle = hpRatio < 0.25 ? '#f59e0b' : f.color;
      if (rightAligned) {
        ctx.fillRect(x - 12 + (w + 24) * (1 - hpRatio), y, (w + 24) * hpRatio, h);
      } else {
        ctx.fillRect(x - 12, y, (w + 24) * hpRatio, h);
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fillRect(x - 12, y, w + 24, h * 0.35);
      ctx.restore();

      // Contour epais
      this._drawSlantedBar(ctx, x, y, w, h, skew);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Nom & Points de round
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = rightAligned ? 'left' : 'right';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.5;
      ctx.strokeText(f.name, rightAligned ? x : x + w, y + h + 18);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(f.name, rightAligned ? x : x + w, y + h + 18);

      for (let i = 0; i < C.ROUNDS_TO_WIN; i++) {
        const px = rightAligned ? x + w - 12 - i * 20 : x + 12 + i * 20;
        const py = y + h + 14;
        ctx.beginPath();
        ctx.arc(px, py, 7, 0, Math.PI * 2);
        ctx.fillStyle = i < f.roundsWon ? '#facc15' : '#1e1635';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    _drawSuperBar(ctx, x, y, w, h, f, leftToRight, frame) {
      const ratio = f.meter / C.MAX_METER;
      const ready = f.meter >= C.MAX_METER;

      ctx.fillStyle = '#120b24';
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5);
      ctx.fill();

      ctx.fillStyle = ready ? (frame % 14 < 7 ? '#fde047' : f.color) : f.color;
      ctx.beginPath();
      if (leftToRight) {
        ctx.roundRect(x, y, Math.max(0, w * ratio), h, 5);
      } else {
        ctx.roundRect(x + w * (1 - ratio), y, Math.max(0, w * ratio), h, 5);
      }
      ctx.fill();

      ctx.strokeStyle = ready ? '#fde047' : '#fbcfe8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 5);
      ctx.stroke();

      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = leftToRight ? 'left' : 'right';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      const label = ready ? '★ SUPER PRÊT [Molette / F]' : `SUPER ${Math.floor(f.meter)}%`;
      ctx.strokeText(label, leftToRight ? x : x + w, y - 6);
      ctx.fillStyle = ready ? '#fde047' : '#e2e8f0';
      ctx.fillText(label, leftToRight ? x : x + w, y - 6);
    }

    _drawCombo(ctx, x, y, count, color) {
      ctx.save();
      ctx.font = 'italic bold 32px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 6;
      ctx.strokeText(`${count} HITS!`, x, y);
      ctx.fillStyle = color;
      ctx.fillText(`${count} HITS!`, x, y);
      ctx.restore();
    }

    _drawPhaseBanner(ctx, W, H, engine, paused) {
      let title = '';
      let sub = '';

      if (paused) {
        title = 'PAUSE';
        sub = 'Appuie sur P ou Échap pour reprendre';
      } else if (engine.phase === PHASE.INTRO) {
        title = engine.phaseFrame < 55 ? `ROUND ${engine.roundNumber}` : 'FIGHT!';
      } else if (engine.phase === PHASE.KO) {
        title = engine.endReason || 'K.O.!';
      } else if (engine.phase === PHASE.ROUND_END) {
        title =
          engine.roundWinnerId === 'draw'
            ? 'DOUBLE K.O.!'
            : `${engine.roundWinnerId === 'p1' ? engine.p1.name : engine.p2.name} GAGNE LE ROUND !`;
      } else if (engine.phase === PHASE.MATCH_END) {
        title = `${engine.winnerId === 'p1' ? engine.p1.name : engine.p2.name} REMPORTE LE MATCH !`;
        sub = 'Appuie sur R pour rejouer';
      }

      if (!title) return;

      ctx.save();
      ctx.fillStyle = 'rgba(18, 10, 36, 0.72)';
      ctx.fillRect(0, H / 2 - 54, W, sub ? 114 : 88);
      ctx.strokeStyle = '#f472b6';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, H / 2 - 54);
      ctx.lineTo(W, H / 2 - 54);
      ctx.moveTo(0, H / 2 - 54 + (sub ? 114 : 88));
      ctx.lineTo(W, H / 2 - 54 + (sub ? 114 : 88));
      ctx.stroke();

      ctx.font = 'italic bold 40px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 7;
      ctx.strokeText(title, W / 2, H / 2 + 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(title, W / 2, H / 2 + 4);

      if (sub) {
        ctx.font = 'bold 16px sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(sub, W / 2, H / 2 + 38);
        ctx.fillStyle = '#fbcfe8';
        ctx.fillText(sub, W / 2, H / 2 + 38);
      }
      ctx.restore();
    }
  }

  root.SF = root.SF || {};
  root.SF.Renderer = { FightRenderer };
})(window);
