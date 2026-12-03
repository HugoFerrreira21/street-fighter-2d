import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder as ThreeMeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const STAGES_DIR = path.join(ROOT, 'public', 'assets', 'stages');
const MAX_STAGE_BYTES = 3 * 1024 * 1024;

const STAGES = ['love_song_arena', 'artemis_glade', 'apollo_studio'] as const;

function parseGlbJson(buf: Buffer): Record<string, unknown> {
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  expect(buf.readUInt32LE(4)).toBe(2);
  const jsonLen = buf.readUInt32LE(12);
  expect(buf.readUInt32LE(16)).toBe(0x4e4f534a);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as Record<string, unknown>;
}

function transformPoint(
  mat: readonly number[],
  x: number,
  y: number,
  z: number
): [number, number, number] {
  return [
    mat[0] * x + mat[4] * y + mat[8] * z + mat[12],
    mat[1] * x + mat[5] * y + mat[9] * z + mat[13],
    mat[2] * x + mat[6] * y + mat[10] * z + mat[14],
  ];
}

function triangleIntersectsCorridor(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  zMin = -1.5,
  zMax = 1.5,
  yFloor = 0.01
): boolean {
  const pts: [number, number, number][] = [p0, p1, p2];
  // Quick reject
  if (Math.max(p0[1], p1[1], p2[1]) <= yFloor) return false;
  if (Math.max(p0[2], p1[2], p2[2]) < zMin || Math.min(p0[2], p1[2], p2[2]) > zMax) {
    return false;
  }

  // Check vertices directly inside slab above yFloor
  for (const [, y, z] of pts) {
    if (z >= zMin && z <= zMax && y > yFloor) return true;
  }

  // Check edge intersections against Z = zMin and Z = zMax planes
  const edges: [[number, number, number], [number, number, number]][] = [
    [p0, p1],
    [p1, p2],
    [p2, p0],
  ];
  for (const planeZ of [zMin, zMax]) {
    for (const [a, b] of edges) {
      const dz = b[2] - a[2];
      if (Math.abs(dz) < 1e-8) continue;
      const t = (planeZ - a[2]) / dz;
      if (t >= 0 && t <= 1) {
        const y = a[1] + t * (b[1] - a[1]);
        if (y > yFloor) return true;
      }
    }
  }
  return false;
}

describe('3D Blender Arenas Binary Contracts (M4)', () => {
  let io: NodeIO;

  beforeAll(async () => {
    await MeshoptDecoder.ready;
    await ThreeMeshoptDecoder.ready;
    io = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  });

  for (const stageId of STAGES) {
    describe(`Stage: ${stageId}`, () => {
      const glbPath = path.join(STAGES_DIR, `${stageId}.glb`);
      const webpPath = path.join(STAGES_DIR, `${stageId}.webp`);

      it('exists as valid Meshopt-compressed GLB under 3 MB (no Draco)', async () => {
        expect(fs.existsSync(glbPath)).toBe(true);
        const stat = fs.statSync(glbPath);
        expect(stat.size).toBeGreaterThan(0);
        expect(stat.size).toBeLessThan(MAX_STAGE_BYTES);

        const buf = fs.readFileSync(glbPath);
        const json = parseGlbJson(buf);
        const exts = (json.extensionsUsed as string[]) || [];
        expect(exts).toContain('EXT_meshopt_compression');
        expect(exts).toContain('KHR_mesh_quantization');
        expect(exts).not.toContain('KHR_draco_mesh_compression');

        // Verify Three.js GLTFLoader + MeshoptDecoder decodes cleanly
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(ThreeMeshoptDecoder);
        const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        const gltf = await loader.parseAsync(ab, '');
        expect(gltf.scene).toBeInstanceOf(THREE.Group);
      });

      it('has 15,000 <= tris <= 35,000, valid StageFloor at Y=0, and unobstructed combat corridor', async () => {
        const raw = new Uint8Array(fs.readFileSync(glbPath));
        const doc: Document = await io.readBinary(raw);

        let totalTris = 0;
        for (const mesh of doc.getRoot().listMeshes()) {
          for (const prim of mesh.listPrimitives()) {
            const idx = prim.getIndices();
            const pos = prim.getAttribute('POSITION');
            expect(pos).not.toBeNull();
            if (idx) {
              totalTris += idx.getCount() / 3;
            } else if (pos) {
              totalTris += pos.getCount() / 3;
            }
          }
        }
        expect(totalTris).toBeGreaterThanOrEqual(15_000);
        expect(totalTris).toBeLessThanOrEqual(35_000);

        const nodes: Node[] = doc.getRoot().listNodes();
        const floorNode = nodes.find((n) => n.getName() === 'StageFloor');
        expect(floorNode).toBeDefined();
        const floorMesh = floorNode!.getMesh();
        expect(floorMesh).not.toBeNull();

        const floorMat = floorNode!.getWorldMatrix();
        let floorMinX = Infinity;
        let floorMaxX = -Infinity;
        let floorMaxY = -Infinity;
        for (const prim of floorMesh!.listPrimitives()) {
          const pos = prim.getAttribute('POSITION')!;
          for (let i = 0; i < pos.getCount(); i++) {
            const [vx, vy, vz] = pos.getElement(i, [0, 0, 0]);
            const [wx, wy] = transformPoint(floorMat, vx, vy, vz);
            if (wx < floorMinX) floorMinX = wx;
            if (wx > floorMaxX) floorMaxX = wx;
            if (wy > floorMaxY) floorMaxY = wy;
          }
        }
        expect(floorMinX).toBeLessThanOrEqual(-17.9);
        expect(floorMaxX).toBeGreaterThanOrEqual(17.9);
        expect(Math.abs(floorMaxY)).toBeLessThanOrEqual(0.02);

        // Unobstructed combat corridor Z in [-1.5, +1.5] above Y = 0.01
        for (const node of nodes) {
          if (node === floorNode) continue;
          const mesh = node.getMesh();
          if (!mesh) continue;
          const wm = node.getWorldMatrix();

          for (const prim of mesh.listPrimitives()) {
            const pos = prim.getAttribute('POSITION');
            if (!pos) continue;
            const worldPts: [number, number, number][] = [];
            for (let i = 0; i < pos.getCount(); i++) {
              const [vx, vy, vz] = pos.getElement(i, [0, 0, 0]);
              const wp = transformPoint(wm, vx, vy, vz);
              worldPts.push(wp);
              if (wp[2] >= -1.5 && wp[2] <= 1.5 && wp[1] > 0.01) {
                throw new Error(
                  `Node "${node.getName()}" obstructs combat corridor at (${wp[0].toFixed(2)}, ${wp[1].toFixed(2)}, ${wp[2].toFixed(2)})`
                );
              }
            }

            const indices = prim.getIndices();
            if (indices) {
              for (let t = 0; t + 2 < indices.getCount(); t += 3) {
                const i0 = indices.getScalar(t);
                const i1 = indices.getScalar(t + 1);
                const i2 = indices.getScalar(t + 2);
                if (triangleIntersectsCorridor(worldPts[i0], worldPts[i1], worldPts[i2])) {
                  throw new Error(
                    `Triangle in "${node.getName()}" intersects combat corridor Z in [-1.5, +1.5] above Y=0.01`
                  );
                }
              }
            } else {
              for (let t = 0; t + 2 < worldPts.length; t += 3) {
                if (triangleIntersectsCorridor(worldPts[t], worldPts[t + 1], worldPts[t + 2])) {
                  throw new Error(
                    `Triangle in "${node.getName()}" intersects combat corridor Z in [-1.5, +1.5] above Y=0.01`
                  );
                }
              }
            }
          }
        }
      });

      it('has a valid, non-blank 16:9 WebP thumbnail', async () => {
        expect(fs.existsSync(webpPath)).toBe(true);
        const buf = fs.readFileSync(webpPath);
        expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
        expect(buf.subarray(8, 12).toString('ascii')).toBe('WEBP');

        const meta = await sharp(buf).metadata();
        expect(meta.format).toBe('webp');
        expect(meta.width).toBeGreaterThanOrEqual(480);
        expect(meta.height).toBeGreaterThanOrEqual(270);

        const stats = await sharp(buf).stats();
        const maxStdev = Math.max(...stats.channels.map((c) => c.stdev));
        expect(maxStdev).toBeGreaterThan(8);
      });
    });
  }

  it('love_song_arena.glb preserves Spot_L, Spot_C, Spot_R anchor nodes', async () => {
    const raw = new Uint8Array(
      fs.readFileSync(path.join(STAGES_DIR, 'love_song_arena.glb'))
    );
    const doc = await io.readBinary(raw);
    const nodeNames = new Set(doc.getRoot().listNodes().map((n) => n.getName()));
    expect(nodeNames.has('Spot_L')).toBe(true);
    expect(nodeNames.has('Spot_C')).toBe(true);
    expect(nodeNames.has('Spot_R')).toBe(true);
  });

  it('artemis_glade.glb places Glade_LuminousRiver above StageFloor with upward normals', async () => {
    const raw = new Uint8Array(
      fs.readFileSync(path.join(STAGES_DIR, 'artemis_glade.glb'))
    );
    const doc = await io.readBinary(raw);
    const riverNode = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === 'Glade_LuminousRiver');
    expect(riverNode).toBeDefined();
    const riverMesh = riverNode!.getMesh();
    expect(riverMesh).not.toBeNull();

    const wm = riverNode!.getWorldMatrix();
    let minY = Infinity;
    let maxY = -Infinity;
    let sumNormalY = 0;
    let normalCount = 0;

    for (const prim of riverMesh!.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!;
      const norm = prim.getAttribute('NORMAL');
      expect(norm).not.toBeNull();
      for (let i = 0; i < pos.getCount(); i++) {
        const [vx, vy, vz] = pos.getElement(i, [0, 0, 0]);
        const [, wy] = transformPoint(wm, vx, vy, vz);
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;

        const [nx, ny, nz] = norm!.getElement(i, [0, 0, 0]);
        const wny = wm[1] * nx + wm[5] * ny + wm[9] * nz;
        sumNormalY += wny;
        normalCount++;
      }
    }

    expect(minY).toBeGreaterThanOrEqual(0.0);
    expect(maxY).toBeGreaterThan(0.002);
    expect(normalCount).toBeGreaterThan(0);
    expect(sumNormalY / normalCount).toBeGreaterThan(0.9);
  });
});
