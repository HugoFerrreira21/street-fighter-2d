import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { StageMetadata } from '../stages/stages.data';
import { STAGE_LEFT, STAGE_RIGHT, PIXELS_PER_METER } from '../core/constants';
import type { QualityPreset } from './quality';

const STAGE_CACHE = new Map<string, THREE.Group>();

export class Stage3DManager {
  private scene: THREE.Scene;
  private currentStage: THREE.Group | null = null;
  private currentStageId: string | null = null;
  private loader: GLTFLoader;
  private shadowLight: THREE.DirectionalLight | null = null;
  private fog: THREE.FogExp2 | null = null;
  private animatedNodes: THREE.Object3D[] = [];
  private spotAnchors: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  async loadStage(stage: StageMetadata, quality: QualityPreset): Promise<THREE.Group> {
    if (STAGE_CACHE.has(stage.id)) {
      const cached = STAGE_CACHE.get(stage.id)!;
      this.attachStage(cached, stage, quality);
      return cached;
    }

    const gltf = await this.loader.loadAsync(stage.modelUrl);
    const root = gltf.scene;
    // Groupe mis en cache module : ne jamais disposer son sous-arbre au dispose d'un match.
    root.userData.persistAcrossDispose = true;
    root.traverse((obj) => {
      if (obj.name === 'StageFloor' || obj.name.includes('Floor')) {
        obj.receiveShadow = true;
      }
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = false;
        obj.receiveShadow = obj.name === 'StageFloor' || obj.name.includes('Floor');
      }
      if (obj.name.startsWith('Spot_')) {
        this.spotAnchors.push(obj);
      }
    });
    STAGE_CACHE.set(stage.id, root);
    this.attachStage(root, stage, quality);
    return root;
  }

  private attachStage(root: THREE.Group, stage: StageMetadata, quality: QualityPreset): void {
    if (this.currentStage) {
      this.scene.remove(this.currentStage);
    }
    this.currentStage = root;
    this.currentStageId = stage.id;
    this.scene.add(root);

    this.applyLighting(stage, quality);
    this.applyFog(stage);
  }

  private applyLighting(stage: StageMetadata, quality: QualityPreset): void {
    const existing = this.scene.children.filter(
      (c) => c instanceof THREE.Light,
    );
    for (const light of existing) {
      this.scene.remove(light);
    }
    this.shadowLight = null;

    const key = new THREE.DirectionalLight(stage.lighting3d.keyColor, stage.lighting3d.keyIntensity);
    key.position.set(3, 8, 4);
    key.castShadow = quality.shadowMapType !== 'off';
    if (key.castShadow) {
      key.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
      const shadowRange = 9;
      key.shadow.camera.left = -shadowRange;
      key.shadow.camera.right = shadowRange;
      key.shadow.camera.top = shadowRange;
      key.shadow.camera.bottom = -shadowRange;
      key.shadow.camera.far = 30;
      key.shadow.bias = -0.0005;
    }
    this.scene.add(key);
    this.shadowLight = key;

    const ambient = new THREE.AmbientLight(
      stage.lighting3d.ambientColor,
      stage.lighting3d.ambientIntensity,
    );
    this.scene.add(ambient);

    const rim = new THREE.DirectionalLight(stage.lighting3d.rimColor, stage.lighting3d.rimIntensity);
    rim.position.set(-4, 5, -3);
    this.scene.add(rim);
  }

  private applyFog(stage: StageMetadata): void {
    if (!this.fog) {
      this.fog = new THREE.FogExp2(0x000000, 0.008);
      this.scene.fog = this.fog;
    }
    // Couleur/densite specifiques par arene : rend les renders 3D bien distincts (MAE > 12).
    this.fog.color.set(stage.fog3d?.color ?? stage.floorExtColor);
    this.fog.density = stage.fog3d?.density ?? 0.008;
  }

  followDuelCenter(midXPx: number): void {
    if (this.shadowLight) {
      const midX = midXPx / PIXELS_PER_METER;
      this.shadowLight.position.set(midX + 3, 8, 4);
      this.shadowLight.target?.position.set(midX, 0, 0);
      if (this.shadowLight.target) {
        this.scene.add(this.shadowLight.target);
      }
    }
  }

  update(_dt: number, _elapsed: number): void {
    for (const node of this.animatedNodes) {
      node.rotation.y += _dt * 0.5;
    }
  }

  get stageId(): string | null {
    return this.currentStageId;
  }

  get playableBounds(): { left: number; right: number } {
    return {
      left: STAGE_LEFT / PIXELS_PER_METER,
      right: STAGE_RIGHT / PIXELS_PER_METER,
    };
  }

  /**
   * Detache le stage courant de la scene. Le groupe reste dans STAGE_CACHE
   * (userData.persistAcrossDispose) : il sera re-attache tel quel au prochain
   * chargement, donc on ne dispose PAS ses ressources ici (3 stages max en memoire).
   */
  dispose(): void {
    if (this.currentStage) {
      this.scene.remove(this.currentStage);
      this.currentStage = null;
      this.currentStageId = null;
    }
    for (const light of [...this.scene.children]) {
      if (light instanceof THREE.Light) {
        const dir = light as THREE.DirectionalLight;
        if (dir.shadow?.map) {
          dir.shadow.map.dispose();
          dir.shadow.map = null;
        }
        this.scene.remove(light);
      }
    }
    this.shadowLight = null;
    this.animatedNodes = [];
    this.spotAnchors = [];
  }
}
