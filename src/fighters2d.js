(function (root) {
  'use strict';

  const C = root.SF.CONSTANTS;
  const { STATE } = C;

  const INK = (root.SF && root.SF.VFX2D && root.SF.VFX2D.INK) || '#161026';

  function drawFourPointStar(ctx, x, y, r, color) {
    if (root.SF && root.SF.VFX2D && root.SF.VFX2D.drawFourPointStar) {
      root.SF.VFX2D.drawFourPointStar(ctx, x, y, r, color);
      return;
    }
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

  function _getFx(vfx, fighterId) {
    if (vfx && vfx.fighterFx && vfx.fighterFx[fighterId]) {
      return vfx.fighterFx[fighterId];
    }
    return { scaleX: 1, scaleY: 1, afterImages: [] };
  }

  function _getJitter(vfx, f, engine) {
    if (vfx && typeof vfx.getHitstopJitterX === 'function') {
      return vfx.getHitstopJitterX(f, engine);
    }
    return 0;
  }

  function drawShadow(ctx, f) {
    const heightAbove = Math.max(0, C.GROUND_Y - f.y);
    const scale = Math.max(0.42, 1 - heightAbove / 280);
    ctx.fillStyle = 'rgba(10, 5, 22, 0.55)';
    ctx.beginPath();
    ctx.ellipse(f.x, C.GROUND_Y + 4, 38 * scale, 9 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGuardShield(ctx, x, y, color) {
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

  function drawFlareLeg(ctx, hipX, hipY, footX, footY, jeansColor, bootColor, withStars) {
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
      drawFourPointStar(ctx, (hipX + footX) * 0.5 + 3, (hipY + footY) * 0.5 + 4, 6.5, '#f472b6');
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

  function drawMicHandle(ctx, handX, handY) {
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

  function drawSpikedHeart(ctx, x, y, size) {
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

  function resolveMoveSpriteIndex(move, stateFrame, animations) {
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

  function selectSonyaFrame(f, engine, sheetMeta, animFrame = 0) {
    const a = sheetMeta.animations;
    const animTick = animFrame;

    if (f.state === STATE.KNOCKDOWN || f.state === STATE.KO) {
      const slot = f.stateFrame < 3 ? 0 : f.stateFrame < 8 ? 1 : f.stateFrame < 14 ? 2 : 3;
      return a.ko[Math.min(slot, a.ko.length - 1)];
    }
    if (f.state === STATE.HITSTUN) {
      // Claque d'impact immediate tenue pendant tout le hitstop puis recul
      const slot = f.stateFrame < 4 ? 0 : f.stateFrame < 9 ? 1 : f.stateFrame < 14 ? 2 : 3;
      return a.hit[Math.min(slot, a.hit.length - 1)];
    }
    if (f.state === STATE.BLOCKSTUN) {
      return a.guard[Math.floor(animTick / 7) % a.guard.length];
    }
    if (f.state === STATE.ROLL && a.roll) {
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
      return resolveMoveSpriteIndex(f.currentMove, f.stateFrame, a);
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

  function drawSonyaWhipAndGuardOverlay(ctx, f, engine) {
    const isCrouching =
      f.state === STATE.CROUCH ||
      (f.state === STATE.ATTACK &&
        f.currentMove &&
        (f.currentMove.id.includes('crouch_') || f.currentMove.normalDir === 'down'));

    // 1. Spotlight Grapple (projecteur neon au-dessus + faisceau + cable fouet tendu)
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
      drawFourPointStar(ctx, anc.x, anc.y + 6, 11, '#ffffff');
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
          : Math.max(0.25, 1 - (relFrame - m.active + 1) * 0.22);
        const handX = 34;
        const handY = isCrouching ? -44 : -106;

        if (wv.arc === 'semicircle') {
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
          drawSpikedHeart(ctx, tipX, tipY, 12);
          ctx.restore();
        } else {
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
            ctx.save();
            ctx.translate(tipX, tipY);
            ctx.rotate(1.1 + progress * 1.4);
            drawMicHandle(ctx, 0, 0);
            ctx.restore();
            drawFourPointStar(ctx, tipX + 8, tipY - 6, 8, '#fde047');
          } else {
            drawSpikedHeart(ctx, tipX, tipY, m.category === 'special' ? 14 : 11);
          }
          ctx.restore();
        }
      }

      // 3. Special Cote : Vocal Wave (cone de vibrations 3 mini-hits devant elle)
      if (m.vocalWaveVisual && active) {
        const vw = m.vocalWaveVisual;
        const prog = Math.min(1, (f.stateFrame - m.startup + 1) / Math.max(1, m.active));
        ctx.save();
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

      // 5. Incantation 0.2s du Nuage Rose (Special Bas)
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
      drawGuardShield(ctx, 42, -94, '#f472b6');
    }
    ctx.restore();
  }

  function drawSonyaSpriteSheet(ctx, f, engine, sheetImg, sheetMeta, vfx) {
    const fx = _getFx(vfx, f.id);
    const animFrame = vfx && typeof vfx.getAnimFrame === 'function' ? vfx.getAnimFrame() : engine.frame;
    const frameIdx = selectSonyaFrame(f, engine, sheetMeta, animFrame);
    const col = frameIdx % sheetMeta.cols;
    const row = Math.floor(frameIdx / sheetMeta.cols);
    const sx = col * sheetMeta.frameWidth;
    const sy = row * sheetMeta.frameHeight;

    const drawSize = 250;
    const footOffset = 18;
    const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;
    const invulnGlow = f.invulnFrames > 0;
    const isMirrorP2 = f.id === 'p2' && engine.p1CharId === engine.p2CharId;
    const isCrouching =
      f.state === STATE.CROUCH ||
      (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.includes('crouch_'));

    // 1. After-images (teinte monochrome rose/violette)
    if (fx.afterImages && fx.afterImages.length > 0 && vfx && typeof vfx.drawTintedAfterImage === 'function') {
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
        vfx.drawTintedAfterImage(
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

    // 2. Micro-vibration +-3px sur X pendant le hitstop + Squash & Stretch
    const hitJitterX = _getJitter(vfx, f, engine);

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

    // 3. Cable Mic Whip + Coeur a pointes sur les frames actives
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

        drawSpikedHeart(ctx, tipX, tipY, m.id === 'sonya_super_black_mist' ? 17 : 12);
        ctx.restore();
      }
    }

    if (f.state === STATE.BLOCKSTUN) {
      drawGuardShield(ctx, 42, -94, '#f472b6');
    }

    ctx.restore();
  }

  function drawIllustratedFighter(ctx, f, engine, sprite, vfx) {
    const isCrouching =
      f.state === STATE.CROUCH ||
      (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.includes('crouch_')) ||
      (f.state === STATE.BLOCKSTUN && f.prevInput.down);
    const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
    const invulnGlow = f.invulnFrames > 0;
    const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;
    const isMirrorP2 = f.id === 'p2' && engine.p1CharId === engine.p2CharId;

    const baseHeight = f.charId === 'sonya' ? 196 : 194;
    const aspect = sprite.naturalWidth / sprite.naturalHeight;
    const drawW = baseHeight * aspect;
    const drawH = baseHeight;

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
        rotation = f.stateFrame < m.startup ? -0.08 : 0.04;
        offsetX = f.stateFrame < m.startup ? -8 : 6;
      }
    }

    const fx = _getFx(vfx, f.id);
    const hitJitterX = _getJitter(vfx, f, engine);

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

        drawSpikedHeart(ctx, tipX, tipY, m.id === 'sonya_super_black_mist' ? 17 : 12);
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
      drawGuardShield(ctx, 42, -92, f.charId === 'sonya' ? '#f472b6' : '#38bdf8');
    }

    ctx.restore();
  }

  function drawFighterStatuses(ctx, f, frame, skip3DCovered = false) {
    // Halo translucide d'esquive (Roll / Air Dodge) — aucun bouclier statique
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
   * Sonya ("Love Song") en dessin anime vectoriel cel-shaded (fallback 2D)
   */
  function drawSonyaCartoon(ctx, f, engine, vfx) {
    const fx = _getFx(vfx, f.id);
    const hitJitterX = _getJitter(vfx, f, engine);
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

    // 1. CHEVEUX ARRIERE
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

    ctx.fillStyle = hitFlash ? '#ffffff' : f.hairColor;
    ctx.beginPath();
    ctx.moveTo(-10, headY - 10);
    ctx.bezierCurveTo(-28, headY + 14, -30 + hairSway * 0.8, hipY - 10, -20 + hairSway * 0.8, hipY + 8);
    ctx.quadraticCurveTo(-6, shoulderY + 20, 4, headY - 4);
    ctx.closePath();
    ctx.fill();

    // 2. JAMBES — JEAN CARGO FLARE + BOTTES PLATEFORMES
    let frontFootX = 16 + walkPhase;
    let frontFootY = -6;
    let backFootX = -17 - walkPhase;
    let backFootY = -6;

    if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id === 'sonya_crouch_light') {
      const active =
        f.stateFrame >= f.currentMove.startup &&
        f.stateFrame < f.currentMove.startup + f.currentMove.active;
      if (active) {
        frontFootX = 64;
        frontFootY = -14;
      }
    }

    drawFlareLeg(ctx, -8, hipY, backFootX, backFootY, hitFlash ? '#ffffff' : '#1a273b', f.color, false);
    drawFlareLeg(ctx, 7, hipY, frontFootX, frontFootY, hitFlash ? '#ffffff' : '#263854', f.color, true);

    // 3. BUSTE
    ctx.save();
    ctx.translate(0, hipY);
    ctx.rotate(lean);
    ctx.translate(0, -hipY);

    ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-12, hipY - 18, 24, 20, 5);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-12, hipY - 5);
    ctx.quadraticCurveTo(0, hipY + 1, 12, hipY - 5);
    ctx.stroke();
    ctx.strokeStyle = INK;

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

    ctx.fillStyle = hitFlash ? '#ffffff' : '#fbcfe8';
    ctx.beginPath();
    ctx.ellipse(4, shoulderY + 11, 6, 4, -0.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = hitFlash ? '#ffffff' : '#fce7f3';
    ctx.lineWidth = 2.2;
    for (const [fxp, fyp, fr] of [
      [-14, shoulderY + 3, 8],
      [-5, shoulderY + 1, 7],
      [7, shoulderY + 1, 7],
      [15, shoulderY + 4, 8],
    ]) {
      ctx.beginPath();
      ctx.arc(fxp, fyp, fr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 4. TETE & VISAGE EXPRESSIF
    ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(2, headY, 15.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hitFlash ? '#ffffff' : f.hairColor;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, headY - 4, 16, Math.PI * 0.92, Math.PI * 2.08);
    ctx.quadraticCurveTo(8, headY - 8, 2, headY - 13);
    ctx.quadraticCurveTo(-8, headY - 6, -15, headY + 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-12, headY - 6);
    ctx.quadraticCurveTo(-18, headY + 12, -10, headY + 24);
    ctx.quadraticCurveTo(-5, headY + 12, -7, headY - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Lunettes teintees roses Y2K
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
      ctx.beginPath();
      ctx.arc(7, headY + 5, 4, 0.15, Math.PI * 0.78);
      ctx.stroke();
    }

    // 5. BRAS AVANT + MICRO + MIC WHIP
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

    ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(handX, handY, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    drawMicHandle(ctx, handX, handY);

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

        ctx.save();
        ctx.strokeStyle =
          m.id === 'sonya_super_black_mist'
            ? 'rgba(236, 72, 153, 0.55)'
            : 'rgba(244, 114, 182, 0.35)';
        ctx.lineWidth = m.id === 'sonya_super_black_mist' ? 22 : 12;
        ctx.beginPath();
        ctx.moveTo(handX, handY);
        ctx.quadraticCurveTo(ctrlX, ctrlY - 8, tipX, tipY);
        ctx.stroke();
        ctx.restore();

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

        drawSpikedHeart(ctx, tipX, tipY, m.id === 'sonya_super_black_mist' ? 16 : 11);
      }
    }

    ctx.restore(); // fin inclinaison buste

    if (f.state === STATE.BLOCKSTUN) {
      drawGuardShield(ctx, 32, shoulderY + 18, '#f472b6');
    }

    ctx.restore();
  }

  /**
   * Ryu-Proto en style dessin anime vectoriel cel-shaded
   */
  function drawRyuCartoon(ctx, f, engine, vfx) {
    const fx = _getFx(vfx, f.id);
    const hitJitterX = _getJitter(vfx, f, engine);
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

    for (const [hx, fxPos, fyPos, col] of [
      [-7, backFootX, backFootY, giShadow],
      [7, frontFootX, frontFootY, giColor],
    ]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(fxPos, fyPos);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = 11.5;
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(fxPos, fyPos);
      ctx.stroke();
    }

    // Torse kimono
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.6;
    ctx.fillStyle = giColor;
    ctx.beginPath();
    ctx.roundRect(-18, shoulderY, 36, hipY - shoulderY + 8, 8);
    ctx.fill();
    ctx.stroke();

    // Ceinture noire
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(-18, hipY - 8, 36, 8);
    ctx.strokeRect(-18, hipY - 8, 36, 8);

    // Tete + cheveux + bandeau
    ctx.fillStyle = hitFlash ? '#ffffff' : '#f3d0b5';
    ctx.beginPath();
    ctx.arc(2, headY, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(0, headY - 5, 15, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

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
      drawGuardShield(ctx, 32, shoulderY + 18, '#38bdf8');
    }

    ctx.restore();
  }

  function drawFighter(ctx, f, engine, assets, vfx, use3DFX = false) {
    if (f.charId === 'sonya' && assets && assets.sonyaSheet && assets.sonyaSheet.ready && root.SF.SONYA_SHEET) {
      drawSonyaSpriteSheet(ctx, f, engine, assets.sonyaSheet, root.SF.SONYA_SHEET, vfx);
    } else {
      const sprite = assets ? (f.charId === 'sonya' ? assets.sonya : assets.ryu) : null;
      if (sprite && sprite.ready) {
        drawIllustratedFighter(ctx, f, engine, sprite, vfx);
      } else if (f.charId === 'sonya') {
        drawSonyaCartoon(ctx, f, engine, vfx);
      } else {
        drawRyuCartoon(ctx, f, engine, vfx);
      }
    }
    drawFighterStatuses(ctx, f, engine.frame, use3DFX);
  }

  function drawProjectile(ctx, p, frame) {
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
      drawFourPointStar(ctx, 2, -16, 6, '#fde047');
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

  root.SF = root.SF || {};
  root.SF.Fighters2D = {
    drawShadow,
    drawFighter,
    resolveMoveSpriteIndex,
    selectSonyaFrame,
    drawSonyaSpriteSheet,
    drawIllustratedFighter,
    drawFighterStatuses,
    drawSonyaWhipAndGuardOverlay,
    drawSonyaCartoon,
    drawFlareLeg,
    drawMicHandle,
    drawSpikedHeart,
    drawRyuCartoon,
    drawGuardShield,
    drawProjectile,
  };
})(window);
