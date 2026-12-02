#!/usr/bin/env node
'use strict';

/**
 * Optimise les assets du projet street-fighter-2d sans ecraser les sources :
 *  1. Extrait uniquement les 19 clips utilises (et les 52 os VRM + root) de
 *     assets/animations/ual_standard.gltf -> assets/animations/ual_combat.glb
 *  2. Convertit les 5 decors (.jpg) et les portraits (.png) en WebP via ffmpeg
 *  3. Compresse les textures PNG embarquees des VRM (max 1024px, WebP via EXT_texture_webp)
 *     en assets/models/*.opt.vrm
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

const NEEDED_CLIPS = new Set([
  'Sword_Idle',
  'Idle_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Sprint_Loop',
  'Crouch_Idle_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
  'Roll',
  'Punch_Jab',
  'Punch_Cross',
  'Sword_Attack',
  'Spell_Simple_Shoot',
  'Push_Loop',
  'Hit_Chest',
  'Hit_Head',
  'Death01',
  'Dance_Loop',
]);

const MAPPED_UAL_BONES = new Set([
  'DEF-hips',
  'DEF-spine.001',
  'DEF-spine.002',
  'DEF-spine.003',
  'DEF-neck',
  'DEF-head',
  'DEF-shoulder.L',
  'DEF-upper_arm.L',
  'DEF-forearm.L',
  'DEF-hand.L',
  'DEF-shoulder.R',
  'DEF-upper_arm.R',
  'DEF-forearm.R',
  'DEF-hand.R',
  'DEF-thigh.L',
  'DEF-shin.L',
  'DEF-foot.L',
  'DEF-toe.L',
  'DEF-thigh.R',
  'DEF-shin.R',
  'DEF-foot.R',
  'DEF-toe.R',
  'DEF-thumb.01.L',
  'DEF-thumb.02.L',
  'DEF-thumb.03.L',
  'DEF-f_index.01.L',
  'DEF-f_index.02.L',
  'DEF-f_index.03.L',
  'DEF-f_middle.01.L',
  'DEF-f_middle.02.L',
  'DEF-f_middle.03.L',
  'DEF-f_ring.01.L',
  'DEF-f_ring.02.L',
  'DEF-f_ring.03.L',
  'DEF-f_pinky.01.L',
  'DEF-f_pinky.02.L',
  'DEF-f_pinky.03.L',
  'DEF-thumb.01.R',
  'DEF-thumb.02.R',
  'DEF-thumb.03.R',
  'DEF-f_index.01.R',
  'DEF-f_index.02.R',
  'DEF-f_index.03.R',
  'DEF-f_middle.01.R',
  'DEF-f_middle.02.R',
  'DEF-f_middle.03.R',
  'DEF-f_ring.01.R',
  'DEF-f_ring.02.R',
  'DEF-f_ring.03.R',
  'DEF-f_pinky.01.R',
  'DEF-f_pinky.02.R',
  'DEF-f_pinky.03.R',
]);

function pad4(n) {
  return (n + 3) & ~3;
}

function buildGlb(jsonObj, binBuf) {
  let jsonStr = JSON.stringify(jsonObj);
  let jsonBytes = Buffer.from(jsonStr, 'utf8');
  const jsonPadLen = pad4(jsonBytes.length);
  if (jsonPadLen > jsonBytes.length) {
    const pad = Buffer.alloc(jsonPadLen - jsonBytes.length, 0x20); // spaces
    jsonBytes = Buffer.concat([jsonBytes, pad]);
  }

  let binPadded = binBuf;
  const binPadLen = pad4(binBuf.length);
  if (binPadLen > binBuf.length) {
    binPadded = Buffer.concat([binBuf, Buffer.alloc(binPadLen - binBuf.length, 0)]);
  }

  const totalLen = 12 + 8 + jsonBytes.length + 8 + binPadded.length;
  const out = Buffer.alloc(totalLen);
  // Header
  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  // JSON chunk
  out.writeUInt32LE(jsonBytes.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonBytes.copy(out, 20);
  // BIN chunk
  const binOff = 20 + jsonBytes.length;
  out.writeUInt32LE(binPadded.length, binOff);
  out.writeUInt32LE(0x004e4942, binOff + 4); // 'BIN\0'
  binPadded.copy(out, binOff + 8);
  return out;
}

function parseGlb(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error('Not a valid GLB file');
  }
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) throw new Error('Expected JSON chunk first');
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOff);
  const bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
  return { json, bin };
}

function optimizeAnimationLibrary() {
  const srcGltfPath = path.join(ROOT, 'assets', 'animations', 'ual_standard.gltf');
  const srcBinPath = path.join(ROOT, 'assets', 'animations', 'AnimationLibrary_Godot_Standard.bin');
  const outGlbPath = path.join(ROOT, 'assets', 'animations', 'ual_combat.glb');

  const gltf = JSON.parse(fs.readFileSync(srcGltfPath, 'utf8'));
  const srcBin = fs.readFileSync(srcBinPath);

  // Strip mesh/skin references from nodes so the skeleton hierarchy stays intact with 0 geometry
  const cleanNodes = gltf.nodes.map((node) => {
    const copy = {};
    if (node.name !== undefined) copy.name = node.name;
    if (node.children !== undefined) copy.children = node.children.slice();
    if (node.translation !== undefined) copy.translation = node.translation;
    if (node.rotation !== undefined) copy.rotation = node.rotation;
    if (node.scale !== undefined) copy.scale = node.scale;
    if (node.matrix !== undefined) copy.matrix = node.matrix;
    return copy;
  });

  const newBufferViews = [];
  const newAccessors = [];
  const binChunks = [];
  let binOffset = 0;

  const accessorMap = new Map(); // oldIdx -> newIdx

  function copyAccessor(oldIdx) {
    if (accessorMap.has(oldIdx)) return accessorMap.get(oldIdx);
    const oldAcc = gltf.accessors[oldIdx];
    const oldBv = gltf.bufferViews[oldAcc.bufferView];
    const byteOffset = (oldBv.byteOffset || 0) + (oldAcc.byteOffset || 0);
    const compSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const typeCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
    const elemSize = compSizes[oldAcc.componentType] * typeCounts[oldAcc.type];
    const byteLength = oldAcc.count * elemSize;

    // Align to 4 bytes
    const alignedOffset = pad4(binOffset);
    if (alignedOffset > binOffset) {
      binChunks.push(Buffer.alloc(alignedOffset - binOffset, 0));
      binOffset = alignedOffset;
    }

    let slice;
    if (oldBv.byteStride && oldBv.byteStride > elemSize) {
      slice = Buffer.alloc(byteLength);
      for (let i = 0; i < oldAcc.count; i++) {
        srcBin.copy(slice, i * elemSize, byteOffset + i * oldBv.byteStride, byteOffset + i * oldBv.byteStride + elemSize);
      }
    } else {
      slice = Buffer.from(srcBin.subarray(byteOffset, byteOffset + byteLength));
    }

    const bvIdx = newBufferViews.length;
    newBufferViews.push({
      buffer: 0,
      byteOffset: binOffset,
      byteLength: slice.length,
    });
    binChunks.push(slice);
    binOffset += slice.length;

    const newAcc = {
      bufferView: bvIdx,
      componentType: oldAcc.componentType,
      count: oldAcc.count,
      type: oldAcc.type,
    };
    if (oldAcc.min) newAcc.min = oldAcc.min;
    if (oldAcc.max) newAcc.max = oldAcc.max;
    if (oldAcc.normalized) newAcc.normalized = true;

    const newIdx = newAccessors.length;
    newAccessors.push(newAcc);
    accessorMap.set(oldIdx, newIdx);
    return newIdx;
  }

  const newAnimations = [];
  for (const anim of gltf.animations || []) {
    if (!NEEDED_CLIPS.has(anim.name)) continue;

    const newChannels = [];
    const newSamplers = [];
    const samplerMap = new Map();

    for (const ch of anim.channels) {
      const nodeIdx = ch.target && ch.target.node;
      const prop = ch.target && ch.target.path;
      if (nodeIdx === undefined) continue;
      const nodeName = cleanNodes[nodeIdx] && cleanNodes[nodeIdx].name;
      if (!nodeName || !MAPPED_UAL_BONES.has(nodeName)) continue;

      // Only keep quaternion rotations on mapped bones + translation on DEF-hips
      const keep = prop === 'rotation' || (prop === 'translation' && nodeName === 'DEF-hips');
      if (!keep) continue;

      let newSamplerIdx = samplerMap.get(ch.sampler);
      if (newSamplerIdx === undefined) {
        const oldS = anim.samplers[ch.sampler];
        newSamplerIdx = newSamplers.length;
        newSamplers.push({
          input: copyAccessor(oldS.input),
          interpolation: oldS.interpolation || 'LINEAR',
          output: copyAccessor(oldS.output),
        });
        samplerMap.set(ch.sampler, newSamplerIdx);
      }

      newChannels.push({
        sampler: newSamplerIdx,
        target: { node: nodeIdx, path: prop },
      });
    }

    newAnimations.push({
      name: anim.name,
      channels: newChannels,
      samplers: newSamplers,
    });
  }

  const combinedBin = Buffer.concat(binChunks);
  const outJson = {
    asset: { version: '2.0', generator: 'street-fighter-2d optimize_assets.js' },
    scene: gltf.scene || 0,
    scenes: gltf.scenes,
    nodes: cleanNodes,
    buffers: [{ byteLength: combinedBin.length }],
    bufferViews: newBufferViews,
    accessors: newAccessors,
    animations: newAnimations,
  };

  const glb = buildGlb(outJson, combinedBin);
  fs.writeFileSync(outGlbPath, glb);

  const origBytes = fs.statSync(srcGltfPath).size + fs.statSync(srcBinPath).size;
  console.log(
    `[ANIM] ual_standard.gltf+bin (${(origBytes / 1024).toFixed(0)} KB) -> ual_combat.glb (${(glb.length / 1024).toFixed(0)} KB) [${newAnimations.length} clips, -${(100 - (glb.length / origBytes) * 100).toFixed(1)}%]`
  );
}

function convertImageToWebP(srcPath, dstPath, quality = 84, maxDim = null) {
  const args = ['-y', '-loglevel', 'error', '-i', srcPath];
  if (maxDim) {
    args.push('-vf', `scale='min(${maxDim},iw)':'min(${maxDim},ih)':force_original_aspect_ratio=decrease`);
  }
  args.push('-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', dstPath);
  execFileSync('ffmpeg', args, { stdio: 'pipe' });
}

function optimize2DImages() {
  const jobs = [
    { src: 'assets/stage_bg.jpg', dst: 'assets/stage_bg.webp', q: 82 },
    { src: 'assets/stage_yu_forest.jpg', dst: 'assets/stage_yu_forest.webp', q: 82 },
    { src: 'assets/stage_alivia_sanctuary.jpg', dst: 'assets/stage_alivia_sanctuary.webp', q: 82 },
    { src: 'assets/stage_charlotte_studio.jpg', dst: 'assets/stage_charlotte_studio.webp', q: 82 },
    { src: 'assets/stage_damasus_underworld.jpg', dst: 'assets/stage_damasus_underworld.webp', q: 82 },
    { src: 'assets/sprites/sonya_idle.png', dst: 'assets/sprites/sonya_idle.webp', q: 88 },
    { src: 'assets/sprites/charlotte_idle.png', dst: 'assets/sprites/charlotte_idle.webp', q: 88 },
    { src: 'assets/sprites/yu_idle.png', dst: 'assets/sprites/yu_idle.webp', q: 88 },
    { src: 'assets/sprites/ryu_idle.png', dst: 'assets/sprites/ryu_idle.webp', q: 88 },
    { src: 'assets/sprites/aaren_idle.png', dst: 'assets/sprites/aaren_idle.webp', q: 88 },
  ];

  let totalIn = 0;
  let totalOut = 0;
  for (const job of jobs) {
    const absSrc = path.join(ROOT, job.src);
    const absDst = path.join(ROOT, job.dst);
    if (!fs.existsSync(absSrc)) continue;
    convertImageToWebP(absSrc, absDst, job.q);
    const inSz = fs.statSync(absSrc).size;
    const outSz = fs.statSync(absDst).size;
    totalIn += inSz;
    totalOut += outSz;
    console.log(
      `[IMG] ${job.src} (${(inSz / 1024).toFixed(0)} KB) -> ${job.dst} (${(outSz / 1024).toFixed(0)} KB, -${(100 - (outSz / inSz) * 100).toFixed(1)}%)`
    );
  }
  console.log(
    `[IMG TOTAL] ${(totalIn / 1024).toFixed(0)} KB -> ${(totalOut / 1024).toFixed(0)} KB (-${(100 - (totalOut / totalIn) * 100).toFixed(1)}%)`
  );
}

function optimizeVrmModel(relSrc, relDst, maxTexDim = 1024, quality = 82) {
  const absSrc = path.join(ROOT, relSrc);
  const absDst = path.join(ROOT, relDst);
  if (!fs.existsSync(absSrc)) return;

  const origBuf = fs.readFileSync(absSrc);
  const { json, bin } = parseGlb(origBuf);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vrm-opt-'));
  try {
    // Map each image bufferView to its compressed WebP replacement
    const bvReplacements = new Map(); // bvIdx -> Buffer
    const webpImageIndices = new Set();

    const images = json.images || [];
    for (let i = 0; i < images.length; i++) {
      const im = images[i];
      if (im.bufferView === undefined) continue;
      const bv = json.bufferViews[im.bufferView];
      const raw = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
      const ext = im.mimeType === 'image/jpeg' ? '.jpg' : '.png';
      const inFile = path.join(tmpDir, `img_${i}${ext}`);
      const outFile = path.join(tmpDir, `img_${i}.webp`);
      fs.writeFileSync(inFile, raw);
      convertImageToWebP(inFile, outFile, quality, maxTexDim);
      const webpBuf = fs.readFileSync(outFile);

      if (webpBuf.length < raw.length) {
        bvReplacements.set(im.bufferView, webpBuf);
        im.mimeType = 'image/webp';
        webpImageIndices.add(i);
      }
    }

    // Rebuild binary chunk cleanly with 4-byte alignment for every bufferView
    const newChunks = [];
    let cursor = 0;
    for (let i = 0; i < json.bufferViews.length; i++) {
      const bv = json.bufferViews[i];
      const aligned = pad4(cursor);
      if (aligned > cursor) {
        newChunks.push(Buffer.alloc(aligned - cursor, 0));
        cursor = aligned;
      }

      const data = bvReplacements.has(i)
        ? bvReplacements.get(i)
        : Buffer.from(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));

      bv.byteOffset = cursor;
      bv.byteLength = data.length;
      newChunks.push(data);
      cursor += data.length;
    }

    const newBin = Buffer.concat(newChunks);
    if (json.buffers && json.buffers[0]) {
      json.buffers[0].byteLength = newBin.length;
    }

    // Declare EXT_texture_webp on textures pointing to WebP images
    if (webpImageIndices.size > 0) {
      json.extensionsUsed = Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [];
      if (!json.extensionsUsed.includes('EXT_texture_webp')) {
        json.extensionsUsed.push('EXT_texture_webp');
      }
      for (const tex of json.textures || []) {
        if (tex.source !== undefined && webpImageIndices.has(tex.source)) {
          tex.extensions = tex.extensions || {};
          tex.extensions.EXT_texture_webp = { source: tex.source };
        }
      }
    }

    const outGlb = buildGlb(json, newBin);
    fs.writeFileSync(absDst, outGlb);
    console.log(
      `[VRM] ${relSrc} (${(origBuf.length / 1e6).toFixed(2)} MB) -> ${relDst} (${(outGlb.length / 1e6).toFixed(2)} MB, -${(100 - (outGlb.length / origBuf.length) * 100).toFixed(1)}%)`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function main() {
  optimizeAnimationLibrary();
  optimize2DImages();
  optimizeVrmModel('assets/models/SonyaV2.vrm', 'assets/models/SonyaV2.opt.vrm', 1024, 82);
  optimizeVrmModel('assets/models/CharlotteV1.vrm', 'assets/models/CharlotteV1.opt.vrm', 1024, 82);
  optimizeVrmModel('assets/models/CharlesV1.vrm', 'assets/models/CharlesV1.opt.vrm', 1024, 82);
  optimizeVrmModel('assets/models/YUV1.vrm', 'assets/models/YUV1.opt.vrm', 1024, 82);
  optimizeVrmModel('assets/models/Aaren.vrm', 'assets/models/Aaren.opt.vrm', 1024, 82);
}

main();
