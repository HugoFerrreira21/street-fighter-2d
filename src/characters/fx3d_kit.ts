import * as THREE from 'three';
import { PIXELS_PER_METER } from '../core/constants';

export { PIXELS_PER_METER };

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'alphaMap',
  'aoMap',
  'bumpMap',
  'envMap',
  'specularMap',
] as const;

export function disposeMaterial(
  mat: THREE.Material | null | undefined,
  disposedMats: Set<THREE.Material>,
  disposedTexs: Set<THREE.Texture>
): void {
  if (!mat || disposedMats.has(mat)) return;
  disposedMats.add(mat);
  const record = mat as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    const val = record[key];
    if (val && typeof (val as THREE.Texture).dispose === 'function') {
      const tex = val as THREE.Texture;
      if (!disposedTexs.has(tex)) {
        disposedTexs.add(tex);
        tex.dispose();
      }
    }
  }
  mat.dispose();
}

export function disposeObject3DTree(
  root: THREE.Object3D | null | undefined,
  ownedProps?: Iterable<THREE.Object3D | null | undefined>,
  templateContainers?: ReadonlyArray<Record<string, unknown> | null | undefined>,
  extraGeos?: Iterable<THREE.BufferGeometry | null | undefined>,
  extraMats?: Iterable<THREE.Material | null | undefined>,
  scene?: THREE.Scene | null
): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  const disposedMats = new Set<THREE.Material>();
  const disposedTexs = new Set<THREE.Texture>();

  const cleanNode = (obj: unknown): void => {
    if (!obj || typeof (obj as THREE.Object3D).traverse !== 'function') return;
    (obj as THREE.Object3D).traverse((node) => {
      const meshLike = node as THREE.Object3D & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      if (meshLike.geometry && !disposedGeos.has(meshLike.geometry)) {
        disposedGeos.add(meshLike.geometry);
        meshLike.geometry.dispose();
      }
      if (meshLike.material) {
        const mats = Array.isArray(meshLike.material) ? meshLike.material : [meshLike.material];
        for (let i = 0; i < mats.length; i++) {
          disposeMaterial(mats[i], disposedMats, disposedTexs);
        }
      }
    });
  };

  cleanNode(root);

  if (ownedProps) {
    for (const prop of ownedProps) {
      cleanNode(prop);
      if (prop && prop.parent) {
        prop.parent.remove(prop);
      }
    }
  }

  if (templateContainers) {
    for (const container of templateContainers) {
      if (!container) continue;
      for (const tpl of Object.values(container)) {
        cleanNode(tpl);
      }
    }
  }

  if (extraGeos) {
    for (const g of extraGeos) {
      if (g && !disposedGeos.has(g)) {
        disposedGeos.add(g);
        g.dispose();
      }
    }
  }

  if (extraMats) {
    for (const mat of extraMats) {
      disposeMaterial(mat, disposedMats, disposedTexs);
    }
  }

  if (scene && root) {
    scene.remove(root);
  } else if (root && root.parent) {
    root.parent.remove(root);
  }
}
