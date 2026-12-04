import * as THREE from 'three';
import { CONSTANTS } from '../../core/constants';
import type { EngineEvent, FighterId, PlayerSlot } from '../../core/types';
import { disposeObject3DTree, PIXELS_PER_METER } from '../fx3d_kit';
import type { CharacterFXManager, CharacterFXUpdateContext } from '../types';

export { PIXELS_PER_METER };

export const MASK_KEYS = ['bear', 'wolf', 'eagle', 'fox'] as const;
export const NORMAL_MASK = 'normal' as const;
export const STYLE_KEYS: readonly string[] = [...MASK_KEYS, NORMAL_MASK];

export const MASK_COLORS: Record<string, number> = {
  normal: 0xe2e8f0,
  bear: 0xb45309,
  wolf: 0x4b5563,
  eagle: 0xf8fafc,
  fox: 0xf97316,
};

const BOW_MASK_RE = /^Bow_(bear|wolf|eagle|fox)_/;
const ARROW_MASK_RE = /^Arr_(bear|wolf|eagle|fox)_/;
const MASK_MESH_RE = /^Mask_(bear|wolf|eagle|fox)_/;
const ARROW_FLETCH_SKIP_RE = /^Arr_(bear|wolf|eagle|fox)_f\d+$/;

const BOW_GRIP_X = 0.12;
const ARROW_LENGTH_M = 0.60;

const ARROW_STYLE: Record<string, { scale: number; trailWidth: number }> = {
  normal: { scale: 1.0, trailWidth: 0.03 },
  bear: { scale: 1.22, trailWidth: 0.1 },
  wolf: { scale: 0.8, trailWidth: 0.028 },
  eagle: { scale: 0.93, trailWidth: 0.058 },
  fox: { scale: 0.87, trailWidth: 0.045 },
};

const ARROW_KIND_STYLE: Record<string, { scale: number; trailWidth: number }> = {
  arrow_heavy: { scale: 1.62, trailWidth: 0.19 },
  arrow_heavy_short: { scale: 1.46, trailWidth: 0.15 },
  arrow_heavy_antiair: { scale: 1.5, trailWidth: 0.16 },
  arrow_launcher: { scale: 1.4, trailWidth: 0.14 },
  arrow_shockwave: { scale: 1.68, trailWidth: 0.22 },
  arrow_pointblank: { scale: 1.15, trailWidth: 0.11 },
  arrow_thin: { scale: 0.66, trailWidth: 0.018 },
  arrow_thin_antiair: { scale: 0.66, trailWidth: 0.018 },
  arrow_pierce: { scale: 0.75, trailWidth: 0.024 },
  arrow_guided: { scale: 0.92, trailWidth: 0.05 },
  arrow_arc: { scale: 0.9, trailWidth: 0.045 },
  arrow_rain: { scale: 0.7, trailWidth: 0.03 },
  arrow_mirage: { scale: 0.86, trailWidth: 0.04 },
  arrow_simple: { scale: 1.0, trailWidth: 0.055 },
};

const MASK_WHEEL_STATE = 'MASK_WHEEL';

export function defaultMaskForKind(kind?: string): string {
  switch (kind) {
    case 'arrow_thin':
    case 'arrow_thin_antiair':
    case 'arrow_pierce':
      return 'wolf';
    case 'arrow_guided':
    case 'arrow_arc':
    case 'arrow_sky':
    case 'arrow_rain':
      return 'eagle';
    case 'arrow_mirage':
      return 'fox';
    case 'arrow_heavy':
    case 'arrow_heavy_short':
    case 'arrow_heavy_antiair':
    case 'arrow_launcher':
    case 'arrow_shockwave':
      return 'bear';
    default:
      return 'bear';
  }
}

export function maskOfProjectile(p?: { kind?: string; yuMask?: string | null } | null): string {
  if (p && typeof p.yuMask === 'string' && STYLE_KEYS.indexOf(p.yuMask) >= 0) {
    return p.yuMask;
  }
  return defaultMaskForKind(p?.kind);
}

interface ArrowEntry {
  root: THREE.Group;
  mask: string;
  material: THREE.Material | null;
  trail: THREE.Mesh;
  trailMat: THREE.MeshBasicMaterial;
  phase: number;
}

interface BurstSlot {
  ring: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  ring2: THREE.Mesh;
  subMat: THREE.MeshBasicMaterial;
  ring2On: boolean;
  column: THREE.Mesh;
  colMat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  expand: number;
  spin: number;
  flat: boolean;
  columnOn: boolean;
  active: boolean;
  baseScale?: number;
}

interface SparkSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  active: boolean;
}

interface MaskWheelSlot {
  group: THREE.Group;
  rings: Array<{ ring: THREE.Mesh; mat: THREE.MeshBasicMaterial; prop: THREE.Group; mask: string }>;
  sel: THREE.Mesh;
  selMat: THREE.MeshBasicMaterial;
}

interface FoxEntitySlot {
  group: THREE.Group;
  auraMat: THREE.MeshBasicMaterial;
  aura: THREE.Mesh;
  baseAura: number;
}

interface EagleMarkSlot {
  group: THREE.Group;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  inner: THREE.Mesh;
  innerMat: THREE.MeshBasicMaterial;
  shards: THREE.Mesh[];
  shardMat: THREE.MeshBasicMaterial;
}

interface GltfLike {
  scene?: THREE.Object3D;
  scenes?: THREE.Object3D[];
}

export class YuFX3DManager implements CharacterFXManager {
  scene: THREE.Scene;
  root: THREE.Group;
  bowTemplates: Record<string, THREE.Group | null>;
  arrowTemplates: Record<string, THREE.Group | null>;
  maskTemplates: Record<string, THREE.Group | null>;
  bowReady: boolean;
  arrowReady: boolean;
  maskReady: boolean;
  use2DMaskWheel = true;

  _arrows = new Map<string, ArrowEntry>();
  _freeArrows: ArrowEntry[] = [];
  bursts: BurstSlot[] = [];
  sparks: SparkSlot[] = [];
  _maskWheels: MaskWheelSlot[] = [];
  _foxEntities: FoxEntitySlot[] = [];
  _eagleMarks: EagleMarkSlot[] = [];
  _ownedProps: THREE.Object3D[] = [];

  _ringGeo: THREE.RingGeometry;
  _columnGeo: THREE.CylinderGeometry;
  _sparkGeo: THREE.TetrahedronGeometry;

  _neutralWoodMat: THREE.MeshStandardMaterial | null = null;
  _neutralStringMat: THREE.MeshBasicMaterial | null = null;
  _neutralSteelMat: THREE.MeshStandardMaterial | null = null;
  _neutralTipMat: THREE.MeshStandardMaterial | null = null;

  private _lastMaskByOwner: Record<string, string> = Object.create(null);
  private _wheelSpin = 0;
  private _fxClock = 0;
  private _arrowSerial = 0;

  constructor(
    scene: THREE.Scene,
    bowGltf: GltfLike | null = null,
    arrowGltf: GltfLike | null = null,
    masksGltf: GltfLike | null = null
  ) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.name = 'YuFX3DRoot';
    this.scene.add(this.root);

    this.bowTemplates = this._extractMaskGroups(bowGltf, BOW_MASK_RE);
    this.arrowTemplates = this._extractMaskGroups(arrowGltf, ARROW_MASK_RE, ARROW_FLETCH_SKIP_RE);
    this.maskTemplates = this._extractMaskGroups(masksGltf, MASK_MESH_RE);
    this.bowReady = MASK_KEYS.some((k) => Boolean(this.bowTemplates[k]));
    this.arrowReady = MASK_KEYS.some((k) => Boolean(this.arrowTemplates[k]));
    this.maskReady = MASK_KEYS.some((k) => Boolean(this.maskTemplates[k]));

    this._ringGeo = new THREE.RingGeometry(0.34, 0.5, 26);
    this._columnGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.6, 12, 1, true);
    this._sparkGeo = new THREE.TetrahedronGeometry(0.045);

    this._initBurstPool(28);
    this._initMaskWheelFx();
    this._initFoxEntities();
    this._initEagleMarks();
  }

  private _extractMaskGroups(
    gltf: GltfLike | null,
    nameRe: RegExp,
    skipRe: RegExp | null = null
  ): Record<string, THREE.Group | null> {
    const groups: Record<string, THREE.Group | null> = Object.create(null);
    for (const key of MASK_KEYS) groups[key] = null;
    const rootObj = gltf ? gltf.scene || (gltf.scenes && gltf.scenes[0]) : null;
    if (!rootObj) return groups;

    const byMask: Record<string, THREE.Mesh[]> = Object.create(null);
    for (const key of MASK_KEYS) byMask[key] = [];

    rootObj.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = mesh.name || '';
      if (skipRe && skipRe.test(name)) return;
      const match = nameRe.exec(name);
      if (!match) return;
      byMask[match[1]].push(mesh);
    });

    for (const key of MASK_KEYS) {
      const meshes = byMask[key];
      if (!meshes.length) continue;
      const holder = new THREE.Group();
      holder.name = `Yu_${key}`;
      for (const src of meshes) {
        const mesh = new THREE.Mesh(src.geometry, src.material);
        mesh.name = src.name;
        mesh.position.copy(src.position);
        mesh.quaternion.copy(src.quaternion);
        mesh.scale.copy(src.scale);
        mesh.frustumCulled = false;
        holder.add(mesh);
      }
      groups[key] = holder;
    }
    return groups;
  }

  createBowProp(mask = 'bear'): THREE.Group {
    const key = STYLE_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    const holder = new THREE.Group();
    holder.name = `YuBowProp_${key}`;
    holder.userData.yuMask = key;
    this._fillBowHolder(holder, key);
    this._ownedProps.push(holder);
    return holder;
  }

  private _fillBowHolder(holder: THREE.Group, mask: string): void {
    while (holder.children.length) holder.remove(holder.children[0]);
    const neutral = mask === NORMAL_MASK;
    const glbBow =
      this.bowTemplates.bear ||
      this.bowTemplates.wolf ||
      this.bowTemplates.eagle ||
      this.bowTemplates.fox ||
      null;
    const tpl = neutral ? glbBow : this.bowTemplates[mask] || this.bowTemplates.bear || null;
    const arc = tpl ? tpl.clone(true) : this._buildProceduralBow(mask);
    if (neutral && tpl) this._tintNeutralBow(arc);

    arc.position.x -= BOW_GRIP_X;
    const upright = new THREE.Group();
    upright.rotation.x = -Math.PI / 2;
    upright.add(arc);
    const oriented = new THREE.Group();
    oriented.rotation.set(0, Math.PI / 2, 0.1);
    oriented.add(upright);
    holder.add(oriented);
    holder.userData.yuMask = mask;
    holder.userData.arc = oriented;
  }

  applyBowMask(holder: THREE.Group | null | undefined, mask: string): void {
    if (!holder) return;
    const next = STYLE_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    if (holder.userData.yuMask === next && holder.userData.arc) return;
    this._fillBowHolder(holder, next);
  }

  createArrowProp(mask = 'bear', trackOwned = true): THREE.Group {
    const key = STYLE_KEYS.indexOf(mask) >= 0 ? mask : 'bear';
    const neutral = key === NORMAL_MASK;
    const glbArrow =
      this.arrowTemplates.bear ||
      this.arrowTemplates.wolf ||
      this.arrowTemplates.eagle ||
      this.arrowTemplates.fox ||
      null;
    const tpl = neutral
      ? glbArrow
      : this.arrowTemplates[key] || this.arrowTemplates.bear || null;
    const root = new THREE.Group();
    root.name = `YuArrow_${key}`;
    const body = new THREE.Group();
    body.add(tpl ? tpl.clone(true) : this._buildProceduralArrow(key));
    if (neutral && tpl) this._tintNeutralArrow(body);
    this._addArrowFletchings(body, key);
    body.rotation.y = -Math.PI / 2;
    root.add(body);
    if (trackOwned) this._ownedProps.push(root);
    return root;
  }

  private _tintNeutralBow(arc: THREE.Object3D): void {
    this._ensureNeutralMaterials();
    arc.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = mesh.name || '';
      if (/_str$/.test(name)) {
        mesh.material = this._neutralStringMat!;
      } else if (/_(grip|nb|nt|rib|paw|f\d+)$/.test(name)) {
        mesh.material = this._neutralSteelMat!;
      } else {
        mesh.material = this._neutralWoodMat!;
      }
    });
  }

  private _tintNeutralArrow(rootObj: THREE.Object3D): void {
    this._ensureNeutralMaterials();
    rootObj.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = mesh.name || '';
      if (/_tip$/.test(name)) mesh.material = this._neutralTipMat!;
      else if (/_nock$/.test(name)) mesh.material = this._neutralSteelMat!;
      else mesh.material = this._neutralWoodMat!;
    });
  }

  private _ensureNeutralMaterials(): void {
    if (this._neutralWoodMat) return;
    this._neutralWoodMat = new THREE.MeshStandardMaterial({
      color: 0x9c7344,
      roughness: 0.55,
      metalness: 0.05,
    });
    this._neutralStringMat = new THREE.MeshBasicMaterial({
      color: 0xe5dec9,
    });
    this._neutralSteelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.34,
      metalness: 0.85,
    });
    this._neutralTipMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.18,
      metalness: 0.95,
    });
  }

  createHeavyArrowProp(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'YuHeavyArrowProp';
    const color = MASK_COLORS.bear;

    const arrow = this.createArrowProp('bear', false);
    arrow.scale.setScalar(2.15);
    root.add(arrow);

    const glowMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.24,
      metalness: 0.35,
      emissive: color,
      emissiveIntensity: 1.15,
      transparent: true,
      opacity: 0.9,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 14), glowMat);
    ring.rotation.y = Math.PI / 2;
    root.add(ring);

    const head = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 7), glowMat);
    head.rotation.z = -Math.PI / 2;
    head.position.x = 0.72;
    root.add(head);

    root.userData.heavy = true;
    this._ownedProps.push(root);
    return root;
  }

  createMaskProp(mask = 'bear', trackOwned = true): THREE.Group {
    const holder = new THREE.Group();
    holder.name = `YuMaskProp_${mask}`;
    holder.userData.yuMask = mask;
    this._fillMaskHolder(holder, mask);
    if (trackOwned) this._ownedProps.push(holder);
    return holder;
  }

  applyMaskToProp(holder: THREE.Group | null | undefined, mask: string): void {
    if (!holder) return;
    const next = (MASK_KEYS as readonly string[]).indexOf(mask) >= 0 ? mask : 'bear';
    if (holder.userData.yuMask === next && holder.children.length) return;
    this._fillMaskHolder(holder, next);
  }

  private _fillMaskHolder(holder: THREE.Group, mask: string): THREE.Group {
    while (holder.children.length) holder.remove(holder.children[0]);
    const key = (MASK_KEYS as readonly string[]).indexOf(mask) >= 0 ? mask : 'bear';

    const template = this.maskTemplates ? this.maskTemplates[key] : null;
    if (template) {
      holder.add(template.clone(true));
      holder.userData.yuMask = mask;
      return holder;
    }

    const color = MASK_COLORS[mask] || 0xb45309;
    const plateMat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.52,
      metalness: 0.08,
      emissive: color,
      emissiveIntensity: 0.16,
      side: THREE.DoubleSide,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
    const lightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.34,
      emissive: 0xf8fafc,
      emissiveIntensity: 0.3,
    });
    const snoutColor = new THREE.Color(color).offsetHSL(0, -0.08, 0.16);
    const snoutMat = new THREE.MeshStandardMaterial({
      color: snoutColor,
      roughness: 0.6,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const shellGeo = new THREE.SphereGeometry(1, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    shellGeo.rotateX(Math.PI / 2);
    const base = new THREE.Mesh(shellGeo, plateMat);
    base.scale.set(0.085, 0.095, 0.032);
    holder.add(base);

    for (const side of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), darkMat);
      socket.scale.set(0.05, 0.034, 0.024);
      socket.position.set(side * 0.048, 0.03, 0.022);
      holder.add(socket);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), lightMat);
      eye.scale.set(0.019, 0.014, 0.012);
      eye.position.set(side * 0.048, 0.03, 0.03);
      holder.add(eye);
    }

    if (mask === 'bear') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), plateMat);
        ear.scale.set(0.036, 0.036, 0.018);
        ear.position.set(side * 0.06, 0.088, 0.006);
        holder.add(ear);
        const brow = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), darkMat);
        brow.scale.set(0.026, 0.009, 0.009);
        brow.position.set(side * 0.036, 0.056, 0.024);
        brow.rotation.z = side * 0.3;
        holder.add(brow);
      }
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 12), snoutMat);
      muzzle.scale.set(0.055, 0.042, 0.022);
      muzzle.position.set(0, -0.03, 0.024);
      holder.add(muzzle);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
      nose.scale.set(0.024, 0.018, 0.014);
      nose.position.set(0, -0.014, 0.046);
      holder.add(nose);
      for (const side of [-1, 1]) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.026, 6), lightMat);
        fang.position.set(side * 0.024, -0.058, 0.028);
        fang.rotation.x = Math.PI;
        holder.add(fang);
      }
    } else if (mask === 'wolf') {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.09, 5), plateMat);
        ear.position.set(side * 0.055, 0.118, 0.006);
        ear.rotation.z = side * 0.18;
        holder.add(ear);
      }
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.095, 8), snoutMat);
      snout.position.set(0, -0.038, 0.028);
      snout.rotation.x = Math.PI / 2;
      holder.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
      nose.scale.set(0.018, 0.014, 0.014);
      nose.position.set(0, -0.036, 0.075);
      holder.add(nose);
      for (const side of [-1, 1]) {
        const fang = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.03, 6), lightMat);
        fang.position.set(side * 0.02, -0.072, 0.034);
        fang.rotation.x = Math.PI;
        holder.add(fang);
      }
    } else if (mask === 'eagle') {
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.075, 7), lightMat);
      beak.position.set(0, -0.026, 0.03);
      beak.rotation.x = Math.PI / 2.15;
      holder.add(beak);
      const hook = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.03, 6), lightMat);
      hook.position.set(0, -0.052, 0.062);
      hook.rotation.x = Math.PI;
      holder.add(hook);
      for (let i = -1; i <= 1; i++) {
        const feather = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 5), plateMat);
        feather.position.set(i * 0.03, 0.096 - Math.abs(i) * 0.012, 0.004);
        feather.rotation.z = i * 0.34;
        holder.add(feather);
      }
      for (const side of [-1, 1]) {
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
        patch.scale.set(0.045, 0.018, 0.012);
        patch.position.set(side * 0.05, 0.052, 0.02);
        patch.rotation.z = side * 0.35;
        holder.add(patch);
      }
    } else {
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.095, 5), plateMat);
        ear.position.set(side * 0.056, 0.116, 0.006);
        ear.rotation.z = side * 0.18;
        holder.add(ear);
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.06, 5), snoutMat);
        inner.position.set(side * 0.056, 0.118, 0.014);
        inner.rotation.z = side * 0.18;
        holder.add(inner);
        const cheek = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.055, 5), lightMat);
        cheek.position.set(side * 0.062, -0.028, 0.016);
        cheek.rotation.set(0, 0, side * 1.15);
        holder.add(cheek);
      }
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.085, 8), lightMat);
      snout.position.set(0, -0.04, 0.026);
      snout.rotation.x = Math.PI / 2;
      holder.add(snout);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), darkMat);
      nose.scale.set(0.016, 0.013, 0.013);
      nose.position.set(0, -0.042, 0.07);
      holder.add(nose);
    }

    holder.userData.yuMask = mask;
    return holder;
  }

  private _addArrowFletchings(body: THREE.Group, mask: string): void {
    const color = MASK_COLORS[mask] || 0xd4a24e;
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.42,
      emissive: color,
      emissiveIntensity: 0.5,
    });
    const geometry = new THREE.BoxGeometry(0.004, 0.03, 0.085);
    for (let i = 0; i < 3; i++) {
      const angle = (i * Math.PI * 2) / 3;
      const feather = new THREE.Mesh(geometry, mat);
      feather.position.set(
        Math.cos(angle) * 0.016,
        Math.sin(angle) * 0.016,
        ARROW_LENGTH_M / 2 - 0.08
      );
      feather.rotation.z = angle;
      feather.frustumCulled = false;
      body.add(feather);
    }
  }

  onEngineEvent(evt: EngineEvent, matchChars?: Record<PlayerSlot, FighterId>): void {
    this.ingestEvents([evt], CONSTANTS, matchChars || null);
  }

  ingestEvents(
    events: readonly Record<string, unknown>[],
    C: typeof CONSTANTS | { STAGE_WIDTH: number; GROUND_Y: number },
    matchChars: Record<string, string> | null = null
  ): void {
    if (!events || !events.length || !C) return;
    const chars = matchChars || {};

    for (const ev of events) {
      if (!ev || typeof ev.type !== 'string') continue;
      const ownerId = typeof ev.ownerId === 'string' ? ev.ownerId : '';
      const attackerId = typeof ev.attackerId === 'string' ? ev.attackerId : '';
      const ownerChar = ownerId ? chars[ownerId] : null;
      const attackerChar = attackerId ? chars[attackerId] : null;
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';
      const isYu =
        ownerChar === 'yu' ||
        attackerChar === 'yu' ||
        moveId.startsWith('yu_') ||
        (ownerId !== '' && this._lastMaskByOwner[ownerId] !== undefined);

      const ex = typeof ev.x === 'number' ? ev.x : C.STAGE_WIDTH / 2;
      const ey = typeof ev.y === 'number' ? ev.y : C.GROUND_Y - 80;

      switch (ev.type) {
        case 'arrow_shot': {
          if (!isYu) break;
          const evMask = typeof ev.yuMask === 'string' ? ev.yuMask : '';
          const mask = (MASK_KEYS as readonly string[]).indexOf(evMask) >= 0 ? evMask : 'bear';
          const kind = typeof ev.kind === 'string' ? ev.kind : '';
          const kindStyle = ARROW_KIND_STYLE[kind] || null;
          const heavyShot = Boolean(kindStyle && kindStyle.scale >= 1.3);
          this._spawnBurst(ex, ey, C, mask, {
            scale: heavyShot ? 0.95 : 0.55,
            life: heavyShot ? 0.24 : 0.16,
            expand: heavyShot ? 2.4 : 1.7,
            z: 0.05,
            intensity: heavyShot ? 1 : 0.85,
          });
          if (heavyShot) this._spawnSparks(ex, ey, C, mask, 5);
          break;
        }
        case 'yu_wheel_open': {
          this._spawnBurst(ex, ey, C, 'bear', {
            scale: 1.15,
            life: 0.4,
            expand: 2.7,
            intensity: 0.7,
          });
          for (let i = 0; i < MASK_KEYS.length; i++) {
            this._spawnSparks(ex, ey, C, MASK_KEYS[i], 3);
          }
          break;
        }
        case 'yu_mask_change': {
          const evMask = typeof ev.mask === 'string' ? ev.mask : '';
          const mask = (MASK_KEYS as readonly string[]).indexOf(evMask) >= 0 ? evMask : 'bear';
          if (ownerId) this._lastMaskByOwner[ownerId] = mask;
          this._spawnBurst(ex, ey, C, mask, {
            scale: 1.5,
            life: 0.5,
            expand: 2.9,
          });
          this._spawnSparks(ex, ey, C, mask, 9);
          break;
        }
        case 'yu_mask_break': {
          const evMask = typeof ev.mask === 'string' ? ev.mask : '';
          const mask = (MASK_KEYS as readonly string[]).indexOf(evMask) >= 0 ? evMask : 'bear';
          if (ownerId) this._lastMaskByOwner[ownerId] = mask;
          this._spawnBurst(ex, ey, C, mask, {
            scale: 1.35,
            life: 0.52,
            expand: 3.2,
            spin: 1.4,
          });
          this._spawnSparks(ex, ey, C, 'wolf', 11);
          break;
        }
        case 'yu_mask_denied': {
          this._spawnBurst(ex, ey, C, 'wolf', {
            scale: 0.6,
            life: 0.26,
            expand: 1.5,
            intensity: 0.5,
            double: false,
          });
          break;
        }
        case 'yu_mask_needed': {
          this._spawnBurst(ex, ey, C, NORMAL_MASK, {
            scale: 0.5,
            life: 0.22,
            expand: 1.6,
            intensity: 0.5,
            double: false,
          });
          this._spawnSparks(ex, ey, C, NORMAL_MASK, 3);
          break;
        }
        case 'yu_super_masks': {
          for (const mask of MASK_KEYS) {
            this._spawnBurst(ex, ey, C, mask, {
              scale: 1.9,
              life: 0.55 + MASK_KEYS.indexOf(mask) * 0.08,
              expand: 3.6,
              spin: (MASK_KEYS.indexOf(mask) % 2 ? -1 : 1) * 1.6,
            });
            this._spawnSparks(ex, ey, C, mask, 4);
          }
          this._spawnBurst(ex, ey - 40, C, 'eagle', {
            scale: 2.6,
            life: 0.9,
            expand: 4.4,
            spin: -2.2,
            intensity: 0.55,
          });
          break;
        }
        case 'yu_super_wave': {
          const evMask = typeof ev.mask === 'string' ? ev.mask : '';
          const mask = (MASK_KEYS as readonly string[]).indexOf(evMask) >= 0 ? evMask : 'bear';
          this._spawnBurst(ex, ey, C, mask, {
            scale: 1.05,
            life: 0.34,
            expand: 2.4,
            z: 0.08,
          });
          this._spawnSparks(ex, ey, C, mask, 4);
          break;
        }
        case 'yu_super_end': {
          this._spawnBurst(ex, ey, C, 'eagle', {
            scale: 1.6,
            life: 0.6,
            expand: 3.2,
            intensity: 0.5,
          });
          break;
        }
        case 'yu_trap': {
          this._spawnBurst(ex, ey - 4, C, 'wolf', {
            scale: 1.15,
            life: 1.6,
            expand: 1.35,
            flat: true,
            spin: 0.5,
          });
          this._spawnBurst(ex, ey - 4, C, 'bear', {
            scale: 0.7,
            life: 1.2,
            expand: 1.1,
            flat: true,
            spin: -0.9,
          });
          break;
        }
        case 'yu_heavy_fired': {
          this._spawnBurst(ex, ey, C, 'bear', {
            scale: 1.45,
            life: 0.46,
            expand: 3.3,
            z: 0.06,
          });
          this._spawnSparks(ex, ey, C, 'bear', 10);
          break;
        }
        case 'yu_ground_burst': {
          this._spawnBurst(ex, ey, C, 'bear', {
            scale: 1.35,
            life: 0.5,
            expand: 3.5,
            flat: true,
            spin: 1.3,
          });
          this._spawnBurst(ex, ey, C, 'bear', {
            scale: 0.85,
            life: 0.36,
            expand: 2.2,
            intensity: 0.65,
          });
          this._spawnSparks(ex, ey, C, 'bear', 12);
          break;
        }
        case 'yu_eagle_mark_spawn': {
          this._spawnBurst(ex, ey, C, 'eagle', {
            scale: 0.85,
            life: 0.5,
            expand: 1.6,
            flat: true,
            spin: 0.9,
            intensity: 0.6,
          });
          this._spawnSparks(ex, ey, C, 'eagle', 5);
          break;
        }
        case 'yu_eagle_mark_strike': {
          this._spawnBurst(ex, ey, C, 'eagle', {
            scale: 1.7,
            life: 0.5,
            expand: 3.4,
            flat: true,
            spin: 1.4,
          });
          this._spawnBurst(ex, ey - 70, C, 'eagle', {
            scale: 1.3,
            life: 0.6,
            expand: 2.8,
            column: true,
          });
          this._spawnSparks(ex, ey, C, 'eagle', 12);
          break;
        }
        case 'yu_clone_spawn':
        case 'yu_decoy_spawn': {
          this._spawnBurst(ex, ey, C, 'fox', {
            scale: 1.05,
            life: 0.42,
            expand: 2.5,
            spin: 1.1,
          });
          this._spawnSparks(ex, ey, C, 'fox', 7);
          break;
        }
        case 'yu_decoy_burst': {
          this._spawnBurst(ex, ey, C, 'fox', {
            scale: 1.25,
            life: 0.44,
            expand: 3,
            spin: -1.5,
          });
          this._spawnSparks(ex, ey, C, 'fox', 10);
          break;
        }
        case 'yu_clone_end':
        case 'yu_decoy_end': {
          this._spawnBurst(ex, ey, C, 'fox', {
            scale: 0.7,
            life: 0.3,
            expand: 1.7,
            intensity: 0.45,
            double: false,
          });
          break;
        }
        case 'yu_ghost_spawn': {
          this._spawnBurst(ex, ey, C, 'fox', {
            scale: 1.55,
            life: 0.7,
            expand: 3.8,
            spin: 2.1,
          });
          this._spawnSparks(ex, ey, C, 'fox', 12);
          break;
        }
        case 'yu_ghost_stun': {
          this._spawnBurst(ex, ey, C, 'fox', {
            scale: 1.35,
            life: 0.5,
            expand: 3.2,
            spin: 2.4,
            column: true,
          });
          this._spawnSparks(ex, ey, C, 'fox', 12);
          break;
        }
        case 'hit':
        case 'block':
        case 'guard_break':
        case 'counter_parry':
        case 'projectile_parry': {
          if (!isYu) break;
          const mask = this._maskForEvent(ev, attackerChar, ownerChar);
          this._spawnBurst(ex, ey, C, mask, {
            scale: ev.type === 'hit' ? 0.95 : 0.7,
            life: ev.type === 'hit' ? 0.34 : 0.24,
            expand: 2.3,
          });
          if (ev.type === 'hit') this._spawnSparks(ex, ey, C, mask, 6);
          break;
        }
        case 'immune': {
          if (!isYu) break;
          this._spawnBurst(ex, ey, C, 'eagle', { scale: 0.8, life: 0.3, expand: 1.8 });
          break;
        }
        default:
          break;
      }
    }
  }

  private _maskForEvent(
    ev: Record<string, unknown>,
    attackerChar: string | null,
    ownerChar: string | null
  ): string {
    if (ev && typeof ev.yuMask === 'string' && STYLE_KEYS.indexOf(ev.yuMask) >= 0) return ev.yuMask;
    const ownerId = (ev?.attackerId || ev?.ownerId) as string | undefined;
    if (ownerId && this._lastMaskByOwner[ownerId]) return this._lastMaskByOwner[ownerId];
    if (attackerChar === 'yu' || ownerChar === 'yu') return 'bear';
    return 'bear';
  }

  update(dt: number, state: CharacterFXUpdateContext): void;
  update(engine: unknown, actors: Record<string, unknown>, dt: number, C: typeof CONSTANTS | { STAGE_WIDTH: number; GROUND_Y: number; STATE?: typeof CONSTANTS.STATE; YU_EAGLE_MARK_DELAY_FRAMES?: number }): void;
  update(
    arg1: number | unknown,
    arg2: CharacterFXUpdateContext | Record<string, unknown>,
    arg3?: number,
    arg4?: typeof CONSTANTS | { STAGE_WIDTH: number; GROUND_Y: number; STATE?: typeof CONSTANTS.STATE; YU_EAGLE_MARK_DELAY_FRAMES?: number }
  ): void {
    if (typeof arg1 === 'number') {
      const ctx = arg2 as CharacterFXUpdateContext;
      this._updateInternal(ctx.engine, ctx.actors || {}, arg1, CONSTANTS);
    } else {
      this._updateInternal(arg1, (arg2 as Record<string, unknown>) || {}, arg3 ?? 1 / 60, arg4 || CONSTANTS);
    }
  }

  private _updateInternal(
    engineAny: unknown,
    actors: Record<string, unknown>,
    dt: number,
    C: { STAGE_WIDTH: number; GROUND_Y: number; STATE?: typeof CONSTANTS.STATE; YU_EAGLE_MARK_DELAY_FRAMES?: number }
  ): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const engine = engineAny as any;
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this._fxClock += step;
    this._syncArrows(engine, C);
    this._syncFoxEntities(engine, C);
    this._syncEagleMarks(engine, C);
    this._updateMaskWheel(engine, actors, dt, C);
    this._updateBursts(dt);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _syncArrows(engine: any, C: { STAGE_WIDTH: number; GROUND_Y: number }): void {
    const projectiles = (engine && engine.projectiles) || [];
    const alive = new Set<string>();

    for (const p of projectiles) {
      if (!p || typeof p.kind !== 'string' || !p.kind.startsWith('arrow')) continue;
      const mask = maskOfProjectile(p);
      alive.add(String(p.id));

      let entry = this._arrows.get(String(p.id));
      if (!entry) {
        entry = this._acquireArrowEntry(mask);
        entry.mask = mask;
        this._arrows.set(String(p.id), entry);
      }

      const worldX = (p.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      const worldY = (C.GROUND_Y - p.y) / PIXELS_PER_METER;
      entry.root.position.set(worldX, worldY, 0);
      entry.root.rotation.z = Math.atan2(-(p.vy || 0), p.vx || 1);

      const illusion = Boolean(p.isIllusion);
      const speed = Math.hypot(p.vx || 0, p.vy || 0);
      const spin = p.spinAngle || 0;
      entry.root.rotation.z += spin * 0.15;

      const maskStyle = ARROW_STYLE[mask] || ARROW_STYLE.bear;
      const kindStyle = ARROW_KIND_STYLE[p.kind] || null;
      const baseScale = kindStyle ? kindStyle.scale : maskStyle.scale;
      const trailWidth = kindStyle ? kindStyle.trailWidth : maskStyle.trailWidth;

      const life = p.lifetime === undefined ? 60 : p.lifetime;
      const fade = Math.max(0.15, Math.min(1, life / 12));
      const shimmer = Math.sin(this._fxClock * 11 + entry.phase);

      entry.root.scale.setScalar(baseScale);
      entry.root.visible = true;

      if (entry.material) {
        const mat = entry.material as THREE.Material & { opacity: number; transparent: boolean };
        mat.opacity = illusion
          ? Math.max(0.92, Math.min(1, 0.95 + 0.03 * shimmer))
          : 0.4 + 0.6 * fade;
        mat.transparent = illusion || fade < 0.97;
      }

      if (entry.trail && entry.trailMat) {
        const length = Math.max(0.16, Math.min(0.95, 0.12 + speed * 0.045));
        const width = Math.max(0.01, Math.min(0.1, trailWidth * 0.8));
        entry.trail.visible = true;
        entry.trail.position.x = -ARROW_LENGTH_M * 0.46;
        entry.trail.scale.set(length, width, 1);
        entry.trailMat.color.setHex(MASK_COLORS[mask] || 0xe2e8f0);
        entry.trailMat.opacity =
          Math.min(0.5, 0.12 + speed * 0.014) * fade * (illusion ? 0.94 + 0.05 * shimmer : 1);
      }
    }

    for (const [id, entry] of this._arrows) {
      if (alive.has(id)) continue;
      entry.root.visible = false;
      this._arrows.delete(id);
      this._freeArrows.push(entry);
    }
  }

  private _acquireArrowEntry(mask: string): ArrowEntry {
    for (let i = 0; i < this._freeArrows.length; i++) {
      const candidate = this._freeArrows[i];
      if (candidate.mask === mask) {
        this._freeArrows.splice(i, 1);
        if (candidate.trailMat) candidate.trailMat.color.setHex(MASK_COLORS[mask] || 0xd4a24e);
        return candidate;
      }
    }
    return this._createArrowEntry(mask);
  }

  private _createArrowEntry(mask: string): ArrowEntry {
    const root = this.createArrowProp(mask, false);
    let material: THREE.Material | null = null;
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || material) return;
      const mat = mesh.material as THREE.Material | undefined;
      if (mat && mat.transparent !== undefined) {
        mesh.material = mat.clone();
        material = mesh.material;
      }
    });

    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([0, -0.5, 0, 0, 0.5, 0, -1, 0, 0], 3)
    );
    trailGeo.setAttribute(
      'color',
      new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0.02, 0.02, 0.02], 3)
    );
    const trailMat = new THREE.MeshBasicMaterial({
      color: MASK_COLORS[mask] || 0xd4a24e,
      transparent: true,
      opacity: 0.35,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trail = new THREE.Mesh(trailGeo, trailMat);
    trail.position.set(-ARROW_LENGTH_M * 0.46, 0, 0);
    trail.frustumCulled = false;
    root.add(trail);

    root.visible = false;
    this.root.add(root);
    this._arrowSerial++;
    return { root, mask, material, trail, trailMat, phase: this._arrowSerial * 1.37 };
  }

  private _initBurstPool(count: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(this._ringGeo, mat);
      ring.visible = false;
      ring.frustumCulled = false;
      this.root.add(ring);

      const colMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const column = new THREE.Mesh(this._columnGeo, colMat);
      column.visible = false;
      column.frustumCulled = false;
      this.root.add(column);

      const subMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const ring2 = new THREE.Mesh(this._ringGeo, subMat);
      ring2.visible = false;
      ring2.frustumCulled = false;
      this.root.add(ring2);

      this.bursts.push({
        ring,
        mat,
        ring2,
        subMat,
        ring2On: false,
        column,
        colMat,
        life: 0,
        maxLife: 1,
        expand: 1,
        spin: 0,
        flat: false,
        columnOn: false,
        active: false,
      });
    }

    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this._sparkGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.sparks.push({
        mesh,
        mat,
        vx: 0,
        vy: 0,
        vz: 0,
        x: 0,
        y: 0,
        z: 0,
        life: 0,
        maxLife: 1,
        active: false,
      });
    }
  }

  private _initMaskWheelFx(): void {
    this._maskWheels = [];
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();
      group.name = 'YuMaskWheel3D';
      group.visible = false;

      const rings: MaskWheelSlot['rings'] = [];
      for (const key of MASK_KEYS) {
        const mat = new THREE.MeshBasicMaterial({
          color: MASK_COLORS[key],
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const ring = new THREE.Mesh(new THREE.CircleGeometry(0.085, 20), mat);
        ring.frustumCulled = false;
        group.add(ring);

        const prop = this.createMaskProp(key, false);
        prop.scale.setScalar(0.62);
        prop.frustumCulled = false;
        group.add(prop);

        rings.push({ ring, mat, prop, mask: key });
      }

      const selMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const sel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.008, 6, 26), selMat);
      sel.frustumCulled = false;
      sel.visible = false;
      group.add(sel);

      this.root.add(group);
      this._maskWheels.push({ group, rings, sel, selMat });
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _updateMaskWheel(engine: any, _actors: Record<string, unknown>, dt: number, C: { STAGE_WIDTH: number; GROUND_Y: number; STATE?: typeof CONSTANTS.STATE }): void {
    if (!this._maskWheels || !engine) return;
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this._wheelSpin = (this._wheelSpin || 0) + step * 1.9;

    const wheelState = (C && C.STATE && C.STATE.MASK_WHEEL) || MASK_WHEEL_STATE;
    const fighters = [engine.p1, engine.p2].filter((f) => f && f.charId === 'yu');

    for (let slot = 0; slot < this._maskWheels.length; slot++) {
      const wheel = this._maskWheels[slot];
      const f = fighters[slot];
      const show = Boolean(f && f.state === wheelState);
      wheel.group.visible = show && !this.use2DMaskWheel;
      if (!show) {
        wheel.sel.visible = false;
        continue;
      }

      const baseX = (f.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      const baseY = (C.GROUND_Y - f.y) / PIXELS_PER_METER + 1.32;
      wheel.group.position.set(baseX, baseY, 0.42);

      const broken = (f.extra?.yuMaskBroken ?? f.yuMaskBroken ?? []) as boolean[];
      const hover = (f.extra?.yuWheelHover ?? f.yuWheelHover ?? -1) as number;
      const worn = (f.extra?.yuMask ?? f.yuMask ?? -1) as number;

      for (let m = 0; m < wheel.rings.length; m++) {
        const { ring, mat, prop } = wheel.rings[m];
        const angle = Math.PI / 2 - (m / wheel.rings.length) * Math.PI * 2;
        const x = Math.cos(angle) * 0.36;
        const y = Math.sin(angle) * 0.29;
        ring.position.set(x, y, 0);
        prop.position.set(x, y, 0.02);

        const isHover = hover === m;
        const isWorn = worn === m;
        const pulse = 0.94 + 0.06 * Math.sin(this._wheelSpin * 5 + m * 1.3);
        const target = (isHover ? 1.35 : isWorn ? 1.12 : 1) * pulse;
        ring.scale.setScalar(target);
        prop.scale.setScalar(0.62 * target);
        prop.rotation.set(0, -x * 0.9, 0);
        mat.color.setHex(broken[m] ? 0x334155 : MASK_COLORS[MASK_KEYS[m]]);
        mat.opacity = broken[m] ? 0.12 : isHover ? 0.95 : isWorn ? 0.7 : 0.32;
        prop.visible = !broken[m];
      }

      const focus = hover >= 0 ? hover : worn >= 0 ? worn : -1;
      if (focus >= 0 && wheel.rings[focus] && !broken[focus]) {
        const target = wheel.rings[focus].ring;
        wheel.sel.visible = true;
        wheel.sel.position.set(target.position.x, target.position.y, -0.005);
        wheel.sel.rotation.z = this._wheelSpin * 1.4;
        wheel.sel.scale.setScalar(1.15 + 0.08 * Math.sin(this._wheelSpin * 8));
        wheel.selMat.opacity = hover >= 0 ? 0.95 : 0.6;
        wheel.selMat.color.setHex(0xffffff);
      } else {
        wheel.sel.visible = false;
      }
    }
  }

  private _foxHologramMaterial(color: number, opacity: number): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }

  private _initFoxEntities(): void {
    this._foxEntities = [];
    for (let i = 0; i < 4; i++) {
      const group = new THREE.Group();
      group.name = 'YuFoxAura3D';
      group.visible = false;

      const auraMat = this._foxHologramMaterial(0xf97316, 0.55);
      const aura = new THREE.Mesh(this._ringGeo, auraMat);
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.015;

      group.add(aura);
      this.root.add(group);
      this._foxEntities.push({ group, auraMat, aura, baseAura: 0.55 });
    }
  }

  private _placeFoxAura(
    entity: FoxEntitySlot,
    xPx: number,
    yPx: number,
    strength: number,
    scale: number,
    C: { STAGE_WIDTH?: number; GROUND_Y?: number }
  ): void {
    const stageW = C && C.STAGE_WIDTH ? C.STAGE_WIDTH : 960;
    const groundY = C && C.GROUND_Y !== undefined ? C.GROUND_Y : 460;
    const visible = strength > 0.02;
    entity.group.visible = visible;
    if (!visible) return;
    entity.group.position.set(
      (xPx - stageW / 2) / PIXELS_PER_METER,
      (groundY - yPx) / PIXELS_PER_METER,
      0.05
    );
    entity.auraMat.opacity = entity.baseAura * strength;
    entity.aura.scale.setScalar(scale);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _syncFoxEntities(engine: any, C: { STAGE_WIDTH: number; GROUND_Y: number }): void {
    if (!this._foxEntities || !this._foxEntities.length || !engine) return;
    const clock = this._fxClock || 0;

    for (let i = 0; i < 2; i++) {
      const f = i === 0 ? engine.p1 : engine.p2;
      const eDecoy = this._foxEntities[i * 2];
      const eGhost = this._foxEntities[i * 2 + 1];
      if (!eDecoy || !eGhost) continue;

      const isYu = Boolean(f && f.charId === 'yu');

      const decoy = isYu ? (f.extra?.yuDecoy ?? f.yuDecoy) : null;
      if (decoy) {
        const pulse = 0.78 + 0.22 * Math.sin(clock * 6.5);
        this._placeFoxAura(
          eDecoy,
          decoy.x,
          decoy.y,
          pulse,
          1.05 + 0.22 * Math.sin(clock * 6.5),
          C
        );
      } else {
        eDecoy.group.visible = false;
      }

      const ghost = isYu ? (f.extra?.yuGhost ?? f.yuGhost) : null;
      if (ghost) {
        const pulse = 0.6 + 0.4 * Math.sin(clock * 4.2);
        this._placeFoxAura(
          eGhost,
          ghost.x,
          C.GROUND_Y,
          pulse,
          0.92 + 0.12 * Math.sin(clock * 4.2),
          C
        );
      } else {
        eGhost.group.visible = false;
      }
    }
  }

  private _initEagleMarks(): void {
    this._eagleMarks = [];
    for (let i = 0; i < 2; i++) {
      const group = new THREE.Group();
      group.name = 'YuEagleMark';
      group.visible = false;

      const mkMat = (): THREE.MeshBasicMaterial =>
        new THREE.MeshBasicMaterial({
          color: 0xf8fafc,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
      const ringMat = mkMat();
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.3, 40), ringMat);
      ring.rotation.x = -Math.PI / 2;

      const innerMat = mkMat();
      const inner = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.135, 32), innerMat);
      inner.rotation.x = -Math.PI / 2;
      inner.position.y = 0.004;

      const shardMat = mkMat();
      const shards: THREE.Mesh[] = [];
      for (let s = 0; s < 8; s++) {
        const shard = new THREE.Mesh(this._sparkGeo, shardMat);
        const a = (s / 8) * Math.PI * 2;
        shard.position.set(Math.cos(a) * 0.21, 0.02, Math.sin(a) * 0.21);
        shard.rotation.set(0, -a, 0.6);
        shards.push(shard);
        group.add(shard);
      }

      group.add(ring, inner);
      this.root.add(group);
      this._eagleMarks.push({ group, ring, ringMat, inner, innerMat, shards, shardMat });
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _syncEagleMarks(engine: any, C: { STAGE_WIDTH: number; YU_EAGLE_MARK_DELAY_FRAMES?: number }): void {
    if (!this._eagleMarks || !engine) return;
    const defaultDelay = (C && C.YU_EAGLE_MARK_DELAY_FRAMES) || 48;
    const clock = this._fxClock || 0;

    for (let i = 0; i < this._eagleMarks.length; i++) {
      const f = i === 0 ? engine.p1 : engine.p2;
      const slot = this._eagleMarks[i];
      const mark = f && f.charId === 'yu' ? (f.extra?.yuEagleMark ?? f.yuEagleMark) : null;
      slot.group.visible = Boolean(mark);
      if (!mark) continue;

      slot.group.position.set(
        (mark.x - C.STAGE_WIDTH / 2) / PIXELS_PER_METER,
        0.015,
        0
      );

      const delay = Math.max(1, mark.delay || defaultDelay);
      const p = Math.max(0, Math.min(1, 1 - (mark.framesLeft || 0) / delay));
      const contract = 1.2 - 0.6 * p;
      slot.ring.scale.setScalar(contract);
      slot.inner.scale.setScalar(contract * (0.85 + 0.3 * (1 - p)));
      const flicker = 0.88 + 0.12 * Math.sin(clock * (9 + 26 * p));
      slot.ringMat.opacity = Math.min(1, (0.28 + 0.72 * p) * flicker);
      slot.innerMat.opacity = Math.min(1, (0.2 + 0.8 * p) * (2 - flicker));
      slot.shardMat.opacity = Math.min(1, 0.35 + 0.65 * p);
      for (const shard of slot.shards) {
        shard.scale.setScalar(0.8 + 0.5 * p);
      }
      slot.ring.rotation.z = clock * 1.6;
      slot.inner.rotation.z = -clock * 2.4;
    }
  }

  private _spawnBurst(
    xPx: number,
    yPx: number,
    C: { STAGE_WIDTH: number; GROUND_Y: number },
    mask: string,
    opts: {
      scale?: number;
      life?: number;
      z?: number;
      expand?: number;
      spin?: number;
      flat?: boolean;
      column?: boolean;
      intensity?: number;
      double?: boolean;
    } = {}
  ): void {
    let slot: BurstSlot | null = null;
    for (const burst of this.bursts) {
      if (!burst.active) {
        slot = burst;
        break;
      }
    }
    if (!slot) return;

    const color = MASK_COLORS[mask] || 0xd4a24e;
    const scale = opts.scale || 1;
    const life = opts.life || 0.35;
    const z = opts.z !== undefined ? opts.z : 0;

    slot.active = true;
    slot.life = life;
    slot.maxLife = life;
    slot.expand = opts.expand || 2.2;
    slot.spin = opts.spin || 0;
    slot.flat = Boolean(opts.flat);
    slot.columnOn = Boolean(opts.column);

    slot.baseScale = scale;
    slot.mat.color.setHex(color);
    slot.mat.opacity = opts.intensity !== undefined ? opts.intensity : 0.85;
    slot.ring.visible = true;
    slot.ring.position.set(
      (xPx - C.STAGE_WIDTH / 2) / PIXELS_PER_METER,
      (C.GROUND_Y - yPx) / PIXELS_PER_METER,
      z
    );
    slot.ring.rotation.set(slot.flat ? -Math.PI / 2 : 0, 0, 0);
    slot.ring.scale.setScalar(scale);

    if (opts.double !== false) {
      slot.ring2On = true;
      slot.ring2.visible = true;
      slot.subMat.color.setHex(color);
      slot.subMat.opacity = 0.6;
      slot.ring2.position.copy(slot.ring.position);
      slot.ring2.rotation.copy(slot.ring.rotation);
      slot.ring2.scale.setScalar(scale * 0.55);
    } else {
      slot.ring2On = false;
      slot.ring2.visible = false;
    }

    if (slot.columnOn) {
      slot.colMat.color.setHex(color);
      slot.colMat.opacity = 0.5;
      slot.column.visible = true;
      slot.column.position.copy(slot.ring.position);
      slot.column.position.y += 0.75 * scale;
      slot.column.scale.setScalar(scale);
    } else {
      slot.column.visible = false;
    }
  }

  private _spawnSparks(
    xPx: number,
    yPx: number,
    C: { STAGE_WIDTH: number; GROUND_Y: number },
    mask: string,
    count = 7
  ): void {
    const color = MASK_COLORS[mask] || 0xd4a24e;
    let spawned = 0;
    for (const spark of this.sparks) {
      if (spawned >= count) break;
      if (spark.active) continue;
      const angle = ((spawned + 0.5) / Math.max(1, count)) * Math.PI * 2;
      const speed = 1.4 + (spawned % 4) * 0.45;
      spark.active = true;
      spark.life = 0.34 + (spawned % 3) * 0.06;
      spark.maxLife = spark.life;
      spark.x = (xPx - C.STAGE_WIDTH / 2) / PIXELS_PER_METER;
      spark.y = (C.GROUND_Y - yPx) / PIXELS_PER_METER;
      spark.z = 0.02;
      spark.vx = Math.cos(angle) * speed;
      spark.vy = Math.abs(Math.sin(angle)) * speed * 0.9 + 0.6;
      spark.vz = (spawned % 2 === 0 ? 1 : -1) * 0.15;
      spark.mat.color.setHex(color);
      spark.mat.opacity = 0.95;
      spark.mesh.visible = true;
      spark.mesh.position.set(spark.x, spark.y, spark.z);
      spark.mesh.scale.setScalar(1);
      spawned++;
    }
  }

  private _updateBursts(dt: number): void {
    const step = Math.min(0.05, Math.max(0.001, dt || 0.016));
    for (const burst of this.bursts) {
      if (!burst.active) continue;
      burst.life -= step;
      if (burst.life <= 0) {
        burst.active = false;
        burst.ring.visible = false;
        burst.column.visible = false;
        if (burst.ring2) burst.ring2.visible = false;
        continue;
      }
      const t = 1 - burst.life / burst.maxLife;
      const base = burst.baseScale || 1;
      burst.ring.scale.setScalar(Math.max(0.05, base * (1 + (burst.expand - 1) * t)));
      burst.mat.opacity = 0.85 * (1 - t) * (1 - t);
      if (burst.spin) burst.ring.rotation.z += burst.spin * step;

      if (burst.ring2On && burst.ring2 && burst.ring2.visible) {
        const t2 = Math.max(0, (t - 0.16) / 0.84);
        burst.ring2.scale.setScalar(
          Math.max(0.05, base * 0.55 * (1 + (burst.expand - 1) * t2 * 1.45))
        );
        burst.subMat.opacity = 0.6 * (1 - t2) * (1 - t2);
        if (burst.spin) burst.ring2.rotation.z -= burst.spin * 0.7 * step;
      }

      if (burst.columnOn && burst.column.visible) {
        burst.colMat.opacity = 0.5 * (1 - t);
        burst.column.scale.y = 1 + t * 0.8;
      }
    }

    for (const spark of this.sparks) {
      if (!spark.active) continue;
      spark.life -= step;
      if (spark.life <= 0) {
        spark.active = false;
        spark.mesh.visible = false;
        continue;
      }
      spark.vy -= 9.5 * step;
      spark.x += spark.vx * step;
      spark.y += spark.vy * step;
      spark.z += spark.vz * step;
      spark.mesh.position.set(spark.x, spark.y, spark.z);
      spark.mat.opacity = 0.95 * (spark.life / spark.maxLife);
      spark.mesh.rotation.x += 6 * step;
      spark.mesh.rotation.y += 4 * step;
    }
  }

  reset(): void {
    for (const [, entry] of this._arrows) {
      entry.root.visible = false;
      this._freeArrows.push(entry);
    }
    this._arrows.clear();
    for (const burst of this.bursts) {
      burst.active = false;
      burst.ring.visible = false;
      burst.column.visible = false;
      if (burst.ring2) burst.ring2.visible = false;
      burst.ring2On = false;
    }
    if (this._maskWheels) {
      for (const wheel of this._maskWheels) {
        wheel.group.visible = false;
        wheel.sel.visible = false;
      }
    }
    for (const spark of this.sparks) {
      spark.active = false;
      spark.mesh.visible = false;
    }
    if (this._foxEntities) {
      for (const entity of this._foxEntities) {
        entity.group.visible = false;
        entity.aura.visible = false;
      }
    }
    if (this._eagleMarks) {
      for (const slot of this._eagleMarks) {
        slot.group.visible = false;
      }
    }
  }

  private _buildProceduralBow(mask: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `YuProceduralBow_${mask}`;
    const neutral = mask === NORMAL_MASK;
    const color = MASK_COLORS[mask] || 0xd4a24e;
    const wood = new THREE.MeshStandardMaterial({
      color: neutral ? 0xa9793f : 0x3b2314,
      roughness: 0.62,
      metalness: 0.06,
    });
    const accent = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.3,
      metalness: 0.2,
      emissive: color,
      emissiveIntensity: 0.55,
    });
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });

    const H = 1.5;
    const CV = 0.12;
    const segments = 10;
    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const z0 = -H / 2 + H * t0;
      const z1 = -H / 2 + H * t1;
      const x0 = CV * Math.sin(t0 * Math.PI);
      const x1 = CV * Math.sin(t1 * Math.PI);
      const len = Math.hypot(x1 - x0, z1 - z0);
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, len, 7), wood);
      limb.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      limb.rotation.x = Math.atan2(x1 - x0, z1 - z0);
      group.add(limb);
    }

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 8), accent);
    grip.position.x = CV;
    grip.rotation.x = Math.PI / 2;
    group.add(grip);

    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, H, 5), stringMat);
    string.position.set(0, 0, -0.005);
    string.rotation.x = Math.PI / 2;
    group.add(string);

    const crest = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 12), accent);
    crest.position.set(CV + 0.02, 0.12, 0);
    crest.rotation.y = Math.PI / 2;
    group.add(crest);

    return group;
  }

  private _buildProceduralArrow(mask: string): THREE.Group {
    const group = new THREE.Group();
    group.name = `YuProceduralArrow_${mask}`;
    const neutral = mask === NORMAL_MASK;
    const wood = new THREE.MeshStandardMaterial({
      color: neutral ? 0xb08d57 : 0x8c5a28,
      roughness: 0.5,
    });
    const metal = new THREE.MeshStandardMaterial({
      color: neutral ? 0xe2e8f0 : 0xb3b8be,
      roughness: 0.18,
      metalness: 0.95,
    });

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, ARROW_LENGTH_M, 6), wood);
    shaft.rotation.x = Math.PI / 2;
    group.add(shaft);

    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.06, 6), metal);
    tip.position.z = -(ARROW_LENGTH_M / 2 + 0.025);
    tip.rotation.x = -Math.PI / 2;
    group.add(tip);

    const nock = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 6), metal);
    nock.position.z = ARROW_LENGTH_M / 2;
    nock.rotation.x = Math.PI / 2;
    group.add(nock);

    return group;
  }

  dispose(): void {
    disposeObject3DTree(
      this.root,
      this._ownedProps,
      [this.bowTemplates, this.arrowTemplates, this.maskTemplates],
      [this._ringGeo, this._columnGeo, this._sparkGeo],
      [
        this._neutralWoodMat,
        this._neutralStringMat,
        this._neutralSteelMat,
        this._neutralTipMat,
      ],
      this.scene
    );
    this._ownedProps.length = 0;
    this._arrows.clear();
    this._freeArrows.length = 0;
    this.bursts.length = 0;
    this.sparks.length = 0;
    this._maskWheels.length = 0;
    this._foxEntities.length = 0;
    this._eagleMarks.length = 0;
  }
}
