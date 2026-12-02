(function (root) {
  'use strict';

  const C = root.SF.CONSTANTS;
  const { STATE } = C;

  class FightRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.showDebug = false;
      this.stageId = 'sonya_concert';
      this._has3DFighter = true;
      this._sonyaInMatch = true;
      this._charlotteInMatch = false;
      this._yuInMatch = false;
      this._aarenInMatch = false;
      this._lastVrmComposited = false;
      this._pendingLighting = null;
      this._appliedLightingStage = null;

      // Gestionnaire VFX 2D, Squash & Stretch, Hitstop Jitter & After-images
      const VFX2D = root.SF.VFX2D;
      this.vfx = new VFX2D.VFX2DManager();

      // Camera dynamique facon Smash Bros (pan + zoom fluide)
      this.camX = C.STAGE_WIDTH / 2;
      this.camY = 300;
      this.camZoom = 1.0;

      // Chargement paresseux des decors (WebP + repli JPG) & spritesheet 2D (chargee uniquement si 3D indisponible)
      this._stageImages = Object.create(null);
      this._sonyaSheetLoaded = false;
      const self = this;
      this.assets = {
        stageBg: null,
        stageBgs: this._stageImages,
        getStageImage: (id) => self.getStageImage(id),
        sonyaSheet: null,
        yuSheet: null,
        sonya: this._loadImage('assets/sprites/sonya_idle.webp', 'assets/sprites/sonya_idle.png'),
        charlotte: this._loadImage('assets/sprites/charlotte_idle.webp', 'assets/sprites/charlotte_idle.png'),
        aaren: this._loadImage('assets/sprites/aaren_idle.webp', 'assets/sprites/aaren_idle.png'),
        ryu: this._loadImage('assets/sprites/ryu_idle.webp', 'assets/sprites/ryu_idle.png'),
      };

      this.setStage(this.stageId);
    }

    get fighterFx() {
      return this.vfx.fighterFx;
    }

    get particles() {
      return this.vfx.particles;
    }

    get bursts() {
      return this.vfx.bursts;
    }

    get floatingTexts() {
      return this.vfx.floatingTexts;
    }

    _loadImage(src, fallbackSrc = null) {
      const img = new Image();
      img.ready = false;
      img.decoding = 'async';
      img.onload = () => {
        img.ready = true;
      };
      if (fallbackSrc) {
        img.onerror = () => {
          img.onerror = null;
          img.src = fallbackSrc;
        };
      }
      img.src = src;
      return img;
    }

    getStageImage(stageId) {
      const id = stageId || 'sonya_concert';
      if (this._stageImages[id]) return this._stageImages[id];
      const meta = this._resolveStageMeta(id);
      const primary = (meta && meta.bgSrc) || 'assets/stage_bg.webp';
      const fallback = (meta && meta.bgFallbackSrc) || 'assets/stage_bg.jpg';
      const img = this._loadImage(primary, fallback);
      this._stageImages[id] = img;
      if (id === 'sonya_concert' || !this.assets.stageBg) {
        this.assets.stageBg = img;
      }
      return img;
    }

    _ensureSonyaSheet() {
      if (this._sonyaSheetLoaded) return this.assets.sonyaSheet;
      this._sonyaSheetLoaded = true;
      this.assets.sonyaSheet = this._loadImage('assets/sprites/sonya_sheet.png');
      return this.assets.sonyaSheet;
    }

    _ensureYuSheet() {
      if (this._yuSheetLoaded) return this.assets.yuSheet;
      this._yuSheetLoaded = true;
      this.assets.yuSheet = this._loadImage('assets/sprites/yu_sheet.png');
      return this.assets.yuSheet;
    }

    _resolveStageMeta(stageId) {
      if (root.SF && root.SF.STAGE_MAP && root.SF.STAGE_MAP[stageId]) {
        return root.SF.STAGE_MAP[stageId];
      }
      if (root.SF && Array.isArray(root.SF.STAGES)) {
        return root.SF.STAGES.find((s) => s.id === stageId) || null;
      }
      return null;
    }

    setStage(stageId) {
      this.stageId = stageId || 'sonya_concert';
      const stage = this._resolveStageMeta(this.stageId);
      const lighting = stage && stage.lighting3d ? stage.lighting3d : null;
      this._pendingLighting = lighting;
      this._appliedLightingStage = null;
      this.getStageImage(this.stageId);
      this._syncStageLighting3D();
    }

    _syncStageLighting3D() {
      if (this._appliedLightingStage === this.stageId) return;
      const vrmStage = root.SF && root.SF.vrmStage;
      if (!vrmStage || typeof vrmStage.setStageLighting !== 'function') return;

      let lighting = this._pendingLighting;
      if (!lighting) {
        const stage = this._resolveStageMeta(this.stageId);
        lighting = stage && stage.lighting3d ? stage.lighting3d : null;
      }
      if (lighting) {
        vrmStage.setStageLighting(lighting);
      }
      this._appliedLightingStage = this.stageId;
    }

    _has3DFXFor(vrmStage, charId) {
      if (!vrmStage) return false;
      if (typeof vrmStage.has3DFXFor === 'function') {
        return Boolean(vrmStage.has3DFXFor(charId));
      }
      if (charId === 'charlotte') return Boolean(vrmStage.charlotteFxReady);
      if (charId === 'yu') return Boolean(vrmStage.yuFxReady);
      if (charId === 'aaren') return Boolean(vrmStage.aarenFxReady);
      if (charId === 'sonya') {
        return Boolean(
          vrmStage.sonyaFxReady !== undefined ? vrmStage.sonyaFxReady : vrmStage.fxReady
        );
      }
      return Boolean(vrmStage.fxReady);
    }

    ingestEvents(events) {
      if (!events) return;
      const vrmStage = root.SF && root.SF.vrmStage;
      const sonya3D = this._sonyaInMatch && this._has3DFXFor(vrmStage, 'sonya');
      const charlotte3D = this._charlotteInMatch && this._has3DFXFor(vrmStage, 'charlotte');
      const yu3D = this._yuInMatch && this._has3DFXFor(vrmStage, 'yu');
      const aaren3D = this._aarenInMatch && this._has3DFXFor(vrmStage, 'aaren');
      const use3DFX = Boolean(
        vrmStage && vrmStage.ready && this._has3DFighter && (sonya3D || charlotte3D || yu3D || aaren3D)
      );
      if (use3DFX) {
        vrmStage.ingestEvents(events, C);
      }
      this.vfx.ingestEvents(events, use3DFX && this._lastVrmComposited);
    }

    _updateCamera(engine, W, H) {
      const p1 = engine.p1;
      const p2 = engine.p2;

      let minX = Math.min(p1.x, p2.x);
      let maxX = Math.max(p1.x, p2.x);

      // Garder Charlotte (danse de buff en retrait) visible dans le cadre quand Charles est actif !
      const duelMid = (minX + maxX) * 0.5;
      for (const f of [p1, p2]) {
        if (f.charId === 'charlotte' && (f.doubleTimer || 0) > 0 && typeof f.doubleX === 'number') {
          const clampedAnchor = Math.max(duelMid - 420, Math.min(duelMid + 420, f.doubleX));
          if (clampedAnchor < minX) minX = clampedAnchor;
          if (clampedAnchor > maxX) maxX = clampedAnchor;
        }
      }

      const distX = maxX - minX;
      const distY = Math.abs(p1.y - p2.y);

      // Plus les joueurs sont proches, plus on zoome (1.35x) ; plus ils s'eloignent, plus on dezoome (0.64x)
      const neededW = distX + 380;
      const neededH = distY + 340;
      const zoomX = W / neededW;
      const zoomY = H / neededH;
      const targetZoom = Math.max(0.64, Math.min(1.35, Math.min(zoomX, zoomY)));

      const midX = (minX + maxX) * 0.5;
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
      this.camZoom += (targetZoom - this.camZoom) * 0.1;
    }

    _drawStageFallback(ctx, W, H, frame) {
      const worldX = C.WORLD_LEFT - 120;
      const worldW = C.WORLD_RIGHT - C.WORLD_LEFT + 240;
      const worldTop = -260;
      const worldBot = C.GROUND_Y + 260;
      const worldH = worldBot - worldTop;

      const bgImg = this.assets && this.assets.stageBg;
      if (bgImg && bgImg.ready) {
        const bgDrawH = (C.GROUND_Y - worldTop) / 0.85;
        ctx.drawImage(bgImg, worldX, worldTop, worldW, bgDrawH);
        ctx.fillStyle = '#090616';
        ctx.fillRect(worldX, worldTop + bgDrawH - 2, worldW, 300);
      } else {
        const sky = ctx.createLinearGradient(0, worldTop, 0, C.GROUND_Y);
        sky.addColorStop(0, '#120a24');
        sky.addColorStop(0.6, '#251344');
        sky.addColorStop(1, '#4a1d5a');
        ctx.fillStyle = sky;
        ctx.fillRect(worldX, worldTop, worldW, worldH);

        const floorGrad = ctx.createLinearGradient(0, C.GROUND_Y, 0, worldBot);
        floorGrad.addColorStop(0, '#23163d');
        floorGrad.addColorStop(1, '#0b0718');
        ctx.fillStyle = floorGrad;
        ctx.fillRect(worldX, C.GROUND_Y, worldW, worldBot - C.GROUND_Y);

        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(worldX, C.GROUND_Y);
        ctx.lineTo(worldX + worldW, C.GROUND_Y);
        ctx.stroke();
      }

      // Lignes neon sur les bords jouables + faisceaux discrets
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

      const sweep = Math.sin(frame * 0.02) * 180;
      ctx.fillStyle = 'rgba(244, 114, 182, 0.08)';
      ctx.beginPath();
      ctx.moveTo(164, worldTop);
      ctx.lineTo(196, worldTop);
      ctx.lineTo(415 + sweep, C.GROUND_Y + 20);
      ctx.lineTo(225 + sweep, C.GROUND_Y + 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawStage(ctx, W, H, frame) {
      if (root.SF && typeof root.SF.drawStage === 'function') {
        root.SF.drawStage(ctx, this.stageId, W, H, frame, this.assets);
      } else {
        this._drawStageFallback(ctx, W, H, frame);
      }
    }

    render(engine, paused, extra = {}) {
      const ctx = this.ctx;
      const W = C.STAGE_WIDTH;
      const H = C.STAGE_HEIGHT;
      const Fighters2D = root.SF.Fighters2D;
      const HUD = root.SF.HUD;
      const vrmStage = root.SF && root.SF.vrmStage;

      this._sonyaInMatch = engine.p1.charId === 'sonya' || engine.p2.charId === 'sonya';
      this._charlotteInMatch = engine.p1.charId === 'charlotte' || engine.p2.charId === 'charlotte';
      this._yuInMatch = engine.p1.charId === 'yu' || engine.p2.charId === 'yu';
      this._aarenInMatch = engine.p1.charId === 'aaren' || engine.p2.charId === 'aaren';
      this._has3DFighter = this._sonyaInMatch || this._charlotteInMatch || this._yuInMatch || this._aarenInMatch;
      this._syncStageLighting3D();

      const sonyaFxReady = this._has3DFXFor(vrmStage, 'sonya');
      this.vfx.syncSimulationFx(
        engine,
        Boolean(sonyaFxReady && this._lastVrmComposited),
        Fighters2D.selectSonyaFrame
      );
      this._updateCamera(engine, W, H);

      ctx.save();

      let shakeX = 0;
      let shakeY = 0;
      if (engine.shakeFrames > 0) {
        shakeX = (Math.random() - 0.5) * engine.shakeIntensity * 2;
        shakeY = (Math.random() - 0.5) * engine.shakeIntensity * 2;
      }

      const camState = {
        camX: this.camX,
        camY: this.camY,
        camZoom: this.camZoom,
        shakeX,
        shakeY,
      };

      // 1. Decor elargi (espace monde) delegue a SF.drawStage
      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);
      this._drawStage(ctx, W, H, engine.frame);
      ctx.restore();

      // 2. Fond sombre & lignes de vitesse du Super Flash en ESPACE ECRAN
      if (engine.superFlashFrames > 0) {
        HUD.drawSuperFlashBackdrop(ctx, W, H, engine, camState);
      }

      // 3a. Rendu VRM 3D (si pret) + Ombres au sol + Combattants 2D
      const vrmRendered =
        vrmStage && vrmStage.ready
          ? vrmStage.renderFrame(
              engine,
              paused,
              camState,
              this.vfx.fighterFx,
              (f, eng) => this.vfx.getHitstopJitterX(f, eng),
              C
            )
          : { p1: false, p2: false };

      const p1Hidden = Boolean(
        (engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(engine.p1)) ||
          engine.p1.state === STATE.SWALLOWED
      );
      const p2Hidden = Boolean(
        (engine.isFighterInPinkCloud && engine.isFighterInPinkCloud(engine.p2)) ||
          engine.p2.state === STATE.SWALLOWED
      );
      const vrmComposited = Boolean(
        (vrmRendered.p1 || vrmRendered.p2) && vrmStage && vrmStage.domElement
      );
      this._lastVrmComposited = vrmComposited;

      const sonyaFx3D = Boolean(vrmComposited && sonyaFxReady);
      const charlotteFx3D = Boolean(vrmComposited && this._has3DFXFor(vrmStage, 'charlotte'));
      const yuFx3D = Boolean(vrmComposited && this._has3DFXFor(vrmStage, 'yu'));
      const aarenFx3D = Boolean(vrmComposited && this._has3DFXFor(vrmStage, 'aaren'));

      // Un combattant est "couvert" par la 3D quand son acteur VRM + ses FX 3D sont prets :
      // dans ce cas, aucun dessin 2D (sprite/cartoon/arme) n'est superpose par-dessus.
      const isCovered3D = (charId) => {
        if (!vrmComposited) return false;
        if (charId === 'charlotte') return charlotteFx3D;
        if (charId === 'yu') return yuFx3D;
        if (charId === 'aaren') return aarenFx3D;
        return sonyaFx3D;
      };

      const p1Covered3D = isCovered3D(engine.p1.charId);
      const p2Covered3D = isCovered3D(engine.p2.charId);

      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);

      if (!p1Hidden) {
        Fighters2D.drawShadow(ctx, engine.p1);
        if (engine.p1.charId === 'charlotte' && (engine.p1.doubleTimer || 0) > 0) {
          this._drawDoubleShadow(ctx, engine.p1);
        }
      }
      if (!p2Hidden) {
        Fighters2D.drawShadow(ctx, engine.p2);
        if (engine.p2.charId === 'charlotte' && (engine.p2.doubleTimer || 0) > 0) {
          this._drawDoubleShadow(ctx, engine.p2);
        }
      }

      if (!vrmRendered.p1 && !p1Hidden) {
        if (engine.p1.charId === 'sonya') this._ensureSonyaSheet();
        if (engine.p1.charId === 'yu') this._ensureYuSheet();
        Fighters2D.drawFighter(ctx, engine.p1, engine, this.assets, this.vfx, p1Covered3D);
      }
      if (!vrmRendered.p2 && !p2Hidden) {
        if (engine.p2.charId === 'sonya') this._ensureSonyaSheet();
        if (engine.p2.charId === 'yu') this._ensureYuSheet();
        Fighters2D.drawFighter(ctx, engine.p2, engine, this.assets, this.vfx, p2Covered3D);
      }
      ctx.restore();

      // 3b. Composite 3D temps reel Three.js + @pixiv/three-vrm (Hit flash & invuln geres par acteur en 3D — zero ctx.filter/shadowBlur !)
      if (vrmComposited) {
        this.vfx.updateAndDrawVRMAfterImages(
          ctx,
          vrmStage.domElement,
          engine,
          vrmRendered,
          W,
          H,
          paused
        );

        ctx.drawImage(vrmStage.domElement, 0, 0, W, H);
      }

      // 3c. Overlays 2D (fallback si FX 3D pas prets) + statuts texte + projectiles + VFX + Debug
      ctx.save();
      ctx.translate(W / 2 + shakeX, H / 2 + shakeY);
      ctx.scale(this.camZoom, this.camZoom);
      ctx.translate(-this.camX, -this.camY);

      if (!sonyaFx3D) {
        if (vrmRendered.p1 && engine.p1.charId === 'sonya' && (!p1Hidden || engine.p1.spotlightAnchor)) {
          Fighters2D.drawSonyaWhipAndGuardOverlay(ctx, engine.p1, engine);
        }
        if (vrmRendered.p2 && engine.p2.charId === 'sonya' && (!p2Hidden || engine.p2.spotlightAnchor)) {
          Fighters2D.drawSonyaWhipAndGuardOverlay(ctx, engine.p2, engine);
        }
        this.vfx.drawWhipRibbons(ctx);
        this.vfx.drawPinkClouds(ctx, engine);
      }

      if (vrmRendered.p1 && !p1Hidden) {
        Fighters2D.drawFighterStatuses(ctx, engine.p1, engine.frame, p1Covered3D);
      }
      if (vrmRendered.p2 && !p2Hidden) {
        Fighters2D.drawFighterStatuses(ctx, engine.p2, engine.frame, p2Covered3D);
      }

      // Entités de Yu (clone de feinte, clone leurre, double fantomatique) : REPLI 2D
      // uniquement. Des que le moteur FX 3D de Yu est composite, les clones Renard sont
      // de vrais modèles VRM orange dans vrm_stage.mjs : ne JAMAIS dessiner les illusions
      // 2D par-dessus la scene 3D (cause des 2 clones superposes sur Renard Haut).
      if (!yuFx3D && typeof Fighters2D.drawYuEntities === 'function') {
        Fighters2D.drawYuEntities(ctx, engine);
      }

      for (const proj of engine.projectiles) {
        if (
          charlotteFx3D &&
          (proj.kind === 'blade_boomerang' || proj.kind === 'blade_homing')
        ) {
          continue;
        }
        // Yu : les fleches sont des meshes 3D des que le moteur FX 3D est composite
        // (evite tout doublon fleche 2D + fleche 3D, meme pendant le chargement du VRM).
        if (yuFx3D && typeof proj.kind === 'string' && proj.kind.startsWith('arrow')) {
          continue;
        }
        if (aarenFx3D && proj.kind === 'aaren_spit') {
          continue;
        }
        Fighters2D.drawProjectile(ctx, proj, engine.frame);
      }

      this.vfx.updateAndDrawVFX(ctx, paused);

      // Roue radiale 2D des masques de Yu (espace monde, centrée sur son buste) :
      // uniquement quand un combattant yu est en état MASK_WHEEL
      if (engine.p1.charId === 'yu' || engine.p2.charId === 'yu') {
        HUD.drawYuMaskWheel(ctx, engine);
      }

      if (this.showDebug) {
        HUD.drawDebugOverlay(ctx, engine);
      }
      ctx.restore();

      // --- ESPACE ECRAN (HUD, Overlays Training/Reseau, Banniere Super & Bannieres de phase) ---
      HUD.drawHUD(ctx, W, H, engine);

      if (extra && extra.netStats) {
        HUD.drawNetStatsOverlay(ctx, W, H, extra.netStats);
      }
      if (extra && extra.trainingState) {
        HUD.drawTrainingOverlay(ctx, W, H, extra.trainingState);
      }
      if (engine.superFlashFrames > 0) {
        HUD.drawSuperFlashBanner(ctx, W, H, engine);
      }
      HUD.drawPhaseBanner(ctx, W, H, engine, paused);

      ctx.restore();
    }

    _drawDoubleShadow(ctx, f) {
      const dx = typeof f.doubleX === 'number' ? f.doubleX : f.x;
      const dy = typeof f.doubleY === 'number' ? f.doubleY : C.GROUND_Y;
      const heightAbove = Math.max(0, C.GROUND_Y - dy);
      const scale = Math.max(0.45, 1 - heightAbove / 280);
      ctx.save();
      ctx.fillStyle = 'rgba(10, 18, 38, 0.48)';
      ctx.beginPath();
      ctx.ellipse(dx, C.GROUND_Y + 4, 34 * scale, 8 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  root.SF = root.SF || {};
  root.SF.Renderer = { FightRenderer };
})(window);
