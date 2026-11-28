(function (root) {
  'use strict';

  const FALLBACK_EMPTY_INPUT = () => ({
    left: false,
    right: false,
    up: false,
    jump: false,
    noUpJump: false,
    down: false,
    light: false,
    heavy: false,
    special: false,
    super: false,
    dodge: false,
    shield: false,
    attackA: false,
  });

  function createEmptyInput() {
    const base =
      root.SF && root.SF.Engine && typeof root.SF.Engine.emptyInput === 'function'
        ? root.SF.Engine.emptyInput()
        : FALLBACK_EMPTY_INPUT();
    if (typeof base.dodge !== 'boolean') base.dodge = false;
    if (typeof base.shield !== 'boolean') base.shield = false;
    return base;
  }

  const STICK_DEADZONE = 0.28;
  const TRIGGER_THRESHOLD = 0.35;
  const EMPTY_GAMEPADS = Object.freeze([]);

  function isEditableTarget(target) {
    if (!target || typeof target !== 'object') return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  function btnPressed(gp, index) {
    if (!gp || !gp.buttons || index >= gp.buttons.length) return false;
    const b = gp.buttons[index];
    if (!b) return false;
    return Boolean(b.pressed) || (typeof b.value === 'number' && b.value > TRIGGER_THRESHOLD);
  }

  const DEFAULT_KEYBINDS = {
    p1: {
      left: 'KeyA',
      right: 'KeyD',
      up: 'KeyW',
      down: 'KeyS',
      jump: 'Space',
      dodge: 'ShiftLeft',
      light: 'KeyJ',
      heavy: 'KeyK',
      special: 'KeyE',
      super: 'KeyF',
    },
    p2: {
      left: 'ArrowLeft',
      right: 'ArrowRight',
      up: 'ArrowUp',
      down: 'ArrowDown',
      jump: 'NumpadDecimal',
      dodge: 'ShiftRight',
      light: 'Numpad1',
      heavy: 'Numpad2',
      special: 'Numpad3',
      super: 'Numpad0',
    },
  };

  function cloneKeybinds(src) {
    const base = src || DEFAULT_KEYBINDS;
    return {
      p1: Object.assign({}, DEFAULT_KEYBINDS.p1, base.p1 || {}),
      p2: Object.assign({}, DEFAULT_KEYBINDS.p2, base.p2 || {}),
    };
  }

  function formatKeyCode(code) {
    if (!code) return '—';
    const map = {
      KeyA: 'Q',
      KeyW: 'Z',
      KeyQ: 'A',
      KeyZ: 'W',
      KeyM: ',',
      Semicolon: 'M',
      Space: 'Espace',
      ShiftLeft: 'Shift G',
      ShiftRight: 'Shift D',
      ControlLeft: 'Ctrl G',
      ControlRight: 'Ctrl D',
      AltLeft: 'Alt',
      AltRight: 'AltGr',
      Enter: 'Entrée',
      NumpadEnter: 'Num Entrée',
      NumpadDecimal: 'Num .',
      ArrowLeft: '←',
      ArrowRight: '→',
      ArrowUp: '↑',
      ArrowDown: '↓',
    };
    if (map[code]) return map[code];
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Digit')) return code.slice(5);
    if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
    return code;
  }

  function formatGamepadName(rawId) {
    if (!rawId) return 'Manette';
    const cleaned = String(rawId)
      .replace(/\s*\((?:STANDARD GAMEPAD )?Vendor:[^)]+\)/gi, '')
      .replace(/\s*\(STANDARD GAMEPAD\)/gi, '')
      .trim();
    if (/xbox|xinput|microsoft/i.test(cleaned)) return 'Manette Xbox';
    if (/dualsense|dualshock|playstation|sony|wireless controller/i.test(cleaned)) {
      return 'Manette PlayStation';
    }
    if (/pro controller|nintendo|switch/i.test(cleaned)) return 'Manette Switch Pro';
    return cleaned.length > 26 ? cleaned.slice(0, 25) + '…' : cleaned || 'Manette';
  }

  /**
   * Controleur unifie Clavier + Souris + Manettes (Web Gamepad API).
   *
   * Mapping Manette Standard (Xbox / PlayStation / Switch Pro) :
   * - Stick Gauche (deadzone 0.28) / Croix directionnelle (12-15) : Deplacements & visee
   * - A (0) / Croix : Saut (Jump)
   * - X (2) / Carre : Attaque Normale directionnelle (AttackA)
   * - B (1) / Rond  : Attaque Speciale directionnelle (Special)
   * - Y (3) / Triangle ou L2+R2 (6+7) : Super Art (100%)
   * - L1 (4) / R1 (5) / L2 (6) / R2 (7) : Roulade (sol + direction) / Air Dodge (air)
   * - Start (9) / Options / + : Pause (detection sur front montant)
   */
  class KeyboardController {
    constructor() {
      this.keys = new Set();
      this.mouseButtons = new Set();
      this.wheelSuperPulse = false;
      this.canvas = null;

      this.onHotkey = null;
      this.onGamepadChange = null;
      this.onMenuNav = null;
      this.menuMode = false;
      this.capturingKeybind = false;
      this.keybinds = cloneKeybinds(DEFAULT_KEYBINDS);

      this._attached = false;
      this._hasGamepads = false;
      this._gamepadProbeTick = 0;
      this._prevStartByIndex = Object.create(null);
      this._prevMenuBtns = { confirm: false, back: false };
      this._menuDirState = { dir: null, nextRepeatAt: 0 };
      this._lastGamepadSig = '';

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onKeyUp = this._onKeyUp.bind(this);
      this._onMouseDown = this._onMouseDown.bind(this);
      this._onMouseUp = this._onMouseUp.bind(this);
      this._onContextMenu = this._onContextMenu.bind(this);
      this._onWheel = this._onWheel.bind(this);
      this._onBlur = this._onBlur.bind(this);
      this._onGamepadEvent = this._onGamepadEvent.bind(this);
    }

    attach(canvas = null) {
      if (this._attached) this.detach();
      this._attached = true;
      this.canvas = canvas;

      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('mouseup', this._onMouseUp);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('gamepadconnected', this._onGamepadEvent);
      window.addEventListener('gamepaddisconnected', this._onGamepadEvent);

      if (this.canvas) {
        this.canvas.addEventListener('mousedown', this._onMouseDown);
        this.canvas.addEventListener('contextmenu', this._onContextMenu);
        this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
      }

      this._checkGamepadChange();
    }

    detach() {
      this._attached = false;

      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('mouseup', this._onMouseUp);
      window.removeEventListener('blur', this._onBlur);
      window.removeEventListener('gamepadconnected', this._onGamepadEvent);
      window.removeEventListener('gamepaddisconnected', this._onGamepadEvent);

      if (this.canvas) {
        this.canvas.removeEventListener('mousedown', this._onMouseDown);
        this.canvas.removeEventListener('contextmenu', this._onContextMenu);
        this.canvas.removeEventListener('wheel', this._onWheel);
      }
    }

    getKeybinds() {
      return cloneKeybinds(this.keybinds);
    }

    setKeybind(player, action, code) {
      if (!this.keybinds[player] || !(action in DEFAULT_KEYBINDS[player]) || !code) return false;
      this.keybinds[player][action] = String(code);
      return true;
    }

    setAllKeybinds(saved) {
      this.keybinds = cloneKeybinds(saved);
    }

    resetKeybinds() {
      this.keybinds = cloneKeybinds(DEFAULT_KEYBINDS);
      return this.getKeybinds();
    }

    /**
     * Appele une fois par frame depuis la boucle rAF principale (zero 2e rAF independant).
     * Court-circuite immediatement quand aucune manette n'est connectee.
     */
    poll() {
      if (!this._attached) return;
      if (!this._hasGamepads) {
        this._gamepadProbeTick = (this._gamepadProbeTick + 1) % 30;
        if (this._gamepadProbeTick !== 0) return;
        this._checkGamepadChange(false);
        if (!this._hasGamepads) return;
      }

      const active = this._getRawConnectedGamepads();
      this._hasGamepads = active.length > 0;
      this._pollGamepadHotkeys(active);
      if (this.menuMode && typeof this.onMenuNav === 'function') {
        this._pollGamepadMenuNav(active);
      } else {
        this._prevMenuBtns.confirm = false;
        this._prevMenuBtns.back = false;
        this._menuDirState.dir = null;
      }
      this._checkGamepadChange(false, active);
    }

    _pollGamepadMenuNav(activeList = null) {
      const active = activeList || this._getRawConnectedGamepads();
      const gp = active[0];
      if (!gp) {
        this._prevMenuBtns.confirm = false;
        this._prevMenuBtns.back = false;
        this._menuDirState.dir = null;
        return;
      }

      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const ax = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
      const ay = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
      const NAV_DEADZONE = 0.5;

      let dir = null;
      if (ay < -NAV_DEADZONE || btnPressed(gp, 12)) dir = 'up';
      else if (ay > NAV_DEADZONE || btnPressed(gp, 13)) dir = 'down';
      else if (ax < -NAV_DEADZONE || btnPressed(gp, 14)) dir = 'left';
      else if (ax > NAV_DEADZONE || btnPressed(gp, 15)) dir = 'right';

      if (dir) {
        if (this._menuDirState.dir !== dir) {
          this._menuDirState.dir = dir;
          this._menuDirState.nextRepeatAt = now + 260;
          this.onMenuNav({ dir });
        } else if (now >= this._menuDirState.nextRepeatAt) {
          this._menuDirState.nextRepeatAt = now + 120;
          this.onMenuNav({ dir });
        }
      } else {
        this._menuDirState.dir = null;
      }

      const confirmDown = btnPressed(gp, 0); // A / Croix
      const backDown = btnPressed(gp, 1); // B / Rond
      if (confirmDown && !this._prevMenuBtns.confirm) {
        this.onMenuNav({ action: 'confirm' });
      }
      if (backDown && !this._prevMenuBtns.back) {
        this.onMenuNav({ action: 'back' });
      }
      this._prevMenuBtns.confirm = confirmDown;
      this._prevMenuBtns.back = backDown;
    }

    _onGamepadEvent(e) {
      if (e && e.type === 'gamepadconnected') {
        this._hasGamepads = true;
      }
      this._checkGamepadChange(true);
    }

    _getRawConnectedGamepads() {
      if (
        typeof navigator === 'undefined' ||
        typeof navigator.getGamepads !== 'function'
      ) {
        return EMPTY_GAMEPADS;
      }
      let list;
      try {
        list = navigator.getGamepads();
      } catch (_) {
        return EMPTY_GAMEPADS;
      }
      if (!list) return EMPTY_GAMEPADS;
      let active = null;
      for (let i = 0; i < list.length; i++) {
        const gp = list[i];
        if (gp && gp.connected) {
          if (!active) active = [];
          active.push(gp);
        }
      }
      if (!active) return EMPTY_GAMEPADS;
      if (active.length > 1) {
        active.sort((a, b) => a.index - b.index);
      }
      return active;
    }

    getConnectedGamepads(activeList = null) {
      const active = activeList || this._getRawConnectedGamepads();
      return {
        p1: active[0] ? formatGamepadName(active[0].id) : null,
        p2: active[1] ? formatGamepadName(active[1].id) : null,
        count: active.length,
      };
    }

    _checkGamepadChange(forceEmit = false, activeList = null) {
      const active = activeList || this._getRawConnectedGamepads();
      this._hasGamepads = active.length > 0;
      const info = this.getConnectedGamepads(active);
      const sig = `${info.count}|${info.p1 || ''}|${info.p2 || ''}`;
      if (forceEmit || sig !== this._lastGamepadSig) {
        this._lastGamepadSig = sig;
        if (typeof this.onGamepadChange === 'function') {
          this.onGamepadChange(info);
        }
      }
    }

    _pollGamepadHotkeys(activeList = null) {
      const active = activeList || this._getRawConnectedGamepads();
      const seen = Object.create(null);

      for (const gp of active) {
        seen[gp.index] = true;
        const startDown = btnPressed(gp, 9);
        const prevDown = Boolean(this._prevStartByIndex[gp.index]);
        this._prevStartByIndex[gp.index] = startDown;
        if (startDown && !prevDown && typeof this.onHotkey === 'function') {
          this.onHotkey('pause');
        }
      }

      for (const key in this._prevStartByIndex) {
        if (!seen[key]) {
          delete this._prevStartByIndex[key];
        }
      }
    }

    _readGamepadSlot(slotIndex) {
      const active = this._getRawConnectedGamepads();
      const gp = active[slotIndex];
      if (!gp) return null;

      const ax = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
      const ay = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;

      const left = ax < -STICK_DEADZONE || btnPressed(gp, 14);
      const right = ax > STICK_DEADZONE || btnPressed(gp, 15);
      const up = ay < -STICK_DEADZONE || btnPressed(gp, 12);
      const down = ay > STICK_DEADZONE || btnPressed(gp, 13);

      const jump = btnPressed(gp, 0); // A / Croix
      const special = btnPressed(gp, 1); // B / Rond
      const attackA = btnPressed(gp, 2); // X / Carre
      const yBtn = btnPressed(gp, 3); // Y / Triangle

      const l1 = btnPressed(gp, 4);
      const r1 = btnPressed(gp, 5);
      const l2 = btnPressed(gp, 6);
      const r2 = btnPressed(gp, 7);
      const bothTriggers = l2 && r2;

      const superBtn = yBtn || bothTriggers;
      const dodge = !bothTriggers && (l1 || r1 || l2 || r2);

      return {
        left,
        right,
        up,
        down,
        jump,
        attackA,
        special,
        super: superBtn,
        dodge,
      };
    }

    _onKeyDown(e) {
      if (this.capturingKeybind || isEditableTarget(e.target)) {
        return;
      }

      if (
        !this.menuMode &&
        (e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight' ||
          e.code === 'Space')
      ) {
        e.preventDefault();
      }

      if (!e.repeat && this.onHotkey) {
        if (e.code === 'KeyH') this.onHotkey('toggle_debug');
        if (e.code === 'KeyR') this.onHotkey('restart');
        if (e.code === 'KeyP' || e.code === 'Escape') this.onHotkey('pause');
        if (e.code === 'KeyM') this.onHotkey('mute');
      }

      this.keys.add(e.code);
    }

    _onKeyUp(e) {
      this.keys.delete(e.code);
    }

    _onMouseDown(e) {
      // Empecher l'auto-scroll du clic molette et le menu clic droit sur le canvas
      if (e.button === 1 || e.button === 2) {
        e.preventDefault();
      }
      this.mouseButtons.add(e.button);
    }

    _onMouseUp(e) {
      this.mouseButtons.delete(e.button);
    }

    _onContextMenu(e) {
      e.preventDefault();
    }

    _onWheel(e) {
      e.preventDefault();
      this.wheelSuperPulse = true;
    }

    _onBlur() {
      this.keys.clear();
      this.mouseButtons.clear();
      this.wheelSuperPulse = false;
    }

    /**
     * P1 (Clavier + Souris + Manette 1) :
     * - Deplacements : Q / D (ou Fleches en 1P), Espace = Saut, Z = Visee Haut (noUpJump), S = Bas
     * - Garde classique : Maintenir Arriere (haut/mid) ou Bas+Arriere (bas)
     * - Esquives : Shift + Q/D = Roulade au sol, Shift en l'air = Air Dodge
     * - Attaques Souris :
     *     Clic Gauche (+ direction) = 4 Normaux (Neutre, Cotes, Z=Haut, S=Bas) — Gatling 3 coups
     *     Clic Droit (+ direction)  = 4 Speciaux (Neutre, Cotes, Z=Haut, S=Bas)
     *     Molette / Clic Molette / F = Super Art (100%)
     * - Manette P1 : Stick/D-pad, A=Saut, X=Normal, B=Special, Y ou L2+R2=Super, L1/R1/L2/R2=Roulade/AirDodge, Start=Pause
     */
    getP1Input(allowArrows = true) {
      const k = this.keys;
      const m = this.mouseButtons;
      const gp = this._readGamepadSlot(0);
      const b = this.keybinds.p1;
      const input = createEmptyInput();

      input.left = k.has(b.left) || (allowArrows && k.has('ArrowLeft')) || Boolean(gp && gp.left);
      input.right = k.has(b.right) || (allowArrows && k.has('ArrowRight')) || Boolean(gp && gp.right);
      input.up = k.has(b.up) || (allowArrows && k.has('ArrowUp')) || Boolean(gp && gp.up);
      input.down = k.has(b.down) || (allowArrows && k.has('ArrowDown')) || Boolean(gp && gp.down);
      input.jump = k.has(b.jump) || Boolean(gp && gp.jump);
      input.noUpJump = true; // Z et Stick Haut visent Haut sans jamais sauter par accident

      const dodge =
        k.has(b.dodge) ||
        (allowArrows && k.has('ShiftRight')) ||
        Boolean(gp && gp.dodge);
      input.dodge = dodge;
      input.shield = dodge;

      input.attackA = m.has(0) || Boolean(gp && gp.attackA);
      input.light = k.has(b.light);
      input.heavy = k.has(b.heavy);
      input.special =
        m.has(2) || m.has(3) || k.has(b.special) || k.has('KeyL') || Boolean(gp && gp.special);
      input.super =
        this.wheelSuperPulse ||
        m.has(1) ||
        m.has(4) ||
        k.has(b.super) ||
        k.has('KeyI') ||
        Boolean(gp && gp.super);

      this.wheelSuperPulse = false;

      return input;
    }

    /**
     * P2 (Clavier Local 2P + Manette 2) :
     * - Fleches : Deplacements (Fleche Haut = Saut sans Espace, ou PavNum '.')
     * - PavNum 1 / 1 = Light, PavNum 2 / 2 = Heavy, PavNum 3 / 3 = Special, PavNum 0 / 4 = Super
     * - Shift Droit / PavNum Entree / 5 = Roulade (sol + direction) / Air Dodge (air)
     * - Manette P2 : Stick/D-pad, A=Saut, X=Normal, B=Special, Y ou L2+R2=Super, L1/R1/L2/R2=Roulade/AirDodge, Start=Pause
     */
    getP2Input() {
      const k = this.keys;
      const gp = this._readGamepadSlot(1);
      const b = this.keybinds.p2;
      const input = createEmptyInput();

      const kbUp = k.has(b.up);
      const gpUp = Boolean(gp && gp.up);

      input.left = k.has(b.left) || Boolean(gp && gp.left);
      input.right = k.has(b.right) || Boolean(gp && gp.right);
      input.up = kbUp || gpUp;
      input.down = k.has(b.down) || Boolean(gp && gp.down);
      input.jump = k.has(b.jump) || Boolean(gp && gp.jump);
      // Au clavier P2, Fleche Haut saute ; a la manette P2, A saute et Haut vise en l'air sans saut involontaire
      input.noUpJump = Boolean(gp && !kbUp);

      const dodge =
        k.has(b.dodge) ||
        k.has('NumpadEnter') ||
        k.has('Digit5') ||
        Boolean(gp && gp.dodge);
      input.dodge = dodge;
      input.shield = dodge;

      input.attackA = Boolean(gp && gp.attackA);
      input.light = k.has(b.light) || k.has('Digit1');
      input.heavy = k.has(b.heavy) || k.has('Digit2');
      input.special = k.has(b.special) || k.has('Digit3') || Boolean(gp && gp.special);
      input.super = k.has(b.super) || k.has('Digit4') || Boolean(gp && gp.super);

      return input;
    }
  }

  KeyboardController.DEFAULT_KEYBINDS = DEFAULT_KEYBINDS;
  KeyboardController.formatKeyCode = formatKeyCode;

  const exported = { KeyboardController, DEFAULT_KEYBINDS, formatKeyCode };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.SF = root.SF || {};
    root.SF.Input = exported;
  }
})(typeof window !== 'undefined' ? window : globalThis);
