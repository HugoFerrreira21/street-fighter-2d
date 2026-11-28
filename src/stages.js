(function (root) {
  'use strict';

  const C =
    (root.SF && root.SF.CONSTANTS) ||
    (typeof require === 'function' ? require('./constants') : {
      STAGE_WIDTH: 960,
      STAGE_HEIGHT: 540,
      GROUND_Y: 460,
      STAGE_LEFT: -300,
      STAGE_RIGHT: 1260,
      WORLD_LEFT: -420,
      WORLD_RIGHT: 1380,
    });

  // =========================================================================
  // METADONNEES DES 5 ARENES JOUABLES (declinaisons illustrees de stage_bg.jpg)
  // =========================================================================
  const STAGES = [
    {
      id: 'sonya_concert',
      name: 'Love Song Arena',
      character: 'Sonya · Aphrodite',
      subtitle: 'Scène Pop-Rock Y2K · Concert Nocturne',
      bgSrc: 'assets/stage_bg.webp',
      bgFallbackSrc: 'assets/stage_bg.jpg',
      accent: '#f472b6',
      previewColors: ['#251344', '#f472b6', '#38bdf8'],
      lighting3d: {
        keyColor: 0xfffaf5,
        keyIntensity: 0.92,
        ambientColor: 0xe8e0ff,
        ambientIntensity: 0.16,
        rimColor: 0xf472b6,
        rimIntensity: 0.22,
      },
      fx: {
        floorExtColor: '#090616',
        fallbackSky: ['#0c061a', '#251344', '#581c6b'],
        beams: [
          { xOff: -300, botOff: -140, amp: 210, speed: 0.02, phase: 0, color: 'rgba(244, 114, 182, 0.10)', topW: 18, botW: 115 },
          { xOff: 300, botOff: 140, amp: 210, speed: 0.017, phase: 1.57, color: 'rgba(56, 189, 248, 0.10)', topW: 18, botW: 115 },
          { xOff: 0, botOff: 0, amp: 260, speed: 0.013, phase: 1.2, color: 'rgba(250, 204, 21, 0.06)', topW: 16, botW: 130 },
        ],
        moteKind: 'concert',
        rimGlow: 'rgba(244, 114, 182, 0.28)',
        guideStroke: 'rgba(244, 114, 182, 0.34)',
        guideGlow: '#f472b6',
      },
    },
    {
      id: 'yu_forest',
      name: "Clairière d'Artémis",
      character: 'Yù · Artémis',
      subtitle: 'Forêt Sacrée & Rivière des Quatre Masques',
      bgSrc: 'assets/stage_yu_forest.webp',
      bgFallbackSrc: 'assets/stage_yu_forest.jpg',
      accent: '#34d399',
      previewColors: ['#071e26', '#10b981', '#fb923c'],
      lighting3d: {
        keyColor: 0xdcfce7,
        keyIntensity: 0.88,
        ambientColor: 0x164e63,
        ambientIntensity: 0.20,
        rimColor: 0x34d399,
        rimIntensity: 0.28,
      },
      fx: {
        floorExtColor: '#041216',
        fallbackSky: ['#04131a', '#0c2c34', '#164e4a'],
        beams: [
          { xOff: -280, botOff: -120, amp: 140, speed: 0.012, phase: 0.4, color: 'rgba(52, 211, 153, 0.09)', topW: 22, botW: 130 },
          { xOff: 280, botOff: 120, amp: 140, speed: 0.014, phase: 2.1, color: 'rgba(226, 232, 240, 0.08)', topW: 20, botW: 125 },
          { xOff: 0, botOff: 0, amp: 180, speed: 0.01, phase: 0.9, color: 'rgba(251, 146, 60, 0.05)', topW: 18, botW: 110 },
        ],
        moteKind: 'fireflies',
        rimGlow: 'rgba(52, 211, 153, 0.26)',
        guideStroke: 'rgba(52, 211, 153, 0.34)',
        guideGlow: '#34d399',
      },
    },
    {
      id: 'alivia_sanctuary',
      name: 'Sanctuaire de Poséidon',
      character: 'Alivia · Poséidon',
      subtitle: 'Temple Englouti & Lagon des Marées Mythiques',
      bgSrc: 'assets/stage_alivia_sanctuary.webp',
      bgFallbackSrc: 'assets/stage_alivia_sanctuary.jpg',
      accent: '#22d3ee',
      previewColors: ['#082f49', '#06b6d4', '#fde047'],
      lighting3d: {
        keyColor: 0xe0f2fe,
        keyIntensity: 0.96,
        ambientColor: 0x0e7490,
        ambientIntensity: 0.20,
        rimColor: 0x22d3ee,
        rimIntensity: 0.30,
      },
      fx: {
        floorExtColor: '#041520',
        fallbackSky: ['#051d30', '#0c4a6e', '#0891b2'],
        beams: [
          { xOff: -260, botOff: -130, amp: 150, speed: 0.015, phase: 0, color: 'rgba(34, 211, 238, 0.10)', topW: 24, botW: 135 },
          { xOff: 260, botOff: 130, amp: 150, speed: 0.013, phase: 1.8, color: 'rgba(253, 224, 71, 0.07)', topW: 20, botW: 120 },
          { xOff: 0, botOff: 0, amp: 190, speed: 0.011, phase: 3.1, color: 'rgba(103, 232, 249, 0.07)', topW: 22, botW: 140 },
        ],
        moteKind: 'bubbles',
        rimGlow: 'rgba(34, 211, 238, 0.30)',
        guideStroke: 'rgba(34, 211, 238, 0.36)',
        guideGlow: '#22d3ee',
      },
    },
    {
      id: 'charlotte_studio',
      name: "Studio Solaire d'Apollon",
      character: 'Charlotte · Apollon',
      subtitle: 'Terrasse K-Pop Dorée & Miroirs Synchronisés',
      bgSrc: 'assets/stage_charlotte_studio.webp',
      bgFallbackSrc: 'assets/stage_charlotte_studio.jpg',
      accent: '#f59e0b',
      previewColors: ['#7c2d12', '#f59e0b', '#fef08a'],
      lighting3d: {
        keyColor: 0xfff3d6,
        keyIntensity: 1.02,
        ambientColor: 0xfde68a,
        ambientIntensity: 0.22,
        rimColor: 0xfb923c,
        rimIntensity: 0.26,
      },
      fx: {
        floorExtColor: '#160d0a',
        fallbackSky: ['#431407', '#b45309', '#f59e0b'],
        beams: [
          { xOff: -290, botOff: -110, amp: 190, speed: 0.018, phase: 0.2, color: 'rgba(253, 224, 71, 0.10)', topW: 20, botW: 125 },
          { xOff: 290, botOff: 110, amp: 190, speed: 0.016, phase: 1.9, color: 'rgba(251, 146, 60, 0.10)', topW: 20, botW: 125 },
          { xOff: 0, botOff: 0, amp: 220, speed: 0.012, phase: 1.1, color: 'rgba(254, 249, 195, 0.07)', topW: 18, botW: 135 },
        ],
        moteKind: 'sunsparkles',
        rimGlow: 'rgba(251, 191, 36, 0.30)',
        guideStroke: 'rgba(251, 191, 36, 0.36)',
        guideGlow: '#fbbf24',
      },
    },
    {
      id: 'damasus_underworld',
      name: "Faille d'Hadès",
      character: 'Damasus · Hadès',
      subtitle: 'Barrière Brisée & Nécropole des Spectres Blancs',
      bgSrc: 'assets/stage_damasus_underworld.webp',
      bgFallbackSrc: 'assets/stage_damasus_underworld.jpg',
      accent: '#a78bfa',
      previewColors: ['#090714', '#4c1d95', '#e2e8f0'],
      lighting3d: {
        keyColor: 0xe2e8f0,
        keyIntensity: 0.88,
        ambientColor: 0x3b0764,
        ambientIntensity: 0.20,
        rimColor: 0xa78bfa,
        rimIntensity: 0.34,
      },
      fx: {
        floorExtColor: '#07040f',
        fallbackSky: ['#090514', '#2e1065', '#4c1d95'],
        beams: [
          { xOff: -270, botOff: -120, amp: 160, speed: 0.014, phase: 0.5, color: 'rgba(167, 139, 250, 0.10)', topW: 18, botW: 120 },
          { xOff: 270, botOff: 120, amp: 160, speed: 0.016, phase: 2.3, color: 'rgba(226, 232, 240, 0.08)', topW: 16, botW: 115 },
          { xOff: 0, botOff: 0, amp: 110, speed: 0.011, phase: 0, color: 'rgba(192, 132, 252, 0.08)', topW: 20, botW: 130 },
        ],
        moteKind: 'wisps',
        rimGlow: 'rgba(167, 139, 250, 0.28)',
        guideStroke: 'rgba(167, 139, 250, 0.36)',
        guideGlow: '#a78bfa',
      },
    },
  ];

  const STAGE_MAP = Object.create(null);
  for (let i = 0; i < STAGES.length; i++) {
    STAGE_MAP[STAGES[i].id] = STAGES[i];
  }

  function getWorldBounds() {
    const worldX = C.WORLD_LEFT - 120;
    const worldW = C.WORLD_RIGHT - C.WORLD_LEFT + 240;
    const worldTop = -260;
    const worldBot = C.GROUND_Y + 260;
    const worldH = worldBot - worldTop;
    const centerX = (C.STAGE_LEFT + C.STAGE_RIGHT) * 0.5;
    return { worldX, worldW, worldTop, worldBot, worldH, centerX, groundY: C.GROUND_Y };
  }

  function drawSpotlight(ctx, topX, topY, botX, botY, color, topHalf = 16, botHalf = 95) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(topX - topHalf, topY);
    ctx.lineTo(topX + topHalf, topY);
    ctx.lineTo(botX + botHalf, botY);
    ctx.lineTo(botX - botHalf, botY);
    ctx.closePath();
    ctx.fill();
  }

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

  function drawHeart(ctx, x, y, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.35);
    ctx.bezierCurveTo(-size * 0.9, -size * 0.35, -size * 0.55, -size * 1.05, 0, -size * 0.45);
    ctx.bezierCurveTo(size * 0.55, -size * 1.05, size * 0.9, -size * 0.35, 0, size * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawThemedMotes(ctx, kind, b, frame) {
    const { worldX, worldW, groundY } = b;
    ctx.save();

    if (kind === 'concert') {
      for (let i = 0; i < 12; i++) {
        const px = worldX + 180 + ((i * 173 + frame * (0.28 + (i % 3) * 0.12)) % (worldW - 360));
        const py = 50 + ((i * 67) % 270) + Math.sin(frame * 0.04 + i) * 14;
        ctx.globalAlpha = 0.22 + 0.18 * Math.sin(frame * 0.06 + i * 1.7);
        if (i % 3 === 0) {
          drawHeart(ctx, px, py, 7 + (i % 3) * 2, '#f472b6');
        } else {
          drawFourPointStar(ctx, px, py, 4 + (i % 4) * 1.5, i % 2 === 0 ? '#fbcfe8' : '#38bdf8');
        }
      }
    } else if (kind === 'fireflies') {
      for (let i = 0; i < 16; i++) {
        const px = worldX + 160 + ((i * 157 + frame * (0.22 + (i % 3) * 0.1)) % (worldW - 320));
        const py = 80 + ((i * 73) % 320) + Math.sin(frame * 0.045 + i * 1.3) * 18;
        const pulse = 0.25 + 0.35 * Math.sin(frame * 0.07 + i * 1.9);
        const r = 2.5 + (i % 3) * 1.2;
        ctx.globalAlpha = pulse * 0.45;
        ctx.fillStyle = i % 3 === 0 ? '#fbbf24' : '#34d399';
        ctx.beginPath();
        ctx.arc(px, py, r * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = pulse + 0.25;
        ctx.fillStyle = '#ecfdf5';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'bubbles') {
      for (let i = 0; i < 16; i++) {
        const px = worldX + 160 + ((i * 163) % (worldW - 320)) + Math.sin(frame * 0.03 + i) * 16;
        const py = groundY - 20 - ((frame * (0.45 + (i % 4) * 0.18) + i * 59) % 440);
        const r = 3 + (i % 4) * 1.8;
        ctx.globalAlpha = 0.26 + 0.14 * Math.sin(frame * 0.05 + i);
        ctx.strokeStyle = i % 3 === 0 ? '#fde047' : '#a5f3fc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.beginPath();
        ctx.arc(px - r * 0.3, py - r * 0.3, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'sunsparkles') {
      for (let i = 0; i < 14; i++) {
        const px = worldX + 170 + ((i * 179 + frame * (0.24 + (i % 3) * 0.1)) % (worldW - 340));
        const py = 55 + ((i * 67) % 300) + Math.sin(frame * 0.035 + i * 1.4) * 12;
        ctx.globalAlpha = 0.24 + 0.22 * Math.sin(frame * 0.065 + i * 1.6);
        drawFourPointStar(ctx, px, py, 4.5 + (i % 4) * 1.6, i % 2 === 0 ? '#fef08a' : '#fb923c');
      }
    } else if (kind === 'wisps') {
      for (let i = 0; i < 16; i++) {
        const px = worldX + 160 + ((i * 171 + frame * 0.2) % (worldW - 320)) + Math.sin(frame * 0.035 + i) * 14;
        const py = groundY - 15 - ((frame * (0.42 + (i % 3) * 0.18) + i * 61) % 430);
        const r = 2.5 + (i % 3) * 1.4;
        ctx.globalAlpha = 0.22 + 0.20 * Math.sin(frame * 0.06 + i * 1.5);
        ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#c4b5fd';
        ctx.beginPath();
        ctx.arc(px, py, r * 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, r * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function drawBoundaryGuides(ctx, groundY, strokeColor, glowColor, frame) {
    const pulse = 0.6 + 0.4 * Math.sin(frame * 0.06);
    const xs = [C.STAGE_LEFT, C.STAGE_RIGHT];

    ctx.save();
    for (let i = 0; i < xs.length; i++) {
      const bx = xs[i];
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(bx, groundY - 210);
      ctx.lineTo(bx, groundY);
      ctx.stroke();
      ctx.setLineDash([]);
      drawFourPointStar(ctx, bx, groundY - 16, 6 + pulse * 2.5, glowColor);
    }
    ctx.restore();
  }

  const _rimGlowCache = new WeakMap();

  function getCachedRimGlow(ctx, stageId, rimColor, groundY) {
    let byStage = _rimGlowCache.get(ctx);
    if (!byStage) {
      byStage = Object.create(null);
      _rimGlowCache.set(ctx, byStage);
    }
    let grad = byStage[stageId];
    if (!grad) {
      grad = ctx.createLinearGradient(0, groundY - 4, 0, groundY + 28);
      grad.addColorStop(0, rimColor);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      byStage[stageId] = grad;
    }
    return grad;
  }

  function resolveStageImage(stageId, assets) {
    if (!assets) return null;
    if (typeof assets.getStageImage === 'function') {
      return assets.getStageImage(stageId);
    }
    if (assets.stageBgs && assets.stageBgs[stageId]) {
      return assets.stageBgs[stageId];
    }
    if (stageId === 'sonya_concert' && assets.stageBg) {
      return assets.stageBg;
    }
    return null;
  }

  function drawIllustratedStage(ctx, stage, frame, assets) {
    const b = getWorldBounds();
    const { worldX, worldW, worldTop, centerX, groundY } = b;
    const fx = stage.fx;

    const bgImg = resolveStageImage(stage.id, assets);
    const fallbackBg = assets && assets.stageBg;
    const drawImg = bgImg && bgImg.ready ? bgImg : fallbackBg && fallbackBg.ready ? fallbackBg : null;

    if (drawImg) {
      // Meme cadrage & alignement exact au sol que la premiere scene originale (stage_bg.jpg)
      const bgDrawH = (groundY - worldTop) / 0.85;
      ctx.drawImage(drawImg, worldX, worldTop, worldW, bgDrawH);

      // Prolongation propre du sol reflechissant en bas en cas de grand dezoom
      ctx.fillStyle = fx.floorExtColor;
      ctx.fillRect(worldX, worldTop + bgDrawH - 2, worldW, 300);
    } else {
      // Simple degrade de secours pendant le chargement initial de l'image (ou tests headless Node)
      const sky = ctx.createLinearGradient(0, worldTop, 0, groundY);
      sky.addColorStop(0, fx.fallbackSky[0]);
      sky.addColorStop(0.55, fx.fallbackSky[1]);
      sky.addColorStop(1, fx.fallbackSky[2]);
      ctx.fillStyle = sky;
      ctx.fillRect(worldX, worldTop, worldW, groundY - worldTop);

      ctx.fillStyle = fx.floorExtColor;
      ctx.fillRect(worldX, groundY, worldW, 300);
    }

    // Subtils faisceaux lumineux animes harmonises avec le decor illustre
    ctx.save();
    for (let i = 0; i < fx.beams.length; i++) {
      const bm = fx.beams[i];
      const sweep = Math.sin(frame * bm.speed + bm.phase) * bm.amp;
      drawSpotlight(
        ctx,
        centerX + bm.xOff,
        worldTop,
        centerX + bm.botOff + sweep,
        groundY + 22,
        bm.color,
        bm.topW,
        bm.botW
      );
    }

    // Particules d'ambiance discretes propres au personnage
    drawThemedMotes(ctx, fx.moteKind, b, frame);

    // Reflet lumineux subtil sur la ligne du sol (degrade mis en cache)
    ctx.fillStyle = getCachedRimGlow(ctx, stage.id, fx.rimGlow, groundY);
    ctx.fillRect(worldX, groundY, worldW, 28);

    // Reperes discrets des limites gauche/droite de l'arene
    drawBoundaryGuides(ctx, groundY, fx.guideStroke, fx.guideGlow, frame);
    ctx.restore();
  }

  // =========================================================================
  // DISPATCH PRINCIPAL : SF.drawStage(ctx, stageId, W, H, frame, assets)
  // =========================================================================
  function drawStage(ctx, stageId, W, H, frame, assets) {
    const f = typeof frame === 'number' ? frame : 0;
    const stage = STAGE_MAP[stageId] || STAGES[0];
    ctx.save();
    drawIllustratedStage(ctx, stage, f, assets);
    ctx.restore();
  }

  root.SF = root.SF || {};
  root.SF.STAGES = STAGES;
  root.SF.STAGE_MAP = STAGE_MAP;
  root.SF.drawStage = drawStage;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { STAGES, STAGE_MAP, drawStage };
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
