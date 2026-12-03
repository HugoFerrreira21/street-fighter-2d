import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualityPreset } from './quality';

export interface PostFXOptions {
  bloomThreshold?: number;
  bloomStrength?: number;
}

const DEFAULT_BLOOM_THRESHOLD = 0.88;
const DEFAULT_BLOOM_STRENGTH = 0.4;

export class PostFX {
  readonly composer: EffectComposer;
  private bloomPass: UnrealBloomPass | null = null;
  private renderPass: RenderPass;
  private outputPass: OutputPass;
  private currentPreset: QualityPreset | null = null;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    opts: PostFXOptions = {},
  ) {
    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    const size = renderer.getSize(new THREE.Vector2());
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.x, size.y),
      opts.bloomStrength ?? DEFAULT_BLOOM_STRENGTH,
      0.6,
      opts.bloomThreshold ?? DEFAULT_BLOOM_THRESHOLD,
    );
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  applyPreset(preset: QualityPreset): void {
    this.currentPreset = preset;
    if (this.bloomPass) {
      this.bloomPass.enabled = preset.bloomEnabled;
      this.bloomPass.strength = preset.id === 'haut' ? 0.45 : 0.35;
      this.bloomPass.threshold = DEFAULT_BLOOM_THRESHOLD;
    }
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
    if (this.bloomPass && this.currentPreset?.bloomHalfRes) {
      this.bloomPass.resolution.set(width / 2, height / 2);
    }
  }

  render(): void {
    this.composer.render();
  }

  setScene(scene: THREE.Scene): void {
    this.renderPass.scene = scene;
  }

  setCamera(camera: THREE.Camera): void {
    this.renderPass.camera = camera;
  }

  dispose(): void {
    this.composer.dispose();
  }
}
