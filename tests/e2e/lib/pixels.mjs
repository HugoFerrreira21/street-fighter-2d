import sharp from 'sharp';

/**
 * Decodes a PNG screenshot buffer into raw RGBA stats for opaque-box 3D assertions.
 */
export async function analyzePngStats(pngBuffer) {
  const { data, info } = await sharp(pngBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = info.width * info.height;
  let sumLuma = 0;
  let sumSqLuma = 0;
  let minLuma = 255;
  let maxLuma = 0;
  let highWhiteCount = 0;
  const buckets = new Set();

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sumLuma += luma;
    sumSqLuma += luma * luma;
    if (luma < minLuma) minLuma = luma;
    if (luma > maxLuma) maxLuma = luma;
    if (r > 250 && g > 250 && b > 250) highWhiteCount++;
    buckets.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
  }

  const meanLuma = sumLuma / Math.max(1, totalPixels);
  const variance = Math.max(0, sumSqLuma / Math.max(1, totalPixels) - meanLuma * meanLuma);

  return {
    width: info.width,
    height: info.height,
    meanLuma,
    stddevLuma: Math.sqrt(variance),
    minLuma,
    maxLuma,
    distinctBuckets: buckets.size,
    highWhiteRatio: highWhiteCount / Math.max(1, totalPixels),
  };
}

/**
 * Computes Mean Absolute Error [0..255] across RGB channels between two PNG screenshots.
 */
export async function computePngMAE(pngA, pngB) {
  const imgA = await sharp(pngA).resize(320, 180).removeAlpha().raw().toBuffer();
  const imgB = await sharp(pngB).resize(320, 180).removeAlpha().raw().toBuffer();

  let totalDiff = 0;
  for (let i = 0; i < imgA.length; i++) {
    totalDiff += Math.abs(imgA[i] - imgB[i]);
  }
  return totalDiff / Math.max(1, imgA.length);
}

/**
 * Inspects a cropped region of a PNG (e.g., upper fighter/face band of #webgl-canvas).
 */
export async function analyzeCropWhiteSaturation(pngBuffer, { leftFrac, topFrac, widthFrac, heightFrac }) {
  const meta = await sharp(pngBuffer).metadata();
  const w = meta.width || 960;
  const h = meta.height || 540;
  const extractOpts = {
    left: Math.max(0, Math.floor(w * leftFrac)),
    top: Math.max(0, Math.floor(h * topFrac)),
    width: Math.max(1, Math.floor(w * widthFrac)),
    height: Math.max(1, Math.floor(h * heightFrac)),
  };
  const cropped = await sharp(pngBuffer).extract(extractOpts).png().toBuffer();
  return analyzePngStats(cropped);
}

/**
 * Reads transparent 2D HUD canvas pixel metrics directly in the 960x540 logical space.
 * This never touches WebGL buffers (2D canvas always retains ImageData).
 */
export async function readHudCanvasMetrics(page) {
  return page.evaluate(() => {
    const hud = document.getElementById('hud-canvas');
    if (!(hud instanceof HTMLCanvasElement)) {
      throw new Error('#hud-canvas missing');
    }
    const ctx = hud.getContext('2d');
    if (!ctx) {
      throw new Error('Could not get 2D context for #hud-canvas');
    }
    const W = hud.width || 960;
    const H = hud.height || 540;
    const img = ctx.getImageData(0, 0, W, H).data;

    function scanRegion(x0, y0, x1, y1) {
      let nonZeroAlpha = 0;
      let brightAlpha = 0;
      let maxAlpha = 0;
      let greenDominant = 0;
      let redDominant = 0;
      let yellowDominant = 0;
      let blueDominant = 0;
      let purpleDominant = 0;
      let hash = 2166136261;

      const minX = Math.max(0, Math.floor(x0));
      const minY = Math.max(0, Math.floor(y0));
      const maxX = Math.min(W, Math.ceil(x1));
      const maxY = Math.min(H, Math.ceil(y1));

      for (let y = minY; y < maxY; y++) {
        for (let x = minX; x < maxX; x++) {
          const idx = (y * W + x) * 4;
          const r = img[idx];
          const g = img[idx + 1];
          const b = img[idx + 2];
          const a = img[idx + 3];
          if (a > 0) nonZeroAlpha++;
          if (a > 180) brightAlpha++;
          if (a > maxAlpha) maxAlpha = a;

          if (a > 120) {
            if (g > 170 && r < 90 && b < 130) greenDominant++;
            if (r > 190 && g < 100 && b < 110) redDominant++;
            if (r > 200 && g > 170 && b < 90) yellowDominant++;
            if (b > 190 && r < 140) blueDominant++;
            if (r > 140 && b > 190 && g < 140) purpleDominant++;
          }

          if ((x & 1) === 0 && (y & 1) === 0) {
            hash ^= ((r >> 3) << 12) | ((g >> 3) << 6) | ((b >> 3) << 1) | (a > 128 ? 1 : 0);
            hash = Math.imul(hash, 16777619) >>> 0;
          }
        }
      }
      return {
        nonZeroAlpha,
        brightAlpha,
        maxAlpha,
        greenDominant,
        redDominant,
        yellowDominant,
        blueDominant,
        purpleDominant,
        hash,
      };
    }

    // Measure colored (non-dark-background) horizontal span inside P1/P2 health bars
    // Background of empty bar is #120b24 (r=18, g=11, b=36) and delayed damage trail is #ef4444 (r=239, g=68, b=68)
    function measureHealthFillSpan(x0, x1, yMid) {
      let coloredCols = 0;
      for (let x = x0; x < x1; x++) {
        const idx = (yMid * W + x) * 4;
        const r = img[idx];
        const g = img[idx + 1];
        const b = img[idx + 2];
        const a = img[idx + 3];
        const isDelayedRed = r > 190 && g < 100 && b < 100;
        if (a > 200 && !isDelayedRed && (r > 48 || g > 48 || b > 64)) {
          coloredCols++;
        }
      }
      return coloredCols;
    }

    return {
      width: W,
      height: H,
      centerStrip: scanRegion(300, 200, 660, 360),
      timerBox: scanRegion(446, 16, 514, 60),
      timerDigits: scanRegion(460, 24, 500, 54),
      p1Bar: scanRegion(71, 22, 436, 46),
      p2Bar: scanRegion(524, 22, 889, 46),
      p1FillCols: measureHealthFillSpan(75, 432, 34),
      p2FillCols: measureHealthFillSpan(528, 885, 34),
      p1UnderBar: scanRegion(71, 48, 436, 102),
      p2UnderBar: scanRegion(524, 48, 889, 102),
      p1SuperBar: scanRegion(28, 505, 288, 528),
      p2SuperBar: scanRegion(672, 505, 932, 528),
      superBannerStrip: scanRegion(100, 92, 860, 130),
      trainingBadge: scanRegion(412, 66, 548, 86),
      trainingInputs: scanRegion(12, 98, 126, 420),
      trainingFrameData: scanRegion(296, 468, 664, 534),
      arenaBoxes: scanRegion(140, 140, 820, 464),
    };
  });
}
