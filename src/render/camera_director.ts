import * as THREE from 'three';
import { PIXELS_PER_METER, STAGE_WIDTH, STAGE_HEIGHT, GROUND_Y } from '../core/constants';

const CAMERA_FOV_DEG = 18;
const CAMERA_FAR = 220;
const BASE_CAMERA_Z = (STAGE_HEIGHT / 2) / Math.tan((CAMERA_FOV_DEG * Math.PI / 180) / 2) / PIXELS_PER_METER;

export interface CameraDirectorOptions {
  fovDeg?: number;
  far?: number;
}

export class CameraDirector {
  readonly camera: THREE.PerspectiveCamera;
  private baseZ: number;
  private targetX = 0;
  private targetZoom = 1;
  private currentX = 0;
  private currentZoom = 1;
  private superFlashFrames = 0;
  private superFlashTotal = 0;
  private superSubject: THREE.Object3D | null = null;

  constructor(aspect: number, opts: CameraDirectorOptions = {}) {
    const fov = opts.fovDeg ?? CAMERA_FOV_DEG;
    this.camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, opts.far ?? CAMERA_FAR);
    this.baseZ = BASE_CAMERA_Z;
    this.camera.position.set(0, GROUND_Y / PIXELS_PER_METER, this.baseZ);
    this.camera.lookAt(0, GROUND_Y / PIXELS_PER_METER, 0);
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  follow(midXPx: number, zoom = 1): void {
    this.targetX = midXPx / PIXELS_PER_METER;
    this.targetZoom = zoom;
  }

  startSuperFlash(subject: THREE.Object3D, frames: number): void {
    this.superFlashFrames = frames;
    this.superFlashTotal = frames;
    this.superSubject = subject;
  }

  get isSuperFlashActive(): boolean {
    return this.superFlashFrames > 0;
  }

  update(dt: number): void {
    const lerpSpeed = Math.min(1, dt * 8);
    this.currentX += (this.targetX - this.currentX) * lerpSpeed;
    this.currentZoom += (this.targetZoom - this.currentZoom) * lerpSpeed;

    if (this.superFlashFrames > 0) {
      this.superFlashFrames--;
      const t = 1 - this.superFlashFrames / this.superFlashTotal;
      if (this.superSubject) {
        const subjPos = new THREE.Vector3();
        this.superSubject.getWorldPosition(subjPos);
        const zoomIn = 1 + Math.sin(Math.min(1, t) * Math.PI) * 0.6;
        const camX = subjPos.x + Math.sin(t * Math.PI) * 0.8;
        const camY = subjPos.y + 0.3 + Math.sin(t * Math.PI) * 0.2;
        const camZ = this.baseZ / zoomIn * 0.5;
        this.camera.position.set(camX, camY, camZ);
        this.camera.lookAt(subjPos.x, subjPos.y, 0);
        this.camera.rotation.z += (t < 0.5 ? 1 : -1) * 0.04;
      }
    } else {
      const effectiveZ = this.baseZ / this.currentZoom;
      this.camera.position.set(this.currentX, GROUND_Y / PIXELS_PER_METER, effectiveZ);
      this.camera.lookAt(this.currentX, GROUND_Y / PIXELS_PER_METER, 0);
      this.camera.rotation.z = 0;
    }
    this.camera.updateMatrixWorld();
  }

  worldToHudScreen(xPx: number, yPx: number): { x: number; y: number } {
    const worldX = xPx / PIXELS_PER_METER;
    const worldY = (GROUND_Y - yPx) / PIXELS_PER_METER;
    const vec = new THREE.Vector3(worldX, worldY, 0);
    vec.project(this.camera);
    return {
      x: (vec.x * 0.5 + 0.5) * STAGE_WIDTH,
      y: (-vec.y * 0.5 + 0.5) * STAGE_HEIGHT,
    };
  }

  hudToWorld(screenX: number, screenY: number, z = 0): THREE.Vector3 {
    const ndcX = (screenX / STAGE_WIDTH) * 2 - 1;
    const ndcY = -(screenY / STAGE_HEIGHT) * 2 + 1;
    const vec = new THREE.Vector3(ndcX, ndcY, 0.5);
    vec.unproject(this.camera);
    const dir = vec.sub(this.camera.position).normalize();
    const t = (z - this.camera.position.z) / dir.z;
    return this.camera.position.clone().add(dir.multiplyScalar(t));
  }

  reset(): void {
    this.targetX = 0;
    this.targetZoom = 1;
    this.currentX = 0;
    this.currentZoom = 1;
    this.superFlashFrames = 0;
    this.superSubject = null;
  }
}
