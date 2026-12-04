import { emptyInput } from './engine';
import type { InputState } from './types';

export interface PlayerKeybinds {
  left: string;
  right: string;
  up: string;
  down: string;
  jump: string;
  light: string;
  heavy: string;
  special: string;
  super: string;
  dodge: string;
}

export interface KeybindConfig {
  p1: PlayerKeybinds;
  p2: PlayerKeybinds;
}

export const DEFAULT_KEYBINDS: KeybindConfig = {
  p1: {
    left: 'KeyA',
    right: 'KeyD',
    up: 'KeyW',
    down: 'KeyS',
    jump: 'Space',
    light: 'KeyJ',
    heavy: 'KeyK',
    special: 'KeyE',
    super: 'KeyF',
    dodge: 'ShiftLeft',
  },
  p2: {
    left: 'ArrowLeft',
    right: 'ArrowRight',
    up: 'ArrowUp',
    down: 'ArrowDown',
    jump: 'NumpadDecimal',
    light: 'Numpad1',
    heavy: 'Numpad2',
    special: 'Numpad3',
    super: 'Numpad0',
    dodge: 'ShiftRight',
  },
};

const STICK_DEADZONE = 0.28;
const EMPTY_GAMEPADS: Gamepad[] = [];

const KEY_LABELS: Record<string, string> = {
  Space: 'Espace',
  ShiftLeft: 'Shift G',
  ShiftRight: 'Shift D',
  ControlLeft: 'Ctrl G',
  ControlRight: 'Ctrl D',
  AltLeft: 'Alt G',
  AltRight: 'Alt D',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Numpad0: 'Pav 0',
  Numpad1: 'Pav 1',
  Numpad2: 'Pav 2',
  Numpad3: 'Pav 3',
  Numpad4: 'Pav 4',
  Numpad5: 'Pav 5',
  NumpadDecimal: 'Pav .',
  NumpadEnter: 'Pav Entrée',
  KeyA: 'Q (KeyA)',
  KeyW: 'Z (KeyW)',
  KeyQ: 'A (KeyQ)',
  KeyZ: 'W (KeyZ)',
  Semicolon: 'M (;)',
};

export function formatKeyCode(code: string | null | undefined): string {
  if (!code) return '—';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

function cloneKeybinds(src?: Partial<KeybindConfig> | null): KeybindConfig {
  return {
    p1: Object.assign({}, DEFAULT_KEYBINDS.p1, src?.p1 || {}),
    p2: Object.assign({}, DEFAULT_KEYBINDS.p2, src?.p2 || {}),
  };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function btnPressed(gp: Gamepad, idx: number): boolean {
  const b = gp.buttons && gp.buttons[idx];
  return Boolean(b && (b.pressed || b.value > 0.5));
}

function formatGamepadName(rawId: string | null | undefined): string {
  if (!rawId) return 'Manette';
  const cleaned = String(rawId)
    .replace(/\s*\(STANDARD GAMEPAD.*?\)/gi, '')
    .replace(/\s*\(Vendor:.*?\)/gi, '')
    .trim();
  if (/xbox|xinput|microsoft/i.test(cleaned)) return 'Manette Xbox';
  if (/dualsense|dualshock|playstation|sony|wireless controller/i.test(cleaned)) {
    return 'Manette PlayStation';
  }
  if (/pro controller|nintendo|switch/i.test(cleaned)) return 'Manette Switch Pro';
  return cleaned.length > 26 ? `${cleaned.slice(0, 25)}…` : cleaned || 'Manette';
}

export interface GamepadStatusInfo {
  p1: string | null;
  p2: string | null;
  count: number;
}

export interface MenuNavEvent {
  dir?: 'up' | 'down' | 'left' | 'right';
  action?: 'confirm' | 'back';
}

export class KeyboardController {
  static DEFAULT_KEYBINDS = DEFAULT_KEYBINDS;
  static formatKeyCode = formatKeyCode;

  keys = new Set<string>();
  mouseButtons = new Set<number>();
  wheelSuperPulse = false;
  canvas: HTMLElement | null = null;

  onHotkey: ((hotkey: 'toggle_debug' | 'restart' | 'pause' | 'mute') => void) | null = null;
  onGamepadChange: ((info: GamepadStatusInfo) => void) | null = null;
  onMenuNav: ((evt: MenuNavEvent) => void) | null = null;
  menuMode = false;
  capturingKeybind = false;
  keybinds: KeybindConfig = cloneKeybinds(DEFAULT_KEYBINDS);

  private _attached = false;
  private _hasGamepads = false;
  private _gamepadProbeTick = 0;
  private _prevStartByIndex: Record<number, boolean> = Object.create(null);
  private _prevMenuBtns = { confirm: false, back: false };
  private _menuDirState: { dir: 'up' | 'down' | 'left' | 'right' | null; nextRepeatAt: number } = {
    dir: null,
    nextRepeatAt: 0,
  };
  private _lastGamepadSig = '';

  private readonly _onKeyDown: (e: KeyboardEvent) => void;
  private readonly _onKeyUp: (e: KeyboardEvent) => void;
  private readonly _onMouseDown: (e: MouseEvent) => void;
  private readonly _onMouseUp: (e: MouseEvent) => void;
  private readonly _onContextMenu: (e: MouseEvent) => void;
  private readonly _onWheel: (e: WheelEvent) => void;
  private readonly _onBlur: () => void;
  private readonly _onGamepadEvent: (e: Event) => void;

  constructor() {
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onKeyUp = this._handleKeyUp.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onBlur = this._handleBlur.bind(this);
    this._onGamepadEvent = this._handleGamepadEvent.bind(this);
  }

  attach(canvas: HTMLElement | null = null): void {
    if (this._attached) this.detach();
    this._attached = true;
    this.canvas = canvas;

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
      window.addEventListener('keyup', this._onKeyUp);
      window.addEventListener('mouseup', this._onMouseUp);
      window.addEventListener('blur', this._onBlur);
      window.addEventListener('gamepadconnected', this._onGamepadEvent);
      window.addEventListener('gamepaddisconnected', this._onGamepadEvent);
    }

    if (this.canvas) {
      this.canvas.addEventListener('mousedown', this._onMouseDown);
      this.canvas.addEventListener('contextmenu', this._onContextMenu);
      this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    }

    this._checkGamepadChange();
  }

  detach(): void {
    this._attached = false;

    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
      window.removeEventListener('keyup', this._onKeyUp);
      window.removeEventListener('mouseup', this._onMouseUp);
      window.removeEventListener('blur', this._onBlur);
      window.removeEventListener('gamepadconnected', this._onGamepadEvent);
      window.removeEventListener('gamepaddisconnected', this._onGamepadEvent);
    }

    if (this.canvas) {
      this.canvas.removeEventListener('mousedown', this._onMouseDown);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
      this.canvas.removeEventListener('wheel', this._onWheel);
    }
  }

  getKeybinds(): KeybindConfig {
    return cloneKeybinds(this.keybinds);
  }

  setKeybind(player: 'p1' | 'p2', action: keyof PlayerKeybinds, code: string): boolean {
    if (!this.keybinds[player] || !(action in DEFAULT_KEYBINDS[player]) || !code) return false;
    this.keybinds[player][action] = String(code);
    return true;
  }

  setAllKeybinds(saved?: Partial<KeybindConfig> | null): void {
    this.keybinds = cloneKeybinds(saved);
  }

  resetKeybinds(): KeybindConfig {
    this.keybinds = cloneKeybinds(DEFAULT_KEYBINDS);
    return this.getKeybinds();
  }

  poll(): void {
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

  private _pollGamepadMenuNav(activeList: Gamepad[] | null = null): void {
    const active = activeList || this._getRawConnectedGamepads();
    const gp = active[0];
    if (!gp || !this.onMenuNav) {
      this._prevMenuBtns.confirm = false;
      this._prevMenuBtns.back = false;
      this._menuDirState.dir = null;
      return;
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const ax = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
    const ay = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;
    const NAV_DEADZONE = 0.5;

    let dir: 'up' | 'down' | 'left' | 'right' | null = null;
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

    const confirmDown = btnPressed(gp, 0);
    const backDown = btnPressed(gp, 1);
    if (confirmDown && !this._prevMenuBtns.confirm) {
      this.onMenuNav({ action: 'confirm' });
    }
    if (backDown && !this._prevMenuBtns.back) {
      this.onMenuNav({ action: 'back' });
    }
    this._prevMenuBtns.confirm = confirmDown;
    this._prevMenuBtns.back = backDown;
  }

  private _handleGamepadEvent(e: Event): void {
    if (e && e.type === 'gamepadconnected') {
      this._hasGamepads = true;
    }
    this._checkGamepadChange(true);
  }

  private _getRawConnectedGamepads(): Gamepad[] {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return EMPTY_GAMEPADS;
    }
    let list: (Gamepad | null)[];
    try {
      list = navigator.getGamepads();
    } catch {
      return EMPTY_GAMEPADS;
    }
    if (!list) return EMPTY_GAMEPADS;
    let active: Gamepad[] | null = null;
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

  getConnectedGamepads(activeList: Gamepad[] | null = null): GamepadStatusInfo {
    const active = activeList || this._getRawConnectedGamepads();
    return {
      p1: active[0] ? formatGamepadName(active[0].id) : null,
      p2: active[1] ? formatGamepadName(active[1].id) : null,
      count: active.length,
    };
  }

  private _checkGamepadChange(forceEmit = false, activeList: Gamepad[] | null = null): void {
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

  private _pollGamepadHotkeys(activeList: Gamepad[] | null = null): void {
    const active = activeList || this._getRawConnectedGamepads();
    const seen: Record<number, boolean> = Object.create(null);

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
      if (!seen[Number(key)]) {
        delete this._prevStartByIndex[Number(key)];
      }
    }
  }

  private _readGamepadSlot(slotIndex: number) {
    const active = this._getRawConnectedGamepads();
    const gp = active[slotIndex];
    if (!gp) return null;

    const ax = gp.axes && gp.axes.length > 0 ? gp.axes[0] : 0;
    const ay = gp.axes && gp.axes.length > 1 ? gp.axes[1] : 0;

    const left = ax < -STICK_DEADZONE || btnPressed(gp, 14);
    const right = ax > STICK_DEADZONE || btnPressed(gp, 15);
    const up = ay < -STICK_DEADZONE || btnPressed(gp, 12);
    const down = ay > STICK_DEADZONE || btnPressed(gp, 13);

    const jump = btnPressed(gp, 0);
    const special = btnPressed(gp, 1);
    const attackA = btnPressed(gp, 2);
    const yBtn = btnPressed(gp, 3);

    const l1 = btnPressed(gp, 4);
    const r1 = btnPressed(gp, 5);
    const l2 = btnPressed(gp, 6);
    const r2 = btnPressed(gp, 7);
    const bothTriggers = l2 && r2;

    return {
      left,
      right,
      up,
      down,
      jump,
      attackA,
      special,
      super: yBtn || bothTriggers,
      dodge: !bothTriggers && (l1 || r1 || l2 || r2),
    };
  }

  private _handleKeyDown(e: KeyboardEvent): void {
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
      if (e.code === 'KeyP' || e.code === 'Escape') {
        // preventDefault : sinon le keydown Escape Ferme aussitot la <dialog> pause
        // ouverte par le hotkey (comportement natif 'cancel' des dialogues modaux).
        e.preventDefault();
        this.onHotkey('pause');
      }
      if (e.code === 'KeyM') this.onHotkey('mute');
    }

    this.keys.add(e.code);
  }

  private _handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private _handleMouseDown(e: MouseEvent): void {
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
    }
    this.mouseButtons.add(e.button);
  }

  private _handleMouseUp(e: MouseEvent): void {
    this.mouseButtons.delete(e.button);
  }

  private _handleContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  private _handleWheel(e: WheelEvent): void {
    e.preventDefault();
    this.wheelSuperPulse = true;
  }

  private _handleBlur(): void {
    this.keys.clear();
    this.mouseButtons.clear();
    this.wheelSuperPulse = false;
  }

  getP1Input(allowArrows = true): InputState {
    const k = this.keys;
    const m = this.mouseButtons;
    const gp = this._readGamepadSlot(0);
    const b = this.keybinds.p1;
    const input = emptyInput();

    input.left = k.has(b.left) || (allowArrows && k.has('ArrowLeft')) || Boolean(gp && gp.left);
    input.right = k.has(b.right) || (allowArrows && k.has('ArrowRight')) || Boolean(gp && gp.right);
    input.up = k.has(b.up) || (allowArrows && k.has('ArrowUp')) || Boolean(gp && gp.up);
    input.down = k.has(b.down) || (allowArrows && k.has('ArrowDown')) || Boolean(gp && gp.down);
    input.jump = k.has(b.jump) || Boolean(gp && gp.jump);
    input.noUpJump = true;

    const dodge =
      k.has(b.dodge) || (allowArrows && k.has('ShiftRight')) || Boolean(gp && gp.dodge);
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

  getP2Input(): InputState {
    const k = this.keys;
    const gp = this._readGamepadSlot(1);
    const b = this.keybinds.p2;
    const input = emptyInput();

    const kbUp = k.has(b.up);
    const gpUp = Boolean(gp && gp.up);

    input.left = k.has(b.left) || Boolean(gp && gp.left);
    input.right = k.has(b.right) || Boolean(gp && gp.right);
    input.up = kbUp || gpUp;
    input.down = k.has(b.down) || Boolean(gp && gp.down);
    input.jump = k.has(b.jump) || Boolean(gp && gp.jump);
    input.noUpJump = Boolean(gp && !kbUp);

    const dodge =
      k.has(b.dodge) || k.has('NumpadEnter') || k.has('Digit5') || Boolean(gp && gp.dodge);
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
