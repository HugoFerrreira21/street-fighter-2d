/**
 * Chargement des assets et rendu multi-personnages de la scene VRM.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { PostFX } from './post_fx';
import type { QualityPreset } from './quality';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import type { VRM } from '@pixiv/three-vrm';
import { SonyaFX3DManager } from '../characters/sonya/fx3d';
import { CharlotteFX3DManager } from '../characters/charlotte/fx3d';
import { YuFX3DManager } from '../characters/yu/fx3d';
import { AarenFX3DManager } from '../characters/aaren/fx3d';
import { PIXELS_PER_METER } from '../core/constants';
import type { CameraState, EngineEvent, PlayerSlot } from '../core/types';
import { StylizedMannequinCompanionActor, VRMFighterActor, VRMYuFoxCloneActor, YU_CLONE_HOLO } from './vrm_stage_actors';
import type { CompanionActorLike, FighterFxState, StageConstants, VRMEngineLike, VRMFighterLike } from './vrm_stage_types';

export { SUPPORTED_VRM_CHARS };
export { MOVE_MOCAP_MAP, NEEDED_CLIPS, UAL_TO_VRM_BONES } from './vrm_stage_animation';
export { VRMFighterActor, VRMYuFoxCloneActor } from './vrm_stage_actors';

export interface LoadProgress {
  pct: number;
  label: string;
  done: boolean;
  failed: boolean;
}

export type ProgressCallback = (p: LoadProgress) => void;

/** Options de telechargement avec barre de progression. */
interface ProgressOpts {
  start: number;
  end: number;
  label: string;
}

/** Reglages d'eclairage du stage (setStageLighting). */
interface StageLightingConfig {
  keyColor?: THREE.ColorRepresentation;
  keyIntensity?: number;
  ambientColor?: THREE.ColorRepresentation;
  ambientIntensity?: number;
  rimColor?: THREE.ColorRepresentation;
  rimIntensity?: number;
}

const CAMERA_FOV_DEG = 18;

const MODEL_PATHS: Record<string, string> = {
  sonya: 'assets/models/SonyaV2.opt.vrm',
  charlotte: 'assets/models/CharlotteV1.opt.vrm',
  charles: 'assets/models/CharlesV1.opt.vrm',
  yu: 'assets/models/YUV1.opt.vrm',
  aaren: 'assets/models/Aaren.opt.vrm',
};

const MODEL_FALLBACK_PATHS: Record<string, string> = {
  sonya: 'assets/models/SonyaV2.vrm',
  charlotte: 'assets/models/CharlotteV1.vrm',
  charles: 'assets/models/CharlesV1.vrm',
  yu: 'assets/models/YUV1.vrm',
  aaren: 'assets/models/Aaren.vrm',
};

const ANIM_LIB_PATH = 'assets/animations/ual_combat.glb';
const ANIM_LIB_FALLBACK_PATH = 'assets/animations/ual_combat.glb';

// FX 3D (arc + fleches + masques animaux sculptes dans Blender, un jeu de meshes par masque)
const YU_BOW_PATH = 'assets/models/yu_bow.glb';
const YU_ARROW_PATH = 'assets/models/yu_arrow.glb';
const YU_MASKS_PATH = 'assets/models/yu_masks.glb';

// Placement du masque animal sur le visage de Yu, en METRES le long des axes
// LOCAUX de l'os head (cales sur le vrai modele YUV1.opt.vrm : l'os head siege
// a l'arriere de la boite cranienne, le nez est a ~0,174 m devant lui et les
// yeux a ~0,17 m ; la cavite de la coque du masque fait ~0,028 m) :
// - avant : le nez du modele affleure l'interieur du masque (ni enfonce, ni flottant),
// - haut : le museau du masque tombe au niveau bouche/menton, ses yeux sur les yeux.

async function yieldToMain(): Promise<void> {
  // `scheduler` est un global navigateur optionnel (Scheduler.yield, Chrome) :
  // on y accede via globalThis pour rester compatible avec le typage strict DOM.
  const sched = (globalThis as { scheduler?: { yield?: () => Promise<unknown> } }).scheduler;
  if (sched && typeof sched.yield === 'function') {
    await sched.yield();
    return;
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
}

// Les quatre combattants sont rendus en VRM 3D temps reel.
type StageActor = VRMFighterActor | CompanionActorLike;

/** Trio de clones VRM Renard d'un joueur Yu. */
interface YuFoxTrio {
  clone: VRMYuFoxCloneActor | null;
  decoy: VRMYuFoxCloneActor | null;
  ghost: VRMYuFoxCloneActor | null;
}

const SUPPORTED_VRM_CHARS = new Set<string>(['sonya', 'charlotte', 'yu', 'aaren']);

export class MultiVRMStage {
  width: number;
  height: number;
  ready: boolean;
  failed: boolean;

  loadProgress: LoadProgress;
  _onProgressCallback: ProgressCallback | null;
  _progressListeners: ProgressCallback[];

  // `declare` : champs type-only (jamais emis), assignes dans le corps du
  // constructeur — evite les faux positifs TS2564 lies au try/catch WebGL.
  _vrmBuffers: Record<string, ArrayBuffer | undefined>;
  _vrmBufferPromises: Record<string, Promise<ArrayBuffer> | undefined>;

  declare scene: THREE.Scene;
  declare camera: THREE.PerspectiveCamera;
  declare renderer: THREE.WebGLRenderer | null;
  /** Composer post-FX (bloom) — null si le renderer a echoue. */
  postfx: PostFX | null = null;

  declare keyLight: THREE.DirectionalLight;
  declare ambientLight: THREE.AmbientLight;
  declare rimLight: THREE.DirectionalLight;

  declare actorPool: Record<PlayerSlot, Record<string, VRMFighterActor>>;
  declare actors: Record<PlayerSlot, StageActor | null>;
  declare doubleActors: Record<PlayerSlot, CompanionActorLike | null>;
  declare _loadingActorKeys: Set<string>;
  declare _loadingDoubleSlots: Set<PlayerSlot>;
  declare yuFoxActors: Record<PlayerSlot, YuFoxTrio | null>;
  declare _loadingYuFoxSlots: Set<PlayerSlot>;

  declare _ualGltf: GLTF | null;
  declare fx3d: SonyaFX3DManager | null;
  declare charlotteFx3d: CharlotteFX3DManager | null;
  declare yuFx3d: YuFX3DManager | null;
  declare aarenFx3d: AarenFX3DManager | null;
  declare sonyaFxReady: boolean;
  declare charlotteFxReady: boolean;
  declare yuFxReady: boolean;
  declare aarenFxReady: boolean;
  declare fxReady: boolean;

  declare _lastMatchChars: Record<PlayerSlot, string>;
  declare _lastRenderMs: number;

  constructor(width = 960, height = 540) {
    this.width = width;
    this.height = height;
    this.ready = false;
    this.failed = false;

    this.loadProgress = {
      pct: 0,
      label: 'Chargement 3D...',
      done: false,
      failed: false,
    };
    this._onProgressCallback = null;
    this._progressListeners = [];

    // Cache partage d'ArrayBuffers par chemin de modele (zero re-telechargement en miroir !)
    this._vrmBuffers = {};
    this._vrmBufferPromises = {};

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV_DEG, width / height, 0.1, 80);

    try {
      this.renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      this.renderer.setSize(width, height, false);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.setClearColor(0x000000, 0);
    } catch (err) {
      console.warn('Création du renderer WebGL2 impossible, aucun repli 2D:', err);
      this.failed = true;
      this._emitProgress(100, 'Erreur de création du renderer WebGL2', true, true);
      return;
    }

    // Composer post-FX (bloom UnrealBloomPass threshold 0.88) pour le rendu "Vitrine Anime"
    this.postfx = new PostFX(this.renderer, this.scene, this.camera);

    // Eclairage calibre MToon VRM 1.0
    this.keyLight = new THREE.DirectionalLight(0xfffaf5, 0.92);
    this.keyLight.position.set(1.8, 2.8, 3.8);
    this.scene.add(this.keyLight);

    this.ambientLight = new THREE.AmbientLight(0xe8e0ff, 0.16);
    this.scene.add(this.ambientLight);

    this.rimLight = new THREE.DirectionalLight(0xf472b6, 0.22);
    this.rimLight.position.set(-2.6, 2.2, -3.2);
    this.scene.add(this.rimLight);

    // Pool d'acteurs par slot et par personnage (Sonya + Charlotte simultanes !)
    this.actorPool = { p1: {}, p2: {} };
    this.actors = { p1: null, p2: null };
    this.doubleActors = { p1: null, p2: null };
    this._loadingActorKeys = new Set();
    this._loadingDoubleSlots = new Set();
    // Vrais clones VRM de Yu (Renard cote / bas / haut) : un trio par joueur yu
    this.yuFoxActors = { p1: null, p2: null };
    this._loadingYuFoxSlots = new Set();

    this._ualGltf = null;
    this.fx3d = null;
    this.charlotteFx3d = null;
    this.yuFx3d = null;
    this.aarenFx3d = null;
    this.sonyaFxReady = false;
    this.charlotteFxReady = false;
    this.yuFxReady = false;
    this.aarenFxReady = false;
    this.fxReady = false;

    this._lastMatchChars = { p1: 'sonya', p2: 'charlotte' };
    this._lastRenderMs = 0;

    this._initAssets();
  }

  get onProgress(): ProgressCallback | null {
    return this._onProgressCallback;
  }

  set onProgress(fn: ProgressCallback | null) {
    this._onProgressCallback = typeof fn === 'function' ? fn : null;
    if (this._onProgressCallback) {
      this._onProgressCallback({ ...this.loadProgress });
    }
  }

  /**
   * Libere toutes les ressources GPU du stage : geometries, materiaux, textures,
   * puis le contexte WebGL lui-meme (renderer.dispose + forceContextLoss).
   * A appeler au changement de match / quit (sinon fuite de contextes GL).
   * Le cache d'ArrayBuffers VRM (_vrmBuffers) est conserve : reutilise au prochain match.
   */
  dispose(): void {
    this._onProgressCallback = null;
    this._progressListeners = [];

    // Le groupe de stage mis en cache par Stage3DManager (userData.persistAcrossDispose)
    // est reutilise au match suivant : on ne dispose pas son sous-arbre.
    const disposeTree = (root: THREE.Object3D): void => {
      for (const child of [...root.children]) {
        if ((child as THREE.Object3D & { userData: Record<string, unknown> }).userData?.persistAcrossDispose) {
          continue;
        }
        disposeTree(child);
      }
      const mesh = root as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) {
        for (const m of material) this._disposeMaterial(m);
      } else if (material) {
        this._disposeMaterial(material);
      }
    };
    disposeTree(this.scene);
    this.scene.clear();

    this.actors = { p1: null, p2: null };
    this.doubleActors = { p1: null, p2: null };
    this.yuFoxActors = { p1: null, p2: null };
    this.actorPool = { p1: {}, p2: {} };
    this._loadingActorKeys.clear();
    this._loadingDoubleSlots.clear();
    this._loadingYuFoxSlots.clear();
    this.fx3d = null;
    this.charlotteFx3d = null;
    this.yuFx3d = null;
    this.aarenFx3d = null;
    this.sonyaFxReady = false;
    this.charlotteFxReady = false;
    this.yuFxReady = false;
    this.aarenFxReady = false;
    this.fxReady = false;
    this._ualGltf = null;
    this.ready = false;

    this.postfx?.dispose();
    this.postfx = null;

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
  }

  private _disposeMaterial(material: THREE.Material): void {
    for (const value of Object.values(material)) {
      if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
    }
    material.dispose();
  }

  /** Applique un preset qualite au composer post-FX (bloom on/off, force, demi-res). */
  setQualityPreset(preset: QualityPreset): void {
    this.postfx?.applyPreset(preset);
  }

  /** Propage la taille du buffer au renderer ET au composer post-FX. */
  setSize(width: number, height: number): void {
    this.renderer?.setSize(width, height, false);
    this.postfx?.setSize(width, height);
  }

  addProgressListener(fn: ProgressCallback): void {
    if (typeof fn !== 'function') return;
    this._progressListeners.push(fn);
    fn({ ...this.loadProgress });
  }

  _emitProgress(pct: number, label: string, done = false, failed = false): void {
    this.loadProgress = {
      pct: Math.round(Math.max(0, Math.min(100, pct))),
      label,
      done,
      failed,
    };
    const snapshot = { ...this.loadProgress };
    if (typeof this._onProgressCallback === 'function') {
      try {
        this._onProgressCallback(snapshot);
      } catch (_) {}
    }
    for (const fn of this._progressListeners) {
      try {
        fn(snapshot);
      } catch (_) {}
    }
  }

  has3DFXFor(charId: string): boolean {
    if (charId === 'sonya') return Boolean(this.sonyaFxReady);
    if (charId === 'charlotte') return Boolean(this.charlotteFxReady);
    if (charId === 'yu') return Boolean(this.yuFxReady);
    if (charId === 'aaren') return Boolean(this.aarenFxReady);
    return false;
  }

  setStageLighting(cfg: StageLightingConfig | null): void {
    if (!cfg) return;
    if (this.keyLight) {
      if (cfg.keyColor !== undefined) this.keyLight.color.set(cfg.keyColor);
      if (typeof cfg.keyIntensity === 'number') this.keyLight.intensity = cfg.keyIntensity;
    }
    if (this.ambientLight) {
      if (cfg.ambientColor !== undefined) this.ambientLight.color.set(cfg.ambientColor);
      if (typeof cfg.ambientIntensity === 'number') this.ambientLight.intensity = cfg.ambientIntensity;
    }
    if (this.rimLight) {
      if (cfg.rimColor !== undefined) this.rimLight.color.set(cfg.rimColor);
      if (typeof cfg.rimIntensity === 'number') this.rimLight.intensity = cfg.rimIntensity;
    }
  }

  async _fetchArrayBufferWithProgress(url: string, startPct: number, endPct: number, label: string | null): Promise<ArrayBuffer> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} sur ${url}`);
    }
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (!response.body || typeof response.body.getReader !== 'function' || !contentLength) {
      const buf = await response.arrayBuffer();
      if (label) this._emitProgress(endPct, label, false, false);
      return buf;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    let lastEmitPct = startPct;

    while (true) {
      // Forme non destructuree pour garder le raffinement du ReadableStreamReadResult
      const result = await reader.read();
      if (result.done) break;
      const value = result.value;
      chunks.push(value);
      received += value.byteLength;
      const ratio = Math.min(1, received / contentLength);
      const pct = startPct + ratio * (endPct - startPct);
      if (label && (pct - lastEmitPct >= 2 || ratio >= 1)) {
        lastEmitPct = pct;
        this._emitProgress(pct, label, false, false);
      }
    }

    const combined = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined.buffer as ArrayBuffer;
  }

  /**
   * Recupere un ArrayBuffer VRM depuis le cache ou le telecharge une seule fois.
   */
  _getVrmArrayBuffer(url: string, progressOpts: ProgressOpts | null = null, fallbackUrl: string | null = null): Promise<ArrayBuffer> {
    if (this._vrmBuffers[url]) {
      return Promise.resolve(this._vrmBuffers[url]);
    }
    if (this._vrmBufferPromises[url]) {
      return this._vrmBufferPromises[url];
    }

    const fetchOnce = (targetUrl: string, opts: ProgressOpts | null) =>
      opts
        ? this._fetchArrayBufferWithProgress(targetUrl, opts.start, opts.end, opts.label)
        : fetch(targetUrl).then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status} sur ${targetUrl}`);
            return res.arrayBuffer();
          });

    const p = fetchOnce(url, progressOpts)
      .catch((err) => {
        if (fallbackUrl && fallbackUrl !== url) {
          return fetchOnce(fallbackUrl, progressOpts);
        }
        throw err;
      })
      .then((buf) => {
        this._vrmBuffers[url] = buf;
        delete this._vrmBufferPromises[url];
        return buf;
      })
      .catch((err) => {
        delete this._vrmBufferPromises[url];
        throw err;
      });

    this._vrmBufferPromises[url] = p;
    return p;
  }

  async _parseVrmFromBuffer(buf: ArrayBuffer): Promise<VRM> {
    await yieldToMain();
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder); // VRM .opt.vrm = EXT_meshopt_compression
    loader.register((parser) => new VRMLoaderPlugin(parser));
    const gltf = await loader.parseAsync(buf, 'assets/models/');
    const vrm = gltf.userData.vrm as VRM;
    if (!vrm) throw new Error('VRM non trouve dans le fichier');
    try {
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.combineSkeletons(gltf.scene);
    } catch (_) {
      // Garde le VRM intact si un modele specifique refuse l'optimisation de squelette
    }
    return vrm;
  }

  async _initAssets(): Promise<void> {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder); // ual_combat.glb + *_fx.glb sont compresses Meshopt
    loader.register((parser) => new VRMLoaderPlugin(parser));

    try {
      this._emitProgress(4, 'Téléchargement modèles 3D & animations...', false, false);

      let auxDone = 0;
      const onAuxStep = () => {
        auxDone++;
        const base = Math.max(this.loadProgress.pct, 52 + auxDone * 8);
        this._emitProgress(Math.min(76, base), 'Chargement animations & FX 3D...', false, false);
      };

      const [sonyaBuf, ualGltf, sonyaFxGltf, charlotteFxGltf, yuBowGltf, yuArrowGltf, yuMasksGltf, aarenFxGltf] = await Promise.all([
        this._getVrmArrayBuffer(
          MODEL_PATHS.sonya,
          {
            start: 6,
            end: 54,
            label: 'Téléchargement modèle 3D Sonya V2...',
          },
          MODEL_FALLBACK_PATHS.sonya
        ),
        loader
          .loadAsync(ANIM_LIB_PATH)
          .catch(() => loader.loadAsync(ANIM_LIB_FALLBACK_PATH))
          .then((res) => {
            onAuxStep();
            return res;
          }),
        loader
          .loadAsync('assets/models/sonya_fx.glb')
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('sonya_fx.glb indisponible:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync('assets/models/charlotte_fx.glb')
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('charlotte_fx.glb indisponible, repli procedural 3D actif:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync(YU_BOW_PATH)
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('yu_bow.glb indisponible, arc procedural 3D actif:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync(YU_ARROW_PATH)
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('yu_arrow.glb indisponible, fleches procedurales 3D actives:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync(YU_MASKS_PATH)
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('yu_masks.glb indisponible, masques proceduraux 3D actifs:', err);
            onAuxStep();
            return null;
          }),
        loader
          .loadAsync('assets/models/aaren_fx.glb')
          .then((res) => {
            onAuxStep();
            return res;
          })
          .catch((err) => {
            console.warn('aaren_fx.glb indisponible, FX proceduraux 3D actifs:', err);
            onAuxStep();
            return null;
          }),
      ]);

      this._ualGltf = ualGltf;

      this._emitProgress(80, 'Initialisation rigs VRM 1.0 & FX 3D...', false, false);
      await yieldToMain();

      if (sonyaFxGltf) {
        this.fx3d = new SonyaFX3DManager(this.scene, sonyaFxGltf);
        this.sonyaFxReady = true;
      }

      // CharlotteFX3DManager gere nativement son repli procedural si charlotteFxGltf est null
      this.charlotteFx3d = new CharlotteFX3DManager(this.scene, charlotteFxGltf);
      this.charlotteFxReady = true;

      // YuFX3DManager gere de meme son repli procedural (arc + fleches + masques)
      // si les GLB manquent — yu_masks.glb est optionnel (repli coque galbee concave)
      this.yuFx3d = new YuFX3DManager(this.scene, yuBowGltf, yuArrowGltf, yuMasksGltf);
      this.yuFxReady = true;

      this.aarenFx3d = new AarenFX3DManager(this.scene, aarenFxGltf);
      this.aarenFxReady = true;

      this.fxReady = Boolean(this.sonyaFxReady || this.charlotteFxReady || this.yuFxReady || this.aarenFxReady);

      const sonyaVrm = await this._parseVrmFromBuffer(sonyaBuf);
      this._emitProgress(92, 'Préparation scène 2.5D multi-combattants...', false, false);
      await yieldToMain();

      const sonyaP1 = new VRMFighterActor('sonya', sonyaVrm, ualGltf, {
        isMirrorP2: false,
        sonyaFx3d: this.fx3d,
        charlotteFx3d: this.charlotteFx3d,
        yuFx3d: this.yuFx3d,
        aarenFx3d: this.aarenFx3d,
      });
      this.actorPool.p1.sonya = sonyaP1;
      this.actors.p1 = sonyaP1;
      this.scene.add(sonyaP1.root);
      this.scene.add(sonyaP1.lookTarget);

      this.ready = true;
      this._emitProgress(100, 'Modèles 3D prêts !', true, false);

      // Prechargement silencieux en tache de fond de CharlotteV1 pour un lancement instantane
      this._getVrmArrayBuffer(MODEL_PATHS.charlotte, null, MODEL_FALLBACK_PATHS.charlotte).catch(() => {});
    } catch (err) {
      console.warn('Échec du chargement des assets VRM, aucun repli 2D:', err);
      this.failed = true;
      this._emitProgress(100, 'Échec du chargement des assets 3D', true, true);
    }
  }

  ingestEvents(events: readonly EngineEvent[], C: StageConstants): void {
    if (!events || !events.length || !C) return;

    const sonyaEvents: EngineEvent[] = [];
    const charlotteEvents: EngineEvent[] = [];
    const yuEvents: EngineEvent[] = [];
    const aarenEvents: EngineEvent[] = [];
    const matchChars = this._lastMatchChars;

    for (const ev of events) {
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
      const isCharMove = moveId.startsWith('charlotte_');
      const isSonyaMove = moveId.startsWith('sonya_');
      const isYuMove = moveId.startsWith('yu_');
      const isAarenMove = moveId.startsWith('aaren_');
      const attackerId = ev.attackerId;
      const ownerId = ev.ownerId;
      const attackerChar = typeof attackerId === 'string' ? matchChars[attackerId as PlayerSlot] : null;
      const ownerChar = typeof ownerId === 'string' ? matchChars[ownerId as PlayerSlot] : null;

      if (
        ev.type === 'guard_break' ||
        ev.type === 'counter_parry' ||
        ev.type === 'projectile_parry' ||
        ev.type === 'blade_throw' ||
        ev.type === 'duo_spawn' ||
        ev.type === 'duo_sync_hit' ||
        ev.type === 'charles_shockwave' ||
        ev.type === 'charlotte_buff_broken' ||
        ev.type === 'duo_end'
      ) {
        charlotteEvents.push(ev);
      } else if (
        ev.type === 'lasso_pull' ||
        ev.type === 'love_song_stun' ||
        ev.type === 'spotlight_grapple' ||
        ev.type === 'pink_cloud_spawn'
      ) {
        sonyaEvents.push(ev);
      } else if (
        ev.type === 'arrow_shot' ||
        ev.type === 'yu_mask_change' ||
        ev.type === 'yu_super_masks' ||
        // 'yu_trap' est emis par le moteur JS mais absent du union EngineEventType
        (ev.type as string) === 'yu_trap'
      ) {
        yuEvents.push(ev);
      } else if (
        ev.type === 'aaren_shield_start' ||
        ev.type === 'aaren_shield_block' ||
        ev.type === 'aaren_shield_break' ||
        ev.type === 'aaren_shield_shatter' ||
        ev.type === 'aaren_swallow' ||
        ev.type === 'aaren_spit' ||
        ev.type === 'aaren_spit_shot' ||
        ev.type === 'aaren_trampoline' ||
        ev.type === 'aaren_koglog_start' ||
        ev.type === 'aaren_koglog_end' ||
        ev.type === 'aaren_slow'
      ) {
        aarenEvents.push(ev);
      } else if (isCharMove || attackerChar === 'charlotte' || ownerChar === 'charlotte') {
        charlotteEvents.push(ev);
      } else if (isSonyaMove || attackerChar === 'sonya' || ownerChar === 'sonya') {
        sonyaEvents.push(ev);
      } else if (isYuMove || attackerChar === 'yu' || ownerChar === 'yu') {
        yuEvents.push(ev);
      } else if (isAarenMove || attackerChar === 'aaren' || ownerChar === 'aaren') {
        aarenEvents.push(ev);
      } else {
        // Repli generique si un autre personnage (ex: perso legacy) declenche un hit/block/super_flash
        // Un seul gestionnaire recoit l'evenement pour eviter tout double-burst
        if (matchChars.p1 === 'sonya' || matchChars.p2 === 'sonya') {
          sonyaEvents.push(ev);
        } else if (matchChars.p1 === 'charlotte' || matchChars.p2 === 'charlotte') {
          charlotteEvents.push(ev);
        } else if (matchChars.p1 === 'yu' || matchChars.p2 === 'yu') {
          yuEvents.push(ev);
        } else if (matchChars.p1 === 'aaren' || matchChars.p2 === 'aaren') {
          aarenEvents.push(ev);
        }
      }
    }

    if (this.fx3d && this.sonyaFxReady && sonyaEvents.length > 0) {
      this.fx3d.ingestEvents(sonyaEvents, C);
    }
    if (this.charlotteFx3d && this.charlotteFxReady && charlotteEvents.length > 0) {
      this.charlotteFx3d.ingestEvents(charlotteEvents, C, matchChars);
    }
    if (this.yuFx3d && this.yuFxReady && yuEvents.length > 0) {
      this.yuFx3d.ingestEvents(yuEvents, C, matchChars);
    }
    if (this.aarenFx3d && this.aarenFxReady && aarenEvents.length > 0) {
      this.aarenFx3d.ingestEvents(aarenEvents, C, matchChars);
    }
  }

  _ensureActor(slot: PlayerSlot, charId: string, isMirrorP2: boolean): VRMFighterActor | null {
    if (!this.ready || !this._ualGltf || !SUPPORTED_VRM_CHARS.has(charId)) return null;
    // Copie locale : le narrowing de this._ualGltf ne tient pas dans les closures .then()
    const ualGltf = this._ualGltf;

    const existing = this.actorPool[slot][charId];
    if (existing) {
      existing.setMirrorTint(slot === 'p2' && isMirrorP2);
      return existing;
    }

    const loadKey = `${slot}:${charId}`;
    if (!this._loadingActorKeys.has(loadKey)) {
      this._loadingActorKeys.add(loadKey);
      const url = MODEL_PATHS[charId];
      const fallbackUrl = MODEL_FALLBACK_PATHS[charId];
      this._getVrmArrayBuffer(url, null, fallbackUrl)
        .then((buf) => this._parseVrmFromBuffer(buf))
        .then((vrm) => {
          const actor = new VRMFighterActor(charId, vrm, ualGltf, {
            isMirrorP2: slot === 'p2' && isMirrorP2,
            sonyaFx3d: this.fx3d,
            charlotteFx3d: this.charlotteFx3d,
            yuFx3d: this.yuFx3d,
            aarenFx3d: this.aarenFx3d,
          });
          actor.root.visible = false;
          this.actorPool[slot][charId] = actor;
          this.scene.add(actor.root);
          this.scene.add(actor.lookTarget);
          this._loadingActorKeys.delete(loadKey);
        })
        .catch((err) => {
          console.warn(`Echec chargement acteur VRM ${charId} (${slot}):`, err);
          this._loadingActorKeys.delete(loadKey);
        });
    }
    return null;
  }

  /**
   * Charge paresseusement CharlesV1.vrm (avec cache partage & repli UAL Mannequin stylise)
   * des qu'une Charlotte est presente dans le match, afin qu'il apparaisse instantanement au Super Duo.
   */
  _ensureDoubleActor(slot: PlayerSlot): CompanionActorLike | null {
    if (!this.ready || !this._ualGltf) return null;
    if (this.doubleActors[slot]) return this.doubleActors[slot];
    const ualGltf = this._ualGltf;

    if (!this._loadingDoubleSlots.has(slot)) {
      this._loadingDoubleSlots.add(slot);
      this._getVrmArrayBuffer(MODEL_PATHS.charles, null, MODEL_FALLBACK_PATHS.charles)
        .then((buf) => this._parseVrmFromBuffer(buf))
        .then((vrm) => {
          const actor = new VRMFighterActor('charles', vrm, ualGltf, {
            isCompanion: true,
            charlotteFx3d: this.charlotteFx3d,
          });
          actor.root.visible = false;
          this.doubleActors[slot] = actor;
          this.scene.add(actor.root);
          this.scene.add(actor.lookTarget);
          this._loadingDoubleSlots.delete(slot);
        })
        .catch((err) => {
          console.warn(`CharlesV1.vrm indisponible (${slot}), repli Mannequin UAL stylise:`, err);
          const fallback = new StylizedMannequinCompanionActor(this.charlotteFx3d);
          this.doubleActors[slot] = fallback;
          this.scene.add(fallback.root);
          this._loadingDoubleSlots.delete(slot);
        });
    }
    return null;
  }

  /**
   * Charge paresseusement les 3 vrais clones VRM de Yu (Renard cote / bas /
   * haut) pour chaque joueur jouant yu — exactement le pattern de
   * _ensureDoubleActor : le buffer de YUV1 est deja en cache via
   * _getVrmArrayBuffer (aucun re-telechargement reseau, meme en miroir Yu/Yu).
   */
  _ensureYuFoxActors(slot: PlayerSlot): YuFoxTrio | null {
    if (!this.ready || !this._ualGltf) return null;
    if (this.yuFoxActors[slot]) return this.yuFoxActors[slot];

    if (!this._loadingYuFoxSlots.has(slot)) {
      this._loadingYuFoxSlots.add(slot);
      this._getVrmArrayBuffer(MODEL_PATHS.yu, null, MODEL_FALLBACK_PATHS.yu)
        .then(async (buf) => {
          const trio: YuFoxTrio = { clone: null, decoy: null, ghost: null };
          for (const kind of ['clone', 'decoy', 'ghost'] as const) {
            const vrm = await this._parseVrmFromBuffer(buf);
            const actor = new VRMYuFoxCloneActor(kind, vrm, this.yuFx3d);
            actor.hide();
            trio[kind] = actor;
            this.scene.add(actor.root);
          }
          this.yuFoxActors[slot] = trio;
          this._loadingYuFoxSlots.delete(slot);
        })
        .catch((err) => {
          console.warn(`Clones VRM de Yu indisponibles (${slot}), entites Renard sans corps 3D:`, err);
          this._loadingYuFoxSlots.delete(slot);
        });
    }
    return null;
  }

  /**
   * Synchronise les clones VRM orange de Yu sur les entites moteur du masque
   * Renard. Toute entite absente (expiration, reset de round, changement de
   * personnage, slot non-yu) => clone IMMEDIATEMENT cache (visible = false) :
   * jamais de clone fige qui reste a l'ecran, meme en miroir.
   */
  _syncYuFoxClones(engine: VRMEngineLike, dt: number, C: StageConstants): void {
    if (!engine) return;
    const pairs: Array<[PlayerSlot, VRMFighterLike]> = [
      ['p1', engine.p1],
      ['p2', engine.p2],
    ];
    for (const [slot, f] of pairs) {
      const trio = this.yuFoxActors[slot];
      if (!trio) continue;
      const isYu = Boolean(f && f.charId === 'yu');

      // Renard Cote : clone de la feinte, pose menacante figee, fondu sur framesLeft
      const clone = isYu ? f.yuClone : null;
      if (trio.clone) {
        if (clone) {
          const total = (C && C.YU_FOX_CLONE_FRAMES) || 42;
          const left = Math.max(0, Math.min(1, (clone.framesLeft || 0) / total));
          const facing =
            typeof clone.facing === 'number' ? clone.facing : f.facing >= 0 ? 1 : -1;
          trio.clone.showAt(
            clone.x,
            clone.y,
            facing,
            YU_CLONE_HOLO.opacity * (0.35 + 0.65 * left),
            1,
            dt,
            C
          );
        } else {
          trio.clone.hide();
        }
      }

      // Renard Bas : leurre immobile en garde, leger pulse d'opacite
      const decoy = isYu ? f.yuDecoy : null;
      if (trio.decoy) {
        if (decoy) {
          const pulse = 0.9 + 0.1 * Math.sin(trio.decoy._clock * 6.5);
          trio.decoy.showAt(
            decoy.x,
            decoy.y,
            decoy.facing === undefined ? 1 : decoy.facing,
            YU_CLONE_HOLO.opacity * pulse,
            0.15,
            dt,
            C
          );
        } else {
          trio.decoy.hide();
        }
      }

      // Renard Haut : UN SEUL double, strictement IMMOBILE a son point de
      // spawn (f.yuGhost.x, f.yuGhost.y) avec f.yuGhost.facing — il ne suit
      // JAMAIS les deplacements de Yu. Pose de tir animee sur shotIn.
      const ghost = isYu ? f.yuGhost : null;
      if (trio.ghost) {
        if (ghost) {
          const interval = (C && C.YU_FOX_GHOST_INTERVAL) || 20;
          const shotIn = typeof ghost.shotIn === 'number' ? ghost.shotIn : interval;
          const draw = Math.max(0, Math.min(1, 1 - shotIn / Math.max(1, interval)));
          const pulse = 0.85 + 0.15 * Math.sin(trio.ghost._clock * 4.2);
          trio.ghost.showAt(
            ghost.x,
            ghost.y,
            ghost.facing === undefined ? 1 : ghost.facing,
            YU_CLONE_HOLO.opacity * pulse,
            draw,
            dt,
            C
          );
        } else {
          trio.ghost.hide();
        }
      }
    }
  }

  /**
   * Precharge les acteurs 3D du matchup des la selection de personnages / scene
   * pour eviter tout micro-gel (parsing VRM) au demarrage du combat.
   */
  preloadMatchup(p1CharId: string, p2CharId: string): void {
    if (!this.ready || this.failed) return;
    const isMirror = p1CharId === p2CharId;
    if (SUPPORTED_VRM_CHARS.has(p1CharId)) {
      this._ensureActor('p1', p1CharId, false);
      if (p1CharId === 'charlotte') this._ensureDoubleActor('p1');
      if (p1CharId === 'yu') this._ensureYuFoxActors('p1');
    }
    if (SUPPORTED_VRM_CHARS.has(p2CharId)) {
      this._ensureActor('p2', p2CharId, isMirror);
      if (p2CharId === 'charlotte') this._ensureDoubleActor('p2');
      if (p2CharId === 'yu') this._ensureYuFoxActors('p2');
    }
  }

  /**
   * Synchronise la camera Perspective 3D exactement sur la camera 2D (camX, camY, camZoom, shake).
   */
  _syncCamera(camX: number, camY: number, camZoom: number, shakeX: number, shakeY: number, C: StageConstants): void {
    const visibleHeightMeters = (this.height / camZoom) / PIXELS_PER_METER;
    const halfFovRad = THREE.MathUtils.degToRad(CAMERA_FOV_DEG * 0.5);
    const distZ = (visibleHeightMeters * 0.5) / Math.tan(halfFovRad);

    const cx = (camX - shakeX / camZoom - this.width * 0.5) / PIXELS_PER_METER;
    const cy = (C.GROUND_Y - (camY - shakeY / camZoom)) / PIXELS_PER_METER;

    this.camera.position.set(cx, cy, distZ);
    this.camera.lookAt(cx, cy, 0);
  }

  renderFrame(
    engine: VRMEngineLike,
    paused: boolean,
    camState: CameraState,
    fighterFx: Record<PlayerSlot, FighterFxState | null>,
    getHitJitter: (f: VRMFighterLike, engine: VRMEngineLike) => number,
    C: StageConstants
  ): { p1: boolean; p2: boolean } {
    if (!this.ready || this.failed || !this.renderer) return { p1: false, p2: false };

    const now = performance.now();
    const rawDt = this._lastRenderMs ? (now - this._lastRenderMs) / 1000 : 1 / 60;
    this._lastRenderMs = now;
    const dt = paused ? 0 : Math.min(0.05, Math.max(0.001, rawDt));

    this._lastMatchChars.p1 = engine.p1.charId;
    this._lastMatchChars.p2 = engine.p2.charId;

    this._syncCamera(
      camState.camX,
      camState.camY,
      camState.camZoom,
      camState.shakeX,
      camState.shakeY,
      C
    );

    const rendered: { p1: boolean; p2: boolean } = { p1: false, p2: false };
    const isMirror = engine.p1.charId === engine.p2.charId;
    let anySonya = false;
    let anyCharlotte = false;
    let anyYu = false;
    let anyAaren = false;

    const slotPairs: Array<[PlayerSlot, VRMFighterLike, VRMFighterLike]> = [
      ['p1', engine.p1, engine.p2],
      ['p2', engine.p2, engine.p1],
    ];
    for (const [slot, f, opp] of slotPairs) {
      const charId = f.charId;
      const wantVrm = SUPPORTED_VRM_CHARS.has(charId);

      if (charId === 'sonya') anySonya = true;
      if (charId === 'charlotte') anyCharlotte = true;
      if (charId === 'yu') anyYu = true;
      if (charId === 'aaren') anyAaren = true;

      // Masque les autres acteurs deja charges dans ce slot (ex: changement de personnage)
      for (const [pooledChar, pooledActor] of Object.entries(this.actorPool[slot])) {
        if (pooledChar !== charId && pooledActor) {
          pooledActor.root.visible = false;
        }
      }

      const hiddenInCloud =
        typeof engine.isFighterInPinkCloud === 'function' &&
        engine.isFighterInPinkCloud(f);
      const hiddenSwallowed = f.state === C.STATE.SWALLOWED;
      const hiddenActor = hiddenInCloud || hiddenSwallowed;

      const actor = wantVrm ? this._ensureActor(slot, charId, isMirror && slot === 'p2') : null;
      const doubleActor = charId === 'charlotte' ? this._ensureDoubleActor(slot) : null;
      // Clones VRM du masque Renard : charges des qu'un yu est dans le match
      if (charId === 'yu') this._ensureYuFoxActors(slot);
      const charlesControlling = Boolean(charId === 'charlotte' && (f.doubleTimer || 0) > 0 && doubleActor);

      // Pendant les 10s d'ulti : le joueur controle CharlesV1.vrm au premier plan (f.x, f.y)
      // et CharlotteV1.vrm danse en retrait a (f.doubleX, GROUND_Y) !
      const hitFlash = !hiddenActor && f.state === C.STATE.HITSTUN && engine.frame % 4 < 2;
      const invulnHex = !hiddenActor && f.invulnFrames > 0
        ? (charId === 'charlotte' ? 0x60a5fa : charId === 'yu' ? 0x34d399 : charId === 'aaren' ? 0xa855f7 : 0xf472b6)
        : 0;

      if (charlesControlling && doubleActor) {
        this.actors[slot] = doubleActor;
        doubleActor.root.visible = !hiddenActor;
        const fx = fighterFx[slot];
        const jitterX = getHitJitter(f, engine);
        if (typeof doubleActor.setVisualFeedback === 'function') {
          doubleActor.setVisualFeedback(hitFlash, invulnHex);
        }
        if (typeof doubleActor.update === 'function') {
          doubleActor.update(f, opp, engine, fx, jitterX, dt, C);
        } else {
          doubleActor.updateAsCompanion(f, opp, engine, dt, C);
        }
        if (actor) {
          actor.root.visible = true;
          actor.setVisualFeedback(false, 0);
          actor.updateAsBuffDancer(f, opp, engine, dt, C);
        }
        rendered[slot] = true;
      } else {
        this.actors[slot] = actor;
        if (actor) {
          actor.root.visible = !hiddenActor;
          actor.setVisualFeedback(hitFlash, invulnHex);
          const fx = fighterFx[slot];
          const jitterX = getHitJitter(f, engine);
          actor.update(f, opp, engine, fx, jitterX, dt, C);
          rendered[slot] = true;
        }
        if (this.doubleActors[slot]) {
          this.doubleActors[slot].root.visible = false;
        }
      }
    }

    const hasBladeProjectiles = (engine.projectiles || []).some(
      (p) => p && (p.kind === 'blade_boomerang' || p.kind === 'blade_homing')
    );
    const hasPinkClouds = (engine.pinkClouds || []).length > 0;
    const hasArrowProjectiles = (engine.projectiles || []).some(
      (p) => p && typeof p.kind === 'string' && p.kind.startsWith('arrow')
    );
    const hasAarenSpit = (engine.projectiles || []).some(
      (p) => p && p.kind === 'aaren_spit'
    );

    // Clones VRM du masque Renard (yuClone / yuDecoy / yuGhost) : synchronises
    // sur les entites moteur avant le rendu — caches immediatement si absents.
    this._syncYuFoxClones(engine, dt, C);

    if (rendered.p1 || rendered.p2 || hasBladeProjectiles || hasPinkClouds || hasArrowProjectiles || hasAarenSpit) {
      if (this.fx3d && (anySonya || hasPinkClouds || this.fx3d.bursts.length > 0)) {
        this.fx3d.update(engine, this.actors, dt, C);
      }
      if (this.charlotteFx3d && (anyCharlotte || hasBladeProjectiles || this.charlotteFx3d.bursts.length > 0)) {
        this.charlotteFx3d.update(engine, this.actors, this.doubleActors, dt, C);
      }
      if (
        this.yuFx3d &&
        (anyYu || hasArrowProjectiles || this.yuFx3d.bursts.some((b) => b.active))
      ) {
        this.yuFx3d.update(engine, this.actors, dt, C);
      }
      if (this.aarenFx3d && (anyAaren || hasAarenSpit || this.aarenFx3d.bursts.length > 0)) {
        this.aarenFx3d.update(engine, this.actors, dt, C);
      }
      if (this.postfx) this.postfx.render();
      else this.renderer.render(this.scene, this.camera);
    }

    return rendered;
  }

  get domElement(): HTMLCanvasElement | null {
    return this.renderer ? this.renderer.domElement : null;
  }
}

export { MultiVRMStage as SonyaVRMStage };

// Expose l'instance partagee pour FightRenderer (scripts classiques)
declare global {
  interface Window {
    /** Namespace global historique du jeu (scripts non modules). */
    SF?: {
      CONSTANTS?: unknown;
      VRMStage?: unknown;
      vrmStage?: MultiVRMStage;
      [key: string]: unknown;
    };
  }
}

window.SF = window.SF || {};
window.SF.VRMStage = MultiVRMStage;
// Instance partagee en lazy getter : ne construit aucun WebGLRenderer au chargement
// du module, sinon le probe WebGL2 de main.ts ne suffit pas a garder l'ecran
// d'erreur #webgl-error-overlay propre (pas de console.error de Three.js).
let sharedVRMStage: MultiVRMStage | null = null;
Object.defineProperty(window.SF, 'vrmStage', {
  configurable: true,
  get(): MultiVRMStage {
    if (!sharedVRMStage) sharedVRMStage = new MultiVRMStage(960, 540);
    return sharedVRMStage;
  },
});
