import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder as ThreeMeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

interface VrmExpectation {
  name: string;
  morphs: number;
  skins: number;
  minTextures: number;
}

const VRM_MODELS: readonly VrmExpectation[] = [
  { name: 'SonyaV2', morphs: 456, skins: 3, minTextures: 25 },
  { name: 'CharlotteV1', morphs: 456, skins: 3, minTextures: 25 },
  { name: 'CharlesV1', morphs: 399, skins: 3, minTextures: 23 },
  { name: 'YUV1', morphs: 399, skins: 3, minTextures: 23 },
  { name: 'Aaren', morphs: 399, skins: 3, minTextures: 25 },
];

const FX_GLBS = [
  'sonya_fx',
  'charlotte_fx',
  'yu_bow',
  'yu_arrow',
  'yu_masks',
  'aaren_fx',
] as const;

interface GlbParsed {
  json: {
    asset?: { version?: string };
    extensionsUsed?: string[];
    skins?: unknown[];
    meshes?: Array<{ primitives?: Array<{ targets?: unknown[] }> }>;
    images?: Array<{ mimeType?: string; bufferView?: number }>;
    bufferViews?: Array<{
      byteOffset?: number;
      byteLength: number;
      extensions?: {
        EXT_meshopt_compression?: {
          buffer?: number;
          byteOffset?: number;
          byteLength: number;
          byteStride: number;
          count: number;
          mode: 'ATTRIBUTES' | 'TRIANGLES' | 'INDICES';
          filter?: 'NONE' | 'OCTAHEDRAL' | 'QUATERNION' | 'EXPONENTIAL';
        };
      };
    }>;
  };
  bin: Buffer;
}

function parseGlb(buf: Buffer): GlbParsed {
  expect(buf.readUInt32LE(0)).toBe(0x46546c67); // 'glTF'
  expect(buf.readUInt32LE(4)).toBe(2);
  const jsonLen = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a); // 'JSON'
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as GlbParsed['json'];
  const binOff = 20 + jsonLen;
  const binLen = buf.readUInt32LE(binOff);
  expect(buf.readUInt32LE(binOff + 4)).toBe(0x004e4942); // 'BIN\0'
  const bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
  return { json, bin };
}

describe('VRM 1.0, FX GLB & UAL Meshopt+WebP Contracts (M4)', () => {
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    await ThreeMeshoptDecoder.ready;
    // Minimal browser globals stub so Three.js GLTFLoader parses WebP blobs in Node
    if (typeof globalThis.self === 'undefined') {
      (globalThis as unknown as Record<string, unknown>).self = globalThis;
    }
    if (typeof globalThis.createImageBitmap === 'undefined') {
      (globalThis as unknown as Record<string, unknown>).createImageBitmap = async () => ({
        width: 4,
        height: 4,
        close: () => {},
      });
    }
  });

  for (const spec of VRM_MODELS) {
    describe(`VRM: ${spec.name}.opt.vrm`, () => {
      const vrmPath = path.join(ROOT, 'public', 'assets', 'models', `${spec.name}.opt.vrm`);

      it('preserves VRM 1.0 extensions, skins, morphs, WebP images & Meshopt (no Draco)', () => {
        expect(fs.existsSync(vrmPath)).toBe(true);
        const buf = fs.readFileSync(vrmPath);
        const { json, bin } = parseGlb(buf);

        const exts = json.extensionsUsed ?? [];
        expect(exts).toContain('EXT_meshopt_compression');
        expect(exts).toContain('EXT_texture_webp');
        expect(exts).toContain('KHR_mesh_quantization');
        expect(exts).toContain('VRMC_vrm');
        expect(exts).toContain('VRMC_springBone');
        expect(exts).toContain('VRMC_materials_mtoon');
        expect(exts).not.toContain('KHR_draco_mesh_compression');

        expect(json.skins?.length).toBe(spec.skins);

        let morphSum = 0;
        for (const mesh of json.meshes ?? []) {
          for (const prim of mesh.primitives ?? []) {
            morphSum += prim.targets?.length ?? 0;
          }
        }
        expect(morphSum).toBe(spec.morphs);

        const images = json.images ?? [];
        expect(images.length).toBeGreaterThanOrEqual(spec.minTextures);
        for (const img of images) {
          expect(img.mimeType).toBe('image/webp');
          expect(img.bufferView).toBeDefined();
          const bv = json.bufferViews![img.bufferView!];
          const start = bv.byteOffset ?? 0;
          const imgBytes = bin.subarray(start, start + bv.byteLength);
          expect(imgBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
          expect(imgBytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
        }

        const meshoptBvs = (json.bufferViews ?? []).filter(
          (bv) => bv.extensions?.EXT_meshopt_compression
        );
        expect(meshoptBvs.length).toBeGreaterThan(0);
        for (const bv of meshoptBvs) {
          const ext = bv.extensions!.EXT_meshopt_compression!;
          const srcOff = ext.byteOffset ?? 0;
          const src = new Uint8Array(bin.subarray(srcOff, srcOff + ext.byteLength));
          const dst = new Uint8Array(ext.count * ext.byteStride);
          MeshoptDecoder.decodeGltfBuffer(
            dst,
            ext.count,
            ext.byteStride,
            src,
            ext.mode,
            ext.filter ?? 'NONE'
          );
          expect(dst.byteLength).toBe(bv.byteLength);
        }
      });

      it('loads cleanly with Three.js GLTFLoader + MeshoptDecoder + VRMLoaderPlugin', async () => {
        const buf = fs.readFileSync(vrmPath);
        const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(ThreeMeshoptDecoder);
        loader.register((parser) => new VRMLoaderPlugin(parser));

        const gltf = await loader.parseAsync(ab, '');
        const vrm = gltf.userData.vrm as VRM | undefined;
        expect(vrm).toBeDefined();
        expect(vrm!.humanoid).toBeDefined();
        expect(vrm!.springBoneManager).toBeDefined();
        expect(vrm!.expressionManager).toBeDefined();

        let runtimeMorphSum = 0;
        vrm!.scene.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh && mesh.morphTargetInfluences) {
            runtimeMorphSum += mesh.morphTargetInfluences.length;
          }
        });
        expect(runtimeMorphSum).toBe(spec.morphs);
      });
    });
  }

  for (const fxName of FX_GLBS) {
    it(`FX GLB ${fxName}.glb is Meshopt-compressed (no Draco) and loads in GLTFLoader`, async () => {
      const fxPath = path.join(ROOT, 'public', 'assets', 'models', `${fxName}.glb`);
      expect(fs.existsSync(fxPath)).toBe(true);
      const buf = fs.readFileSync(fxPath);
      const { json } = parseGlb(buf);

      const exts = json.extensionsUsed ?? [];
      expect(exts).toContain('EXT_meshopt_compression');
      expect(exts).not.toContain('KHR_draco_mesh_compression');

      const loader = new GLTFLoader();
      loader.setMeshoptDecoder(ThreeMeshoptDecoder);
      const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const gltf = await loader.parseAsync(ab, '');
      expect(gltf.scene).toBeInstanceOf(THREE.Group);
    });
  }

  it('ual_combat.glb is Meshopt-compressed (no Draco) and preserves all 19 animations', async () => {
    const ualPath = path.join(ROOT, 'public', 'assets', 'animations', 'ual_combat.glb');
    expect(fs.existsSync(ualPath)).toBe(true);
    const buf = fs.readFileSync(ualPath);
    const { json } = parseGlb(buf);

    const exts = json.extensionsUsed ?? [];
    expect(exts).toContain('EXT_meshopt_compression');
    expect(exts).not.toContain('KHR_draco_mesh_compression');

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(ThreeMeshoptDecoder);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    const gltf = await loader.parseAsync(ab, '');
    expect(gltf.animations).toHaveLength(19);
  });
});
