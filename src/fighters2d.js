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

    const baseHeight = f.charId === 'sonya' || f.charId === 'charlotte' ? 196 : 194;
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
      } else if (
        m.id === 'sonya_special_star_whip' ||
        m.id === 'special_uppercut' ||
        m.id.indexOf('charlotte_up_') === 0 ||
        m.id === 'charlotte_special_sky_blade'
      ) {
        rotation = -0.14;
        scaleY = 1.08;
        offsetX = 10;
        if (m.id.indexOf('charlotte_up_') === 0) offsetY = -8;
      } else if (m.id.indexOf('charlotte_down_') === 0) {
        scaleY = 0.78;
        scaleX = 1.12;
        rotation = 0.14;
        offsetX = 14;
      } else if (m.id === 'charlotte_special_counter') {
        rotation = -0.06;
        scaleX = 0.96;
        scaleY = 1.02;
      } else if (active) {
        rotation = 0.13;
        offsetX = m.category === 'super' || m.id === 'charlotte_special_pierce' ? 28 : 20;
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
        ctx.filter =
          f.charId === 'sonya'
            ? 'sepia(1) hue-rotate(285deg) saturate(4)'
            : f.charId === 'charlotte'
              ? 'sepia(1) hue-rotate(175deg) saturate(3.6) brightness(1.15)'
              : 'saturate(1.6)';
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
      ctx.shadowColor =
        f.charId === 'sonya' ? '#f472b6' : f.charId === 'charlotte' ? '#60a5fa' : '#facc15';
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
    } else if (f.state === STATE.ATTACK && f.currentMove && f.charId === 'charlotte' && !isDown) {
      const m = f.currentMove;
      const active = f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 3;
      if (m.id === 'charlotte_special_pierce' && f.stateFrame < m.startup) {
        // Eclat telegraphie Brise-Garde pendant le startup
        const p = f.stateFrame / Math.max(1, m.startup);
        drawFourPointStar(ctx, 26, -94, 12 + p * 12, '#fde047');
        drawFourPointStar(ctx, 26, -94, 6 + p * 6, '#ffffff');
      } else if (m.id === 'charlotte_special_pierce' && active) {
        // Lance d'estoc Brise-Garde bleu ciel + noyau blanc
        const hb = m.hitbox || { offsetX: 24, offsetY: -108, width: 144, height: 40 };
        ctx.save();
        const grad = ctx.createLinearGradient(hb.offsetX, -94, hb.offsetX + hb.width, -94);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.92)');
        grad.addColorStop(0.65, 'rgba(224, 242, 254, 0.96)');
        grad.addColorStop(1, '#fde047');
        ctx.fillStyle = grad;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(hb.offsetX, -108);
        ctx.lineTo(hb.offsetX + hb.width + 12, -92);
        ctx.lineTo(hb.offsetX, -76);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (active && m.hitbox) {
        const hb = m.hitbox;
        const cx = hb.offsetX + hb.width * 0.22;
        const cy = hb.offsetY + hb.height * 0.5;
        const rad = Math.max(24, hb.width * 0.38);
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 143, 177, 0.76)';
        ctx.lineWidth = m.damage >= 70 ? 8 : 5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(cx, cy, rad, -0.85, 0.78);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, -0.78, 0.72);
        ctx.stroke();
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
      drawGuardShield(
        ctx,
        42,
        -92,
        f.charId === 'sonya' ? '#f472b6' : f.charId === 'charlotte' ? '#60a5fa' : '#38bdf8'
      );
    }

    ctx.restore();
  }

  function _drawStatusPill(ctx, cx, cy, text, bg, border, textColor) {
    ctx.save();
    ctx.font = 'bold 10.5px sans-serif';
    const tw = ctx.measureText(text).width;
    const pw = Math.max(66, tw + 16);
    const ph = 18;
    ctx.fillStyle = bg;
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(cx - pw / 2, cy - ph / 2, pw, ph, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, cy + 3.5);
    ctx.restore();
  }

  function drawFighterStatuses(ctx, f, frame, skip3DCovered = false) {
    // Roue crantée des masques (Normal Bas de Yu) : rendue en 3D quand Yù est
    // couverte par son moteur FX, sinon en 2D (jamais les deux à la fois).
    if (f.charId === 'yu' && f.state === STATE.MASK_WHEEL && !skip3DCovered) {
      drawYuMaskWheel(ctx, f, frame);
    }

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

    // Statuts specifiques Charlotte : posture COUNTER & mode DUO actif
    if (f.charId === 'charlotte') {
      const cw =
        f.state === STATE.ATTACK && f.currentMove && f.currentMove.counterWindow
          ? f.currentMove.counterWindow
          : null;
      const inCounter = Boolean(cw && f.stateFrame >= cw.start && f.stateFrame < cw.end);
      const duoActive = (f.doubleTimer || 0) > 0;

      if (inCounter && !skip3DCovered) {
        // Micro-reflet discret sur les lames croisees en repli 2D (laisse la pose visible)
        const gx = f.x + f.facing * 26;
        const gy = f.y - 96;
        const pulse = 0.9 + Math.sin(frame * 0.4) * 0.12;
        drawFourPointStar(ctx, gx, gy, 9 * pulse, '#ffffff');
        drawFourPointStar(ctx, gx, gy, 5 * pulse, '#f9a8d4');
      }

      let pillY = f.y - 208;
      if (inCounter) {
        _drawStatusPill(
          ctx,
          f.x,
          pillY,
          '✦ COUNTER',
          'rgba(24, 24, 27, 0.84)',
          '#f9a8d4',
          '#fce7f3'
        );
      }
      // Pendant l'invocation de Charles : aucune pilule sur le visage de Charles,
      // uniquement un discret repere '✦ BUFF' bien au-dessus de Charlotte en retrait (cible vulnerable)
      if (duoActive && typeof f.doubleX === 'number') {
        _drawStatusPill(
          ctx,
          f.doubleX,
          C.GROUND_Y - 208,
          '✦ BUFF · CHARLOTTE',
          'rgba(12, 26, 48, 0.78)',
          '#38bdf8',
          '#bae6fd'
        );
      }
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

  /**
   * Dessin d'une demi-lame courbe en croissant (silver + arete bleu ciel + manche carbone)
   */
  function _drawCrescentBlade2D(ctx, scale = 1, combined = false) {
    ctx.save();
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const drawHalf = (flip) => {
      ctx.save();
      if (flip) ctx.scale(-1, -1);

      // Lame courbee en croissant (argent + bord energie bleu ciel)
      ctx.fillStyle = '#e2e8f0';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(4, -6);
      ctx.quadraticCurveTo(30, -28, 12, -52);
      ctx.quadraticCurveTo(18, -28, -2, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Arete lumineuse bleu ciel
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(7, -10);
      ctx.quadraticCurveTo(27, -28, 13, -49);
      ctx.stroke();
      ctx.restore();
    };

    drawHalf(false);
    if (combined) drawHalf(true);

    // Manche carbone noir + cristal bleu ciel central
    ctx.fillStyle = '#18181b';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-4, combined ? -14 : -10, 8, combined ? 28 : 22, 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4.5, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-4.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Charlotte ("Apollon · Twin-Blade Dancer") en dessin anime cel-shaded (fallback 2D)
   */
  function drawCharlotteCartoon(ctx, f, engine, vfx) {
    const fx = _getFx(vfx, f.id);
    const hitJitterX = _getJitter(vfx, f, engine);
    ctx.save();
    ctx.translate(f.x + hitJitterX, f.y);
    ctx.scale(f.facing * fx.scaleX, fx.scaleY);

    const isCrouching =
      f.state === STATE.CROUCH ||
      (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id.indexOf('charlotte_down_') === 0) ||
      (f.state === STATE.BLOCKSTUN && f.prevInput && f.prevInput.down);
    const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
    const invulnGlow = f.invulnFrames > 0;
    const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;

    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (isDown) {
      ctx.lineWidth = 2.6;
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.roundRect(-48, -24, 76, 20, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#60a5fa';
      ctx.beginPath();
      ctx.roundRect(-14, -24, 28, 19, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d6bfa9';
      ctx.beginPath();
      ctx.arc(-54, -15, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    const breath = f.state === STATE.IDLE ? Math.sin(engine.frame * 0.12) * 2.5 : 0;
    const stride =
      f.state === STATE.WALK_FWD || f.state === STATE.WALK_BACK
        ? Math.sin(engine.frame * 0.34) * 15
        : 0;
    const hipY = isCrouching ? -36 : -58 + breath;
    const shoulderY = isCrouching ? -72 : -104 + breath;
    const headY = shoulderY - 20;

    if (invulnGlow) {
      ctx.shadowColor = '#60a5fa';
      ctx.shadowBlur = 18;
    }

    // Jambes + bottines sombres Apollon
    for (const [hx, fxPos, col] of [
      [-7, -15 - stride, hitFlash ? '#ffffff' : '#18181b'],
      [7, 16 + stride, hitFlash ? '#ffffff' : '#27272a'],
    ]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(fxPos, -6);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(fxPos, -6);
      ctx.stroke();
    }

    // Jupe / manteau blanc & bleu ciel pastel
    ctx.fillStyle = hitFlash ? '#ffffff' : '#e0f2fe';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-14, hipY - 4);
    ctx.lineTo(14, hipY - 4);
    ctx.lineTo(22, hipY + 20);
    ctx.lineTo(-22, hipY + 20);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Buste veste bleu ciel #60a5fa
    ctx.fillStyle = hitFlash ? '#ffffff' : f.state === STATE.BLOCKSTUN ? '#93c5fd' : '#60a5fa';
    ctx.beginPath();
    ctx.roundRect(-15, shoulderY + 2, 30, hipY - shoulderY + 2, 7);
    ctx.fill();
    ctx.stroke();

    // Ruban blanc + cristal losange au col
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-5, shoulderY + 4, 10, 14);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, shoulderY + 11, 4, 0, Math.PI * 2);
    ctx.fill();

    // Tete + cheveux blond cendre #d6bfa9
    ctx.fillStyle = hitFlash ? '#ffffff' : '#d6bfa9';
    ctx.beginPath();
    ctx.moveTo(-14, headY - 8);
    ctx.quadraticCurveTo(-28, headY + 18, -16, hipY - 6);
    ctx.quadraticCurveTo(-4, hipY - 2, 4, headY + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hitFlash ? '#ffffff' : '#f5d5c6';
    ctx.beginPath();
    ctx.arc(2, headY, 14.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = hitFlash ? '#ffffff' : '#d6bfa9';
    ctx.beginPath();
    ctx.arc(0, headY - 4, 15.5, Math.PI * 0.9, Math.PI * 2.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Yeux bleu ciel
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(6, headY - 2, 4, 3);

    // Bras + double-lame courbe
    const attacking =
      f.state === STATE.ATTACK &&
      f.currentMove &&
      f.stateFrame >= f.currentMove.startup &&
      f.stateFrame < f.currentMove.startup + f.currentMove.active + 3;
    const handX = attacking ? 42 : 24;
    const handY = attacking ? shoulderY + 8 : shoulderY + 18;

    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(8, shoulderY + 10);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.strokeStyle = hitFlash ? '#ffffff' : '#e0f2fe';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(8, shoulderY + 10);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(attacking ? 1.15 : 0.35);
    _drawCrescentBlade2D(ctx, 1.0, !(f.doubleTimer > 0));
    ctx.restore();

    if (f.state === STATE.BLOCKSTUN) {
      drawGuardShield(ctx, 36, shoulderY + 16, '#60a5fa');
    }

    ctx.restore();
  }

  /**
   * Repli 2D de Charles (Double masculin de Charlotte pendant les 10s du Super Sync Duo)
   */
  function drawCharles2D(ctx, f, engine) {
    if (!f || f.charId !== 'charlotte' || !(f.doubleTimer > 0)) return;
    const dx = typeof f.doubleX === 'number' ? f.doubleX : f.x - f.facing * 44;
    const dy = typeof f.doubleY === 'number' ? f.doubleY : f.y;
    const dfacing = f.doubleFacing || f.facing || 1;
    const attacking = Boolean(f.doubleAttacking);
    const sway = Math.sin(engine.frame * 0.16) * 2.5;

    ctx.save();
    ctx.translate(dx, dy);

    // Anneau chorégraphique lumineux bleu ciel au sol
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.ellipse(0, 2, 34, 9, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.scale(dfacing, 1);
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = '#38bdf8';
    ctx.shadowBlur = attacking ? 16 : 9;

    const hipY = -60 + sway;
    const shoulderY = -108 + sway;
    const headY = shoulderY - 20;

    // Jambes sombres Apollon
    for (const [hx, fxPos] of [
      [-7, -14],
      [7, 15],
    ]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 15;
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(fxPos, -6);
      ctx.stroke();
      ctx.strokeStyle = '#18181b';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(hx, hipY);
      ctx.lineTo(fxPos, -6);
      ctx.stroke();
    }

    // Veste blanche / bleu ciel Apollon
    ctx.fillStyle = '#e0f2fe';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-16, shoulderY, 32, hipY - shoulderY + 10, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(-14, shoulderY + 4, 28, 12);

    // Tete + cheveux blonds courts
    ctx.fillStyle = '#f5d5c6';
    ctx.beginPath();
    ctx.arc(2, headY, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#d6bfa9';
    ctx.beginPath();
    ctx.arc(0, headY - 4, 15, Math.PI * 0.9, Math.PI * 2.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bras + demi-lame B
    const handX = attacking ? 42 : 24;
    const handY = attacking ? shoulderY + 10 : shoulderY + 18;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(8, shoulderY + 10);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    ctx.strokeStyle = '#60a5fa';
    ctx.lineWidth = 6.5;
    ctx.beginPath();
    ctx.moveTo(8, shoulderY + 10);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(attacking ? 1.25 : 0.35);
    _drawCrescentBlade2D(ctx, 0.95, false);
    ctx.restore();

    // Arc miroir lumineux quand Charles frappe en sandwich
    if (attacking) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(36, -86, 54, -0.95, 0.85);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(36, -86, 54, -0.85, 0.78);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  // ============================================================
  // YU (ARTÉMIS · THE HUNTRESS) — Rendu vectoriel chasseresse
  // Cheveux longs bruns, vêtements vert forêt, arc en main,
  // masque animal coloré sur le visage selon yuMask actuel.
  // ============================================================
  // YU (ARTEMIS . THE HUNTRESS) - Rendu vectoriel chasseresse
  // Arc anime avec corde qui se tend, poses de tir (aim/draw/release),
  // 4 masques qui changent la couleur/decoration de l'arc.

  // ============================================================
  // YU SPRITE SHEET (rendu Blender depuis VRM + arc 3D)
  // 43 frames, 10 animations definies dans YU_SHEET.animations
  // ============================================================
  function selectYuFrame(f, engine, meta, animFrame) {
    const anims = meta.animations || {};
    let name = 'idle';
    const st = f.state;
    const STATE = root.SF.CONSTANTS.STATE;

    if (st === STATE.ATTACK && f.currentMove) {
      const id = f.currentMove.id || '';
      if (id.includes('mask_switch')) name = 'mask_switch';
      else if (id.includes('trap')) name = 'trap';
      else if (id.includes('antiair') || id.includes('up')) name = 'shoot_up';
      else if (id.includes('down')) name = 'shoot_down';
      else if (id.includes('side') || id.includes('heavy')) name = 'shoot_heavy';
      else name = 'shoot_light';
    } else if (st === STATE.HITSTUN || st === STATE.BLOCKSTUN) {
      name = 'hit';
    } else if (st === STATE.JUMP || st === STATE.AIR_DODGE) {
      name = 'jump';
    } else if (st === STATE.WALK_FWD || st === STATE.WALK_BACK) {
      name = 'walk';
    } else if (st === STATE.CROUCH) {
      name = 'trap';
    } else if (st === STATE.KNOCKDOWN || st === STATE.KO) {
      name = 'hit';
    }

    const a = anims[name] || anims.idle;
    if (!a) return 0;
    const start = a[0], count = a[1];
    // Boucle l'animation selon la frame du state
    const local = f.stateFrame !== undefined ? f.stateFrame : animFrame;
    const idx = start + (local % count);
    return idx;
  }

  function drawYuSpriteSheet(ctx, f, engine, sheetImg, meta, vfx) {
    const C = root.SF.CONSTANTS;
    const STATE = C.STATE;
    const fx = _getFx(vfx, f.id);
    const animFrame = vfx && typeof vfx.getAnimFrame === 'function' ? vfx.getAnimFrame() : engine.frame;
    const frameIdx = selectYuFrame(f, engine, meta, animFrame);

    const frameSize = meta.frameSize || 288;
    const cols = meta.cols || 10;
    const col = frameIdx % cols;
    const row = Math.floor(frameIdx / cols);
    const sx = col * frameSize;
    const sy = row * frameSize;

    const drawSize = 260;
    const footOffset = 20;
    const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;
    const invulnGlow = f.invulnFrames > 0;
    const isMirrorP2 = f.id === 'p2' && engine.p1CharId === engine.p2CharId;

    // Couleur du masque pour le flash
    const maskColors = C.YU_MASK_COLORS || { bear: '#d4a24e', wolf: '#94a3b8', eagle: '#fbbf24', fox: '#f472b6' };
    const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
    const maskColor = maskColors[masks[f.yuMask || 0]] || '#34d399';

    const hitJitterX = _getJitter(vfx, f, engine);

    ctx.save();
    ctx.translate(f.x + hitJitterX, f.y);
    ctx.scale(f.facing * fx.scaleX, fx.scaleY);

    if (invulnGlow) {
      ctx.shadowColor = maskColor;
      ctx.shadowBlur = 22;
    }
    const filters = [];
    if (hitFlash) filters.push('brightness(2.2)');
    if (isMirrorP2) filters.push('hue-rotate(40deg)');
    if (filters.length > 0) ctx.filter = filters.join(' ');

    ctx.drawImage(
      sheetImg,
      sx, sy, frameSize, frameSize,
      -drawSize / 2, -drawSize + footOffset,
      drawSize, drawSize
    );
    ctx.restore();

    // Indicateur de masque au-dessus (drawn in world space)
    ctx.save();
    ctx.translate(f.x + hitJitterX, f.y);
    const isSuper = (f.yuSuperMaskTimer || 0) > 0;
    const mi = isSuper ? ((engine.frame / 15 | 0) % 4) : (f.yuMask || 0);
    const mc = maskColors[masks[mi]] || '#34d399';
    ctx.fillStyle = mc;
    ctx.beginPath();
    ctx.arc(0, -175, 6 + (isSuper ? Math.sin(engine.frame * 0.3) * 2 : 0), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // ============================================================
  function drawYuCartoon(ctx, f, engine, vfx) {
    const C = root.SF.CONSTANTS;
    const STATE = C.STATE;
    const fx = _getFx(vfx, f.id);
    const hitJitterX = _getJitter(vfx, f, engine);
    ctx.save();
    ctx.translate(f.x + hitJitterX, f.y);
    ctx.scale(f.facing * fx.scaleX, fx.scaleY);

    const isCrouching =
      f.state === STATE.CROUCH ||
      (f.state === STATE.ATTACK && f.currentMove && f.currentMove.normalDir === 'down') ||
      (f.state === STATE.BLOCKSTUN && f.prevInput.down);
    const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
    const invulnGlow = f.invulnFrames > 0;
    const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;
    const slowed = (f.yuSlowFrames || 0) > 0;

    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (isDown) {
      ctx.lineWidth = 2.8;
      ctx.fillStyle = '#064e3b';
      ctx.beginPath();
      ctx.roundRect(-52, -26, 84, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = f.skinColor;
      ctx.beginPath();
      ctx.arc(-58, -15, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = f.hairColor;
      ctx.beginPath();
      ctx.ellipse(-40, -18, 30, 10, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const breath = f.state === STATE.IDLE ? Math.sin(engine.frame * 0.1) * 2 : 0;
    const walkSwing =
      f.state === STATE.WALK_FWD || f.state === STATE.WALK_BACK
        ? Math.sin(engine.frame * 0.25) * 12
        : 0;

    const hipY = isCrouching ? -38 : -60 + breath;
    const shoulderY = isCrouching ? -74 : -106 + breath;
    const headY = shoulderY - 22;

    if (invulnGlow) { ctx.shadowColor = '#34d399'; ctx.shadowBlur = 18; }
    if (slowed) { ctx.shadowColor = '#94a3b8'; ctx.shadowBlur = 12; }

    // --- Masque actuel ---
    const maskColors = C.YU_MASK_COLORS || { bear: '#d4a24e', wolf: '#94a3b8', eagle: '#fbbf24', fox: '#f472b6' };
    const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
    const isSuper = (f.yuSuperMaskTimer || 0) > 0;
    const maskIdx = isSuper ? ((engine.frame / 15 | 0) % 4) : (f.yuMask || 0);
    const maskColor = maskColors[masks[maskIdx]] || '#d4a24e';

    // --- Jambes ---
    let frontFootX = 15 + walkSwing, frontFootY = -6;
    let backFootX = -16 - walkSwing, backFootY = -6;
    for (const [hx, fxPos, fyPos, col] of [
      [-6, backFootX, backFootY, '#052e22'],
      [6, frontFootX, frontFootY, '#064e3b'],
    ]) {
      ctx.strokeStyle = INK; ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(hx, hipY); ctx.lineTo(fxPos, fyPos); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(hx, hipY); ctx.lineTo(fxPos, fyPos); ctx.stroke();
    }

    // --- Cape de chasseresse ---
    const capeSwing = Math.sin(engine.frame * 0.15) * 4 + (Math.abs(f.vx) > 1 ? f.vx * 2 : 0);
    ctx.fillStyle = '#022c22';
    ctx.beginPath();
    ctx.moveTo(-12, shoulderY + 2);
    ctx.quadraticCurveTo(-24 - capeSwing, shoulderY + 30, -20 - capeSwing, hipY + 20);
    ctx.lineTo(-8, hipY + 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();

    // --- Torse ---
    ctx.strokeStyle = INK; ctx.lineWidth = 2.6;
    const torsoColor = hitFlash ? '#ffffff' : f.state === STATE.BLOCKSTUN ? '#6ee7b7' : '#059669';
    ctx.fillStyle = torsoColor;
    ctx.beginPath();
    ctx.moveTo(-14, shoulderY);
    ctx.quadraticCurveTo(0, shoulderY - 8, 14, shoulderY);
    ctx.lineTo(18, hipY + 4);
    ctx.quadraticCurveTo(0, hipY + 10, -18, hipY + 4);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#3d2817'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(-16, hipY + 2); ctx.lineTo(16, hipY + 2); ctx.stroke();
    ctx.fillStyle = maskColor;
    ctx.fillRect(-3, hipY - 1, 6, 6);

    // --- Phase d'attaque pour l'arc ---
    const isAttacking = f.state === STATE.ATTACK && f.currentMove;
    const m = isAttacking ? f.currentMove : null;
    const bowV = m && m.bowVisual ? m.bowVisual : null;
    let drawPhase = 0; // 0=idle 1=anticipation 2=draw 3=release 4=follow
    if (isAttacking && m) {
      const sf = f.stateFrame;
      if (sf < m.startup * 0.5) drawPhase = 1;
      else if (sf < m.startup) drawPhase = 2;
      else if (sf < m.startup + m.active) drawPhase = 3;
      else drawPhase = 4;
    }
    const aimUp = bowV && bowV.aimUp;
    const aimDown = bowV && bowV.aimDown;

    const bowBaseX = 10;
    const bowBaseY = shoulderY + (drawPhase >= 2 ? (aimUp ? -14 : aimDown ? 12 : 4) : 14);
    const bowAngle = drawPhase >= 2 ? (aimUp ? -0.5 : aimDown ? 0.4 : -0.05) : 0.3;
    const stringPull = drawPhase === 2 ? 18 : drawPhase === 3 ? 4 : 0;

    // --- Bras arriere (tient l'arc) ---
    const bowHandX = bowBaseX + (drawPhase >= 2 ? 6 : 0);
    const bowHandY = bowBaseY;
    ctx.strokeStyle = INK; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(-6, shoulderY + 2); ctx.lineTo(bowHandX - 4, bowHandY); ctx.stroke();
    ctx.strokeStyle = hitFlash ? '#ffffff' : f.skinColor; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(-6, shoulderY + 2); ctx.lineTo(bowHandX - 4, bowHandY); ctx.stroke();

    // --- Bras avant (tend la corde) ---
    const stringHandX = bowHandX + 14 + stringPull;
    const stringHandY = bowHandY + (drawPhase === 2 ? 2 : 0);
    ctx.strokeStyle = INK; ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(8, shoulderY + 2); ctx.lineTo(stringHandX, stringHandY); ctx.stroke();
    ctx.strokeStyle = hitFlash ? '#ffffff' : f.skinColor; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(8, shoulderY + 2); ctx.lineTo(stringHandX, stringHandY); ctx.stroke();

    // --- ARC ANIME ---
    ctx.save();
    ctx.translate(bowHandX, bowHandY);
    ctx.rotate(bowAngle);
    const bowH = 68;
    const bowCurve = 12 + (drawPhase >= 2 ? 3 : 0);
    // Limbe
    ctx.strokeStyle = '#5c3a1e'; ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, -bowH / 2);
    ctx.quadraticCurveTo(bowCurve, 0, 0, bowH / 2);
    ctx.stroke();
    // Cerclage colore selon masque
    ctx.strokeStyle = maskColor; ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(bowCurve * 0.7, -6);
    ctx.lineTo(bowCurve * 0.7, 6);
    ctx.stroke();
    // Pointes
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath(); ctx.arc(0, -bowH / 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, bowH / 2, 3, 0, Math.PI * 2); ctx.fill();
    // Corde
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -bowH / 2);
    ctx.lineTo(stringPull, 0);
    ctx.lineTo(0, bowH / 2);
    ctx.stroke();
    // Fleche sur la corde
    if (drawPhase === 2 || drawPhase === 3) {
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(stringPull - 2, 0);
      ctx.lineTo(bowCurve + 22, 0);
      ctx.stroke();
      ctx.fillStyle = maskColor;
      ctx.beginPath();
      ctx.moveTo(bowCurve + 22, 0);
      ctx.lineTo(bowCurve + 16, -3);
      ctx.lineTo(bowCurve + 16, 3);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(stringPull - 2, 0);
      ctx.lineTo(stringPull - 8, -4);
      ctx.lineTo(stringPull - 8, 4);
      ctx.closePath();
      ctx.fill();
    }
    // Decorations masque sur l'arc
    if (masks[maskIdx] === 'bear') {
      ctx.fillStyle = maskColor;
      ctx.beginPath(); ctx.arc(bowCurve + 3, 10, 5, 0, Math.PI * 2); ctx.fill();
    } else if (masks[maskIdx] === 'wolf') {
      ctx.fillStyle = '#e2e8f0';
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.moveTo(bowCurve + 2, 8 + i * 5);
        ctx.lineTo(bowCurve + 6, 8 + i * 5);
        ctx.lineTo(bowCurve + 4, 12 + i * 5);
        ctx.closePath(); ctx.fill();
      }
    } else if (masks[maskIdx] === 'eagle') {
      for (let i = 0; i < 3; i++) {
        const py = -bowH / 2 + 15 + i * 18;
        ctx.fillStyle = maskColor;
        ctx.beginPath();
        ctx.ellipse(bowCurve * 0.5 + 3, py, 3, 8, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (masks[maskIdx] === 'fox') {
      ctx.strokeStyle = maskColor; ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        const ry = -10 + i * 20 + Math.sin(engine.frame * 0.2 + i) * 3;
        ctx.beginPath();
        ctx.moveTo(bowCurve + 2, ry);
        ctx.quadraticCurveTo(bowCurve + 8, ry + 4, bowCurve + 12, ry + Math.sin(engine.frame * 0.3 + i) * 5);
        ctx.stroke();
      }
    }
    ctx.restore();

    // --- Tete + cheveux + MASQUE ---
    const hairSwing = Math.sin(engine.frame * 0.12) * 3 + (Math.abs(f.vx) > 1 ? -f.vx * 1.5 : 0);
    ctx.fillStyle = f.hairColor;
    ctx.beginPath();
    ctx.ellipse(-2 + hairSwing * 0.3, headY - 4, 16, 20, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(-10 + hairSwing, headY + 18, 8, 22, 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-16 + hairSwing * 1.5, headY + 30, 4, 14, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Visage
    ctx.fillStyle = hitFlash ? '#ffffff' : f.skinColor;
    ctx.beginPath(); ctx.arc(2, headY, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.2; ctx.stroke();

    // MASQUE
    ctx.fillStyle = maskColor; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.ellipse(6, headY - 2, 9, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = INK; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath(); ctx.ellipse(3, headY - 4, 2.2, 1.5, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(9, headY - 4, 2.2, 1.5, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(6, headY + 1, 2, 0, Math.PI * 2); ctx.fill();
    // Oreilles/deco du masque
    if (masks[maskIdx] === 'bear') {
      ctx.fillStyle = maskColor;
      ctx.beginPath(); ctx.arc(0, headY - 12, 4, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(8, headY - 13, 4, 0, Math.PI * 2); ctx.fill();
    } else if (masks[maskIdx] === 'wolf') {
      ctx.fillStyle = maskColor;
      ctx.beginPath(); ctx.moveTo(-2, headY - 10); ctx.lineTo(0, headY - 18); ctx.lineTo(3, headY - 11); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(6, headY - 11); ctx.lineTo(9, headY - 18); ctx.lineTo(11, headY - 9); ctx.closePath(); ctx.fill();
    } else if (masks[maskIdx] === 'eagle') {
      ctx.fillStyle = maskColor;
      ctx.beginPath(); ctx.moveTo(2, headY - 12); ctx.lineTo(6, headY - 16); ctx.lineTo(10, headY - 12); ctx.closePath(); ctx.fill();
    } else if (masks[maskIdx] === 'fox') {
      ctx.fillStyle = maskColor;
      ctx.beginPath(); ctx.moveTo(-2, headY - 10); ctx.lineTo(-4, headY - 19); ctx.lineTo(2, headY - 13); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(10, headY - 10); ctx.lineTo(12, headY - 19); ctx.lineTo(6, headY - 13); ctx.closePath(); ctx.fill();
    }

    // Bandeau
    ctx.fillStyle = '#3d2817';
    ctx.beginPath(); ctx.ellipse(0, headY - 10, 14, 5, 0, Math.PI, Math.PI * 2); ctx.fill();
    ctx.stroke();

    // Carquois avec fleches
    ctx.strokeStyle = '#5c3a1e'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-14, shoulderY - 6); ctx.lineTo(-22, shoulderY - 42); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = '#6b4423'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-20 + i * 3, shoulderY - 40);
      ctx.lineTo(-18 + i * 3, shoulderY - 50 - i * 2);
      ctx.stroke();
      ctx.fillStyle = maskColor;
      ctx.beginPath();
      ctx.arc(-18 + i * 3, shoulderY - 50 - i * 2, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Indicateur masque au-dessus de la tete
    if (f.charId === 'yu') {
      ctx.fillStyle = maskColor;
      ctx.beginPath(); ctx.arc(0, headY - 24, 5 + (isSuper ? Math.sin(engine.frame * 0.3) * 1.5 : 0), 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Aaren X Bimi (Koglog · Shadow Symbiote) en dessin cel-shaded 2D (repli si WebGL/VRM indisponible).
   */
  function drawAarenCartoon(ctx, f, engine, vfx) {
    const fx = _getFx(vfx, f.id);
    const hitJitterX = _getJitter(vfx, f, engine);
    ctx.save();
    ctx.translate(f.x + hitJitterX, f.y);
    ctx.scale(f.facing * fx.scaleX, fx.scaleY);

    const isKoglog = (f.aarenKoglogTimer || 0) > 0;
    const isShield = (f.aarenShieldFrames || 0) > 0;
    const isCrouching =
      f.state === STATE.CROUCH ||
      (f.state === STATE.ATTACK && f.currentMove && (f.currentMove.id.indexOf('aaren_down_') === 0 || f.currentMove.id === 'aaren_koglog_down')) ||
      (f.state === STATE.BLOCKSTUN && f.prevInput && f.prevInput.down);
    const isDown = f.state === STATE.KNOCKDOWN || f.state === STATE.KO;
    const invulnGlow = f.invulnFrames > 0 || isKoglog;
    const hitFlash = f.state === STATE.HITSTUN && engine.frame % 4 < 2;

    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Aura Koglog au sol
    if (isKoglog) {
      ctx.save();
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -4, 48 + Math.sin(engine.frame * 0.25) * 4, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, -4, 38, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Trampoline sous les pieds
    if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.id === 'aaren_special_trampoline') {
      ctx.save();
      ctx.fillStyle = '#3b1768';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 42, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (isDown) {
      ctx.lineWidth = 2.6;
      ctx.fillStyle = hitFlash ? '#ffffff' : '#1e1033';
      ctx.beginPath();
      ctx.roundRect(-48, -22, 74, 18, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#a855f7';
      ctx.beginPath();
      ctx.arc(-52, -14, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    const breath = f.state === STATE.IDLE ? Math.sin(engine.frame * 0.14) * 2.5 : 0;
    const stride =
      f.state === STATE.WALK_FWD || f.state === STATE.WALK_BACK
        ? Math.sin(engine.frame * 0.36) * 14
        : 0;
    const hipY = isCrouching ? -36 : -58 + breath;
    const shoulderY = isCrouching ? -72 : -104 + breath;
    const headY = shoulderY - 20;

    if (invulnGlow) {
      ctx.shadowColor = isKoglog ? '#facc15' : '#a855f7';
      ctx.shadowBlur = 16;
    }

    // Jambes sombres
    for (const [hx, fxPos] of [[-7, -14 - stride], [7, 15 + stride]]) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 14;
      ctx.beginPath(); ctx.moveTo(hx, hipY); ctx.lineTo(fxPos, -5); ctx.stroke();
      ctx.strokeStyle = hitFlash ? '#ffffff' : (isKoglog ? '#4c1d95' : '#1e1633');
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(hx, hipY); ctx.lineTo(fxPos, -5); ctx.stroke();
    }

    // Manteau / tunique sombre + col violet Koglog
    ctx.fillStyle = hitFlash ? '#ffffff' : (isKoglog ? '#581c87' : '#271747');
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-17, shoulderY, 34, hipY - shoulderY + 12, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isKoglog ? '#facc15' : '#a855f7';
    ctx.fillRect(-15, shoulderY + 3, 30, 8);

    // Tete + cheveux violets
    ctx.fillStyle = hitFlash ? '#ffffff' : '#f1d6c9';
    ctx.beginPath(); ctx.arc(2, headY, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = isKoglog ? '#a855f7' : '#3b1768';
    ctx.beginPath();
    ctx.arc(0, headY - 3, 15.5, Math.PI * 0.85, Math.PI * 2.15);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bouclier Bimi frontal OU compagnon Bimi flottant
    if (isShield) {
      ctx.fillStyle = 'rgba(88, 28, 135, 0.78)';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(22, -74, 48, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f3e8ff';
      ctx.beginPath(); ctx.ellipse(42, -88, 7, 3.5, -0.25, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(42, -72, 7, 3.5, 0.25, 0, Math.PI * 2); ctx.fill();
    } else if (!isKoglog) {
      const by = shoulderY - 22 + Math.sin(engine.frame * 0.14) * 5;
      ctx.fillStyle = '#2a144a';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(-26, by, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f3e8ff';
      ctx.beginPath(); ctx.arc(-22, by - 2, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(-30, by - 2, 2.5, 0, Math.PI * 2); ctx.fill();
    }

    // Arc d'attaque Bimi 2D si en attaque
    if (f.state === STATE.ATTACK && f.currentMove && f.currentMove.bimiVisual) {
      const bv = f.currentMove.bimiVisual;
      const m = f.currentMove;
      if (f.stateFrame >= m.startup && f.stateFrame < m.startup + m.active + 2) {
        ctx.strokeStyle = bv.form === 'koglog' ? '#facc15' : '#a855f7';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(20, bv.tipY || -90);
        ctx.lineTo(bv.reach || 100, bv.tipY || -90);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  function drawFighter(ctx, f, engine, assets, vfx, use3DFX = false) {
    if (f.charId === 'sonya' && assets && assets.sonyaSheet && assets.sonyaSheet.ready && root.SF.SONYA_SHEET) {
      drawSonyaSpriteSheet(ctx, f, engine, assets.sonyaSheet, root.SF.SONYA_SHEET, vfx);
    } else if (f.charId === 'charlotte') {
      const charlesActive = (f.doubleTimer || 0) > 0;
      const sprite = assets ? assets.charlotte : null;
      if (charlesActive) {
        // Charlotte danse en retrait a (f.doubleX, GROUND_Y) et le joueur controle Charles a (f.x, f.y)
        const charlotteBack = Object.assign({}, f, {
          x: f.doubleX !== undefined ? f.doubleX : f.x - f.facing * 150,
          y: C.GROUND_Y,
          facing: f.doubleFacing || f.facing,
          state: STATE.IDLE,
          currentMove: null,
        });
        if (sprite && sprite.ready) {
          drawIllustratedFighter(ctx, charlotteBack, engine, sprite, null);
        } else {
          drawCharlotteCartoon(ctx, charlotteBack, engine, null);
        }
        const charlesFront = Object.assign({}, f, {
          doubleX: f.x,
          doubleY: f.y,
          doubleFacing: f.facing,
          doubleAttacking: f.state === STATE.ATTACK,
        });
        drawCharles2D(ctx, charlesFront, engine);
      } else if (sprite && sprite.ready) {
        drawIllustratedFighter(ctx, f, engine, sprite, vfx);
      } else {
        drawCharlotteCartoon(ctx, f, engine, vfx);
      }
    } else if (f.charId === 'yu') {
      // Sprite sheet Blender (43 frames avec arc 3D) si disponible, sinon fallback vectoriel
      if (assets && assets.yuSheet && assets.yuSheet.ready && root.SF.YU_SHEET) {
        drawYuSpriteSheet(ctx, f, engine, assets.yuSheet, root.SF.YU_SHEET, vfx);
      } else {
        drawYuCartoon(ctx, f, engine, vfx);
      }
    } else if (f.charId === 'aaren') {
      const sprite = assets ? assets.aaren : null;
      if (sprite && sprite.ready && f.state === STATE.IDLE && (f.aarenKoglogTimer || 0) <= 0 && (f.aarenShieldFrames || 0) <= 0) {
        drawIllustratedFighter(ctx, f, engine, sprite, vfx);
      } else {
        drawAarenCartoon(ctx, f, engine, vfx);
      }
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
    // Projectiles flèches de Yu (Artémis · The Huntress) — rendu réaliste
    if (p.kind && p.kind.startsWith('arrow')) {
      const isIllusion = Boolean(p.isIllusion);
      const maskColor = p.color || '#34d399';
      const angle = Math.atan2(p.vy || 0, p.vx || 1);
      const wobble = Math.sin(frame * 0.6) * 0.5; // vibration de la flèche en vol
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.globalAlpha = isIllusion ? 0.4 : 1.0;

      const len = p.width;
      const half = len / 2;

      // --- Traînée de mouvement (motion blur) ---
      const speed = Math.hypot(p.vx || 0, p.vy || 0);
      const trailLen = Math.min(40, speed * 3.5);
      const trailGrad = ctx.createLinearGradient(-half, 0, -half - trailLen, 0);
      trailGrad.addColorStop(0, maskColor + '88');
      trailGrad.addColorStop(0.5, maskColor + '33');
      trailGrad.addColorStop(1, maskColor + '00');
      ctx.fillStyle = trailGrad;
      ctx.beginPath();
      ctx.moveTo(-half + 4, -wobble * 0.5);
      ctx.lineTo(-half - trailLen, -3 - wobble);
      ctx.lineTo(-half - trailLen, 3 - wobble);
      ctx.lineTo(-half + 4, wobble * 0.5);
      ctx.closePath();
      ctx.fill();

      // --- Tige de la flèche (bois avec dégradé) ---
      const shaftGrad = ctx.createLinearGradient(0, -3, 0, 3);
      shaftGrad.addColorStop(0, '#a0724a');
      shaftGrad.addColorStop(0.5, '#6b4423');
      shaftGrad.addColorStop(1, '#4a2d15');
      ctx.strokeStyle = shaftGrad;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-half, wobble * 0.3);
      ctx.lineTo(half - 6, 0);
      ctx.stroke();

      // --- Pointe métallique (triangulaire brillante) ---
      const tipGrad = ctx.createLinearGradient(half - 10, 0, half + 4, 0);
      tipGrad.addColorStop(0, '#94a3b8');
      tipGrad.addColorStop(0.5, '#e2e8f0');
      tipGrad.addColorStop(1, maskColor);
      ctx.fillStyle = tipGrad;
      ctx.beginPath();
      ctx.moveTo(half - 8, -3.5);
      ctx.lineTo(half + 5, 0);
      ctx.lineTo(half - 8, 3.5);
      ctx.closePath();
      ctx.fill();
      // Reflet sur la pointe
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      ctx.moveTo(half - 4, -1.5);
      ctx.lineTo(half + 2, 0);
      ctx.lineTo(half - 4, 0.5);
      ctx.closePath();
      ctx.fill();

      // --- 3 plumes (fletching) en éventail à l'arrière ---
      const fletchColor = isIllusion ? '#f9a8d4' : maskColor;
      for (let i = -1; i <= 1; i++) {
        const fy = i * 4;
        const fLen = 12;
        ctx.fillStyle = fletchColor;
        ctx.globalAlpha = (isIllusion ? 0.4 : 1.0) * (i === 0 ? 1 : 0.75);
        ctx.beginPath();
        ctx.moveTo(-half, 0);
        ctx.quadraticCurveTo(-half - fLen * 0.6, fy * 0.3, -half - fLen, fy);
        ctx.quadraticCurveTo(-half - fLen * 0.5, fy * 0.6, -half, fy * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.globalAlpha = isIllusion ? 0.4 : 1.0;

      // --- Encoche ---
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.lineTo(-half + 3, 0);
      ctx.stroke();

      // --- Effets spéciaux selon le masque ---
      if (p.yuMask === 'wolf') {
        // Aura perforante : éclats autour de la pointe
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.8)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) {
          const a = (frame * 0.3 + i * 2.1);
          const ex = half + 6 + Math.cos(a) * 4;
          const ey = Math.sin(a) * 4;
          ctx.beginPath();
          ctx.moveTo(half + 2, 0);
          ctx.lineTo(ex, ey);
          ctx.stroke();
        }
      } else if (p.yuMask === 'eagle' || p.kind === 'arrow_eagle_spread') {
        // Éclats dorés
        drawFourPointStar(ctx, half + 3, -2, 3 + Math.sin(frame * 0.5) * 1.2, '#fbbf24');
        drawFourPointStar(ctx, half + 5, 2, 2.5 + Math.cos(frame * 0.4) * 1, '#fef08a');
      } else if (p.yuMask === 'fox') {
        // Anneaux d'illusion
        ctx.strokeStyle = 'rgba(244, 114, 182, 0.5)';
        ctx.lineWidth = 1.5;
        for (let r = 0; r < 2; r++) {
          ctx.beginPath();
          ctx.arc(-half + r * 8, 0, 6 + r * 4 + Math.sin(frame * 0.3 + r) * 2, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (p.yuMask === 'bear') {
        // Aura puissante
        ctx.fillStyle = 'rgba(212, 162, 78, 0.25)';
        ctx.beginPath();
        ctx.arc(0, 0, len * 0.35 + Math.sin(frame * 0.2) * 2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      return;
    }

    // Projectiles lames de Charlotte (Boomerang & Lame Celeste) en rendu 2D anime
    if (p.kind === 'blade_boomerang' || p.kind === 'blade_homing') {
      const isHoming = p.kind === 'blade_homing';
      const boosted = Boolean(p.duoBoosted);
      const spin =
        typeof p.spinAngle === 'number' ? p.spinAngle : frame * 0.55 * (p.facing || 1);
      const ringRad = Math.max(p.width || 46, p.height || 46) * (boosted ? 0.62 : 0.54);

      ctx.save();
      ctx.translate(p.x, p.y);

      // Trainee discrete lors de la plongee de Lame Celeste (sans cercle moche!)
      if (isHoming && p.phase === 'dive') {
        const vx = p.vx || 0;
        const vy = p.vy || 1;
        const angle = Math.atan2(vy, vx);
        ctx.save();
        ctx.rotate(angle);
        const tailGrad = ctx.createLinearGradient(-56, 0, 10, 0);
        tailGrad.addColorStop(0, 'rgba(249, 168, 212, 0)');
        tailGrad.addColorStop(0.6, 'rgba(249, 168, 212, 0.45)');
        tailGrad.addColorStop(1, 'rgba(255, 255, 255, 0.88)');
        ctx.fillStyle = tailGrad;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-56, -10);
        ctx.lineTo(-46, 0);
        ctx.lineTo(-56, 10);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Demi-lame croissant de l'arme de Charlotte en rotation rapide (sans cercle de flou !)
      ctx.save();
      ctx.rotate(spin);
      ctx.scale(boosted ? 1.15 : 1.0, boosted ? 1.15 : 1.0);
      _drawCrescentBlade2D(ctx, 1.05, false);
      ctx.restore();

      // Eclat d'acier au sommet de Lame Celeste (phase === 'lock')
      if (isHoming && p.phase === 'lock') {
        const pulse = 1 + Math.sin(frame * 0.7) * 0.16;
        ctx.save();
        ctx.scale(pulse, pulse);
        drawFourPointStar(ctx, 0, 0, 13, '#ffffff');
        drawFourPointStar(ctx, 0, 0, 7, '#f9a8d4');
        ctx.restore();
      }

      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);

    if (p.kind === 'aaren_spit') {
      const pulse = 1 + Math.sin(frame * 0.45) * 0.09;
      const rx = (p.width / 2) * pulse;
      const ry = (p.height / 2) * pulse;

      // Trainee de gouttelettes d'encre noire
      ctx.fillStyle = '#2a144a';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      for (let d = 1; d <= 2; d++) {
        ctx.beginPath();
        ctx.arc(-rx - d * 9, Math.sin(frame * 0.3 + d) * 3, Math.max(3, 7 - d * 2), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Boule visqueuse noire + liseret violet corrosif
      ctx.fillStyle = '#140b20';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 1.15, ry * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#d8b4fe';
      ctx.beginPath();
      ctx.ellipse(rx * 0.28, -ry * 0.22, rx * 0.32, ry * 0.26, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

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

  // =========================================================================
  // YU — ROUE CRANTÉE DES MASQUES & ENTITÉS (clone, leurre, double fantomatique)
  // =========================================================================

  /**
   * Roue crantée affichée pendant le Normal Bas de Yu.
   * Haut = Ours, Droite = Loup, Bas = Aigle, Gauche = Renard. Les masques brisés sont barrés.
   */
  function drawYuMaskWheel(ctx, f, frame) {
    const masks = C.YU_MASKS || ['bear', 'wolf', 'eagle', 'fox'];
    const names = C.YU_MASK_NAMES || {};
    const colors = C.YU_MASK_COLORS || {};
    const broken = f.yuMaskBroken || [];
    const hovered = typeof f.yuWheelHover === 'number' ? f.yuWheelHover : -1;

    const cx = f.x;
    const cy = f.y - 168;
    const radius = 34;
    const openRatio =
      typeof f.stateFrame === 'number'
        ? Math.min(1, f.stateFrame / 6)
        : 1;

    // Positions cardinales : Ours (haut), Loup (droite), Aigle (bas), Renard (gauche)
    const slots = [
      { dx: 0, dy: -radius },
      { dx: radius, dy: 0 },
      { dx: 0, dy: radius },
      { dx: -radius, dy: 0 },
    ];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = 0.55 + 0.45 * openRatio;
    ctx.scale(0.6 + 0.4 * openRatio, 0.6 + 0.4 * openRatio);

    // Disque + dents de roue crantée
    ctx.save();
    ctx.rotate(frame * 0.03);
    ctx.fillStyle = 'rgba(12, 16, 28, 0.82)';
    ctx.beginPath();
    ctx.arc(0, 0, radius + 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.7)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x1 = Math.cos(a) * (radius + 7);
      const y1 = Math.sin(a) * (radius + 7);
      const x2 = Math.cos(a) * (radius + 14);
      const y2 = Math.sin(a) * (radius + 14);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Minuterie circulaire : la roue se referme quand l'arc se referme
    const wheelFrames = C.YU_MASK_WHEEL_FRAMES || 42;
    const left = Math.max(0, Math.min(1, 1 - (f.stateFrame || 0) / wheelFrames));
    if (left > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.9)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, radius + 4.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
      ctx.stroke();
      ctx.restore();
    }

    for (let i = 0; i < masks.length && i < slots.length; i++) {
      const slot = slots[i];
      const color = colors[masks[i]] || '#94a3b8';
      const isHovered = hovered === i;
      const isBroken = Boolean(broken[i]);

      ctx.save();
      ctx.translate(slot.dx, slot.dy);
      ctx.globalAlpha = isBroken ? 0.3 : 1;

      // Halo de visée (le masque ciblé rayonne)
      if (isHovered && !isBroken) {
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
        glow.addColorStop(0, color);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Signature animale du masque (oreilles rondes / pointues / bec / museau)
      const maskKey = masks[i];
      ctx.fillStyle = color;
      ctx.beginPath();
      if (maskKey === 'bear') {
        ctx.arc(-8, -9, 3.6, 0, Math.PI * 2);
        ctx.arc(8, -9, 3.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (maskKey === 'wolf') {
        ctx.moveTo(-10, -6);
        ctx.lineTo(-4, -16);
        ctx.lineTo(-1, -6);
        ctx.closePath();
        ctx.moveTo(10, -6);
        ctx.lineTo(4, -16);
        ctx.lineTo(1, -6);
        ctx.closePath();
        ctx.fill();
      } else if (maskKey === 'eagle') {
        ctx.moveTo(0, 4);
        ctx.lineTo(6, 9);
        ctx.lineTo(0, 12);
        ctx.closePath();
        ctx.moveTo(-11, -4);
        ctx.lineTo(11, -4);
        ctx.lineTo(0, -12);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.moveTo(-9, 2);
        ctx.lineTo(0, 9);
        ctx.lineTo(9, 2);
        ctx.lineTo(6, -8);
        ctx.lineTo(-6, -8);
        ctx.closePath();
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(0, 0, isHovered ? 13 : 11, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = isHovered ? 3 : 1.6;
      ctx.strokeStyle = isHovered ? '#ffffff' : 'rgba(15, 23, 42, 0.85)';
      ctx.stroke();

      // Yeux du masque (lecture immédiate)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(-5, -3, 3, 3);
      ctx.fillRect(2, -3, 3, 3);

      if (isBroken) {
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-9, -9);
        ctx.lineTo(9, 9);
        ctx.moveTo(9, -9);
        ctx.lineTo(-9, 9);
        ctx.stroke();
      }

      if (isHovered) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText((names[masks[i]] || masks[i]).toUpperCase(), 0, -18);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  /** Silhouette fantomatique d'archère (clone de feinte, leurre, double). */
  function drawYuPhantomShape(ctx, x, y, facing, color, alpha, scale = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(facing >= 0 ? scale : -scale, scale);
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 2;

    // Jambes
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-3, -52);
    ctx.lineTo(6, -52);
    ctx.lineTo(9, 0);
    ctx.closePath();
    ctx.fill();
    // Buste
    ctx.beginPath();
    ctx.ellipse(0, -74, 13, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tête + capuche
    ctx.beginPath();
    ctx.arc(2, -104, 11, 0, Math.PI * 2);
    ctx.fill();
    // Arc
    ctx.beginPath();
    ctx.arc(20, -84, 24, -1.25, 1.25);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(27, -105);
    ctx.lineTo(27, -63);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Entités de Yu rendues dans l'espace monde, quel que soit le mode de rendu
   * (VRM 3D ou sprite 2D) : ce sont des illusions, elles restent stylisées.
   */
  function drawYuEntities(ctx, engine) {
    if (!engine) return;
    const fighters = [engine.p1, engine.p2];
    for (const f of fighters) {
      if (!f || f.charId !== 'yu') continue;
      const color = (C.YU_MASK_COLORS || {}).fox || '#f97316';

      if (f.yuClone) {
        const life = Math.max(0, Math.min(1, f.yuClone.framesLeft / (C.YU_FOX_CLONE_FRAMES || 42)));
        drawYuPhantomShape(ctx, f.yuClone.x, f.yuClone.y, f.facing, color, 0.25 + life * 0.4);
      }

      if (f.yuDecoy) {
        const life = Math.max(0, Math.min(1, f.yuDecoy.framesLeft / (C.YU_FOX_DECOY_FRAMES || 180)));
        drawYuPhantomShape(ctx, f.yuDecoy.x, f.yuDecoy.y, f.facing, color, 0.35 + life * 0.3);

        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.75)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.ellipse(f.yuDecoy.x, f.yuDecoy.y, 24, 7, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Jauge de vie du leurre (il disparaît quand elle est vide)
        ctx.setLineDash([]);
        const barW = 40;
        const ratio = Math.max(
          0,
          Math.min(1, f.yuDecoy.framesLeft / (C.YU_FOX_DECOY_FRAMES || 180))
        );
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.7)';
        ctx.fillRect(f.yuDecoy.x - barW / 2, f.yuDecoy.y - 126, barW, 4);
        ctx.fillStyle = color;
        ctx.fillRect(f.yuDecoy.x - barW / 2, f.yuDecoy.y - 126, barW * ratio, 4);
        ctx.restore();
      }

      if (f.yuGhostTimer > 0) {
        const gx = f.x - f.facing * 54;
        const pulse = 0.3 + 0.2 * Math.sin(engine.frame * 0.25);
        // Images rémanentes : le double "bave" derrière lui
        for (let g = 3; g >= 1; g--) {
          const wobble = Math.sin(engine.frame * 0.18 + g) * 3;
          drawYuPhantomShape(
            ctx,
            gx - f.facing * g * 9 + wobble,
            f.y - 12 - g * 2,
            f.facing,
            color,
            (pulse + 0.15) / (g * 1.6),
            1.02 - g * 0.03
          );
        }
        drawYuPhantomShape(ctx, gx, f.y - 12, f.facing, color, pulse + 0.2, 1.02);

        // Jauge de vie du double (aucun texte : lecture purement visuelle)
        ctx.save();
        ctx.setLineDash([]);
        const gRatio = Math.max(0, Math.min(1, f.yuGhostTimer / (C.YU_FOX_GHOST_FRAMES || 300)));
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(gx, f.y - 128, 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * gRatio);
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(gx, f.y - 128, 9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  root.SF = root.SF || {};
  root.SF.Fighters2D = {
    drawShadow,
    drawFighter,
    resolveMoveSpriteIndex,
    selectSonyaFrame,
    drawSonyaSpriteSheet,
    drawYuSpriteSheet,
    drawIllustratedFighter,
    drawFighterStatuses,
    drawSonyaWhipAndGuardOverlay,
    drawSonyaCartoon,
    drawCharlotteCartoon,
    drawCharles2D,
    drawFlareLeg,
    drawMicHandle,
    drawSpikedHeart,
    drawRyuCartoon,
    drawGuardShield,
    drawProjectile,
    drawYuMaskWheel,
    drawYuEntities,
  };
})(window);
