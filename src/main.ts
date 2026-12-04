import { DEMO_CONFIG } from './core/constants';
import type { AIDifficulty, FighterId, GameMode, PlayerSlot, QualityPresetId, StageId } from './core/types';
import { STAGES, STAGE_MAP, resolveStageId } from './stages/stages.data';
import { GameOrchestrator } from './game';
import { KeyboardController, formatKeyCode } from './core/input';
import type { GamepadStatusInfo, KeybindConfig, PlayerKeybinds } from './core/input';
import { SoundFX } from './core/audio';
import type { UiClickKind } from './core/audio';

declare global {
  interface Window {
    /** Hook de debug / tests E2E : orchestrateur du combat en cours. */
    __sfGame?: GameOrchestrator | null;
  }
}

const SETTINGS_STORAGE_KEY = 'sf_proto_2d_settings_v1';

interface FighterCardInfo {
  id: FighterId;
  name: string;
  archetype: string;
  maxHealth: number;
  color: string;
  summary: readonly string[];
}

const ROSTER_INFO: Record<FighterId, FighterCardInfo> = {
  sonya: {
    id: 'sonya',
    name: 'SONYA',
    archetype: 'Whip Zoner',
    maxHealth: 900,
    color: '#f472b6',
    summary: [
      '900 PV · Rapide · Chaîne Gatling 3 coups sur 4 Normaux',
      'Spéciaux : Heart Lasso · Vocal Wave · Nuage Rose · Spotlight Grapple',
      'Super : Love Song Finale (Stun 5s + 1er combo +25%)',
    ],
  },
  charlotte: {
    id: 'charlotte',
    name: 'CHARLOTTE',
    archetype: 'Twin-Blade Dancer',
    maxHealth: 940,
    color: '#60a5fa',
    summary: [
      '940 PV · Agile · Chaîne Gatling 3 coups sur 4 Normaux',
      'Spéciaux : Double Estoc Brise-Garde · Boomerang · Contre · Lame Céleste',
      'Super : Invocation Charles (10s duo synchronisé)',
    ],
  },
  yu: {
    id: 'yu',
    name: 'YÙ',
    archetype: 'Archer Zoner',
    maxHealth: 880,
    color: '#34d399',
    summary: [
      '880 PV · Archère · 4 Masques (Ours, Loup, Aigle, Renard)',
      'Normal Bas : Roue crantée des 4 Masques (5s)',
      'Super : Pluie des 4 Masques (4 vagues)',
    ],
  },
  aaren: {
    id: 'aaren',
    name: 'AAREN',
    archetype: 'Symbiote Rushdown',
    maxHealth: 880,
    color: '#a855f7',
    summary: [
      '880 PV · Symbiote · Allonge Bimi (hurtbox liée)',
      'Spéciaux : Crachat visqueux · Bouclier 2 PV · Gueule gloutonne · Trampoline',
      'Super : Fusion de Koglog (4,5s)',
    ],
  },
};

interface StoredSettings {
  muted?: boolean;
  musicMuted?: boolean;
  sfxVolume?: number;
  musicLevel?: number;
  difficulty?: AIDifficulty;
  showDebug?: boolean;
  selectedStageId?: string;
  selectedP1?: string;
  selectedP2?: string;
  quality?: QualityPresetId;
  keybinds?: Partial<KeybindConfig>;
  [key: string]: unknown;
}

/** Actions remappables affichees dans la grille du dialogue Parametres. */
const REMAP_ACTIONS: ReadonlyArray<{ key: keyof PlayerKeybinds; label: string }> = [
  { key: 'left', label: 'Gauche' },
  { key: 'right', label: 'Droite' },
  { key: 'up', label: 'Haut / Viser' },
  { key: 'down', label: 'Bas / Accroupi' },
  { key: 'jump', label: 'Saut' },
  { key: 'dodge', label: 'Roulade / Air Dodge' },
  { key: 'light', label: 'Normal Léger' },
  { key: 'heavy', label: 'Normal Lourd' },
  { key: 'special', label: 'Spécial' },
  { key: 'super', label: 'Super Art' },
];

function isValidFighterId(id: unknown): id is FighterId {
  return typeof id === 'string' && (DEMO_CONFIG.roster as readonly string[]).includes(id);
}

function isValidQualityPreset(val: unknown): val is QualityPresetId {
  return val === 'bas' || val === 'moyen' || val === 'haut';
}

function loadStoredSettings(): StoredSettings {
  try {
    const raw = window.localStorage?.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as StoredSettings) : {};
  } catch {
    return {};
  }
}

function saveStoredSettings(data: StoredSettings): void {
  try {
    window.localStorage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function isWebGL2Available(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function installDialogLightDismissFallback(): void {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
    return;
  }
  const outside = (e: PointerEvent, dialog: HTMLDialogElement): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) {
        dialog.close();
      }
    });
  }
}

/** Met a jour la pilule de chargement 3D (#vrm-loading) depuis la progression du MultiVRMStage. */
function updateVrmLoadingPill(p: { pct: number; label: string; done: boolean; failed: boolean }): void {
  const pill = document.getElementById('vrm-loading');
  if (!pill) return;
  if (p.done || p.failed) {
    pill.hidden = true;
    return;
  }
  pill.hidden = false;
  const fill = document.getElementById('vrm-loading-fill');
  if (fill) (fill as HTMLElement).style.width = `${p.pct}%`;
  const pct = document.getElementById('vrm-loading-pct');
  if (pct) pct.textContent = `${p.pct}%`;
  const label = document.getElementById('vrm-loading-label');
  if (label) label.textContent = p.label;
}

function bootstrap(): void {
  // Bouton "Réessayer" de l'overlay d'erreur WebGL2 (câblé avant le early-return WebGL).
  document.getElementById('webgl-retry-btn')?.addEventListener('click', () => {
    window.location.reload();
  });

  const webglErrorOverlay = document.getElementById('webgl-error-overlay');
  const webglCanvas = document.getElementById('webgl-canvas') as HTMLCanvasElement | null;
  const hudCanvas = document.getElementById('hud-canvas') as HTMLCanvasElement | null;

  if (!isWebGL2Available() || !webglCanvas || !hudCanvas) {
    if (webglErrorOverlay) {
      webglErrorOverlay.hidden = false;
      webglErrorOverlay.classList.add('visible');
    }
    return;
  }
  // Alias non-null après le garde-fou WebGL2 (utilisables dans les fonctions déclarées)
  const glCanvas: HTMLCanvasElement = webglCanvas;
  const hudCv: HTMLCanvasElement = hudCanvas;

  // Online UI gating
  const homeOnlineBtn = document.getElementById('home-online-btn');
  const hudOnlineBtn = document.getElementById('hud-online-btn');
  if (homeOnlineBtn) homeOnlineBtn.hidden = !DEMO_CONFIG.onlineEnabled;
  if (hudOnlineBtn) hudOnlineBtn.hidden = !DEMO_CONFIG.onlineEnabled;

  // Settings & persisted state
  const stored = loadStoredSettings();
  let selectedP1: FighterId = isValidFighterId(stored.selectedP1) ? stored.selectedP1 : 'sonya';
  let selectedP2: FighterId = isValidFighterId(stored.selectedP2) ? stored.selectedP2 : 'charlotte';
  let selectedStageId: StageId = resolveStageId(stored.selectedStageId);
  let difficulty: AIDifficulty =
    stored.difficulty === 'easy' || stored.difficulty === 'normal' || stored.difficulty === 'hard'
      ? stored.difficulty
      : 'normal';
  let quality: QualityPresetId = isValidQualityPreset(stored.quality) ? stored.quality : 'moyen';
  let mode: GameMode = 'pve';
  let showDebug = typeof stored.showDebug === 'boolean' ? stored.showDebug : false;

  // Audio & clavier partagés entre l'UI (menus) et le combat (injectés dans GameOrchestrator),
  // comme dans l'ancien main.js : un seul SoundFX / un seul KeyboardController.
  const audio = new SoundFX();
  const input = new KeyboardController();
  if (typeof stored.sfxVolume === 'number') audio.setSfxVolume(stored.sfxVolume);
  if (typeof stored.musicLevel === 'number') audio.setMusicVolume(stored.musicLevel);
  if (typeof stored.muted === 'boolean') audio.setMuted(stored.muted);
  if (typeof stored.musicMuted === 'boolean') audio.setMusicMuted(stored.musicMuted);
  if (stored.keybinds) input.setAllKeybinds(stored.keybinds);

  function persistSettings(): void {
    const latest = loadStoredSettings();
    saveStoredSettings({
      ...latest,
      muted: audio.muted,
      musicMuted: audio.musicMuted,
      sfxVolume: audio.sfxVolume,
      musicLevel: audio.musicLevel,
      showDebug,
      keybinds: input.getKeybinds(),
      difficulty,
      quality,
      selectedP1,
      selectedP2,
      selectedStageId,
    });
  }

  // Persist migrated defaults if legacy values (old char IDs, old stage IDs) were present
  persistSettings();

  // DOM references
  const screenHome = document.getElementById('screen-home');
  const screenChar = document.getElementById('screen-char-select');
  const screenStage = document.getElementById('screen-stage-select');
  const fightHudBar = document.getElementById('fight-hud-bar');
  const trainingToolbar = document.getElementById('training-toolbar');

  const settingsModal = document.getElementById('settings-modal') as HTMLDialogElement | null;
  const pauseModal = document.getElementById('pause-modal') as HTMLDialogElement | null;
  const qualitySelect = document.getElementById('setting-quality') as HTMLSelectElement | null;
  const diffSelect = document.getElementById('difficulty-select') as HTMLSelectElement | null;
  const charDiffSelect = document.getElementById('char-difficulty-select') as HTMLSelectElement | null;

  const p1RosterEl = document.getElementById('p1-roster');
  const p2RosterEl = document.getElementById('p2-roster');
  const p1SummaryEl = document.getElementById('p1-summary');
  const p2SummaryEl = document.getElementById('p2-summary');
  const charModeBadge = document.getElementById('char-mode-badge');
  const p2ColTitle = document.getElementById('p2-col-title');

  const stageGridEl = document.getElementById('stage-grid');
  const stageMatchupPill = document.getElementById('stage-matchup-pill');
  const stageHeroImg = document.getElementById('stage-hero-img') as HTMLImageElement | null;
  const stageHeroChar = document.getElementById('stage-hero-char');
  const stageHeroName = document.getElementById('stage-hero-name');
  const stageHeroSub = document.getElementById('stage-hero-sub');

  // Boutons HUD flottant & pause
  const hudMuteBtn = document.getElementById('hud-mute-btn');
  const hudMusicBtn = document.getElementById('hud-music-btn');
  const pauseRestartBtn = document.getElementById('pause-restart-btn');

  // Barre d'outils entraînement
  const trainDummySelect = document.getElementById('train-dummy-select') as HTMLSelectElement | null;
  const trainRegenBtn = document.getElementById('train-regen-btn');
  const trainMeterBtn = document.getElementById('train-meter-btn');
  const trainFrameDataBtn = document.getElementById('train-framedata-btn');
  const trainInputsBtn = document.getElementById('train-inputs-btn');
  const trainResetBtn = document.getElementById('train-reset-btn');

  // Dialogue Paramètres : audio, debug, plein écran, remapping, manettes
  const setMuteBtn = document.getElementById('set-mute-btn');
  const setMusicBtn = document.getElementById('set-music-btn');
  const setSfxVol = document.getElementById('set-sfx-vol') as HTMLInputElement | null;
  const setSfxVolVal = document.getElementById('set-sfx-vol-val');
  const setMusicVol = document.getElementById('set-music-vol') as HTMLInputElement | null;
  const setMusicVolVal = document.getElementById('set-music-vol-val');
  const setDebugBtn = document.getElementById('set-debug-btn');
  const setFullscreenBtn = document.getElementById('set-fullscreen-btn');
  const remapTabP1 = document.getElementById('remap-tab-p1');
  const remapTabP2 = document.getElementById('remap-tab-p2');
  const remapGrid = document.getElementById('remap-grid');
  const remapHint = document.getElementById('remap-hint');
  const remapResetBtn = document.getElementById('remap-reset-btn');

  // Badges manettes (accueil + HUD combat + statut dans les paramètres)
  const gpBadgesHome = document.getElementById('gamepad-badges-home');
  const gpBadgesFight = document.getElementById('gamepad-badges-fight');
  const settingsGpStatus = document.getElementById('settings-gp-status');

  if (qualitySelect) {
    qualitySelect.value = quality;
    qualitySelect.addEventListener('change', () => {
      if (isValidQualityPreset(qualitySelect.value)) {
        quality = qualitySelect.value;
        game?.setQuality(quality); // applique a chaud si un combat tourne
        persistSettings();
      }
    });
  }

  function syncDifficulty(val: AIDifficulty): void {
    difficulty = val;
    if (diffSelect) diffSelect.value = val;
    if (charDiffSelect) charDiffSelect.value = val;
    persistSettings();
  }

  diffSelect?.addEventListener('change', () => {
    const v = diffSelect.value;
    if (v === 'easy' || v === 'normal' || v === 'hard') syncDifficulty(v);
  });
  charDiffSelect?.addEventListener('change', () => {
    const v = charDiffSelect.value;
    if (v === 'easy' || v === 'normal' || v === 'hard') syncDifficulty(v);
  });
  syncDifficulty(difficulty);

  function applyStageVisuals(stageId: StageId): void {
    selectedStageId = stageId;
    const stage = STAGE_MAP[stageId] ?? STAGES[0];
    const resolvedBgUrl = new URL(stage.thumbnailUrl, document.baseURI).href;
    document.documentElement.style.setProperty('--stage-bg-url', `url("${resolvedBgUrl}")`);
  }
  applyStageVisuals(selectedStageId);

  let currentScreen: 'home' | 'char' | 'stage' | 'fight' = 'home';

  function showScreen(target: 'home' | 'char' | 'stage' | 'fight'): void {
    currentScreen = target;
    if (screenHome) screenHome.hidden = target !== 'home';
    if (screenChar) screenChar.hidden = target !== 'char';
    if (screenStage) screenStage.hidden = target !== 'stage';
    if (fightHudBar) fightHudBar.hidden = target !== 'fight';
    if (trainingToolbar) trainingToolbar.hidden = !(target === 'fight' && mode === 'training');
    // Mode menu du clavier/manette : la navigation directionnelle n'agit que hors combat
    input.menuMode = target !== 'fight' || Boolean(settingsModal?.open || pauseModal?.open);
    if (target === 'fight') syncTrainingToolbar();
  }

  function getActiveScreenEl(): HTMLElement | null {
    if (currentScreen === 'home') return screenHome;
    if (currentScreen === 'char') return screenChar;
    if (currentScreen === 'stage') return screenStage;
    return null;
  }

  // Roster DOM
  const charButtons: Record<'p1' | 'p2', Map<FighterId, HTMLButtonElement>> = {
    p1: new Map(),
    p2: new Map(),
  };

  function buildRoster(container: HTMLElement | null, map: Map<FighterId, HTMLButtonElement>, isP2: boolean): void {
    if (!container) return;
    container.innerHTML = '';
    for (const id of DEMO_CONFIG.roster) {
      const ch = ROSTER_INFO[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'char-btn';
      btn.dataset.charId = ch.id;
      btn.innerHTML = `
        <div class="char-btn-row">
          <img class="char-thumb" src="./assets/sprites/${ch.id}_idle.webp" alt="${ch.name}" width="56" height="56" loading="lazy" decoding="async" />
          <div class="char-btn-meta">
            <span class="char-btn-name">
              <span class="char-dot" style="background:${ch.color}"></span>
              ${ch.name}
            </span>
            <span class="char-btn-sub">${ch.archetype} · ${ch.maxHealth} PV</span>
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (isP2) selectedP2 = ch.id;
        else selectedP1 = ch.id;
        persistSettings();
        renderCharSelect();
      });
      container.appendChild(btn);
      map.set(ch.id, btn);
    }
  }

  function renderSummary(ul: HTMLElement | null, id: FighterId): void {
    if (!ul || ul.dataset.charId === id) return;
    ul.dataset.charId = id;
    ul.innerHTML = '';
    for (const line of ROSTER_INFO[id].summary) {
      const li = document.createElement('li');
      li.textContent = line;
      ul.appendChild(li);
    }
  }

  function renderCharSelect(): void {
    const modeNames: Record<GameMode, string> = {
      pve: '1P vs IA',
      local2p: '2P Local',
      training: 'Mode Entraînement',
      online: 'PvP En Ligne',
    };
    if (charModeBadge) charModeBadge.textContent = modeNames[mode];
    if (charDiffSelect) charDiffSelect.hidden = mode !== 'pve';
    if (p2ColTitle) {
      p2ColTitle.textContent =
        mode === 'pve'
          ? 'JOUEUR 2 (IA)'
          : mode === 'training'
            ? 'MANNEQUIN (TRAINING)'
            : 'JOUEUR 2 (LOCAL)';
    }
    for (const [id, btn] of charButtons.p1.entries()) {
      const active = id === selectedP1;
      btn.classList.toggle('selected', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [id, btn] of charButtons.p2.entries()) {
      const active = id === selectedP2;
      btn.classList.toggle('selected-p2', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    renderSummary(p1SummaryEl, selectedP1);
    renderSummary(p2SummaryEl, selectedP2);
  }

  buildRoster(p1RosterEl, charButtons.p1, false);
  buildRoster(p2RosterEl, charButtons.p2, true);
  renderCharSelect();

  // Stage DOM
  const stageCards = new Map<StageId, HTMLButtonElement>();
  if (stageGridEl) {
    stageGridEl.innerHTML = '';
    for (const stage of STAGES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'stage-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      btn.style.setProperty('--stage-accent', stage.accent);
      btn.innerHTML = `
        <img class="stage-card-thumb" src="${stage.thumbnailUrl}" alt="${stage.name}" width="240" height="135" loading="lazy" decoding="async" />
        <div class="stage-card-meta">
          <span class="stage-card-name">${stage.name}</span>
          <span class="stage-card-char">${stage.character}</span>
        </div>
      `;
      btn.addEventListener('click', () => {
        applyStageVisuals(stage.id);
        persistSettings();
        renderStageSelect();
      });
      stageGridEl.appendChild(btn);
      stageCards.set(stage.id, btn);
    }
  }

  function renderStageSelect(): void {
    const p1 = ROSTER_INFO[selectedP1];
    const p2 = ROSTER_INFO[selectedP2];
    if (stageMatchupPill) stageMatchupPill.textContent = `${p1.name} vs ${p2.name}`;

    const activeStage = STAGE_MAP[selectedStageId] ?? STAGES[0];
    if (stageHeroImg) stageHeroImg.src = activeStage.thumbnailUrl;
    if (stageHeroChar) stageHeroChar.textContent = activeStage.character;
    if (stageHeroName) stageHeroName.textContent = activeStage.name;
    if (stageHeroSub) stageHeroSub.textContent = activeStage.subtitle;

    for (const [id, card] of stageCards.entries()) {
      const active = id === activeStage.id;
      card.classList.toggle('selected', active);
      card.setAttribute('aria-checked', String(active));
    }
  }
  renderStageSelect();

  // ── Paramètres : synchro UI, bascules audio/debug/pause ──────────────────

  function playUiSfx(kind: UiClickKind): void {
    audio.playUiClick(kind);
  }

  function isMatchEndActive(): boolean {
    const overlay = document.getElementById('match-end-overlay');
    return currentScreen === 'fight' && Boolean(overlay && !overlay.hidden);
  }

  /** Recopie l'état audio/debug/plein écran vers les boutons du HUD et du dialogue. */
  function syncSettingsUI(): void {
    const soundOn = !audio.muted;
    const musicOn = !audio.musicMuted;
    const sfxPct = Math.round(audio.sfxVolume * 100);
    const musPct = Math.round(audio.musicLevel * 100);

    if (setMuteBtn) {
      setMuteBtn.setAttribute('aria-pressed', String(soundOn));
      setMuteBtn.textContent = soundOn ? 'Son : ON' : 'Son : OFF';
    }
    if (hudMuteBtn) {
      hudMuteBtn.setAttribute('aria-pressed', String(soundOn));
      hudMuteBtn.textContent = soundOn ? '🔊' : '🔇';
    }
    if (setSfxVol) setSfxVol.value = String(sfxPct);
    if (setSfxVolVal) setSfxVolVal.textContent = `${sfxPct}%`;

    if (setMusicBtn) {
      setMusicBtn.setAttribute('aria-pressed', String(musicOn));
      setMusicBtn.textContent = musicOn ? 'Musique : ON' : 'Musique : OFF';
    }
    if (hudMusicBtn) {
      hudMusicBtn.setAttribute('aria-pressed', String(musicOn));
      hudMusicBtn.style.opacity = musicOn ? '1' : '0.45';
    }
    if (setMusicVol) setMusicVol.value = String(musPct);
    if (setMusicVolVal) setMusicVolVal.textContent = `${musPct}%`;

    if (setDebugBtn) {
      setDebugBtn.setAttribute('aria-pressed', String(showDebug));
      setDebugBtn.textContent = showDebug ? 'Hitboxes : ON' : 'Hitboxes : OFF';
    }

    const isFs = Boolean(document.fullscreenElement);
    if (setFullscreenBtn) {
      setFullscreenBtn.setAttribute('aria-pressed', String(isFs));
      setFullscreenBtn.textContent = isFs ? 'Quitter plein écran' : 'Plein écran';
    }

    input.menuMode = currentScreen !== 'fight' || Boolean(settingsModal?.open || pauseModal?.open);
  }

  function toggleMute(): void {
    audio.unlock();
    audio.toggleMute();
    persistSettings();
    syncSettingsUI();
  }

  function toggleMusic(): void {
    audio.unlock();
    audio.toggleMusic();
    persistSettings();
    syncSettingsUI();
  }

  function toggleDebug(): void {
    showDebug = !showDebug;
    if (game) game.debugHitboxes = showDebug;
    persistSettings();
    syncSettingsUI();
  }

  function togglePause(): void {
    if (currentScreen !== 'fight' || isMatchEndActive()) return;
    if (settingsModal?.open) return;
    if (pauseModal?.open) {
      pauseModal.close();
      game?.setPaused(false);
    } else {
      game?.setPaused(true);
      pauseModal?.showModal();
    }
  }

  // ── Badges manettes (accueil, HUD combat, statut dans les paramètres) ──

  function renderGamepadBadges(info?: GamepadStatusInfo): void {
    const gp = info ?? input.getConnectedGamepads();
    for (const container of [gpBadgesHome, gpBadgesFight]) {
      if (!container) continue;
      container.innerHTML = '';
      if (gp.p1) {
        const span = document.createElement('span');
        span.className = 'gp-badge p1';
        span.title = gp.p1;
        span.textContent = '🎮 P1';
        container.appendChild(span);
      }
      if (gp.p2) {
        const span = document.createElement('span');
        span.className = 'gp-badge p2';
        span.title = gp.p2;
        span.textContent = '🎮 P2';
        container.appendChild(span);
      }
    }
    if (settingsGpStatus) {
      if (gp.count === 0) {
        settingsGpStatus.textContent =
          'Aucune manette détectée (branchez une manette Xbox/PS et appuyez sur un bouton)';
      } else {
        const parts: string[] = [];
        if (gp.p1) parts.push(`P1: ${gp.p1}`);
        if (gp.p2) parts.push(`P2: ${gp.p2}`);
        settingsGpStatus.textContent = `Manettes connectées — ${parts.join(' · ')}`;
      }
    }
  }

  // ── Remapping clavier (onglets P1/P2, capture de touche) ────────────────

  let remapPlayer: 'p1' | 'p2' = 'p1';
  let pendingRemapAction: keyof PlayerKeybinds | null = null;

  function cancelKeybindCapture(): void {
    pendingRemapAction = null;
    input.capturingKeybind = false;
    if (remapHint) {
      remapHint.textContent = 'Clique sur une action puis appuie sur la touche souhaitée (Échap pour annuler).';
    }
    renderRemapGrid();
  }

  function renderRemapGrid(): void {
    if (!remapGrid) return;
    const binds = input.getKeybinds();
    const playerBinds = binds[remapPlayer];
    if (remapTabP1) {
      remapTabP1.classList.toggle('active', remapPlayer === 'p1');
      remapTabP1.setAttribute('aria-pressed', String(remapPlayer === 'p1'));
    }
    if (remapTabP2) {
      remapTabP2.classList.toggle('active', remapPlayer === 'p2');
      remapTabP2.setAttribute('aria-pressed', String(remapPlayer === 'p2'));
    }
    remapGrid.innerHTML = '';
    for (const act of REMAP_ACTIONS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isCapturing = pendingRemapAction === act.key;
      btn.className = 'remap-btn' + (isCapturing ? ' capturing' : '');
      const keyLabel = isCapturing ? 'Appuie...' : formatKeyCode(playerBinds[act.key]);
      btn.innerHTML = `<span>${act.label}</span><span class="remap-key-pill">${keyLabel}</span>`;
      btn.addEventListener('click', () => {
        playUiSfx('select');
        if (pendingRemapAction === act.key) {
          cancelKeybindCapture();
          return;
        }
        pendingRemapAction = act.key;
        input.capturingKeybind = true;
        if (remapHint) {
          remapHint.textContent = `Appuie sur une touche clavier pour « ${act.label} » (${remapPlayer.toUpperCase()})… (Échap pour annuler)`;
        }
        renderRemapGrid();
      });
      remapGrid.appendChild(btn);
    }
  }

  // ── Barre d'outils Entraînement (mannequin, options, reset) ─────────────

  function syncTrainingToolbar(): void {
    const tr = game ? game.training : null;
    if (trainDummySelect && tr) trainDummySelect.value = tr.dummyMode;
    const bindToggle = (btn: HTMLElement | null, on: boolean, onLabel: string, offLabel: string): void => {
      if (!btn) return;
      btn.setAttribute('aria-pressed', String(on));
      btn.textContent = on ? onLabel : offLabel;
    };
    bindToggle(trainRegenBtn, tr?.autoRegen ?? true, 'Regen PV: ON', 'Regen PV: OFF');
    bindToggle(trainMeterBtn, tr?.infiniteMeter ?? true, 'Jauge ∞: ON', 'Jauge ∞: OFF');
    bindToggle(trainFrameDataBtn, tr?.showFrameData ?? true, 'Frame Data: ON', 'Frame Data: OFF');
    bindToggle(trainInputsBtn, tr?.showInputHistory ?? true, 'Inputs: ON', 'Inputs: OFF');
  }

  // Orchestrateur de combat (branche moteur core + rendu 3D + boucle RAF)
  let game: GameOrchestrator | null = null;

  function showMatchEnd(winner: PlayerSlot | null, score: { p1: number; p2: number }): void {
    const overlay = document.getElementById('match-end-overlay');
    const badge = document.getElementById('end-mode-badge');
    const title = document.getElementById('end-winner-title');
    const scoreLine = document.getElementById('end-score-line');
    if (badge) badge.textContent = mode === 'training' ? 'ENTRAÎNEMENT TERMINÉ' : 'FIN DE MATCH';
    if (title) {
      title.textContent =
        winner === null
          ? 'ÉGALITÉ !'
          : `${ROSTER_INFO[winner === 'p1' ? selectedP1 : selectedP2].name} GAGNE !`;
    }
    if (scoreLine) scoreLine.textContent = `${score.p1} — ${score.p2}`;
    if (overlay) overlay.hidden = false;
  }

  function hideMatchEnd(): void {
    const overlay = document.getElementById('match-end-overlay');
    if (overlay) overlay.hidden = true;
  }

  function quitFight(): void {
    game?.dispose(); // libere le contexte WebGL + la scene 3D (evite la fuite de contextes GL)
    game = null;
    window.__sfGame = null;
    hideMatchEnd();
  }

  // Navigation & Dialogs
  installDialogLightDismissFallback();

  document.getElementById('home-play-pve')?.addEventListener('click', () => {
    mode = 'pve';
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('home-play-2p')?.addEventListener('click', () => {
    mode = 'local2p';
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('home-play-training')?.addEventListener('click', () => {
    mode = 'training';
    renderCharSelect();
    showScreen('char');
  });

  document.getElementById('char-back-btn')?.addEventListener('click', () => showScreen('home'));
  document.getElementById('char-next-btn')?.addEventListener('click', () => {
    renderStageSelect();
    showScreen('stage');
  });
  document.getElementById('stage-back-btn')?.addEventListener('click', () => {
    renderCharSelect();
    showScreen('char');
  });
  function startFight(): void {
    playUiSfx('confirm');
    showScreen('fight');
    hideMatchEnd();
    if (!game) {
      game = new GameOrchestrator({
        webglCanvas: glCanvas,
        hudCanvas: hudCv,
        mode,
        p1Char: selectedP1,
        p2Char: selectedP2,
        stageId: selectedStageId,
        difficulty,
        quality,
        input, // instance partagée : le remapping des menus s'applique en combat
        audio, // instance partagée : les réglages audio des menus s'appliquent en combat
        onMatchEnd: (winner, score) => showMatchEnd(winner, score),
        onLoadingProgress: updateVrmLoadingPill,
      });
      game.debugHitboxes = showDebug;
      window.__sfGame = game;
    }
    game.start();
    syncTrainingToolbar();
  }

  document.getElementById('start-fight-btn')?.addEventListener('click', (e) => {
    startFight();
    (e.currentTarget as HTMLElement).blur();
  });

  const openSettings = (): void => {
    audio.unlock();
    playUiSfx('select');
    cancelKeybindCapture();
    renderGamepadBadges();
    renderRemapGrid();
    syncSettingsUI();
    if (settingsModal && !settingsModal.open) settingsModal.showModal();
  };
  document.getElementById('home-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('char-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('stage-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('hud-settings-btn')?.addEventListener('click', openSettings);
  document.getElementById('pause-settings-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    openSettings();
  });

  // Échap pendant la capture de touche annule la capture sans fermer le dialogue
  settingsModal?.addEventListener('cancel', (e) => {
    if (pendingRemapAction) {
      e.preventDefault();
      cancelKeybindCapture();
    }
  });
  settingsModal?.addEventListener('close', () => {
    cancelKeybindCapture();
    syncSettingsUI();
  });

  // Fermeture du dialogue pause (Échap / ✕) = reprise du combat
  pauseModal?.addEventListener('close', () => {
    game?.setPaused(false);
    syncSettingsUI();
  });

  document.getElementById('hud-pause-btn')?.addEventListener('click', () => {
    togglePause();
  });
  document.getElementById('pause-resume-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    game?.setPaused(false);
  });
  pauseRestartBtn?.addEventListener('click', () => {
    pauseModal?.close();
    hideMatchEnd();
    game?.restart();
  });
  document.getElementById('pause-stage-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    quitFight();
    renderStageSelect();
    showScreen('stage');
  });
  document.getElementById('pause-char-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    quitFight();
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('pause-home-btn')?.addEventListener('click', () => {
    pauseModal?.close();
    quitFight();
    showScreen('home');
  });

  document.getElementById('end-rematch-btn')?.addEventListener('click', () => {
    hideMatchEnd();
    game?.restart();
  });
  document.getElementById('end-stage-btn')?.addEventListener('click', () => {
    quitFight();
    renderStageSelect();
    showScreen('stage');
  });
  document.getElementById('end-char-btn')?.addEventListener('click', () => {
    quitFight();
    renderCharSelect();
    showScreen('char');
  });
  document.getElementById('end-home-btn')?.addEventListener('click', () => {
    quitFight();
    showScreen('home');
  });

  // ── Boutons audio du HUD flottant ───────────────────────────────────────
  hudMuteBtn?.addEventListener('click', () => {
    toggleMute();
    hudMuteBtn.blur();
  });
  hudMusicBtn?.addEventListener('click', () => {
    toggleMusic();
    hudMusicBtn.blur();
  });

  // ── Dialogue Paramètres : audio, debug, plein écran ─────────────────────
  setMuteBtn?.addEventListener('click', () => toggleMute());
  setMusicBtn?.addEventListener('click', () => toggleMusic());
  setDebugBtn?.addEventListener('click', () => toggleDebug());

  setSfxVol?.addEventListener('input', () => {
    audio.unlock();
    const val01 = Number(setSfxVol.value) / 100;
    audio.setSfxVolume(val01);
    if (setSfxVolVal) setSfxVolVal.textContent = `${Math.round(val01 * 100)}%`;
    persistSettings();
  });
  setSfxVol?.addEventListener('change', () => playUiSfx('confirm'));

  setMusicVol?.addEventListener('input', () => {
    audio.unlock();
    const val01 = Number(setMusicVol.value) / 100;
    audio.setMusicVolume(val01);
    if (setMusicVolVal) setMusicVolVal.textContent = `${Math.round(val01 * 100)}%`;
    persistSettings();
  });
  setMusicVol?.addEventListener('change', () => playUiSfx('confirm'));

  setFullscreenBtn?.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // ignore fullscreen rejection
    }
    syncSettingsUI();
  });
  document.addEventListener('fullscreenchange', () => syncSettingsUI());

  // ── Remapping : onglets P1/P2 & bouton Défaut ───────────────────────────
  remapTabP1?.addEventListener('click', () => {
    playUiSfx('select');
    remapPlayer = 'p1';
    cancelKeybindCapture();
  });
  remapTabP2?.addEventListener('click', () => {
    playUiSfx('select');
    remapPlayer = 'p2';
    cancelKeybindCapture();
  });
  remapResetBtn?.addEventListener('click', () => {
    playUiSfx('cancel');
    input.resetKeybinds();
    persistSettings();
    cancelKeybindCapture();
  });

  // ── Barre d'outils Entraînement ─────────────────────────────────────────
  trainDummySelect?.addEventListener('change', () => {
    if (game) game.training.setDummyMode(trainDummySelect.value);
    syncTrainingToolbar();
    trainDummySelect.blur();
  });
  trainRegenBtn?.addEventListener('click', () => {
    if (game) game.training.autoRegen = !game.training.autoRegen;
    syncTrainingToolbar();
    trainRegenBtn.blur();
  });
  trainMeterBtn?.addEventListener('click', () => {
    if (game) game.training.infiniteMeter = !game.training.infiniteMeter;
    syncTrainingToolbar();
    trainMeterBtn.blur();
  });
  trainFrameDataBtn?.addEventListener('click', () => {
    if (game) game.training.showFrameData = !game.training.showFrameData;
    syncTrainingToolbar();
    trainFrameDataBtn.blur();
  });
  trainInputsBtn?.addEventListener('click', () => {
    if (game) game.training.showInputHistory = !game.training.showInputHistory;
    syncTrainingToolbar();
    trainInputsBtn.blur();
  });
  trainResetBtn?.addEventListener('click', () => {
    playUiSfx('select');
    if (game) game.training.resetPositions(game.fightEngine);
    syncTrainingToolbar();
    trainResetBtn.blur();
  });

  // ── Raccourcis globaux clavier & manette (H debug, M son, P pause, R restart) ──
  input.onHotkey = (action) => {
    if (pendingRemapAction) return; // aucun raccourci pendant la capture de touche
    if (action === 'toggle_debug') toggleDebug();
    else if (action === 'mute') toggleMute();
    else if (action === 'pause') togglePause();
    else if (action === 'restart') {
      if (currentScreen === 'fight' && !isMatchEndActive()) {
        hideMatchEnd();
        game?.restart();
      }
    }
  };
  input.onGamepadChange = (info) => renderGamepadBadges(info);
  // Le clavier écoute au niveau window ; la souris/roue sur la zone de combat (.stage-frame)
  input.attach(document.querySelector('.stage-frame'));

  // ── Clavier : capture remapping + Entrée (avancer) / Échap (retour) ──────
  window.addEventListener(
    'keydown',
    (e) => {
      // 1. Capture d'une nouvelle touche pendant le remapping
      if (pendingRemapAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === 'Escape') {
          playUiSfx('cancel');
          cancelKeybindCapture();
          return;
        }
        input.setKeybind(remapPlayer, pendingRemapAction, e.code);
        persistSettings();
        playUiSfx('confirm');
        cancelKeybindCapture();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ? target.tagName.toUpperCase() : '';
      const typing =
        tag === 'TEXTAREA' || (tag === 'INPUT' && (target as HTMLInputElement).type !== 'range');
      if (typing) return;

      // 2. Entrée / Échap ne naviguent que hors dialogue (les dialogues ont leur propre gestion)
      if (settingsModal?.open || pauseModal?.open) return;

      if (e.code === 'Enter') {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active.tagName === 'BUTTON' &&
          getActiveScreenEl()?.contains(active)
        ) {
          return; // Laisse le bouton focalisé recevoir le clic natif Entrée
        }
        e.preventDefault();
        if (currentScreen === 'home') {
          mode = 'pve';
          renderCharSelect();
          showScreen('char');
        } else if (currentScreen === 'char') {
          renderStageSelect();
          showScreen('stage');
        } else if (currentScreen === 'stage') {
          startFight();
        }
      } else if (e.code === 'Escape') {
        if (currentScreen === 'char') {
          e.preventDefault();
          showScreen('home');
        } else if (currentScreen === 'stage') {
          e.preventDefault();
          renderCharSelect();
          showScreen('char');
        }
      }
    },
    true
  );

  // ── État initial dérivé des réglages restaurés ──────────────────────────
  renderGamepadBadges();
  renderRemapGrid();
  syncSettingsUI();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
}
