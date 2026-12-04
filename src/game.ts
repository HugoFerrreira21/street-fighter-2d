/**
 * src/game.ts — Orchestrateur de combat.
 *
 * Branche le moteur de jeu deterministe (src/core/*) avec le rendu 3D
 * (src/render/*) et fait tourner la boucle de jeu a pas fixe (FIXED_DT)
 * pilotee par requestAnimationFrame, comme le faisait l'ancien main.js :
 *
 *   1. input.poll()
 *   2. accumulateur FIXED_DT -> engine.step(...) + ingestEvents + audio
 *   3. detection PHASE.MATCH_END -> callback onMatchEnd
 *   4. audio.setMusicState(...)
 *   5. rendu : vrmStage.renderFrame(...) puis hudOverlay.drawHUD(...)
 */

import * as THREE from 'three';

import {
  CONSTANTS,
  FIXED_DT,
  PUSHBOX_WIDTH,
  STAGE_HEIGHT,
  STAGE_WIDTH,
} from './core/constants';
import { FightEngine } from './core/engine';
import { FighterAI } from './core/ai';
import { KeyboardController } from './core/input';
import { SoundFX } from './core/audio';
import { TrainingController } from './core/training';
import type {
  AIDifficulty,
  CameraState,
  EngineEvent,
  FighterId,
  FighterRuntimeState,
  GameMode,
  HitboxRect,
  InputState,
  PlayerSlot,
  QualityPresetId,
  StageId,
} from './core/types';
import { MultiVRMStage } from './render/vrm_stage';
import type { LoadProgress } from './render/vrm_stage';
import { HUDOverlay } from './render/hud_overlay';
import type { HUDDrawEngine, HUDDrawFighter } from './render/hud_overlay';
import { CameraDirector } from './render/camera_director';
import { Stage3DManager } from './render/stage3d_manager';
import { resolveQualityPreset } from './render/quality';
import type { QualityPreset } from './render/quality';
import { STAGE_MAP } from './stages/stages.data';

export interface GameOrchestratorOptions {
  webglCanvas: HTMLCanvasElement;
  hudCanvas: HTMLCanvasElement;
  mode: GameMode;
  p1Char: FighterId;
  p2Char: FighterId;
  stageId: StageId;
  difficulty: AIDifficulty;
  quality: QualityPresetId;
  /**
   * Instance de KeyboardController partagee avec l'UI (remapping, badges manette,
   * raccourcis globaux). Si absent, l'orchestrateur en cree une et la branche
   * lui-meme sur le canvas WebGL.
   */
  input?: KeyboardController;
  /**
   * Instance de SoundFX partagee avec l'UI (reglages audio du menu Parametres).
   * Si absent, l'orchestrateur en cree une (et la detruit au dispose).
   */
  audio?: SoundFX;
  onMatchEnd?: (winner: PlayerSlot | null, score: { p1: number; p2: number }) => void;
  onLoadingProgress?: (p: LoadProgress) => void;
}

/** Contrat interne (non exporte) de MultiVRMStage.renderFrame, recupere par introspection. */
type RenderFrameParams = Parameters<MultiVRMStage['renderFrame']>;
type VrmEngineView = RenderFrameParams[0];
type FighterFxMap = RenderFrameParams[3];
type HitJitterFn = RenderFrameParams[4];

const CAM_LERP_X = 0.12;
const CAM_LERP_ZOOM = 0.1;
const CAM_TARGET_Y = 300;
const CAM_TARGET_ZOOM = 1.0;

export class GameOrchestrator {
  private readonly opts: GameOrchestratorOptions;

  // ── Moteur (core) ──
  private readonly engine: FightEngine;
  private readonly ai: FighterAI;
  private readonly _input: KeyboardController;
  private readonly _audio: SoundFX;
  private readonly _training: TrainingController;
  private readonly ownsInput: boolean;
  private readonly ownsAudio: boolean;

  // ── Rendu (render) ──
  private readonly vrmStage: MultiVRMStage;
  private readonly hud: HUDOverlay;
  private readonly cameraDirector: CameraDirector;
  private readonly stage3d: Stage3DManager;
  private readonly hudView: HUDDrawEngine;
  private readonly vrmView: VrmEngineView;

  private quality: QualityPreset;
  private stageFrame: HTMLElement | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private _debugHitboxes = false;

  // ── Boucle ──
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private running = false;
  private paused = false;
  private matchEndShown = false;
  private disposed = false;

  // ── Camera 2.5D (comme renderer.js) ──
  private camX = STAGE_WIDTH / 2;
  private camY = CAM_TARGET_Y;
  private camZoom = CAM_TARGET_ZOOM;
  private readonly camState: CameraState = {
    camX: this.camX,
    camY: this.camY,
    camZoom: this.camZoom,
    shakeX: 0,
    shakeY: 0,
  };

  constructor(opts: GameOrchestratorOptions) {
    this.opts = opts;

    // Moteur + entites peripheriques (input/audio peuvent etre injectes par l'UI)
    this.engine = new FightEngine({ p1Char: opts.p1Char, p2Char: opts.p2Char });
    this.engine.setCharacters(opts.p1Char, opts.p2Char);
    this.ai = new FighterAI('p2', opts.difficulty);
    this.ownsInput = !opts.input;
    this.ownsAudio = !opts.audio;
    this._input = opts.input ?? new KeyboardController();
    this._audio = opts.audio ?? new SoundFX();
    if (this.ownsInput) this._input.attach(opts.webglCanvas);
    this._training = new TrainingController();
    if (opts.mode === 'training') {
      this._training.enter(this.engine);
    }

    // Rendu 3D : le MultiVRMStage possede son propre WebGLRenderer/canvas,
    // on remplace le placeholder #webgl-canvas du .stage-frame par son domElement.
    this.vrmStage = new MultiVRMStage(STAGE_WIDTH, STAGE_HEIGHT);
    this.attachGlCanvas();

    this.hud = new HUDOverlay(opts.hudCanvas);
    this.cameraDirector = new CameraDirector(STAGE_WIDTH / STAGE_HEIGHT);
    this.stage3d = new Stage3DManager(this.vrmStage.scene);

    this.quality = resolveQualityPreset(opts.quality);
    this.applyQuality();

    const stage = STAGE_MAP[opts.stageId] ?? STAGE_MAP.love_song_arena;
    this.vrmStage.setStageLighting(stage.lighting3d);
    this.vrmStage.preloadMatchup(opts.p1Char, opts.p2Char);
    if (opts.onLoadingProgress) this.vrmStage.onProgress = opts.onLoadingProgress;

    // Vues "live" sur le moteur (getters : resetMatch() remplace p1/p2, jamais capture statique)
    this.hudView = this.buildHudView();
    this.vrmView = this.buildVrmView();

    this.observeResize();
  }

  // ─── API publique ──────────────────────────────────────────────────────────

  /** Configure le moteur, charge le stage 3D, precharge les VRM et lance la boucle RAF. */
  start(): void {
    if (this.running) return;
    this._audio.unlock();
    const stage = STAGE_MAP[this.opts.stageId] ?? STAGE_MAP.love_song_arena;
    void this.stage3d.loadStage(stage, this.quality).catch((err: unknown) => {
      console.warn('Chargement du stage 3D echoue, decor de repli conserve:', err);
    });
    this.resetRun();
    this.running = true;
    this.rafId = requestAnimationFrame(this.tick);
  }

  /** Annule la boucle RAF et detache les observateurs (les ressources GL partagees sont conservees). */
  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this._audio.setMusicState(null, true, false);
  }

  /**
   * Arret + liberation de toutes les ressources (contexte WebGL, scene 3D,
   * AudioContext) : a appeler au changement de match / retour menu, sinon
   * chaque combat fuirait un contexte GL (crash navigateur apres ~16 matchs).
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.stage3d.dispose();
    this.vrmStage.onProgress = null;
    this.vrmStage.dispose();
    // Les instances injectees par l'UI (menu) restent vivantes apres le combat.
    if (this.ownsInput) this._input.detach();
    if (this.ownsAudio) this._audio.destroy();
  }

  /** Moteur de combat (lecture seule, utile pour les tests E2E via window.__sfGame). */
  get fightEngine(): FightEngine {
    return this.engine;
  }

  /**
   * Hook de test/debug : avance la simulation de `steps` pas fixes SYNCHRONOUSEMENT
   * (poll input + engine.step, sans rendu). Permet aux tests E2E headless de progresser
   * dans le match meme quand le rendu SwiftShader tourne a quelques fps seulement.
   */
  debugStep(steps: number): void {
    if (this.disposed || !this.running) return;
    this.input.poll();
    const n = Math.max(0, Math.min(600, Math.floor(steps)));
    for (let i = 0; i < n; i++) {
      this.stepSimulation();
      if (this.engine.phase === CONSTANTS.PHASE.MATCH_END) break;
    }
  }

  /** Controleur clavier (partage avec l'UI quand injecte via les options). */
  get input(): KeyboardController {
    return this._input;
  }

  /** Moteur audio SoundFX (partage avec l'UI quand injecte via les options). */
  get audio(): SoundFX {
    return this._audio;
  }

  /** Controleur d'entrainement : mannequin, frame data, options (regen, jauge...). */
  get training(): TrainingController {
    return this._training;
  }

  /** Hitboxes/hurtboxes de debug affichees par-dessus le HUD (raccourci H / bouton Hitboxes). */
  get debugHitboxes(): boolean {
    return this._debugHitboxes;
  }

  set debugHitboxes(v: boolean) {
    this._debugHitboxes = Boolean(v);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.lastTime = 0; // evite un saut d'accumulateur apres la pause
  }

  /** Remet le match a zero (meme perso/stage) et relance la boucle si besoin. */
  restart(): void {
    if (this.running) {
      this.resetRun();
    } else {
      this.start();
    }
  }

  setQuality(quality: QualityPresetId): void {
    this.quality = resolveQualityPreset(quality);
    this.applyQuality();
    // Le stage est cache en memoire : re-attache avec le nouveau preset (ombres, etc.)
    const stage = STAGE_MAP[this.opts.stageId] ?? STAGE_MAP.love_song_arena;
    void this.stage3d.loadStage(stage, this.quality).catch(() => undefined);
  }

  get isRunning(): boolean {
    return this.running;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  // ─── Internes ──────────────────────────────────────────────────────────────

  private resetRun(): void {
    this.engine.setCharacters(this.opts.p1Char, this.opts.p2Char);
    this.ai.setDifficulty(this.opts.difficulty);
    if (this.opts.mode === 'training') {
      this._training.enter(this.engine);
      this._training.resetPositions(this.engine);
    }
    this.accumulator = 0;
    this.lastTime = 0;
    this.paused = false;
    this.matchEndShown = false;
    this.camX = STAGE_WIDTH / 2;
    this.camY = CAM_TARGET_Y;
    this.camZoom = CAM_TARGET_ZOOM;
    this.cameraDirector.reset();
  }

  private attachGlCanvas(): void {
    const gl = this.vrmStage.domElement;
    // Apres un premier combat, le placeholder d'origine est detache du DOM :
    // on retombe sur le .stage-frame reel pour localiser le canvas courant.
    const frame =
      this.opts.webglCanvas.parentElement ??
      (document.querySelector('.stage-frame') as HTMLElement | null);
    this.stageFrame = frame;
    if (!gl) return; // WebGL indisponible : on garde le placeholder
    gl.id = 'webgl-canvas'; // conserve le style CSS (#webgl-canvas { position:absolute; inset:0; ... })
    const existing = frame ? frame.querySelector('#webgl-canvas') : null;
    if (existing && existing !== gl) {
      existing.replaceWith(gl);
    } else if (!existing && frame && !frame.contains(gl)) {
      frame.insertBefore(gl, frame.firstChild);
    } else if (!frame) {
      this.opts.webglCanvas.replaceWith(gl);
    }
  }

  private applyQuality(): void {
    const renderer = this.vrmStage.renderer;
    if (!renderer) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.quality.dprCap));
    renderer.shadowMap.enabled = this.quality.shadowMapType !== 'off';
    if (this.quality.shadowMapType === 'basic') renderer.shadowMap.type = THREE.BasicShadowMap;
    else if (this.quality.shadowMapType === 'pcf') renderer.shadowMap.type = THREE.PCFShadowMap;
    // three r187 a retire PCFSoftShadowMap : 'pcfsoft' retombe sur PCFShadowMap (le plus doux disponible)
    else if (this.quality.shadowMapType === 'pcfsoft') renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.needsUpdate = true;
    // Bloom (PostFX) selon le preset : bas = off, moyen/haut = on
    this.vrmStage.setQualityPreset(this.quality);
  }

  private applySize(width: number, height: number): void {
    if (width <= 0 || height <= 0) return;
    const aspect = width / height;
    this.cameraDirector.setAspect(aspect);
    this.vrmStage.camera.aspect = aspect;
    this.vrmStage.camera.updateProjectionMatrix();
    // Le canvas est etire en CSS (setSize(..., false)) : le buffer suit la taille reelle.
    // setSize propage aussi au composer post-FX (bloom).
    this.vrmStage.setSize(width, height);
  }

  private observeResize(): void {
    if (this.resizeObserver || !this.stageFrame || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver((entries) => {
      const target = entries[0]?.target as HTMLElement | undefined;
      if (!target) return;
      this.applySize(target.clientWidth, target.clientHeight);
    });
    this.resizeObserver.observe(this.stageFrame);
    // Taille initiale (le .stage-frame a deja ses dimensions CSS au demarrage)
    this.applySize(this.stageFrame.clientWidth, this.stageFrame.clientHeight);
  }

  /** Un pas de simulation fixe : inputs -> engine.step -> events -> VRM + audio. */
  private stepSimulation(): void {
    const mode = this.opts.mode;
    let p1Input: InputState;
    let p2Input: InputState;
    let events: EngineEvent[];

    if (mode === 'training') {
      p1Input = this._input.getP1Input(true);
      p2Input = this._training.getDummyInput(this.engine);
      events = this.engine.step(p1Input, p2Input);
      this._training.afterStep(this.engine, p1Input, events);
    } else {
      const vsAi = mode !== 'local2p'; // 'online' non active en demo : repli IA
      p1Input = this._input.getP1Input(mode === 'pve');
      p2Input = vsAi ? this.ai.getInput(this.engine) : this._input.getP2Input();
      events = this.engine.step(p1Input, p2Input);
    }

    this.vrmStage.ingestEvents(events, CONSTANTS);
    for (const ev of events) {
      if (ev.type === 'super_flash') {
        const owner = ev.ownerId as PlayerSlot;
        const subject = this.vrmStage.actors[owner]?.root ?? null;
        if (subject) this.cameraDirector.startSuperFlash(subject, this.engine.superFlashFrames);
      }
    }
    this._audio.playEvents(events);
  }

  /** Camera 2.5D : midpoint des deux combattants, clampé, lerp + shake (comme renderer.js). */
  private updateCamera(dt: number): void {
    const midX = (this.engine.p1.x + this.engine.p2.x) * 0.5;
    const clampedX = Math.max(STAGE_WIDTH * 0.25, Math.min(STAGE_WIDTH * 0.75, midX));

    this.camX += (clampedX - this.camX) * CAM_LERP_X;
    this.camY += (CAM_TARGET_Y - this.camY) * CAM_LERP_X;
    this.camZoom += (CAM_TARGET_ZOOM - this.camZoom) * CAM_LERP_ZOOM;

    let shakeX = 0;
    let shakeY = 0;
    if (this.engine.shakeFrames > 0 && this.engine.shakeIntensity > 0) {
      shakeX = (Math.random() - 0.5) * this.engine.shakeIntensity * 2;
      shakeY = (Math.random() - 0.5) * this.engine.shakeIntensity * 2;
    }

    this.camState.camX = this.camX;
    this.camState.camY = this.camY;
    this.camState.camZoom = this.camZoom;
    this.camState.shakeX = shakeX;
    this.camState.shakeY = shakeY;

    this.cameraDirector.follow(midX, this.camZoom);
    this.cameraDirector.update(dt);
  }

  /** Boucle principale (replication du tick de l'ancien main.js). */
  private readonly tick = (now: number): void => {
    if (!this.running) return;
    if (!this.lastTime) this.lastTime = now;
    const elapsed = Math.min(0.1, (now - this.lastTime) / 1000);
    this.lastTime = now;

    this._input.poll();

    const simBlocked = this.paused || this.matchEndShown;
    if (!simBlocked) {
      this.accumulator += elapsed;
      while (this.accumulator >= FIXED_DT) {
        this.stepSimulation();
        this.accumulator -= FIXED_DT;
      }

      if (this.engine.phase === CONSTANTS.PHASE.MATCH_END && !this.matchEndShown) {
        this.matchEndShown = true;
        const winnerId = this.engine.winnerId;
        const winner: PlayerSlot | null = winnerId === 'p1' || winnerId === 'p2' ? winnerId : null;
        this.opts.onMatchEnd?.(winner, {
          p1: this.engine.p1.roundsWon,
          p2: this.engine.p2.roundsWon,
        });
      }
    } else {
      this._input.wheelSuperPulse = false;
    }

    this._audio.setMusicState(this.engine, this.matchEndShown, this.paused);

    this.updateCamera(elapsed);
    this.stage3d.update(elapsed, now / 1000);

    // Rendu 3D (la stage synchronise sa camera interne depuis camState)
    const fighterFx: FighterFxMap = { p1: null, p2: null };
    this.vrmStage.renderFrame(this.vrmView, this.paused, this.camState, fighterFx, this.getHitJitter, CONSTANTS);

    // HUD 2D par-dessus. Le canvas overlay est persistant : clearRect obligatoire
    // a chaque frame, sinon la banniere INTRO reste gravee (artefact plein centre).
    const hudCtx = this.hud.getContext();
    if (hudCtx) hudCtx.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    // Roue des masques de Yu (espace monde, auto-filtree sur l'etat MASK_WHEEL)
    if (this.opts.p1Char === 'yu' || this.opts.p2Char === 'yu') {
      this.hud.drawYuMaskWheel(this.hudView);
    }
    this.hud.drawHUD(STAGE_WIDTH, STAGE_HEIGHT, this.hudView);
    if (this._debugHitboxes) {
      this.hud.drawDebugOverlay(this.hudView);
    }
    if (this.opts.mode === 'training') {
      this.hud.drawTrainingOverlay(STAGE_WIDTH, STAGE_HEIGHT, this._training.getHudState());
    }
    if (this.engine.superFlashFrames > 0) {
      this.hud.drawSuperFlashBackdrop(STAGE_WIDTH, STAGE_HEIGHT, this.hudView, this.camState);
      this.hud.drawSuperFlashBanner(STAGE_WIDTH, STAGE_HEIGHT, this.hudView);
    }
    this.hud.drawPhaseBanner(STAGE_WIDTH, STAGE_HEIGHT, this.hudView, this.paused);

    this.rafId = requestAnimationFrame(this.tick);
  };

  /** Micro-vibration horizontale pendant le hitstop (comme vfx2d.getHitstopJitterX). */
  private readonly getHitJitter: HitJitterFn = (f, engine) => {
    if (engine.hitstopFrames <= 0) return 0;
    if (f.state !== CONSTANTS.STATE.HITSTUN && f.state !== CONSTANTS.STATE.BLOCKSTUN) return 0;
    return (Math.random() * 2 - 1) * 3;
  };

  // Cache de proxies fighter : merge extra.* au top level (contrat HUDDrawFighter
  // et acteurs VRM lisent doubleTimer/yuMask/aarenShieldFrames en top-level).
  private readonly _fighterViewCache = new WeakMap<object, unknown>();

  private _fighterView<T>(f: T): T {
    let v = this._fighterViewCache.get(f as object);
    if (!v) {
      v = new Proxy(f as object, {
        get: (target, key) => {
          const top = (target as Record<string | symbol, unknown>)[key];
          if (top !== undefined) return top;
          return (target as { extra?: Record<string | symbol, unknown> }).extra?.[key];
        },
      });
      this._fighterViewCache.set(f as object, v);
    }
    return v as T;
  }

  /** Vue HUDDrawEngine "live" sur le FightEngine (ajoute getPushbox absent du moteur TS). */
  private buildHudView(): HUDDrawEngine {
    const engine = this.engine;
    const self = this;
    return {
      get frame() {
        return engine.frame;
      },
      get roundNumber() {
        return engine.roundNumber;
      },
      get phase() {
        return engine.phase;
      },
      get phaseFrame() {
        return engine.phaseFrame;
      },
      get roundTimerFrames() {
        return engine.roundTimerFrames;
      },
      get superFlashOwner() {
        return engine.superFlashOwner;
      },
      get endReason() {
        return engine.endReason;
      },
      get roundWinnerId() {
        return engine.roundWinnerId;
      },
      get winnerId() {
        return engine.winnerId;
      },
      get p1(): HUDDrawFighter {
        return self._fighterView(engine.p1) as HUDDrawFighter;
      },
      get p2(): HUDDrawFighter {
        return self._fighterView(engine.p2) as HUDDrawFighter;
      },
      get projectiles() {
        return engine.projectiles;
      },
      getPushbox(f: HUDDrawFighter): HitboxRect {
        // Identique au getPushbox legacy (src/engine.js)
        return {
          x: f.x - PUSHBOX_WIDTH / 2,
          y: f.y - 110,
          width: PUSHBOX_WIDTH,
          height: 110,
        };
      },
      getHurtbox(f: HUDDrawFighter): HitboxRect {
        return engine.getHurtbox(f);
      },
      getActiveHitbox(f: HUDDrawFighter): HitboxRect | null {
        return engine.getActiveHitbox(f);
      },
    };
  }

  /**
   * Vue "live" sur le moteur pour MultiVRMStage.renderFrame.
   * A l'execution, FightEngine satisfait entierement le contrat VRM ; le seul
   * ecart de type est MoveDef.startup optionnel (moteur) vs requis (VRM), un
   * artefact de typage — d'ou un unique cast justifie ici.
   */
  private buildVrmView(): VrmEngineView {
    const engine = this.engine;
    const self = this;
    const view = {
      get frame() {
        return engine.frame;
      },
      get hitstopFrames() {
        return engine.hitstopFrames;
      },
      get superFlashFrames() {
        return engine.superFlashFrames;
      },
      get p1() {
        return self._fighterView(engine.p1);
      },
      get p2() {
        return self._fighterView(engine.p2);
      },
      get projectiles() {
        return engine.projectiles;
      },
      get pinkClouds() {
        return engine.pinkClouds;
      },
      hasActiveBladeProjectile(ownerId: PlayerSlot): boolean {
        return engine.hasActiveBladeProjectile(ownerId);
      },
      isFighterInPinkCloud(f: FighterRuntimeState): boolean {
        return engine.isFighterInPinkCloud(f);
      },
    };
    return view as unknown as VrmEngineView;
  }
}

export default GameOrchestrator;
