#!/usr/bin/env node
/**
 * Asset optimization pipeline for street-fighter-2d (M4):
 *  1. Extracts 19 UAL combat clips (52 Rigify bones) -> public/assets/animations/ual_combat.glb (Meshopt)
 *  2. Converts 4 character portraits -> public/assets/sprites/*_idle.webp (WebP)
 *  3. Optimizes 5 VRM 1.0 fighters -> public/assets/models/*.opt.vrm
 *     (WebP max 1024px + Meshopt + KHR_mesh_quantization, NO Draco, preserves VRMC_vrm / VRMC_springBone / VRMC_materials_mtoon)
 *  4. Idempotently optimizes 6 FX GLBs in public/assets/models/*.glb (Meshopt)
 *  5. Optimizes 3 Blender 5.3 stage GLBs from assets_src/stages/*_raw.glb -> public/assets/stages/*.glb
 *     (WebP + Meshopt with cleanup: false so Spot_L/Spot_C/Spot_R anchor nodes are never stripped)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  NodeIO,
  Extension,
  ExtensionProperty,
  PropertyType,
  TextureChannel,
  TextureInfo,
} from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const FORCE = process.argv.includes('--force');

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

const RGBA_MASK =
  TextureChannel.R | TextureChannel.G | TextureChannel.B | TextureChannel.A;

// ============================================================================
// Custom @gltf-transform VRM 1.0 Extensions (VRMC_vrm, VRMC_springBone, MToon)
// ============================================================================

class VRMCVrmProp extends ExtensionProperty {
  static EXTENSION_NAME = 'VRMC_vrm';
  init() {
    this.extensionName = 'VRMC_vrm';
    this.propertyType = 'VRMCVrmProp';
    this.parentTypes = [PropertyType.ROOT];
    this._rawDef = null;
    this._nodeRefs = new Map();
  }
  getDefaults() {
    return Object.assign(super.getDefaults(), {
      thumbnailTexture: null,
      thumbnailTextureInfo: new TextureInfo(this.graph, 'thumbnailTextureInfo'),
    });
  }
  setThumbnailTexture(tex) {
    return this.setRef('thumbnailTexture', tex, { channels: RGBA_MASK });
  }
  getThumbnailTexture() {
    return this.getRef('thumbnailTexture');
  }
}

class VRMCVrmExtension extends Extension {
  static EXTENSION_NAME = 'VRMC_vrm';
  extensionName = 'VRMC_vrm';

  read(context) {
    const json = context.jsonDoc.json;
    const raw = json.extensions?.VRMC_vrm;
    if (!raw) return this;

    const prop = new VRMCVrmProp(this.document.getGraph());
    prop._rawDef = structuredClone(raw);

    const texDefs = json.textures || [];
    const thumbImgIdx = raw.meta?.thumbnailImage;
    if (typeof thumbImgIdx === 'number') {
      const texIdx = texDefs.findIndex((t) => t.source === thumbImgIdx);
      if (texIdx >= 0 && context.textures[texIdx]) {
        prop.setThumbnailTexture(context.textures[texIdx]);
      }
    }

    if (raw.humanoid?.humanBones) {
      for (const [boneName, boneDef] of Object.entries(raw.humanoid.humanBones)) {
        if (typeof boneDef?.node === 'number' && context.nodes[boneDef.node]) {
          prop._nodeRefs.set(`human:${boneName}`, context.nodes[boneDef.node]);
        }
      }
    }

    for (const group of ['preset', 'custom']) {
      const exprMap = raw.expressions?.[group];
      if (!exprMap || typeof exprMap !== 'object') continue;
      for (const [exprName, exprDef] of Object.entries(exprMap)) {
        const binds = exprDef?.morphTargetBinds || [];
        binds.forEach((bind, idx) => {
          if (typeof bind?.node === 'number' && context.nodes[bind.node]) {
            prop._nodeRefs.set(`expr:${group}:${exprName}:${idx}`, context.nodes[bind.node]);
          }
        });
      }
    }

    const fpAnns = raw.firstPerson?.meshAnnotations || [];
    fpAnns.forEach((ann, idx) => {
      if (typeof ann?.node === 'number' && context.nodes[ann.node]) {
        prop._nodeRefs.set(`fp:${idx}`, context.nodes[ann.node]);
      }
    });

    this.document.getRoot().setExtension('VRMC_vrm', prop);
    return this;
  }

  write(context) {
    const prop = this.document.getRoot().getExtension('VRMC_vrm');
    if (!prop || !prop._rawDef) return this;

    const out = structuredClone(prop._rawDef);
    const thumbTex = prop.getThumbnailTexture();
    if (thumbTex && context.imageIndexMap.has(thumbTex)) {
      out.meta = out.meta || {};
      out.meta.thumbnailImage = context.imageIndexMap.get(thumbTex);
    }

    if (out.humanoid?.humanBones) {
      for (const [boneName, boneDef] of Object.entries(out.humanoid.humanBones)) {
        const node = prop._nodeRefs.get(`human:${boneName}`);
        if (node && context.nodeIndexMap.has(node)) {
          boneDef.node = context.nodeIndexMap.get(node);
        }
      }
    }

    for (const group of ['preset', 'custom']) {
      const exprMap = out.expressions?.[group];
      if (!exprMap || typeof exprMap !== 'object') continue;
      for (const [exprName, exprDef] of Object.entries(exprMap)) {
        const binds = exprDef?.morphTargetBinds || [];
        binds.forEach((bind, idx) => {
          const node = prop._nodeRefs.get(`expr:${group}:${exprName}:${idx}`);
          if (node && context.nodeIndexMap.has(node)) {
            bind.node = context.nodeIndexMap.get(node);
          }
        });
      }
    }

    const fpAnns = out.firstPerson?.meshAnnotations || [];
    fpAnns.forEach((ann, idx) => {
      const node = prop._nodeRefs.get(`fp:${idx}`);
      if (node && context.nodeIndexMap.has(node)) {
        ann.node = context.nodeIndexMap.get(node);
      }
    });

    const json = context.jsonDoc.json;
    json.extensions = json.extensions || {};
    json.extensions.VRMC_vrm = out;
    return this;
  }
}

class VRMCSpringBoneProp extends ExtensionProperty {
  static EXTENSION_NAME = 'VRMC_springBone';
  init() {
    this.extensionName = 'VRMC_springBone';
    this.propertyType = 'VRMCSpringBoneProp';
    this.parentTypes = [PropertyType.ROOT];
    this._rawDef = null;
    this._nodeRefs = new Map();
  }
}

class VRMCSpringBoneExtension extends Extension {
  static EXTENSION_NAME = 'VRMC_springBone';
  extensionName = 'VRMC_springBone';

  read(context) {
    const json = context.jsonDoc.json;
    const raw = json.extensions?.VRMC_springBone;
    if (!raw) return this;

    const prop = new VRMCSpringBoneProp(this.document.getGraph());
    prop._rawDef = structuredClone(raw);

    (raw.colliders || []).forEach((col, i) => {
      if (typeof col?.node === 'number' && context.nodes[col.node]) {
        prop._nodeRefs.set(`col:${i}`, context.nodes[col.node]);
      }
    });

    (raw.springs || []).forEach((sp, si) => {
      if (typeof sp?.center === 'number' && context.nodes[sp.center]) {
        prop._nodeRefs.set(`center:${si}`, context.nodes[sp.center]);
      }
      (sp?.joints || []).forEach((jt, ji) => {
        if (typeof jt?.node === 'number' && context.nodes[jt.node]) {
          prop._nodeRefs.set(`joint:${si}:${ji}`, context.nodes[jt.node]);
        }
      });
    });

    this.document.getRoot().setExtension('VRMC_springBone', prop);
    return this;
  }

  write(context) {
    const prop = this.document.getRoot().getExtension('VRMC_springBone');
    if (!prop || !prop._rawDef) return this;

    const out = structuredClone(prop._rawDef);
    (out.colliders || []).forEach((col, i) => {
      const node = prop._nodeRefs.get(`col:${i}`);
      if (node && context.nodeIndexMap.has(node)) {
        col.node = context.nodeIndexMap.get(node);
      }
    });

    (out.springs || []).forEach((sp, si) => {
      const centerNode = prop._nodeRefs.get(`center:${si}`);
      if (centerNode && context.nodeIndexMap.has(centerNode)) {
        sp.center = context.nodeIndexMap.get(centerNode);
      }
      (sp?.joints || []).forEach((jt, ji) => {
        const node = prop._nodeRefs.get(`joint:${si}:${ji}`);
        if (node && context.nodeIndexMap.has(node)) {
          jt.node = context.nodeIndexMap.get(node);
        }
      });
    });

    const json = context.jsonDoc.json;
    json.extensions = json.extensions || {};
    json.extensions.VRMC_springBone = out;
    return this;
  }
}

const MTOON_TEX_SLOTS = [
  'shadeMultiplyTexture',
  'matcapTexture',
  'rimMultiplyTexture',
  'outlineWidthMultiplyTexture',
  'uvAnimationMaskTexture',
];

class VRMCMtoonMaterial extends ExtensionProperty {
  static EXTENSION_NAME = 'VRMC_materials_mtoon';
  init() {
    this.extensionName = 'VRMC_materials_mtoon';
    this.propertyType = 'VRMCMtoonMaterial';
    this.parentTypes = [PropertyType.MATERIAL];
    this._rawDef = null;
  }
  getDefaults() {
    const defaults = super.getDefaults();
    for (const slot of MTOON_TEX_SLOTS) {
      defaults[slot] = null;
      defaults[`${slot}Info`] = new TextureInfo(this.graph, `${slot}Info`);
    }
    return defaults;
  }
  setSlotTexture(slot, tex) {
    return this.setRef(slot, tex, { channels: RGBA_MASK });
  }
  getSlotTexture(slot) {
    return this.getRef(slot);
  }
  getSlotTextureInfo(slot) {
    return this.getRef(slot) ? this.getRef(`${slot}Info`) : null;
  }
}

class VRMCMaterialsMtoonExtension extends Extension {
  static EXTENSION_NAME = 'VRMC_materials_mtoon';
  extensionName = 'VRMC_materials_mtoon';

  read(context) {
    const json = context.jsonDoc.json;
    const matDefs = json.materials || [];

    matDefs.forEach((matDef, matIdx) => {
      const mtoonDef = matDef.extensions?.VRMC_materials_mtoon;
      if (!mtoonDef) return;
      const mat = context.materials[matIdx];
      if (!mat) return;

      const prop = new VRMCMtoonMaterial(this.document.getGraph());
      prop._rawDef = structuredClone(mtoonDef);

      for (const slot of MTOON_TEX_SLOTS) {
        const texInfoDef = mtoonDef[slot];
        if (texInfoDef && typeof texInfoDef.index === 'number') {
          const tex = context.textures[texInfoDef.index];
          if (tex) {
            prop.setSlotTexture(slot, tex);
            const ti = prop.getSlotTextureInfo(slot);
            if (ti) context.setTextureInfo(ti, texInfoDef);
          }
        }
      }

      mat.setExtension('VRMC_materials_mtoon', prop);
    });

    return this;
  }

  write(context) {
    const json = context.jsonDoc.json;
    const matDefs = json.materials || [];

    this.document
      .getRoot()
      .listMaterials()
      .forEach((mat) => {
        const prop = mat.getExtension('VRMC_materials_mtoon');
        if (!prop || !prop._rawDef) return;
        const matIdx = context.materialIndexMap.get(mat);
        if (matIdx === undefined || !matDefs[matIdx]) return;

        const out = structuredClone(prop._rawDef);
        for (const slot of MTOON_TEX_SLOTS) {
          const tex = prop.getSlotTexture(slot);
          const ti = prop.getSlotTextureInfo(slot);
          if (tex && ti) {
            const newTexInfoDef = context.createTextureInfoDef(tex, ti);
            if (prop._rawDef[slot]?.extensions) {
              newTexInfoDef.extensions = structuredClone(prop._rawDef[slot].extensions);
            }
            out[slot] = newTexInfoDef;
          }
        }

        matDefs[matIdx].extensions = matDefs[matIdx].extensions || {};
        matDefs[matIdx].extensions.VRMC_materials_mtoon = out;
      });

    return this;
  }
}

// ============================================================================
// Helpers
// ============================================================================

function pad4(n) {
  return (n + 3) & ~3;
}

function buildGlbBytes(jsonObj, binBuf) {
  let jsonBytes = Buffer.from(JSON.stringify(jsonObj), 'utf8');
  const jsonPadLen = pad4(jsonBytes.length);
  if (jsonPadLen > jsonBytes.length) {
    jsonBytes = Buffer.concat([
      jsonBytes,
      Buffer.alloc(jsonPadLen - jsonBytes.length, 0x20),
    ]);
  }

  let binPadded = binBuf;
  const binPadLen = pad4(binBuf.length);
  if (binPadLen > binBuf.length) {
    binPadded = Buffer.concat([
      binBuf,
      Buffer.alloc(binPadLen - binBuf.length, 0),
    ]);
  }

  const totalLen = 12 + 8 + jsonBytes.length + 8 + binPadded.length;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0); // 'glTF'
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonBytes.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonBytes.copy(out, 20);
  const binOff = 20 + jsonBytes.length;
  out.writeUInt32LE(binPadded.length, binOff);
  out.writeUInt32LE(0x004e4942, binOff + 4); // 'BIN\0'
  binPadded.copy(out, binOff + 8);
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
}

function hasMeshoptExtension(doc) {
  return doc
    .getRoot()
    .listExtensionsUsed()
    .some((e) => e.extensionName === 'EXT_meshopt_compression');
}

// ============================================================================
// Pipelines
// ============================================================================

async function optimizeAnimationLibrary(io) {
  const srcGltfPath = path.join(ROOT, 'assets_src', 'animations', 'ual_standard.gltf');
  const srcBinPath = path.join(
    ROOT,
    'assets_src',
    'animations',
    'AnimationLibrary_Godot_Standard.bin'
  );
  const outGlbPath = path.join(ROOT, 'public', 'assets', 'animations', 'ual_combat.glb');

  if (!fs.existsSync(srcGltfPath) || !fs.existsSync(srcBinPath)) {
    console.warn('[ANIM] Missing ual_standard source files, skipping.');
    return;
  }
  fs.mkdirSync(path.dirname(outGlbPath), { recursive: true });

  const gltf = JSON.parse(fs.readFileSync(srcGltfPath, 'utf8'));
  const srcBin = fs.readFileSync(srcBinPath);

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
  const accessorMap = new Map();

  function copyAccessor(oldIdx) {
    if (accessorMap.has(oldIdx)) return accessorMap.get(oldIdx);
    const oldAcc = gltf.accessors[oldIdx];
    const oldBv = gltf.bufferViews[oldAcc.bufferView];
    const byteOffset = (oldBv.byteOffset || 0) + (oldAcc.byteOffset || 0);
    const compSizes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const typeCounts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
    const elemSize = compSizes[oldAcc.componentType] * typeCounts[oldAcc.type];
    const byteLength = oldAcc.count * elemSize;

    const alignedOffset = pad4(binOffset);
    if (alignedOffset > binOffset) {
      binChunks.push(Buffer.alloc(alignedOffset - binOffset, 0));
      binOffset = alignedOffset;
    }

    let slice;
    if (oldBv.byteStride && oldBv.byteStride > elemSize) {
      slice = Buffer.alloc(byteLength);
      for (let i = 0; i < oldAcc.count; i++) {
        srcBin.copy(
          slice,
          i * elemSize,
          byteOffset + i * oldBv.byteStride,
          byteOffset + i * oldBv.byteStride + elemSize
        );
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
      const nodeIdx = ch.target?.node;
      const prop = ch.target?.path;
      if (nodeIdx === undefined) continue;
      const nodeName = cleanNodes[nodeIdx]?.name;
      if (!nodeName || !MAPPED_UAL_BONES.has(nodeName)) continue;

      const keep =
        prop === 'rotation' || (prop === 'translation' && nodeName === 'DEF-hips');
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
    asset: { version: '2.0', generator: 'street-fighter-2d optimize_assets.mjs' },
    scene: gltf.scene || 0,
    scenes: gltf.scenes,
    nodes: cleanNodes,
    buffers: [{ byteLength: combinedBin.length }],
    bufferViews: newBufferViews,
    accessors: newAccessors,
    animations: newAnimations,
  };

  const rawGlb = buildGlbBytes(outJson, combinedBin);
  const doc = await io.readBinary(rawGlb);
  await doc.transform(
    meshopt({ encoder: MeshoptEncoder, level: 'medium', cleanup: false })
  );
  const optBin = await io.writeBinary(doc);
  fs.writeFileSync(outGlbPath, optBin);

  const origBytes = fs.statSync(srcGltfPath).size + fs.statSync(srcBinPath).size;
  console.log(
    `[ANIM] ual_standard -> ual_combat.glb (${(origBytes / 1024).toFixed(0)} KB -> ${(optBin.byteLength / 1024).toFixed(1)} KB, ${newAnimations.length} clips)`
  );
}

async function optimizePortraits() {
  const names = ['sonya_idle', 'charlotte_idle', 'yu_idle', 'aaren_idle'];
  for (const name of names) {
    const src = path.join(ROOT, 'assets_src', 'sprites', `${name}.png`);
    const dst = path.join(ROOT, 'public', 'assets', 'sprites', `${name}.webp`);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    await sharp(src).webp({ quality: 88, effort: 6 }).toFile(dst);
    const inSz = fs.statSync(src).size;
    const outSz = fs.statSync(dst).size;
    console.log(
      `[SPRITE] ${name}.png (${(inSz / 1024).toFixed(1)} KB) -> ${name}.webp (${(outSz / 1024).toFixed(1)} KB)`
    );
  }
}

async function optimizeVrmModels(io) {
  const models = ['SonyaV2', 'CharlotteV1', 'CharlesV1', 'YUV1', 'Aaren'];
  for (const name of models) {
    const src = path.join(ROOT, 'assets_src', 'models', `${name}.vrm`);
    const dst = path.join(ROOT, 'public', 'assets', 'models', `${name}.opt.vrm`);
    if (!fs.existsSync(src)) {
      console.warn(`[VRM] Missing ${src}, skipping.`);
      continue;
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true });

    const rawBytes = new Uint8Array(fs.readFileSync(src));
    const doc = await io.readBinary(rawBytes);

    await doc.transform(
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [1024, 1024],
        quality: 82,
      }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' })
    );

    const outBin = await io.writeBinary(doc);
    fs.writeFileSync(dst, outBin);

    const exts = doc
      .getRoot()
      .listExtensionsUsed()
      .map((e) => e.extensionName);
    console.log(
      `[VRM] ${name}.vrm (${(rawBytes.byteLength / 1e6).toFixed(2)} MB) -> ${name}.opt.vrm (${(outBin.byteLength / 1e6).toFixed(2)} MB) [skins=${doc.getRoot().listSkins().length}, tex=${doc.getRoot().listTextures().length}, exts=${exts.join(',')}]`
    );
  }
}

async function optimizeFxGlbs(io) {
  const fxNames = [
    'sonya_fx',
    'charlotte_fx',
    'yu_bow',
    'yu_arrow',
    'yu_masks',
    'aaren_fx',
  ];
  for (const name of fxNames) {
    const file = path.join(ROOT, 'public', 'assets', 'models', `${name}.glb`);
    if (!fs.existsSync(file)) continue;
    const raw = new Uint8Array(fs.readFileSync(file));
    const doc = await io.readBinary(raw);

    if (!FORCE && hasMeshoptExtension(doc)) {
      console.log(`[FX] ${name}.glb already Meshopt-compressed (${(raw.byteLength / 1024).toFixed(1)} KB), skipping.`);
      continue;
    }

    const transforms = [];
    if (doc.getRoot().listTextures().length > 0) {
      transforms.push(
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          resize: [1024, 1024],
          quality: 82,
        })
      );
    }
    transforms.push(
      meshopt({ encoder: MeshoptEncoder, level: 'medium' })
    );

    await doc.transform(...transforms);
    const outBin = await io.writeBinary(doc);
    fs.writeFileSync(file, outBin);
    console.log(
      `[FX] ${name}.glb (${(raw.byteLength / 1024).toFixed(1)} KB -> ${(outBin.byteLength / 1024).toFixed(1)} KB)`
    );
  }
}

async function optimizeStages(io) {
  const stages = ['love_song_arena', 'artemis_glade', 'apollo_studio'];
  for (const id of stages) {
    const src = path.join(ROOT, 'assets_src', 'stages', `${id}_raw.glb`);
    const dst = path.join(ROOT, 'public', 'assets', 'stages', `${id}.glb`);
    if (!fs.existsSync(src)) {
      console.log(`[STAGE] ${id}_raw.glb not found yet, skipping.`);
      continue;
    }
    fs.mkdirSync(path.dirname(dst), { recursive: true });

    const raw = new Uint8Array(fs.readFileSync(src));
    const doc = await io.readBinary(raw);

    const transforms = [];
    if (doc.getRoot().listTextures().length > 0) {
      transforms.push(
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          resize: [1024, 1024],
          quality: 82,
        })
      );
    }
    // cleanup: false preserves meshless anchor empties (Spot_L, Spot_C, Spot_R)
    transforms.push(
      meshopt({ encoder: MeshoptEncoder, level: 'medium', cleanup: false })
    );

    await doc.transform(...transforms);
    const outBin = await io.writeBinary(doc);
    fs.writeFileSync(dst, outBin);

    const nodes = doc.getRoot().listNodes().map((n) => n.getName());
    console.log(
      `[STAGE] ${id}_raw.glb (${(raw.byteLength / 1024).toFixed(1)} KB) -> ${id}.glb (${(outBin.byteLength / 1024).toFixed(1)} KB) [nodes=${nodes.length}]`
    );
  }
}

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptDecoder.ready;

  const io = new NodeIO()
    .registerExtensions([
      ...ALL_EXTENSIONS,
      VRMCVrmExtension,
      VRMCSpringBoneExtension,
      VRMCMaterialsMtoonExtension,
    ])
    .registerDependencies({
      'meshopt.encoder': MeshoptEncoder,
      'meshopt.decoder': MeshoptDecoder,
    });

  await optimizeAnimationLibrary(io);
  await optimizePortraits();
  await optimizeVrmModels(io);
  await optimizeFxGlbs(io);
  await optimizeStages(io);
}

main().catch((err) => {
  console.error('[optimize_assets.mjs] Failed:', err);
  process.exit(1);
});
