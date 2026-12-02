(function (root) {
  'use strict';

  const C = root.SF.CONSTANTS;
  const CHARACTERS = root.SF.CHARACTERS;
  const STAGES = root.SF.STAGES || [];
  const STAGE_MAP = root.SF.STAGE_MAP || {};
  const { FightEngine } = root.SF.Engine;
  const { FighterAI } = root.SF.AI;
  const { TrainingController } = root.SF.Training || {};
  const { RollbackSession, WebRTCPeerTransport } = root.SF.Netcode || {};
  const { KeyboardController } = root.SF.Input;
  const { FightRenderer } = root.SF.Renderer;
  const { SoundFX } = root.SF.Audio;

  const SETTINGS_STORAGE_KEY = 'sf_proto_2d_settings_v1';

  const REMAP_ACTIONS = [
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

  function loadStoredSettings() {
    try {
      const raw = window.localStorage && window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveStoredSettings(data) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(data));
      }
    } catch (_) {
      // ignore quota / private mode errors
    }
  }

  /** Progressive enhancement for <dialog closedby="any"> on browsers lacking closedBy. */
  function installDialogLightDismissFallback() {
    if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
      return;
    }
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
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

  /** Directional View Transition helper with safe fallback. */
  function transitionScreen(updateDOM, direction) {
    if (typeof document.startViewTransition !== 'function') {
      updateDOM();
      return;
    }
    try {
      document.startViewTransition({
        update: updateDOM,
        types: [direction || 'forward'],
      });
    } catch (_) {
      updateDOM();
    }
  }

  function boot() {
    installDialogLightDismissFallback();

    const canvas = document.getElementById('game-canvas');

    // Screens
    const screenHome = document.getElementById('screen-home');
    const screenCharSelect = document.getElementById('screen-char-select');
    const screenStageSelect = document.getElementById('screen-stage-select');

    // Match End interactive overlay
    const matchEndOverlay = document.getElementById('match-end-overlay');
    const endModeBadge = document.getElementById('end-mode-badge');
    const endWinnerTitle = document.getElementById('end-winner-title');
    const endScoreLine = document.getElementById('end-score-line');
    const endNetStatus = document.getElementById('end-net-status');
    const endRematchBtn = document.getElementById('end-rematch-btn');
    const endStageBtn = document.getElementById('end-stage-btn');
    const endCharBtn = document.getElementById('end-char-btn');
    const endHomeBtn = document.getElementById('end-home-btn');

    // Home screen controls
    const homePlayPveBtn = document.getElementById('home-play-pve');
    const homePlay2pBtn = document.getElementById('home-play-2p');
    const homePlayTrainingBtn = document.getElementById('home-play-training');
    const homeOnlineBtn = document.getElementById('home-online-btn');
    const homeOnlineDot = document.getElementById('home-online-dot');
    const homeSettingsBtn = document.getElementById('home-settings-btn');
    const gpBadgesHome = document.getElementById('gamepad-badges-home');

    // Character select controls
    const charBackBtn = document.getElementById('char-back-btn');
    const charModeBadge = document.getElementById('char-mode-badge');
    const charDiffSelect = document.getElementById('char-difficulty-select');
    const charSettingsBtn = document.getElementById('char-settings-btn');
    const p1RosterEl = document.getElementById('p1-roster');
    const p2RosterEl = document.getElementById('p2-roster');
    const p1SummaryEl = document.getElementById('p1-summary');
    const p2SummaryEl = document.getElementById('p2-summary');
    const p2ColTitleEl = document.getElementById('p2-col-title');
    const charNextBtn = document.getElementById('char-next-btn');

    // Stage select controls
    const stageBackBtn = document.getElementById('stage-back-btn');
    const stageMatchupPill = document.getElementById('stage-matchup-pill');
    const stageSettingsBtn = document.getElementById('stage-settings-btn');
    const stageHeroPreview = document.querySelector('.stage-hero-preview');
    const stageHeroImg = document.getElementById('stage-hero-img');
    const stageHeroChar = document.getElementById('stage-hero-char');
    const stageHeroName = document.getElementById('stage-hero-name');
    const stageHeroSub = document.getElementById('stage-hero-sub');
    const stageGridEl = document.getElementById('stage-grid');
    const startFightBtn = document.getElementById('start-fight-btn');

    // Fight floating HUD bar
    const fightHudBar = document.getElementById('fight-hud-bar');
    const gpBadgesFight = document.getElementById('gamepad-badges-fight');
    const hudOnlineBtn = document.getElementById('hud-online-btn');
    const onlineDot = document.getElementById('online-dot');
    const hudMuteBtn = document.getElementById('hud-mute-btn');
    const hudMusicBtn = document.getElementById('hud-music-btn');
    const hudSettingsBtn = document.getElementById('hud-settings-btn');
    const hudPauseBtn = document.getElementById('hud-pause-btn');

    // Training toolbar controls
    const trainingToolbar = document.getElementById('training-toolbar');
    const trainDummySelect = document.getElementById('train-dummy-select');
    const trainRegenBtn = document.getElementById('train-regen-btn');
    const trainMeterBtn = document.getElementById('train-meter-btn');
    const trainFrameDataBtn = document.getElementById('train-framedata-btn');
    const trainInputsBtn = document.getElementById('train-inputs-btn');
    const trainResetBtn = document.getElementById('train-reset-btn');

    // VRM 3D loading pill
    const vrmLoadingEl = document.getElementById('vrm-loading');
    const vrmLoadingLabel = document.getElementById('vrm-loading-label');
    const vrmLoadingPct = document.getElementById('vrm-loading-pct');
    const vrmLoadingFill = document.getElementById('vrm-loading-fill');

    // Settings dialog & remapping
    const settingsModal = document.getElementById('settings-modal');
    const setMuteBtn = document.getElementById('set-mute-btn');
    const setSfxVol = document.getElementById('set-sfx-vol');
    const setSfxVolVal = document.getElementById('set-sfx-vol-val');
    const setMusicBtn = document.getElementById('set-music-btn');
    const setMusicVol = document.getElementById('set-music-vol');
    const setMusicVolVal = document.getElementById('set-music-vol-val');
    const diffSelect = document.getElementById('difficulty-select');
    const setDebugBtn = document.getElementById('set-debug-btn');
    const setFullscreenBtn = document.getElementById('set-fullscreen-btn');
    const settingsGpStatus = document.getElementById('settings-gp-status');
    const remapTabP1 = document.getElementById('remap-tab-p1');
    const remapTabP2 = document.getElementById('remap-tab-p2');
    const remapResetBtn = document.getElementById('remap-reset-btn');
    const remapHint = document.getElementById('remap-hint');
    const remapGrid = document.getElementById('remap-grid');

    // Pause dialog
    const pauseModal = document.getElementById('pause-modal');
    const pauseResumeBtn = document.getElementById('pause-resume-btn');
    const pauseRestartBtn = document.getElementById('pause-restart-btn');
    const pauseStageBtn = document.getElementById('pause-stage-btn');
    const pauseCharBtn = document.getElementById('pause-char-btn');
    const pauseSettingsBtn = document.getElementById('pause-settings-btn');
    const pauseHomeBtn = document.getElementById('pause-home-btn');

    // Online dialog
    const onlineModal = document.getElementById('online-modal');
    const netStatusBadge = document.getElementById('net-status-badge');
    const netStatusDetail = document.getElementById('net-status-detail');
    const netRoleHostBtn = document.getElementById('net-role-host');
    const netRoleJoinBtn = document.getElementById('net-role-join');
    const netDelaySlider = document.getElementById('net-delay-slider');
    const netDelayVal = document.getElementById('net-delay-val');
    const netSignalUrlInput = document.getElementById('net-signal-url');
    const netRoomCodeInput = document.getElementById('net-room-code');
    const netRoomCreateBtn = document.getElementById('net-room-create');
    const netRoomJoinBtn = document.getElementById('net-room-join');
    const netRoomInfoEl = document.getElementById('net-room-info');
    const netGenOfferBtn = document.getElementById('net-gen-offer');
    const netGenAnswerBtn = document.getElementById('net-gen-answer');
    const netCopySdpBtn = document.getElementById('net-copy-sdp');
    const netLocalSdpEl = document.getElementById('net-local-sdp');
    const netRemoteSdpEl = document.getElementById('net-remote-sdp');
    const netApplySdpBtn = document.getElementById('net-apply-sdp');
    const netChooseRosterBtn = document.getElementById('net-choose-roster-btn');
    const netDisconnectBtn = document.getElementById('net-disconnect-btn');

    // Restore persisted settings
    const saved = loadStoredSettings() || {};

    let currentScreen = 'home'; // 'home' | 'char' | 'stage' | 'fight'
    let selectedP1 = saved.selectedP1 && CHARACTERS[saved.selectedP1] ? saved.selectedP1 : 'sonya';
    let selectedP2 = saved.selectedP2 && CHARACTERS[saved.selectedP2] ? saved.selectedP2 : 'ryu';
    let selectedStageId =
      saved.selectedStageId && STAGE_MAP[saved.selectedStageId]
        ? saved.selectedStageId
        : (STAGES[0] && STAGES[0].id) || 'sonya_concert';
    let mode = 'pve'; // 'pve' | 'local2p' | 'training' | 'online'
    let paused = false;

    const engine = new FightEngine({ p1Char: selectedP1, p2Char: selectedP2 });
    const ai = new FighterAI('p2', saved.difficulty || diffSelect.value);
    const training = TrainingController
      ? new TrainingController({
          active: false,
          dummyMode: trainDummySelect.value,
          autoRegen: true,
          infiniteMeter: true,
          showFrameData: true,
          showInputHistory: true,
        })
      : null;
    const input = new KeyboardController();
    const renderer = new FightRenderer(canvas);
    const audio = new SoundFX();

    // Apply restored audio, debug & keybinds
    if (typeof saved.sfxVolume === 'number' && typeof audio.setSfxVolume === 'function') {
      audio.setSfxVolume(saved.sfxVolume);
    }
    if (typeof saved.musicLevel === 'number' && typeof audio.setMusicVolume === 'function') {
      audio.setMusicVolume(saved.musicLevel);
    }
    if (typeof saved.muted === 'boolean' && typeof audio.setMuted === 'function') {
      audio.setMuted(saved.muted);
    }
    if (typeof saved.musicMuted === 'boolean' && typeof audio.setMusicMuted === 'function') {
      audio.setMusicMuted(saved.musicMuted);
    }
    if (typeof saved.showDebug === 'boolean') {
      renderer.showDebug = saved.showDebug;
    }
    if (saved.keybinds && typeof input.setAllKeybinds === 'function') {
      input.setAllKeybinds(saved.keybinds);
    }

    let loopRunning = false;
    let rafId = null;
    let lastTime = 0;
    let accumulator = 0;

    // Online Rollback & Rematch state
    let netRole = 'p1';
    let netInputDelay = Number(netDelaySlider.value) || 2;
    let netTransport = null;
    let rollbackSession = null;
    let netConnected = false;
    let localRematchReady = false;
    let remoteRematchReady = false;
    let matchEndShown = false;

    // Remapping UI state
    let remapPlayer = 'p1';
    let pendingRemapAction = null;

    const defaultSignalUrl =
      window.location &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:')
        ? window.location.origin
        : 'http://localhost:8080';
    netSignalUrlInput.value = defaultSignalUrl;

    function persistSettings() {
      saveStoredSettings({
        muted: Boolean(audio.muted),
        musicMuted: Boolean(audio.musicMuted),
        sfxVolume: typeof audio.sfxVolume === 'number' ? audio.sfxVolume : 0.9,
        musicLevel: typeof audio.musicLevel === 'number' ? audio.musicLevel : 0.68,
        difficulty: ai.difficulty,
        showDebug: Boolean(renderer.showDebug),
        selectedStageId,
        selectedP1,
        selectedP2,
        keybinds: typeof input.getKeybinds === 'function' ? input.getKeybinds() : null,
      });
    }

    function playUiSfx(kind) {
      if (typeof audio.playUiClick === 'function') {
        audio.playUiClick(kind);
      }
    }

    function unlockAudio() {
      if (typeof audio.unlock === 'function') {
        audio.unlock();
      }
    }

    function isAnyDialogOpen() {
      return Boolean(
        (settingsModal && settingsModal.open) ||
          (onlineModal && onlineModal.open) ||
          (pauseModal && pauseModal.open)
      );
    }

    function isMatchEndActive() {
      return Boolean(currentScreen === 'fight' && !matchEndOverlay.hidden);
    }

    function isInInteractiveMenu() {
      return currentScreen !== 'fight' || isAnyDialogOpen() || isMatchEndActive();
    }

    function applyStageVisuals(stageId) {
      selectedStageId = stageId || 'sonya_concert';
      const stage = STAGE_MAP[selectedStageId] || STAGES[0];
      if (stage && stage.bgSrc) {
        document.documentElement.style.setProperty('--stage-bg-url', `url('${stage.bgSrc}')`);
      }
      if (typeof renderer.setStage === 'function') {
        renderer.setStage(selectedStageId);
      }
    }

    applyStageVisuals(selectedStageId);

    // =========================================================================
    // NAVIGATION UNIFIÉE MANETTE & CLAVIER DANS TOUS LES MENUS
    // =========================================================================
    function getActiveMenuContainer() {
      if (settingsModal && settingsModal.open) return settingsModal;
      if (onlineModal && onlineModal.open) return onlineModal;
      if (pauseModal && pauseModal.open) return pauseModal;
      if (isMatchEndActive()) return matchEndOverlay;
      if (currentScreen === 'home') return screenHome;
      if (currentScreen === 'char') return screenCharSelect;
      if (currentScreen === 'stage') return screenStageSelect;
      return null;
    }

    function getFocusableControls(container) {
      if (!container) return [];
      const nodes = container.querySelectorAll('button, select, input[type="range"]');
      const list = [];
      for (const el of nodes) {
        if (el.disabled || el.hidden) continue;
        if (el.closest('[hidden]')) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        list.push(el);
      }
      return list;
    }

    function focusDefaultControl(container) {
      const target = container || getActiveMenuContainer();
      if (!target) return;
      const preferred =
        target.querySelector('[autofocus], .menu-btn-primary, .cta-btn, .stage-card.selected, .char-btn.selected') ||
        getFocusableControls(target)[0];
      if (preferred && typeof preferred.focus === 'function') {
        preferred.focus({ preventScroll: true });
      }
    }

    function navigateMenuSpatial(dir) {
      if (pendingRemapAction) return;
      const container = getActiveMenuContainer();
      if (!container) return;
      const items = getFocusableControls(container);
      if (!items.length) return;

      const active = document.activeElement;
      const currentIdx = items.indexOf(active);

      // Si un slider <input type="range"> a le focus et Gauche/Droite est presse, ajuster la valeur !
      if (
        active &&
        active.tagName === 'INPUT' &&
        active.type === 'range' &&
        (dir === 'left' || dir === 'right')
      ) {
        const step = Number(active.step) || 1;
        const min = Number(active.min) || 0;
        const max = Number(active.max) || 100;
        const cur = Number(active.value) || 0;
        const next = Math.max(min, Math.min(max, cur + (dir === 'right' ? step : -step)));
        if (next !== cur) {
          active.value = String(next);
          active.dispatchEvent(new Event('input', { bubbles: true }));
          playUiSfx('select');
        }
        return;
      }

      if (currentIdx < 0) {
        items[0].focus();
        playUiSfx('select');
        return;
      }

      const curRect = active.getBoundingClientRect();
      const cx = curRect.left + curRect.width * 0.5;
      const cy = curRect.top + curRect.height * 0.5;

      let best = null;
      let bestScore = Infinity;

      for (const el of items) {
        if (el === active) continue;
        const r = el.getBoundingClientRect();
        const tx = r.left + r.width * 0.5;
        const ty = r.top + r.height * 0.5;
        const dx = tx - cx;
        const dy = ty - cy;

        let primary = 0;
        let secondary = 0;
        if (dir === 'up') {
          if (dy >= -4) continue;
          primary = -dy;
          secondary = Math.abs(dx);
        } else if (dir === 'down') {
          if (dy <= 4) continue;
          primary = dy;
          secondary = Math.abs(dx);
        } else if (dir === 'left') {
          if (dx >= -4) continue;
          primary = -dx;
          secondary = Math.abs(dy);
        } else if (dir === 'right') {
          if (dx <= 4) continue;
          primary = dx;
          secondary = Math.abs(dy);
        }

        const score = primary + secondary * 2.2;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }

      // Repli cyclique propre si on atteint un bord
      if (!best) {
        const step = dir === 'up' || dir === 'left' ? -1 : 1;
        best = items[(currentIdx + step + items.length) % items.length];
      }

      if (best) {
        best.focus();
        if (typeof best.scrollIntoView === 'function') {
          best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
        playUiSfx('select');
      }
    }

    function activateFocusedMenuControl() {
      const container = getActiveMenuContainer();
      if (!container) return;
      const active = document.activeElement;
      if (!active || !container.contains(active)) {
        focusDefaultControl(container);
        return;
      }
      if (active.tagName === 'SELECT') {
        const nextIdx = (active.selectedIndex + 1) % active.options.length;
        active.selectedIndex = nextIdx;
        active.dispatchEvent(new Event('change', { bubbles: true }));
        playUiSfx('select');
      } else if (active.tagName === 'BUTTON') {
        active.click();
      }
    }

    function handleMenuBack() {
      if (pendingRemapAction) {
        cancelKeybindCapture();
        return;
      }
      if (settingsModal && settingsModal.open) {
        playUiSfx('cancel');
        settingsModal.close('back');
        return;
      }
      if (onlineModal && onlineModal.open) {
        playUiSfx('cancel');
        onlineModal.close('back');
        return;
      }
      if (pauseModal && pauseModal.open) {
        playUiSfx('cancel');
        resumeFromPause();
        return;
      }
      if (currentScreen === 'stage') {
        playUiSfx('cancel');
        setScreen('char', 'backward');
      } else if (currentScreen === 'char') {
        playUiSfx('cancel');
        setScreen('home', 'backward');
      }
    }

    input.onMenuNav = (ev) => {
      unlockAudio();
      if (ev.dir) {
        navigateMenuSpatial(ev.dir);
      } else if (ev.action === 'confirm') {
        activateFocusedMenuControl();
      } else if (ev.action === 'back') {
        handleMenuBack();
      }
    };

    // =========================================================================
    // NAVIGATION D'ÉCRANS (Home -> Char -> Stage -> Fight)
    // =========================================================================
    function hideMatchEndOverlay() {
      matchEndOverlay.hidden = true;
      matchEndShown = false;
      localRematchReady = false;
      remoteRematchReady = false;
      endNetStatus.hidden = true;
      endNetStatus.textContent = '';
    }

    function setScreen(nextScreen, direction) {
      const order = { home: 0, char: 1, stage: 2, fight: 3 };
      const dir =
        direction ||
        ((order[nextScreen] ?? 0) >= (order[currentScreen] ?? 0) ? 'forward' : 'backward');

      const updateDOM = () => {
        currentScreen = nextScreen;
        screenHome.hidden = currentScreen !== 'home';
        screenCharSelect.hidden = currentScreen !== 'char';
        screenStageSelect.hidden = currentScreen !== 'stage';
        fightHudBar.hidden = currentScreen !== 'fight';
        if (currentScreen !== 'fight') {
          paused = false;
          hideMatchEndOverlay();
        }
        if (currentScreen === 'char') {
          renderCharSelect();
        } else if (currentScreen === 'stage') {
          renderStageSelect();
        }
        syncUI();
        if (currentScreen !== 'fight') {
          requestAnimationFrame(() => focusDefaultControl());
        }
      };

      transitionScreen(updateDOM, dir);
    }

    // --- Match End Interactive Overlay ---
    function syncMatchEndOverlayText() {
      const p1Def = CHARACTERS[engine.p1CharId] || CHARACTERS.sonya;
      const p2Def = CHARACTERS[engine.p2CharId] || CHARACTERS.ryu;
      if (engine.winnerId === 'p1') {
        endWinnerTitle.textContent = `VICTOIRE · ${engine.p1.name || p1Def.name} !`;
      } else if (engine.winnerId === 'p2') {
        endWinnerTitle.textContent = `VICTOIRE · ${engine.p2.name || p2Def.name} !`;
      } else {
        endWinnerTitle.textContent = 'ÉGALITÉ !';
      }
      endScoreLine.textContent = `ROUNDS : ${engine.p1.roundsWon} — ${engine.p2.roundsWon}`;

      const modeLabels = {
        pve: 'FIN DE MATCH · 1P vs IA',
        local2p: 'FIN DE MATCH · 2P LOCAL',
        training: 'ENTRAÎNEMENT',
        online: 'FIN DE MATCH · PVP EN LIGNE',
      };
      endModeBadge.textContent = modeLabels[mode] || 'FIN DE MATCH';

      if (mode === 'online' && netConnected) {
        endNetStatus.hidden = false;
        if (localRematchReady && !remoteRematchReady) {
          endNetStatus.textContent = "Revanche demandée — En attente de l'adversaire...";
        } else if (!localRematchReady && remoteRematchReady) {
          endNetStatus.textContent = "L'adversaire demande une revanche ! Clique sur REVANCHE.";
        } else {
          endNetStatus.textContent = 'Connexion PvP maintenue — Revanche ou changement de scène sans déconnecter !';
        }
      } else {
        endNetStatus.hidden = true;
      }
    }

    function showMatchEndOverlay() {
      if (matchEndShown) return;
      matchEndShown = true;
      localRematchReady = false;
      remoteRematchReady = false;
      syncMatchEndOverlayText();
      matchEndOverlay.hidden = false;
      syncUI();
      requestAnimationFrame(() => {
        if (endRematchBtn) endRematchBtn.focus({ preventScroll: true });
      });
    }

    function executeSyncedRematch() {
      hideMatchEndOverlay();
      engine.resetMatch();
      if (training && mode === 'training') {
        training.reset(engine);
      }
      if (rollbackSession && mode === 'online' && netConnected) {
        rollbackSession.reset(true);
      }
      paused = false;
      playUiSfx('confirm');
      syncUI();
    }

    function requestRematch() {
      unlockAudio();
      if (mode === 'online' && netConnected && netTransport && netTransport.isOpen()) {
        localRematchReady = true;
        netTransport.send({ type: 'match_rematch_ready' });
        if (remoteRematchReady) {
          netTransport.send({ type: 'match_rematch_go' });
          executeSyncedRematch();
        } else {
          playUiSfx('select');
          syncMatchEndOverlayText();
        }
        return;
      }
      executeSyncedRematch();
    }

    // --- VRM 3D Loading Progress Pill ---
    let vrmFadeTimer = null;
    let vrmHideTimer = null;

    function handleVrmProgress(progress) {
      if (!progress || !vrmLoadingEl) return;
      const pct = Math.max(0, Math.min(100, Math.round(progress.pct || 0)));
      const label = progress.label || (progress.failed ? 'Mode 2D actif' : 'Chargement 3D...');

      if (vrmFadeTimer) clearTimeout(vrmFadeTimer);
      if (vrmHideTimer) clearTimeout(vrmHideTimer);
      vrmFadeTimer = null;
      vrmHideTimer = null;

      vrmLoadingLabel.textContent = label;
      vrmLoadingPct.textContent = progress.failed ? '2D' : `${pct}%`;
      vrmLoadingFill.style.width = `${progress.done ? 100 : pct}%`;

      if (progress.done || progress.failed) {
        if (progress.done) {
          applyStageVisuals(selectedStageId);
          preloadSelectedMatchup();
        }
        vrmFadeTimer = setTimeout(() => {
          vrmLoadingEl.classList.add('fade-out');
          vrmHideTimer = setTimeout(() => {
            vrmLoadingEl.hidden = true;
            vrmLoadingEl.classList.remove('fade-out');
          }, 480);
        }, 650);
      } else {
        vrmLoadingEl.hidden = false;
        vrmLoadingEl.classList.remove('fade-out');
      }
    }

    function bindVrmProgress() {
      let attempts = 0;
      function tryAttach() {
        const vrm = root.SF && root.SF.vrmStage;
        if (vrm) {
          if (typeof vrm.addProgressListener === 'function') {
            vrm.addProgressListener(handleVrmProgress);
          } else {
            vrm.onProgress = handleVrmProgress;
          }
          if (vrm.loadProgress) handleVrmProgress(vrm.loadProgress);
          return;
        }
        attempts += 1;
        if (attempts < 100) setTimeout(tryAttach, 100);
      }
      tryAttach();
    }

    // --- Gamepad Badges ---
    function renderGamepadBadges(info) {
      const gp =
        info ||
        (typeof input.getConnectedGamepads === 'function'
          ? input.getConnectedGamepads()
          : { p1: null, p2: null, count: 0 });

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
          settingsGpStatus.textContent = 'Aucune manette détectée (branchez une manette Xbox/PS et appuyez sur un bouton)';
        } else {
          const parts = [];
          if (gp.p1) parts.push(`P1: ${gp.p1}`);
          if (gp.p2) parts.push(`P2: ${gp.p2}`);
          settingsGpStatus.textContent = `Manettes connectées — ${parts.join(' · ')}`;
        }
      }
    }

    input.onGamepadChange = (info) => renderGamepadBadges(info);

    // --- Keybind Remapping UI ---
    function cancelKeybindCapture() {
      pendingRemapAction = null;
      input.capturingKeybind = false;
      if (remapHint) {
        remapHint.textContent = 'Clique sur une action puis appuie sur la touche souhaitée (Échap pour annuler).';
      }
      renderRemapGrid();
    }

    function renderRemapGrid() {
      if (!remapGrid) return;
      const binds = typeof input.getKeybinds === 'function' ? input.getKeybinds() : null;
      const playerBinds = binds ? binds[remapPlayer] : {};
      const fmt = KeyboardController.formatKeyCode || ((c) => c);

      remapTabP1.classList.toggle('active', remapPlayer === 'p1');
      remapTabP1.setAttribute('aria-pressed', String(remapPlayer === 'p1'));
      remapTabP2.classList.toggle('active', remapPlayer === 'p2');
      remapTabP2.setAttribute('aria-pressed', String(remapPlayer === 'p2'));

      remapGrid.innerHTML = '';
      for (const act of REMAP_ACTIONS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isCapturing = pendingRemapAction === act.key;
        btn.className = 'remap-btn' + (isCapturing ? ' capturing' : '');
        const keyLabel = isCapturing ? 'Appuie...' : fmt(playerBinds[act.key]);
        btn.innerHTML = `<span>${act.label}</span><span class="remap-key-pill">${keyLabel}</span>`;
        btn.addEventListener('click', () => {
          unlockAudio();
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

    function preloadSelectedMatchup() {
      const vrm = root.SF && root.SF.vrmStage;
      if (vrm && typeof vrm.preloadMatchup === 'function') {
        vrm.preloadMatchup(selectedP1, selectedP2);
      }
    }

    // --- Screen 2: Character Select (construction DOM unique, zero innerHTML reset au clic) ---
    let charRosterBuilt = false;
    const charButtons = { p1: new Map(), p2: new Map() };

    function ensureCharRosterDOM() {
      if (charRosterBuilt) return;
      charRosterBuilt = true;
      const charList = Object.values(CHARACTERS);

      function buildRoster(container, map, isP2) {
        container.innerHTML = '';
        for (const ch of charList) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'char-btn';
          btn.dataset.charId = ch.id;
          const thumbBase =
            ch.id === 'sonya'
              ? 'assets/sprites/sonya_idle'
              : ch.id === 'charlotte'
                ? 'assets/sprites/charlotte_idle'
                : ch.id === 'yu'
                  ? 'assets/sprites/yu_idle'
                  : ch.id === 'aaren'
                    ? 'assets/sprites/aaren_idle'
                    : 'assets/sprites/ryu_idle';
          btn.innerHTML = `
            <div class="char-btn-row">
              <img class="char-thumb" src="${thumbBase}.webp" alt="${ch.name}" width="56" height="56" loading="lazy" decoding="async" />
              <div class="char-btn-meta">
                <span class="char-btn-name">
                  <span class="char-dot" style="background:${ch.color}"></span>
                  ${ch.name}
                </span>
                <span class="char-btn-sub">${ch.archetype} · ${ch.maxHealth} PV</span>
              </div>
            </div>
          `;
          const img = btn.querySelector('img');
          if (img) {
            img.addEventListener(
              'error',
              () => {
                img.src = `${thumbBase}.png`;
              },
              { once: true }
            );
          }
          btn.addEventListener('click', () => {
            unlockAudio();
            playUiSfx('select');
            if (isP2) selectedP2 = ch.id;
            else selectedP1 = ch.id;
            persistSettings();
            preloadSelectedMatchup();
            renderCharSelect();
          });
          container.appendChild(btn);
          map.set(ch.id, btn);
        }
      }

      buildRoster(p1RosterEl, charButtons.p1, false);
      buildRoster(p2RosterEl, charButtons.p2, true);
    }

    function renderCharSelect() {
      ensureCharRosterDOM();
      const modeNames = {
        pve: '1P vs IA',
        local2p: '2P Local',
        training: 'Mode Entraînement',
        online: 'PvP En Ligne',
      };
      charModeBadge.textContent = modeNames[mode] || '1P vs IA';
      charDiffSelect.hidden = mode !== 'pve';
      charDiffSelect.value = ai.difficulty;

      if (mode === 'pve') p2ColTitleEl.textContent = 'JOUEUR 2 (IA)';
      else if (mode === 'training') p2ColTitleEl.textContent = 'MANNEQUIN (TRAINING)';
      else if (mode === 'online') p2ColTitleEl.textContent = 'ADVERSAIRE (EN LIGNE)';
      else p2ColTitleEl.textContent = 'JOUEUR 2 (LOCAL)';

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

      function fillSummary(ul, charId) {
        if (ul.dataset.charId === charId) return;
        ul.dataset.charId = charId;
        const ch = CHARACTERS[charId];
        ul.innerHTML = '';
        for (const line of ch.summary) {
          const li = document.createElement('li');
          li.textContent = line;
          ul.appendChild(li);
        }
      }

      fillSummary(p1SummaryEl, selectedP1);
      fillSummary(p2SummaryEl, selectedP2);
      preloadSelectedMatchup();
    }

    // --- Screen 3: Stage Select (construction DOM unique, zero innerHTML reset au clic) ---
    let stageGridBuilt = false;
    const stageCards = new Map();

    function ensureStageGridDOM() {
      if (stageGridBuilt) return;
      stageGridBuilt = true;
      stageGridEl.innerHTML = '';

      for (const stage of STAGES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stage-card';
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', 'false');
        btn.style.setProperty('--stage-accent', stage.accent || '#f472b6');

        const src = stage.bgSrc || 'assets/stage_bg.webp';
        const fallback = stage.bgFallbackSrc || 'assets/stage_bg.jpg';
        btn.innerHTML = `
          <img class="stage-card-thumb" src="${src}" alt="${stage.name}" width="240" height="135" loading="lazy" decoding="async" />
          <div class="stage-card-meta">
            <span class="stage-card-name">${stage.name}</span>
            <span class="stage-card-char">${stage.character}</span>
          </div>
        `;
        const img = btn.querySelector('img');
        if (img && fallback !== src) {
          img.addEventListener(
            'error',
            () => {
              img.src = fallback;
            },
            { once: true }
          );
        }

        btn.addEventListener('click', () => {
          unlockAudio();
          playUiSfx('select');
          applyStageVisuals(stage.id);
          persistSettings();
          renderStageSelect();
        });

        stageGridEl.appendChild(btn);
        stageCards.set(stage.id, btn);
      }
    }

    function renderStageSelect() {
      ensureStageGridDOM();
      const p1Def = CHARACTERS[selectedP1] || CHARACTERS.sonya;
      const p2Def = CHARACTERS[selectedP2] || CHARACTERS.ryu;
      stageMatchupPill.textContent = `${p1Def.name} vs ${p2Def.name}`;

      const activeStage = STAGE_MAP[selectedStageId] || STAGES[0];
      if (activeStage) {
        selectedStageId = activeStage.id;
        const heroSrc = activeStage.bgSrc || 'assets/stage_bg.webp';
        if (stageHeroImg.getAttribute('src') !== heroSrc) {
          stageHeroImg.onerror = activeStage.bgFallbackSrc
            ? () => {
                stageHeroImg.onerror = null;
                stageHeroImg.src = activeStage.bgFallbackSrc;
              }
            : null;
          stageHeroImg.src = heroSrc;
        }
        stageHeroImg.alt = activeStage.name;
        stageHeroChar.textContent = activeStage.character || '';
        stageHeroName.textContent = activeStage.name;
        stageHeroSub.textContent = activeStage.subtitle || '';
        if (stageHeroPreview) {
          stageHeroPreview.style.setProperty('--stage-accent', activeStage.accent || '#f472b6');
        }
      }

      for (const [id, btn] of stageCards.entries()) {
        const isSelected = id === selectedStageId;
        btn.classList.toggle('selected', isSelected);
        btn.setAttribute('aria-checked', String(isSelected));
      }
      preloadSelectedMatchup();
    }

    // --- Launch Match ---
    function startSelectedMatch() {
      unlockAudio();
      playUiSfx('confirm');
      hideMatchEndOverlay();
      applyStageVisuals(selectedStageId);
      persistSettings();
      engine.setCharacters(selectedP1, selectedP2);

      if (training) {
        training.active = mode === 'training';
        if (mode === 'training') training.reset(engine);
      }

      if (mode === 'online') {
        if (netConnected && rollbackSession) {
          if (netTransport && netTransport.isOpen()) {
            netTransport.send({
              type: 'match_sync',
              p1Char: selectedP1,
              p2Char: selectedP2,
              stageId: selectedStageId,
            });
          }
          rollbackSession.reset(true);
        } else {
          setScreen('fight', 'forward');
          openOnlineModal();
          return;
        }
      }

      paused = false;
      setScreen('fight', 'forward');
    }

    // --- Training Toolbar Sync ---
    function syncTrainingToolbar() {
      trainingToolbar.hidden = !(currentScreen === 'fight' && mode === 'training');
      if (!training) return;
      trainDummySelect.value = training.dummyMode;

      trainRegenBtn.setAttribute('aria-pressed', String(training.autoRegen));
      trainRegenBtn.textContent = training.autoRegen ? 'Regen PV: ON' : 'Regen PV: OFF';

      trainMeterBtn.setAttribute('aria-pressed', String(training.infiniteMeter));
      trainMeterBtn.textContent = training.infiniteMeter ? 'Jauge ∞: ON' : 'Jauge ∞: OFF';

      trainFrameDataBtn.setAttribute('aria-pressed', String(training.showFrameData));
      trainFrameDataBtn.textContent = training.showFrameData ? 'Frame Data: ON' : 'Frame Data: OFF';

      trainInputsBtn.setAttribute('aria-pressed', String(training.showInputHistory));
      trainInputsBtn.textContent = training.showInputHistory ? 'Inputs: ON' : 'Inputs: OFF';
    }

    // --- Native <dialog> Modals ---
    function openSettingsModal() {
      unlockAudio();
      playUiSfx('select');
      cancelKeybindCapture();
      renderGamepadBadges();
      renderRemapGrid();
      syncUI();
      if (!settingsModal.open) {
        settingsModal.showModal();
      }
    }

    function openOnlineModal() {
      unlockAudio();
      playUiSfx('select');
      if (!onlineModal.open) {
        onlineModal.showModal();
      }
      syncUI();
    }

    function openPauseModal() {
      if (currentScreen !== 'fight' || isMatchEndActive()) return;
      if (mode === 'online' && netConnected) return;
      paused = true;
      if (!pauseModal.open) {
        pauseModal.showModal();
      }
      syncUI();
    }

    function resumeFromPause() {
      if (pauseModal.open) pauseModal.close('resume');
      paused = false;
      syncUI();
    }

    settingsModal.addEventListener('cancel', (e) => {
      if (pendingRemapAction) {
        e.preventDefault();
        cancelKeybindCapture();
      }
    });

    settingsModal.addEventListener('close', () => {
      settingsModal.returnValue = '';
      cancelKeybindCapture();
      syncUI();
    });

    onlineModal.addEventListener('close', () => {
      onlineModal.returnValue = '';
      syncUI();
    });

    pauseModal.addEventListener('close', () => {
      const rv = pauseModal.returnValue;
      pauseModal.returnValue = '';
      if (rv === '' || rv === 'resume') paused = false;
      syncUI();
    });

    for (const dlg of [settingsModal, onlineModal, pauseModal]) {
      if (!dlg) continue;
      dlg.addEventListener('click', (e) => {
        const btn = e.target && e.target.closest ? e.target.closest('form[method="dialog"] button') : null;
        if (btn && dlg.open) {
          e.preventDefault();
          playUiSfx('cancel');
          dlg.close(btn.value || 'close');
        }
      });
    }

    // --- Online PvP Rollback Networking ---
    function setNetStatus(stateClass, badgeText, detailText) {
      netStatusBadge.className = `net-badge ${stateClass}`;
      netStatusBadge.textContent = badgeText;
      if (detailText !== undefined) netStatusDetail.textContent = detailText;
      for (const dot of [onlineDot, homeOnlineDot]) {
        if (!dot) continue;
        dot.className = 'status-dot';
        if (stateClass === 'connected') dot.classList.add('connected');
        else if (stateClass === 'waiting') dot.classList.add('waiting');
      }
      netDisconnectBtn.disabled = !netTransport && !netConnected;
    }

    function setNetRole(role) {
      netRole = role === 'p2' ? 'p2' : 'p1';
      netRoleHostBtn.classList.toggle('active', netRole === 'p1');
      netRoleHostBtn.setAttribute('aria-pressed', String(netRole === 'p1'));
      netRoleJoinBtn.classList.toggle('active', netRole === 'p2');
      netRoleJoinBtn.setAttribute('aria-pressed', String(netRole === 'p2'));
    }

    function teardownNetwork(silent) {
      if (netTransport) {
        try {
          netTransport.close();
        } catch (_) {
          // ignore
        }
        netTransport = null;
      }
      if (rollbackSession) {
        rollbackSession.setConnected(false);
        rollbackSession = null;
      }
      netConnected = false;
      localRematchReady = false;
      remoteRematchReady = false;
      netRoomInfoEl.textContent = '';
      if (!silent) {
        setNetStatus('disconnected', 'Déconnecté', 'Session réseau terminée.');
      }
      if (isMatchEndActive()) syncMatchEndOverlayText();
      syncUI();
    }

    function createTransport() {
      if (!WebRTCPeerTransport || !RollbackSession) {
        setNetStatus('error', 'Indisponible', 'Module netcode.js non chargé.');
        return null;
      }
      teardownNetwork(true);

      netTransport = new WebRTCPeerTransport({
        onStateChange: (state) => {
          if (state === 'creating' || state === 'waiting' || state === 'connecting') {
            setNetStatus('waiting', 'Connexion...', `État WebRTC : ${state}`);
          } else if (state === 'connected') {
            setNetStatus('connected', 'Connecté', `Connecté en tant que ${netRole.toUpperCase()} !`);
          } else if (state === 'failed') {
            setNetStatus('error', 'Échec', 'Échec de la connexion WebRTC.');
          } else if (state === 'disconnected') {
            setNetStatus('disconnected', 'Déconnecté', 'Connexion P2P interrompue.');
          }
        },
        onError: (err) => {
          const msg = err && err.message ? err.message : String(err || 'Erreur réseau');
          setNetStatus('error', 'Erreur', msg);
        },
        onOpen: () => {
          netConnected = true;
          mode = 'online';
          if (training) training.active = false;
          hideMatchEndOverlay();

          rollbackSession = new RollbackSession({
            engine,
            localPlayer: netRole,
            inputDelay: netInputDelay,
            maxRollback: 8,
            sendPacket: (pkt) => {
              if (netTransport && netTransport.isOpen()) {
                netTransport.send(pkt);
              }
            },
            redundancy: 6,
            autoPing: true,
          });
          rollbackSession.setConnected(true);

          applyStageVisuals(selectedStageId);
          engine.setCharacters(selectedP1, selectedP2);
          rollbackSession.reset(true);

          if (netRole === 'p1' && netTransport && netTransport.isOpen()) {
            netTransport.send({
              type: 'match_sync',
              p1Char: selectedP1,
              p2Char: selectedP2,
              stageId: selectedStageId,
            });
          }

          setNetStatus(
            'connected',
            `Connecté (${netRole.toUpperCase()})`,
            `Match Rollback prêt (delay ${netInputDelay}f). Combat lancé !`
          );
          if (onlineModal.open) onlineModal.close('connected');
          paused = false;
          setScreen('fight', 'forward');
        },
        onMessage: (raw) => {
          let pkt = raw;
          if (typeof raw === 'string') {
            try {
              pkt = JSON.parse(raw);
            } catch (_) {
              return;
            }
          }
          if (!pkt || typeof pkt !== 'object') return;

          if (pkt.type === 'match_sync') {
            if (pkt.p1Char && CHARACTERS[pkt.p1Char]) selectedP1 = pkt.p1Char;
            if (pkt.p2Char && CHARACTERS[pkt.p2Char]) selectedP2 = pkt.p2Char;
            if (pkt.stageId && STAGE_MAP[pkt.stageId]) selectedStageId = pkt.stageId;
            hideMatchEndOverlay();
            applyStageVisuals(selectedStageId);
            engine.setCharacters(selectedP1, selectedP2);
            if (rollbackSession) rollbackSession.reset(true);
            paused = false;
            if (currentScreen !== 'fight') setScreen('fight', 'forward');
            else syncUI();
            return;
          }

          if (pkt.type === 'match_rematch_ready') {
            remoteRematchReady = true;
            if (localRematchReady) {
              if (netTransport && netTransport.isOpen()) {
                netTransport.send({ type: 'match_rematch_go' });
              }
              executeSyncedRematch();
            } else if (isMatchEndActive()) {
              playUiSfx('select');
              syncMatchEndOverlayText();
            }
            return;
          }

          if (pkt.type === 'match_rematch_go') {
            executeSyncedRematch();
            return;
          }

          if (rollbackSession) {
            rollbackSession.receivePacket(pkt);
          }
        },
        onClose: () => {
          netConnected = false;
          localRematchReady = false;
          remoteRematchReady = false;
          if (rollbackSession) rollbackSession.setConnected(false);
          setNetStatus('disconnected', 'Déconnecté', 'L’adversaire s’est déconnecté.');
          if (isMatchEndActive()) syncMatchEndOverlayText();
          syncUI();
        },
      });

      netDisconnectBtn.disabled = false;
      return netTransport;
    }

    // --- UI Synchronization ---
    function syncUI() {
      const soundOn = !audio.muted;
      const musicOn = !audio.musicMuted;
      const sfxPct = Math.round((typeof audio.sfxVolume === 'number' ? audio.sfxVolume : 0.9) * 100);
      const musPct = Math.round((typeof audio.musicLevel === 'number' ? audio.musicLevel : 0.68) * 100);

      setMuteBtn.setAttribute('aria-pressed', String(soundOn));
      setMuteBtn.textContent = soundOn ? 'Son : ON' : 'Son : OFF';
      hudMuteBtn.setAttribute('aria-pressed', String(soundOn));
      hudMuteBtn.textContent = soundOn ? '🔊' : '🔇';

      setSfxVol.value = String(sfxPct);
      setSfxVolVal.textContent = `${sfxPct}%`;

      setMusicBtn.setAttribute('aria-pressed', String(musicOn));
      setMusicBtn.textContent = musicOn ? 'Musique : ON' : 'Musique : OFF';
      hudMusicBtn.setAttribute('aria-pressed', String(musicOn));
      hudMusicBtn.style.opacity = musicOn ? '1' : '0.45';

      setMusicVol.value = String(musPct);
      setMusicVolVal.textContent = `${musPct}%`;

      setDebugBtn.setAttribute('aria-pressed', String(renderer.showDebug));
      setDebugBtn.textContent = renderer.showDebug ? 'Hitboxes : ON' : 'Hitboxes : OFF';

      const isFs = Boolean(document.fullscreenElement);
      setFullscreenBtn.setAttribute('aria-pressed', String(isFs));
      setFullscreenBtn.textContent = isFs ? 'Quitter plein écran' : 'Plein écran';

      diffSelect.value = ai.difficulty;
      charDiffSelect.value = ai.difficulty;

      hudOnlineBtn.hidden = mode !== 'online' && !netConnected;
      hudPauseBtn.disabled = mode === 'online' && netConnected && !isMatchEndActive();

      input.menuMode = isInInteractiveMenu();
      syncTrainingToolbar();

      const p1Def = CHARACTERS[engine.p1CharId];
      const p2Def = CHARACTERS[engine.p2CharId];
      if (mode === 'online') {
        engine.p1.name = `${netRole === 'p1' ? 'VOUS' : 'P1'} · ${p1Def.name}`;
        engine.p2.name = `${netRole === 'p2' ? 'VOUS' : 'P2'} · ${p2Def.name}`;
      } else if (mode === 'training') {
        engine.p1.name = `P1 · ${p1Def.name}`;
        engine.p2.name = `DUMMY · ${p2Def.name}`;
      } else if (mode === 'pve') {
        engine.p1.name = `P1 · ${p1Def.name}`;
        engine.p2.name = `IA · ${p2Def.name} (${ai.difficulty.toUpperCase()})`;
      } else {
        engine.p1.name = `P1 · ${p1Def.name}`;
        engine.p2.name = `P2 · ${p2Def.name}`;
      }
    }

    function toggleDebug() {
      renderer.showDebug = !renderer.showDebug;
      persistSettings();
      syncUI();
    }

    function toggleMute() {
      unlockAudio();
      audio.toggleMute();
      persistSettings();
      syncUI();
    }

    function toggleMusic() {
      unlockAudio();
      if (typeof audio.toggleMusic === 'function') audio.toggleMusic();
      persistSettings();
      syncUI();
    }

    function togglePause() {
      if (currentScreen !== 'fight' || isMatchEndActive()) return;
      if (settingsModal.open || onlineModal.open) return;
      if (mode === 'online' && netConnected) return;
      if (pauseModal.open) resumeFromPause();
      else openPauseModal();
    }

    function restartMatch() {
      if (currentScreen !== 'fight') return;
      if (isMatchEndActive()) {
        requestRematch();
        return;
      }
      if (pauseModal.open) pauseModal.close('restart');
      executeSyncedRematch();
    }

    function enterModeAndPickCharacters(chosenMode) {
      unlockAudio();
      playUiSfx('confirm');
      if (mode === 'online' && chosenMode !== 'online' && (netTransport || netConnected)) {
        teardownNetwork(false);
      }
      mode = chosenMode;
      if (training) training.active = mode === 'training';
      setScreen('char', 'forward');
    }

    // --- Event Listeners ---
    input.onHotkey = (action) => {
      if (pendingRemapAction) return;
      if (action === 'toggle_debug') toggleDebug();
      if (action === 'mute') toggleMute();
      if (action === 'pause') togglePause();
      if (action === 'restart') restartMatch();
    };
    input.attach(canvas);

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
          if (typeof input.setKeybind === 'function') {
            input.setKeybind(remapPlayer, pendingRemapAction, e.code);
            persistSettings();
            playUiSfx('confirm');
          }
          cancelKeybindCapture();
          return;
        }

        const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
        const typing =
          tag === 'TEXTAREA' ||
          (tag === 'INPUT' && e.target.type !== 'range');
        if (typing) return;

        // 2. Navigation clavier par fleches dans TOUS les menus & dialogues
        if (isInInteractiveMenu()) {
          if (e.code === 'ArrowUp') {
            e.preventDefault();
            navigateMenuSpatial('up');
            return;
          }
          if (e.code === 'ArrowDown') {
            e.preventDefault();
            navigateMenuSpatial('down');
            return;
          }
          if (e.code === 'ArrowLeft') {
            e.preventDefault();
            navigateMenuSpatial('left');
            return;
          }
          if (e.code === 'ArrowRight') {
            e.preventDefault();
            navigateMenuSpatial('right');
            return;
          }
        }

        if (isAnyDialogOpen()) return;

        // 3. Raccourcis Entree / Echap sur les ecrans de flux
        if (e.code === 'Enter') {
          const active = document.activeElement;
          if (active && active.tagName === 'BUTTON' && getActiveMenuContainer()?.contains(active)) {
            return; // Laisse le bouton focalise recevoir le clic natif Entree
          }
          if (currentScreen === 'home') {
            e.preventDefault();
            enterModeAndPickCharacters('pve');
          } else if (currentScreen === 'char') {
            e.preventDefault();
            unlockAudio();
            playUiSfx('confirm');
            setScreen('stage', 'forward');
          } else if (currentScreen === 'stage') {
            e.preventDefault();
            startSelectedMatch();
          }
        } else if (e.code === 'Escape') {
          if (currentScreen === 'char' || currentScreen === 'stage') {
            e.preventDefault();
            handleMenuBack();
          }
        }
      },
      true
    );

    // Home buttons
    homePlayPveBtn.addEventListener('click', () => enterModeAndPickCharacters('pve'));
    homePlay2pBtn.addEventListener('click', () => enterModeAndPickCharacters('local2p'));
    homePlayTrainingBtn.addEventListener('click', () => enterModeAndPickCharacters('training'));
    homeOnlineBtn.addEventListener('click', () => {
      mode = 'online';
      openOnlineModal();
    });
    homeSettingsBtn.addEventListener('click', openSettingsModal);

    // Character select buttons
    charBackBtn.addEventListener('click', () => {
      playUiSfx('cancel');
      setScreen('home', 'backward');
    });
    charSettingsBtn.addEventListener('click', openSettingsModal);
    charDiffSelect.addEventListener('change', () => {
      ai.setDifficulty(charDiffSelect.value);
      persistSettings();
      syncUI();
    });
    charNextBtn.addEventListener('click', () => {
      unlockAudio();
      playUiSfx('confirm');
      setScreen('stage', 'forward');
    });

    // Stage select buttons
    stageBackBtn.addEventListener('click', () => {
      playUiSfx('cancel');
      setScreen('char', 'backward');
    });
    stageSettingsBtn.addEventListener('click', openSettingsModal);
    startFightBtn.addEventListener('click', () => {
      startSelectedMatch();
      startFightBtn.blur();
    });

    // Match End interactive buttons
    endRematchBtn.addEventListener('click', requestRematch);
    endStageBtn.addEventListener('click', () => {
      playUiSfx('select');
      setScreen('stage', 'backward');
    });
    endCharBtn.addEventListener('click', () => {
      playUiSfx('select');
      setScreen('char', 'backward');
    });
    endHomeBtn.addEventListener('click', () => {
      playUiSfx('cancel');
      if (mode === 'online' && (netTransport || netConnected)) {
        teardownNetwork(false);
      }
      setScreen('home', 'backward');
    });

    // Fight HUD buttons
    hudOnlineBtn.addEventListener('click', () => {
      openOnlineModal();
      hudOnlineBtn.blur();
    });
    hudMuteBtn.addEventListener('click', () => {
      toggleMute();
      hudMuteBtn.blur();
    });
    hudMusicBtn.addEventListener('click', () => {
      toggleMusic();
      hudMusicBtn.blur();
    });
    hudSettingsBtn.addEventListener('click', () => {
      openSettingsModal();
      hudSettingsBtn.blur();
    });
    hudPauseBtn.addEventListener('click', () => {
      togglePause();
      hudPauseBtn.blur();
    });

    // Settings dialog buttons & sliders
    setMuteBtn.addEventListener('click', toggleMute);
    setMusicBtn.addEventListener('click', toggleMusic);
    setDebugBtn.addEventListener('click', toggleDebug);

    setSfxVol.addEventListener('input', () => {
      unlockAudio();
      const val01 = Number(setSfxVol.value) / 100;
      if (typeof audio.setSfxVolume === 'function') audio.setSfxVolume(val01);
      setSfxVolVal.textContent = `${Math.round(val01 * 100)}%`;
      persistSettings();
    });
    setSfxVol.addEventListener('change', () => {
      playUiSfx('confirm');
    });

    setMusicVol.addEventListener('input', () => {
      unlockAudio();
      const val01 = Number(setMusicVol.value) / 100;
      if (typeof audio.setMusicVolume === 'function') audio.setMusicVolume(val01);
      setMusicVolVal.textContent = `${Math.round(val01 * 100)}%`;
      persistSettings();
    });

    diffSelect.addEventListener('change', () => {
      ai.setDifficulty(diffSelect.value);
      persistSettings();
      syncUI();
    });

    setFullscreenBtn.addEventListener('click', async () => {
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          await document.documentElement.requestFullscreen();
        } else if (document.fullscreenElement && document.exitFullscreen) {
          await document.exitFullscreen();
        }
      } catch (_) {
        // ignore fullscreen rejection
      }
      syncUI();
    });
    document.addEventListener('fullscreenchange', syncUI);

    // Remapping tabs & reset
    remapTabP1.addEventListener('click', () => {
      playUiSfx('select');
      remapPlayer = 'p1';
      cancelKeybindCapture();
    });
    remapTabP2.addEventListener('click', () => {
      playUiSfx('select');
      remapPlayer = 'p2';
      cancelKeybindCapture();
    });
    remapResetBtn.addEventListener('click', () => {
      playUiSfx('cancel');
      if (typeof input.resetKeybinds === 'function') input.resetKeybinds();
      persistSettings();
      cancelKeybindCapture();
    });

    // Pause dialog buttons
    pauseResumeBtn.addEventListener('click', resumeFromPause);
    pauseRestartBtn.addEventListener('click', restartMatch);
    pauseStageBtn.addEventListener('click', () => {
      playUiSfx('select');
      pauseModal.close('nav');
      setScreen('stage', 'backward');
    });
    pauseCharBtn.addEventListener('click', () => {
      playUiSfx('select');
      pauseModal.close('nav');
      setScreen('char', 'backward');
    });
    pauseSettingsBtn.addEventListener('click', () => {
      pauseModal.close('settings');
      openSettingsModal();
    });
    pauseHomeBtn.addEventListener('click', () => {
      playUiSfx('cancel');
      pauseModal.close('home');
      if (mode === 'online' && (netTransport || netConnected)) {
        teardownNetwork(false);
      }
      setScreen('home', 'backward');
    });

    // Training toolbar listeners
    trainDummySelect.addEventListener('change', () => {
      if (training) training.setDummyMode(trainDummySelect.value);
      syncTrainingToolbar();
      trainDummySelect.blur();
    });
    trainRegenBtn.addEventListener('click', () => {
      if (training) training.setOption('autoRegen', !training.autoRegen);
      syncTrainingToolbar();
      trainRegenBtn.blur();
    });
    trainMeterBtn.addEventListener('click', () => {
      if (training) training.setOption('infiniteMeter', !training.infiniteMeter);
      syncTrainingToolbar();
      trainMeterBtn.blur();
    });
    trainFrameDataBtn.addEventListener('click', () => {
      if (training) training.setOption('showFrameData', !training.showFrameData);
      syncTrainingToolbar();
      trainFrameDataBtn.blur();
    });
    trainInputsBtn.addEventListener('click', () => {
      if (training) training.setOption('showInputHistory', !training.showInputHistory);
      syncTrainingToolbar();
      trainInputsBtn.blur();
    });
    trainResetBtn.addEventListener('click', () => {
      playUiSfx('select');
      if (training && typeof training.resetPositions === 'function') {
        training.resetPositions(engine);
      } else {
        engine.resetMatch();
      }
      trainResetBtn.blur();
    });

    // Online Modal listeners
    netRoleHostBtn.addEventListener('click', () => {
      playUiSfx('select');
      setNetRole('p1');
    });
    netRoleJoinBtn.addEventListener('click', () => {
      playUiSfx('select');
      setNetRole('p2');
    });
    netDelaySlider.addEventListener('input', () => {
      netInputDelay = Number(netDelaySlider.value) || 0;
      netDelayVal.textContent = `${netInputDelay}f`;
      if (rollbackSession) rollbackSession.setInputDelay(netInputDelay);
    });
    netChooseRosterBtn.addEventListener('click', () => {
      playUiSfx('select');
      mode = 'online';
      if (onlineModal.open) onlineModal.close('roster');
      setScreen('char', 'forward');
    });

    netGenOfferBtn.addEventListener('click', async () => {
      unlockAudio();
      setNetRole('p1');
      const transport = createTransport();
      if (!transport) return;
      try {
        setNetStatus('waiting', 'Création Offre...', 'Collecte des candidats ICE...');
        netLocalSdpEl.value = '';
        const offerCode = await transport.createOfferCode();
        netLocalSdpEl.value = offerCode;
        setNetStatus('waiting', 'Offre prête', 'Copie le code, envoie-le à P2, puis colle sa Réponse et clique Connecter.');
      } catch (err) {
        setNetStatus('error', 'Erreur Offre', err && err.message ? err.message : String(err));
      }
    });

    netGenAnswerBtn.addEventListener('click', async () => {
      unlockAudio();
      const offerCode = netRemoteSdpEl.value.trim();
      if (!offerCode) {
        setNetStatus('error', 'Offre manquante', "Colle d'abord le code Offre reçu de P1.");
        return;
      }
      setNetRole('p2');
      const transport = createTransport();
      if (!transport) return;
      try {
        setNetStatus('waiting', 'Création Réponse...', 'Génération de la réponse WebRTC...');
        netLocalSdpEl.value = '';
        const answerCode = await transport.acceptOfferAndCreateAnswerCode(offerCode);
        netLocalSdpEl.value = answerCode;
        setNetStatus('waiting', 'Réponse prête', 'Copie ta Réponse et renvoie-la à P1.');
      } catch (err) {
        setNetStatus('error', 'Erreur Réponse', err && err.message ? err.message : String(err));
      }
    });

    netCopySdpBtn.addEventListener('click', async () => {
      const code = netLocalSdpEl.value.trim();
      if (!code) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(code);
        } else {
          netLocalSdpEl.select();
          document.execCommand('copy');
        }
        const prev = netCopySdpBtn.textContent;
        netCopySdpBtn.textContent = 'Copié !';
        setTimeout(() => {
          netCopySdpBtn.textContent = prev;
        }, 1200);
      } catch (_) {
        netLocalSdpEl.select();
      }
    });

    netApplySdpBtn.addEventListener('click', async () => {
      unlockAudio();
      const remoteCode = netRemoteSdpEl.value.trim();
      if (!remoteCode) {
        setNetStatus('error', 'Code vide', "Colle le code de l'adversaire avant de connecter.");
        return;
      }
      if (netRole === 'p2' && !netTransport) {
        netGenAnswerBtn.click();
        return;
      }
      if (!netTransport) {
        setNetStatus('error', 'Offre requise', "Génère d'abord ton Offre (P1) avant d'appliquer la Réponse.");
        return;
      }
      try {
        setNetStatus('waiting', 'Connexion P2P...', 'Application de la réponse WebRTC...');
        await netTransport.acceptAnswerCode(remoteCode);
      } catch (err) {
        setNetStatus('error', 'Erreur', err && err.message ? err.message : String(err));
      }
    });

    netRoomCreateBtn.addEventListener('click', async () => {
      unlockAudio();
      setNetRole('p1');
      const serverUrl = netSignalUrlInput.value.trim() || defaultSignalUrl;
      const optionalCode = netRoomCodeInput.value.trim().toUpperCase() || undefined;
      const transport = createTransport();
      if (!transport) return;
      try {
        setNetStatus('waiting', 'Création salon...', `Connexion à ${serverUrl}...`);
        netRoomInfoEl.textContent = 'Création du salon...';
        const res = await transport.hostRoom(serverUrl, optionalCode);
        const code = (res && res.roomCode) || optionalCode || '';
        netRoomCodeInput.value = code;
        netRoomInfoEl.textContent = `Salon prêt : ${code} — Partage ce code à P2 !`;
        setNetStatus('waiting', `Salon ${code}`, 'En attente que P2 rejoigne le salon...');
      } catch (err) {
        netRoomInfoEl.textContent = '';
        setNetStatus(
          'error',
          'Serveur inaccessible',
          `${err && err.message ? err.message : err} (lance "npm start" ou utilise Option A)`
        );
      }
    });

    netRoomJoinBtn.addEventListener('click', async () => {
      unlockAudio();
      const serverUrl = netSignalUrlInput.value.trim() || defaultSignalUrl;
      const roomCode = netRoomCodeInput.value.trim().toUpperCase();
      if (!roomCode) {
        setNetStatus('error', 'Code requis', 'Entre le code du salon à rejoindre (ex: SONY).');
        return;
      }
      setNetRole('p2');
      const transport = createTransport();
      if (!transport) return;
      try {
        setNetStatus('waiting', `Salon ${roomCode}`, `Connexion au salon ${roomCode}...`);
        netRoomInfoEl.textContent = `Rejoint le salon ${roomCode}...`;
        await transport.joinRoom(serverUrl, roomCode);
      } catch (err) {
        netRoomInfoEl.textContent = '';
        setNetStatus('error', 'Erreur salon', err && err.message ? err.message : String(err));
      }
    });

    netDisconnectBtn.addEventListener('click', () => {
      playUiSfx('cancel');
      teardownNetwork(false);
    });

    // --- Main Simulation & Render Loop (unique rAF + pause rendu hors combat) ---
    const renderExtra = {};
    function tick(now) {
      if (!loopRunning) return;
      if (!lastTime) lastTime = now;
      const elapsed = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (typeof input.poll === 'function') {
        input.poll();
      }

      const inMenu = currentScreen !== 'fight' || isAnyDialogOpen();
      const simBlocked = paused || inMenu || isMatchEndActive();

      if (!simBlocked) {
        accumulator += elapsed;
        while (accumulator >= C.FIXED_DT) {
          if (mode === 'online') {
            if (rollbackSession && netConnected) {
              const localInput = input.getP1Input(true);
              const events = rollbackSession.tick(localInput);
              if (events && events.length) {
                renderer.ingestEvents(events);
                audio.playEvents(events);
              }
            }
          } else if (mode === 'training' && training) {
            const p1Input = input.getP1Input(true);
            const p2Input = training.getDummyInput(engine);
            const events = engine.step(p1Input, p2Input);
            training.afterStep(engine, p1Input, events);
            renderer.ingestEvents(events);
            audio.playEvents(events);
          } else {
            const p1Input = input.getP1Input(mode === 'pve');
            const p2Input = mode === 'pve' ? ai.getInput(engine) : input.getP2Input();
            const events = engine.step(p1Input, p2Input);
            renderer.ingestEvents(events);
            audio.playEvents(events);
          }
          accumulator -= C.FIXED_DT;
        }

        if (engine.phase === C.PHASE.MATCH_END && !matchEndShown) {
          showMatchEndOverlay();
        }
      } else {
        input.wheelSuperPulse = false;
      }

      if (typeof audio.setMusicState === 'function') {
        audio.setMusicState(engine, inMenu || isMatchEndActive(), paused);
      }

      // Ne rend Canvas 2D + WebGL VRM que sur l'ecran de combat (zero charge GPU dans les menus plein ecran)
      if (currentScreen === 'fight') {
        renderExtra.trainingState = mode === 'training' && training ? training.getHudState() : null;
        renderExtra.netStats = mode === 'online' && rollbackSession ? rollbackSession.getStats() : null;
        renderer.render(engine, paused && !inMenu && !isMatchEndActive(), renderExtra);
      }

      rafId = requestAnimationFrame(tick);
    }

    function startLoop() {
      if (loopRunning) return;
      loopRunning = true;
      lastTime = 0;
      accumulator = 0;
      rafId = requestAnimationFrame(tick);
    }

    function stopLoop() {
      loopRunning = false;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop();
      else startLoop();
    });

    bindVrmProgress();
    renderGamepadBadges();
    renderRemapGrid();
    syncUI();
    requestAnimationFrame(() => focusDefaultControl(screenHome));
    startLoop();
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
