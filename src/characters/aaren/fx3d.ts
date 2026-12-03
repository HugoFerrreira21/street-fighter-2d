import * as THREE from 'three';
import { CONSTANTS } from '../../core/constants';
import type { EngineEvent, FighterId, PlayerSlot } from '../../core/types';
import { disposeObject3DTree, PIXELS_PER_METER } from '../fx3d_kit';
import type { CharacterFXManager, CharacterFXUpdateContext } from '../types';
import { AAREN_MOVES } from './data';

export { PIXELS_PER_METER };

export const TEMPLATE_NAMES = [
  'FX_BimiCompanion',
  'FX_BimiClawSlash',
  'FX_BimiTendrilSpike',
  'FX_BimiShieldDome',
  'FX_BimiGiantMaw',
  'FX_BimiTrampoline',
  'FX_KoglogAuraRing',
  'FX_ImpactBurst',
  'FX_Star4',
] as const;

interface FadeRecord {
  mat: THREE.Material & { opacity?: number; emissiveIntensity?: number };
  baseOpacity: number;
  baseTransparent: boolean;
  baseEmissiveIntensity: number;
}

interface BurstPoolSlot {
  mesh: THREE.Object3D;
  busy: boolean;
}

interface ActiveBurst {
  slot: BurstPoolSlot;
  mesh: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
  life: number;
  maxLife: number;
  spin: number;
  flatGround: boolean;
}

export interface AarenFighterRig {
  group: THREE.Group;
  clawSlash: THREE.Object3D;
  clawSlash2: THREE.Object3D;
  tendrilSpike: THREE.Object3D;
  shieldDome: THREE.Object3D;
  giantMaw: THREE.Object3D;
  trampoline: THREE.Object3D;
  koglogAura: THREE.Object3D;
  shieldAlpha: number;
  shieldScale: number;
  shieldBlockPulse: number;
  mawAlpha: number;
  mawScale: number;
  mawSpitPulse: number;
  trampolineTimer: number;
  trampolineMax: number;
  trampolineX: number;
  trampolineAlpha: number;
  trampolineCompressing: boolean;
  koglogAlpha: number;
  koglogScale: number;
  slashAlpha: number;
  slashScale: number;
  slashTargetScale: number;
  slashPosX: number;
  slashPosY: number;
  slashPosZ: number;
  slashRotY: number;
  slashRotZ: number;
  slash2Alpha: number;
  slash2Scale: number;
  slash2TargetScale: number;
  slash2PosX: number;
  slash2PosY: number;
  slash2PosZ: number;
  slash2RotY: number;
  slash2RotZ: number;
  tendrilAlpha: number;
  tendrilScaleX: number;
  tendrilTargetScaleX: number;
  tendrilPosX: number;
  tendrilPosY: number;
  tendrilPosZ: number;
  tendrilRotY: number;
  tendrilRotZ: number;
}

export function createProceduralFallback(name: string): THREE.Group {
  const g = new THREE.Group();
  g.name = name;

  const matInk = new THREE.MeshStandardMaterial({
    name: 'FX_BimiInk',
    color: 0x160a24,
    emissive: 0x1f0b3a,
    emissiveIntensity: 0.35,
    roughness: 0.45,
    metalness: 0.12,
  });
  const matBody = new THREE.MeshStandardMaterial({
    name: 'FX_BimiBody',
    color: 0x2a144a,
    emissive: 0x3b1768,
    emissiveIntensity: 0.55,
    roughness: 0.38,
    metalness: 0.1,
  });
  const matViolet = new THREE.MeshStandardMaterial({
    name: 'FX_BimiViolet',
    color: 0xa855f7,
    emissive: 0xa855f7,
    emissiveIntensity: 1.45,
    roughness: 0.22,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const matLavender = new THREE.MeshBasicMaterial({
    name: 'FX_BimiLavender',
    color: 0xd8b4fe,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const matShield = new THREE.MeshStandardMaterial({
    name: 'FX_BimiShieldDome',
    color: 0x3b1768,
    emissive: 0x7e22ce,
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const matFang = new THREE.MeshBasicMaterial({ name: 'FX_BimiFang', color: 0xf8fafc });
  const matEye = new THREE.MeshBasicMaterial({ name: 'FX_BimiEye', color: 0xf3e8ff });
  const matGold = new THREE.MeshStandardMaterial({
    name: 'FX_KoglogGold',
    color: 0xfacc15,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.45,
  });

  if (name === 'FX_BimiCompanion') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), matBody);
    body.scale.set(1.06, 0.92, 0.94);
    body.userData.bimiPart = 'body';
    g.add(body);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), matEye);
      eye.position.set(side * 0.068, 0.04, 0.13);
      eye.scale.set(1.2, 0.65, 0.5);
      eye.userData.bimiPart = 'eye';
      eye.userData.bimiBaseScaleY = 0.65;
      g.add(eye);
    }
    for (let i = -2; i <= 2; i++) {
      const fang = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.03, 6), matFang);
      fang.position.set(i * 0.025, -0.045, 0.145);
      fang.rotation.x = Math.PI;
      fang.userData.bimiPart = 'fang';
      g.add(fang);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 8), matInk);
    tail.position.set(-0.04, 0.17, -0.04);
    tail.rotation.z = 0.35;
    tail.userData.bimiPart = 'tail';
    tail.userData.bimiBaseRotZ = 0.35;
    g.add(tail);
    const tendril = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.18, 6), matViolet);
    tendril.position.set(0, -0.14, -0.06);
    tendril.rotation.x = 1.25;
    tendril.userData.bimiPart = 'tail';
    tendril.userData.bimiBaseRotZ = 0;
    g.add(tendril);
  } else if (name === 'FX_BimiClawSlash') {
    for (let idx = -1; idx <= 1; idx++) {
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(
          0.58 - Math.abs(idx) * 0.06,
          0.78 - Math.abs(idx) * 0.06,
          20,
          1,
          -Math.PI * 0.4,
          Math.PI * 0.8
        ),
        idx === 0 ? matViolet : matInk
      );
      arc.position.y = idx * 0.14;
      g.add(arc);
    }
    const edge = new THREE.Mesh(
      new THREE.RingGeometry(0.74, 0.8, 20, 1, -Math.PI * 0.38, Math.PI * 0.76),
      matLavender
    );
    edge.position.z = 0.015;
    g.add(edge);
  } else if (name === 'FX_BimiTendrilSpike') {
    for (let i = 0; i < 6; i++) {
      const u = i / 5;
      const seg = new THREE.Mesh(
        new THREE.SphereGeometry(0.075 * (1 - u * 0.68), 8, 6),
        i % 2 === 0 ? matBody : matInk
      );
      seg.position.set(u * 1.1, Math.sin(u * Math.PI * 1.4) * 0.08, 0);
      g.add(seg);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 8), matLavender);
    tip.position.set(1.22, 0, 0);
    tip.rotation.z = -Math.PI * 0.5;
    g.add(tip);
  } else if (name === 'FX_BimiShieldDome') {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.62, 18, 12, -Math.PI * 0.5, Math.PI, 0, Math.PI),
      matShield
    );
    dome.scale.set(0.65, 1.05, 0.88);
    g.add(dome);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.032, 8, 24), matViolet);
    rim.rotation.y = Math.PI * 0.5;
    g.add(rim);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), matEye);
      eye.position.set(0.36, 0.14, side * 0.16);
      g.add(eye);
    }
  } else if (name === 'FX_BimiGiantMaw') {
    const upper = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 10), matInk);
    upper.position.set(0, 0.22, 0);
    upper.scale.set(1.05, 0.62, 0.9);
    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), matBody);
    lower.position.set(0, -0.22, 0);
    lower.scale.set(1.02, 0.56, 0.88);
    g.add(upper, lower);
    for (let i = -3; i <= 3; i++) {
      const a = (i / 3) * 0.85;
      const topFang = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 6), matFang);
      topFang.position.set(Math.sin(a) * 0.4, 0.12, 0.34);
      topFang.rotation.x = Math.PI;
      const botFang = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.16, 6), matFang);
      botFang.position.set(Math.sin(a) * 0.4, -0.12, 0.34);
      g.add(topFang, botFang);
    }
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), matEye);
      eye.position.set(side * 0.24, 0.32, 0.36);
      eye.scale.set(1.1, 0.5, 0.4);
      g.add(eye);
    }
  } else if (name === 'FX_BimiTrampoline') {
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.62, 0.11, 20), matBody);
    pad.position.y = 0.055;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.035, 8, 24), matViolet);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 0.11;
    g.add(pad, ring);
  } else if (name === 'FX_KoglogAuraRing') {
    const outer = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 8, 28), matViolet);
    outer.rotation.x = Math.PI * 0.5;
    outer.position.y = 0.03;
    const gold = new THREE.Mesh(new THREE.TorusGeometry(0.68, 0.024, 8, 24), matGold);
    gold.rotation.x = Math.PI * 0.5;
    gold.position.y = 0.05;
    g.add(outer, gold);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(
        new THREE.ConeGeometry(0.045, 0.24, 6),
        i % 2 === 0 ? matGold : matInk
      );
      spike.position.set(Math.cos(a) * 0.78, 0.13, Math.sin(a) * 0.78);
      g.add(spike);
    }
  } else if (name === 'FX_ImpactBurst') {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const sp = new THREE.Mesh(
        new THREE.ConeGeometry(0.045, i % 2 === 0 ? 0.38 : 0.24, 6),
        i % 2 === 0 ? matViolet : matGold
      );
      sp.position.set(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0);
      sp.rotation.z = a - Math.PI * 0.5;
      g.add(sp);
    }
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), matFang));
  } else if (name === 'FX_Star4') {
    const v = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matGold);
    v.scale.set(0.32, 1.55, 0.32);
    const h = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), matGold);
    h.scale.set(1.55, 0.32, 0.32);
    g.add(v, h);
  }

  return g;
}

export function createSpitOrbMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'FX_BimiSpitOrb';
  const matCore = new THREE.MeshStandardMaterial({
    color: 0x140b20,
    emissive: 0x581c87,
    emissiveIntensity: 0.85,
    roughness: 0.14,
    metalness: 0.2,
  });
  const matAura = new THREE.MeshStandardMaterial({
    color: 0xa855f7,
    emissive: 0xc084fc,
    emissiveIntensity: 1.5,
    transparent: true,
    opacity: 0.78,
    roughness: 0.2,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), matCore);
  core.scale.set(1.18, 0.96, 0.96);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 8, 18), matAura);
  ring.rotation.y = Math.PI * 0.5;
  const drop1 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), matCore);
  drop1.position.set(-0.16, 0.03, 0);
  const drop2 = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), matAura);
  drop2.position.set(-0.25, -0.02, 0);
  g.add(core, ring, drop1, drop2);
  return g;
}

export function createKoglogMaskMesh(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'FX_BimiKoglogMask';
  const matInk = new THREE.MeshStandardMaterial({
    color: 0x140b20,
    emissive: 0x2e1065,
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.22,
  });
  const matFang = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const matGold = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xfacc15,
    emissiveIntensity: 1.75,
    roughness: 0.15,
  });

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 8), matInk);
  jaw.scale.set(1.02, 0.34, 0.52);
  jaw.position.set(0, -0.025, 0.015);
  g.add(jaw);

  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const fx = t * 0.058;
    const fz = 0.052 - t * t * 0.022;
    const fangTop = new THREE.Mesh(new THREE.ConeGeometry(0.0075, 0.022, 5), matFang);
    fangTop.position.set(fx, -0.014 + Math.abs(t) * 0.008, fz);
    fangTop.rotation.x = Math.PI;
    g.add(fangTop);
    if (Math.abs(i) < 3) {
      const fangBot = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.019, 5), matFang);
      fangBot.position.set(fx + 0.008, -0.036 + Math.abs(t) * 0.008, fz - 0.004);
      g.add(fangBot);
    }
  }

  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), matGold);
    brow.scale.set(1.25, 0.32, 0.32);
    brow.position.set(side * 0.036, 0.046, 0.044);
    brow.rotation.z = side * 0.32;
    g.add(brow);
  }

  return g;
}

function expApproach(current: number, target: number, rate: number, dt: number): number {
  if (dt <= 0) return current;
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export class AarenFX3DManager implements CharacterFXManager {
  scene: THREE.Scene;
  templates: Record<string, THREE.Object3D> = {};
  root: THREE.Group;
  _ownedProps: THREE.Object3D[] = [];
  rigs: Record<PlayerSlot, AarenFighterRig>;
  bursts: ActiveBurst[] = [];
  _burstPools: Record<string, BurstPoolSlot[]> = Object.create(null);
  _spitPool: THREE.Group[] = [];
  private _time = 0;

  constructor(scene: THREE.Scene, fxGltf: { scene?: THREE.Object3D } | null = null) {
    this.scene = scene;
    this._extractTemplates(fxGltf);

    this.root = new THREE.Group();
    this.root.name = 'AarenFX3DRoot';
    this.scene.add(this.root);

    this.rigs = {
      p1: this._createFighterRig(),
      p2: this._createFighterRig(),
    };

    this._initBurstPools({
      FX_ImpactBurst: 10,
      FX_Star4: 20,
      FX_BimiTrampoline: 2,
      FX_BimiGiantMaw: 2,
      FX_BimiClawSlash: 4,
    });
    for (let i = 0; i < 4; i++) {
      const orb = createSpitOrbMesh();
      orb.visible = false;
      this.root.add(orb);
      this._spitPool.push(orb);
    }
  }

  private _extractTemplates(fxGltf: { scene?: THREE.Object3D } | null): void {
    if (fxGltf && fxGltf.scene) {
      fxGltf.scene.traverse((obj) => {
        if (!obj.name || !obj.name.startsWith('FX_')) return;
        this.templates[obj.name] = obj;
      });
    }
    for (const name of TEMPLATE_NAMES) {
      if (!this.templates[name]) {
        this.templates[name] = createProceduralFallback(name);
      }
    }
  }

  private _cloneObjectWithOwnMaterials(src: THREE.Object3D): THREE.Object3D {
    const obj = src.clone(true);
    const matMap = new Map<THREE.Material, THREE.Material>();
    const fadeRecords: FadeRecord[] = [];
    const cloneMat = (mat: THREE.Material): THREE.Material => {
      let cloned = matMap.get(mat);
      if (!cloned) {
        cloned = mat.clone();
        matMap.set(mat, cloned);
        const std = cloned as THREE.Material & { opacity?: number; emissiveIntensity?: number };
        fadeRecords.push({
          mat: std,
          baseOpacity: std.opacity !== undefined ? std.opacity : 1,
          baseTransparent: Boolean(std.transparent),
          baseEmissiveIntensity: std.emissiveIntensity !== undefined ? std.emissiveIntensity : 0,
        });
      }
      return cloned;
    };
    obj.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(cloneMat);
      } else {
        mesh.material = cloneMat(mesh.material);
      }
    });
    obj.userData._fadeRecords = fadeRecords;
    return obj;
  }

  private _clone(name: string): THREE.Object3D {
    const tpl = this.templates[name];
    return tpl
      ? this._cloneObjectWithOwnMaterials(tpl)
      : this._cloneObjectWithOwnMaterials(createProceduralFallback(name));
  }

  _setGroupAlpha(group: THREE.Object3D | null | undefined, alpha: number, emissiveBoost = 0): void {
    if (!group) return;
    const records = group.userData?._fadeRecords as FadeRecord[] | undefined;
    if (!records) return;
    const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
    const needTransparent = a < 0.995;
    for (let i = 0; i < records.length; i++) {
      const rec = records[i];
      const mat = rec.mat;
      if (mat.opacity !== undefined) {
        mat.opacity = rec.baseOpacity * a;
      }
      const wantTrans = needTransparent ? true : rec.baseTransparent;
      if (mat.transparent !== wantTrans) {
        mat.transparent = wantTrans;
        mat.needsUpdate = true;
      }
      if (mat.emissiveIntensity !== undefined && emissiveBoost >= 0) {
        mat.emissiveIntensity = rec.baseEmissiveIntensity + emissiveBoost;
      }
    }
  }

  private _initBurstPools(counts: Record<string, number>): void {
    for (const [name, cap] of Object.entries(counts)) {
      const list: BurstPoolSlot[] = [];
      for (let i = 0; i < cap; i++) {
        const mesh = this._clone(name);
        mesh.visible = false;
        this.root.add(mesh);
        list.push({ mesh, busy: false });
      }
      this._burstPools[name] = list;
    }
  }

  private _acquireBurstSlot(name: string): BurstPoolSlot | null {
    const list = this._burstPools[name];
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      if (!list[i].busy) {
        list[i].busy = true;
        list[i].mesh.visible = true;
        return list[i];
      }
    }
    return null;
  }

  private _releaseBurstSlot(slot: BurstPoolSlot | null): void {
    if (!slot) return;
    slot.busy = false;
    slot.mesh.visible = false;
    this._setGroupAlpha(slot.mesh, 1, 0);
  }

  private _spawnBurst(
    name: string,
    wx: number,
    wy: number,
    wz: number,
    {
      vx = 0,
      vy = 0,
      vz = 0,
      scale = 1,
      life = 0.28,
      spin = 6,
      flatGround = false,
    }: {
      vx?: number;
      vy?: number;
      vz?: number;
      scale?: number;
      life?: number;
      spin?: number;
      flatGround?: boolean;
    } = {}
  ): void {
    const slot = this._acquireBurstSlot(name);
    if (!slot) return;
    slot.mesh.position.set(wx, wy, wz);
    slot.mesh.rotation.set(0, 0, 0);
    slot.mesh.scale.setScalar(scale);
    this._setGroupAlpha(slot.mesh, 1, 0);
    this.bursts.push({
      slot,
      mesh: slot.mesh,
      vx,
      vy,
      vz,
      baseScale: scale,
      life,
      maxLife: life,
      spin,
      flatGround,
    });
  }

  private _createFighterRig(): AarenFighterRig {
    const g = new THREE.Group();

    const clawSlash = this._clone('FX_BimiClawSlash');
    clawSlash.visible = false;
    g.add(clawSlash);

    const clawSlash2 = this._clone('FX_BimiClawSlash');
    clawSlash2.visible = false;
    g.add(clawSlash2);

    const tendrilSpike = this._clone('FX_BimiTendrilSpike');
    tendrilSpike.visible = false;
    g.add(tendrilSpike);

    const shieldDome = this._clone('FX_BimiShieldDome');
    shieldDome.visible = false;
    g.add(shieldDome);

    const giantMaw = this._clone('FX_BimiGiantMaw');
    giantMaw.visible = false;
    g.add(giantMaw);

    const trampoline = this._clone('FX_BimiTrampoline');
    trampoline.visible = false;
    g.add(trampoline);

    const koglogAura = this._clone('FX_KoglogAuraRing');
    koglogAura.visible = false;
    g.add(koglogAura);

    this.root.add(g);
    return {
      group: g,
      clawSlash,
      clawSlash2,
      tendrilSpike,
      shieldDome,
      giantMaw,
      trampoline,
      koglogAura,
      shieldAlpha: 0,
      shieldScale: 0.2,
      shieldBlockPulse: 0,
      mawAlpha: 0,
      mawScale: 0.2,
      mawSpitPulse: 0,
      trampolineTimer: 0,
      trampolineMax: 0.36,
      trampolineX: 0,
      trampolineAlpha: 0,
      trampolineCompressing: false,
      koglogAlpha: 0,
      koglogScale: 0.2,
      slashAlpha: 0,
      slashScale: 0.3,
      slashTargetScale: 0.92,
      slashPosX: 0,
      slashPosY: 0.8,
      slashPosZ: 0.22,
      slashRotY: 0,
      slashRotZ: -0.25,
      slash2Alpha: 0,
      slash2Scale: 0.3,
      slash2TargetScale: 0.8,
      slash2PosX: 0,
      slash2PosY: 0.88,
      slash2PosZ: 0.24,
      slash2RotY: 0,
      slash2RotZ: 0.45,
      tendrilAlpha: 0,
      tendrilScaleX: 0.3,
      tendrilTargetScaleX: 1,
      tendrilPosX: 0,
      tendrilPosY: 0.8,
      tendrilPosZ: 0.18,
      tendrilRotY: 0,
      tendrilRotZ: 0,
    };
  }

  createBimiCompanionProp(): THREE.Group {
    const holder = new THREE.Group();
    holder.name = 'AarenBimiCompanionProp';
    const mesh = this._clone('FX_BimiCompanion');
    holder.add(mesh);

    const eyes: Array<{ mesh: THREE.Mesh; baseScaleY: number; centerY: number }> = [];
    const tails: Array<{ mesh: THREE.Mesh; baseRotZ: number; baseRotX: number }> = [];
    const bodies: THREE.Mesh[] = [];
    mesh.traverse((node) => {
      const mNode = node as THREE.Mesh;
      if (!mNode.isMesh) return;
      const part = mNode.userData?.bimiPart as string | undefined;
      const mat = mNode.material as THREE.Material | undefined;
      const matName = (mat && mat.name) || '';
      if (part === 'eye' || /BimiEye/i.test(matName)) {
        eyes.push({
          mesh: mNode,
          baseScaleY: mNode.userData.bimiBaseScaleY !== undefined ? Number(mNode.userData.bimiBaseScaleY) : 1,
          centerY: part === 'eye' ? 0 : 0.04,
        });
      } else if (part === 'tail' || /BimiViolet/i.test(matName)) {
        tails.push({
          mesh: mNode,
          baseRotZ: mNode.userData.bimiBaseRotZ !== undefined ? Number(mNode.userData.bimiBaseRotZ) : mNode.rotation.z,
          baseRotX: mNode.rotation.x,
        });
      } else if (part === 'body' || /BimiBody/i.test(matName)) {
        bodies.push(mNode);
      }
    });

    holder.userData._fadeRecords = mesh.userData._fadeRecords;
    holder.userData.bimiParts = { eyes, tails, bodies };
    this._ownedProps.push(holder);
    return holder;
  }

  createKoglogMaskProp(): THREE.Group {
    const holder = new THREE.Group();
    holder.name = 'FX_BimiKoglogMaskProp';
    const tpl = this.templates.FX_BimiKoglogMask;
    const built = this._cloneObjectWithOwnMaterials(tpl || createKoglogMaskMesh());
    holder.add(built);
    holder.userData._fadeRecords = built.userData._fadeRecords;
    this._ownedProps.push(holder);
    return holder;
  }

  private _toWorldX(px: number, C: { STAGE_WIDTH: number }): number {
    return (px - C.STAGE_WIDTH * 0.5) / PIXELS_PER_METER;
  }

  private _toWorldY(py: number, C: { GROUND_Y: number }): number {
    return (C.GROUND_Y - py) / PIXELS_PER_METER;
  }

  onEngineEvent(evt: EngineEvent, matchChars?: Record<PlayerSlot, FighterId>): void {
    this.ingestEvents([evt], CONSTANTS, matchChars || null);
  }

  ingestEvents(
    events: readonly Record<string, unknown>[],
    C: typeof CONSTANTS | { STAGE_WIDTH: number; GROUND_Y: number },
    matchChars: Record<string, string> | null = null
  ): void {
    if (!events || !C) return;
    const isAarenId = (fid: unknown): boolean => {
      if (!matchChars) return true;
      return typeof fid === 'string' && matchChars[fid] === 'aaren';
    };

    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;
      const wx = this._toWorldX(typeof ev.x === 'number' ? ev.x : C.STAGE_WIDTH * 0.5, C);
      const wy = this._toWorldY(typeof ev.y === 'number' ? ev.y : C.GROUND_Y - 80, C);
      const ownerId = (ev.ownerId || ev.attackerId) as PlayerSlot | undefined;
      const ownerRig = ownerId && this.rigs[ownerId] ? this.rigs[ownerId] : null;
      const evType = String(ev.type || '');
      const moveId = typeof ev.moveId === 'string' ? ev.moveId : '';

      if (evType === 'hit' || evType === 'block') {
        const isAarenEvent =
          isAarenId(ev.attacker) ||
          isAarenId(ev.defender) ||
          moveId.startsWith('aaren_');
        if (!isAarenEvent) continue;
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.25, {
          scale: evType === 'hit' ? 0.95 : 0.65,
          life: 0.24,
          spin: 9,
        });
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + 0.4;
          this._spawnBurst('FX_Star4', wx, wy, 0.28, {
            vx: Math.cos(a) * 1.6,
            vy: Math.sin(a) * 1.6,
            scale: 0.42,
            life: 0.26,
            spin: 12,
          });
        }
      } else if (evType === 'aaren_shield_start' || evType === 'aaren_shield_block') {
        if (evType === 'aaren_shield_block' && ownerRig) {
          ownerRig.shieldBlockPulse = 1.0;
        }
        this._spawnBurst('FX_Star4', wx, wy, 0.28, { scale: 0.65, life: 0.24, spin: 10 });
      } else if (evType === 'aaren_shield_break' || evType === 'aaren_shield_shatter') {
        if (ownerRig) {
          ownerRig.shieldBlockPulse = 1.25;
        }
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.3, { scale: 1.25, life: 0.34, spin: -11 });
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.32, {
            vx: Math.cos(a) * 2.4,
            vy: Math.sin(a) * 2.4,
            scale: 0.5,
            life: 0.32,
            spin: 14,
          });
        }
      } else if (evType === 'aaren_swallow' || evType === 'aaren_spit') {
        if (evType === 'aaren_spit' && ownerRig) {
          ownerRig.mawSpitPulse = 1.0;
        }
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.32, {
          scale: evType === 'aaren_spit' ? 1.3 : 1.1,
          life: 0.3,
          spin: evType === 'aaren_spit' ? 10 : -8,
        });
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          this._spawnBurst('FX_Star4', wx, wy, 0.3, {
            vx: Math.cos(a) * 1.9,
            vy: Math.sin(a) * 1.9,
            scale: 0.48,
            life: 0.28,
            spin: 12,
          });
        }
      } else if (evType === 'aaren_trampoline') {
        if (ownerRig) {
          ownerRig.trampolineTimer = ownerRig.trampolineMax;
          ownerRig.trampolineX = wx;
          ownerRig.trampolineCompressing = false;
          ownerRig.trampolineAlpha = 1;
        }
        this._spawnBurst('FX_ImpactBurst', wx, 0.08, 0.12, {
          scale: 0.85,
          life: 0.24,
          spin: 8,
          flatGround: true,
        });
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + 0.3;
          this._spawnBurst('FX_Star4', wx, 0.1, 0.14, {
            vx: Math.cos(a) * 1.4,
            vy: 1.5,
            scale: 0.42,
            life: 0.28,
            spin: 11,
          });
        }
      } else if (evType === 'aaren_koglog_start' || evType === 'aaren_koglog_end') {
        this._spawnBurst('FX_ImpactBurst', wx, wy, 0.3, {
          scale: evType === 'aaren_koglog_start' ? 1.55 : 1.05,
          life: 0.38,
          spin: 8,
        });
      } else if (evType === 'aaren_slow') {
        this._spawnBurst('FX_Star4', wx, wy, 0.26, {
          scale: 0.55,
          life: 0.32,
          spin: -9,
        });
      } else if (evType === 'aaren_spit_shot') {
        this._spawnBurst('FX_Star4', wx, wy, 0.28, {
          scale: 0.65,
          life: 0.2,
          spin: 11,
        });
      }
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _updateFighterRig(rig: AarenFighterRig, fighter: any, opponent: any, C: typeof CONSTANTS, t: number, frozen: boolean, dt: number): void {
    const isAaren = fighter && fighter.charId === 'aaren';
    if (!isAaren) {
      rig.group.visible = false;
      return;
    }
    rig.group.visible = true;

    const fxDt = frozen ? 0 : dt;
    const fxX = this._toWorldX(fighter.x, C);
    const fxY = this._toWorldY(fighter.y, C);
    const facing = fighter.facing >= 0 ? 1 : -1;

    const curMoveId =
      fighter.currentMove && typeof fighter.currentMove === 'object'
        ? fighter.currentMove.id
        : fighter.currentMove;
    const curStateFrame =
      typeof fighter.stateFrame === 'number' ? fighter.stateFrame : fighter.moveFrame || 0;

    const koglogTimer = fighter.extra?.aarenKoglogTimer ?? fighter.aarenKoglogTimer ?? 0;
    const koglogActive = koglogTimer > 0;
    const koglogActivating =
      fighter.state === C.STATE.ATTACK && curMoveId === 'aaren_super_koglog' && curStateFrame >= 2;
    const wantKoglog = koglogActive || koglogActivating;
    rig.koglogAlpha = expApproach(rig.koglogAlpha, wantKoglog ? 1 : 0, wantKoglog ? 20 : 12, fxDt);
    rig.koglogScale = expApproach(rig.koglogScale, wantKoglog ? 1.05 : 0.18, wantKoglog ? 18 : 11, fxDt);
    if (rig.koglogAlpha > 0.02) {
      rig.koglogAura.visible = true;
      rig.koglogAura.position.set(fxX, 0.02, 0);
      rig.koglogAura.rotation.set(0, t * 2.4, 0);
      const pulse = 1.0 + Math.sin(t * 9) * 0.07;
      rig.koglogAura.scale.setScalar(rig.koglogScale * pulse);
      this._setGroupAlpha(rig.koglogAura, rig.koglogAlpha, wantKoglog ? 0.2 : 0);
    } else {
      rig.koglogAura.visible = false;
    }

    const shieldFrames = fighter.extra?.aarenShieldFrames ?? fighter.aarenShieldFrames ?? 0;
    const wantShield =
      shieldFrames > 0 ||
      (fighter.state === C.STATE.ATTACK && curMoveId === 'aaren_special_shield');
    rig.shieldAlpha = expApproach(rig.shieldAlpha, wantShield ? 1 : 0, wantShield ? 24 : 14, fxDt);
    rig.shieldScale = expApproach(rig.shieldScale, wantShield ? 1 : 0.16, wantShield ? 22 : 13, fxDt);
    if (!frozen && fxDt > 0) {
      rig.shieldBlockPulse *= Math.exp(-12 * fxDt);
    }
    if (rig.shieldAlpha > 0.02) {
      rig.shieldDome.visible = true;
      rig.shieldDome.position.set(fxX + facing * 0.28, fxY + 0.78, 0.16);
      rig.shieldDome.rotation.set(0, facing < 0 ? Math.PI : 0, Math.sin(t * 14) * 0.04);
      const sPulse = 1.0 + Math.sin(t * 16) * 0.04 + rig.shieldBlockPulse * 0.22;
      rig.shieldDome.scale.setScalar(rig.shieldScale * sPulse);
      this._setGroupAlpha(rig.shieldDome, rig.shieldAlpha, rig.shieldBlockPulse * 1.1);
    } else {
      rig.shieldDome.visible = false;
    }

    const isTramp =
      fighter.state === C.STATE.ATTACK && curMoveId === 'aaren_special_trampoline';
    if (isTramp) {
      rig.trampolineX = fxX;
      rig.trampolineTimer = rig.trampolineMax;
      rig.trampolineCompressing = true;
      rig.trampolineAlpha = expApproach(rig.trampolineAlpha, 1, 30, fxDt);
    } else if (rig.trampolineTimer > 0) {
      rig.trampolineCompressing = false;
      if (!frozen && fxDt > 0) {
        rig.trampolineTimer = Math.max(0, rig.trampolineTimer - fxDt);
      }
      const lifeRatio = rig.trampolineTimer / rig.trampolineMax;
      rig.trampolineAlpha = lifeRatio > 0.35 ? 1 : lifeRatio / 0.35;
    } else {
      rig.trampolineAlpha = 0;
    }

    if (rig.trampolineAlpha > 0.02) {
      rig.trampoline.visible = true;
      rig.trampoline.position.set(rig.trampolineX, 0.02, 0.06);
      if (rig.trampolineCompressing) {
        const comp = Math.sin(Math.min(1, curStateFrame / 4) * Math.PI * 0.5);
        const xz = 0.45 + comp * 0.78;
        const y = Math.max(0.45, 0.95 - comp * 0.4);
        rig.trampoline.scale.set(xz, y, xz);
      } else {
        const u = 1 - rig.trampolineTimer / rig.trampolineMax;
        const springWave = Math.sin(u * Math.PI * 3.0) * Math.exp(-u * 4.2);
        const shrink = u > 0.55 ? (1 - u) / 0.45 : 1;
        const y = Math.max(0.18, (1.1 + springWave * 0.58) * shrink);
        const xz = Math.max(0.18, (1.06 - springWave * 0.16) * (0.25 + 0.75 * shrink));
        rig.trampoline.scale.set(xz, y, xz);
      }
      this._setGroupAlpha(rig.trampoline, rig.trampolineAlpha, 0);
    } else {
      rig.trampoline.visible = false;
    }

    const oppSwallowed = Boolean(
      opponent &&
        opponent.state === C.STATE.SWALLOWED &&
        (opponent.swallowOwnerId || opponent.swallowBy) === fighter.id
    );
    const isBiting =
      fighter.state === C.STATE.ATTACK && curMoveId === 'aaren_counter_bite';
    const wantMaw = oppSwallowed || isBiting;
    rig.mawAlpha = expApproach(rig.mawAlpha, wantMaw ? 1 : 0, wantMaw ? 24 : 13, fxDt);
    rig.mawScale = expApproach(rig.mawScale, wantMaw ? 1 : 0.18, wantMaw ? 22 : 12, fxDt);
    if (!frozen && fxDt > 0) {
      rig.mawSpitPulse *= Math.exp(-10 * fxDt);
    }
    if (rig.mawAlpha > 0.02) {
      rig.giantMaw.visible = true;
      rig.giantMaw.position.set(fxX + facing * (oppSwallowed ? 0.2 : 0.45), fxY + 0.85, 0.28);
      rig.giantMaw.rotation.set(0, facing < 0 ? Math.PI * 0.12 : -Math.PI * 0.12, Math.sin(t * 18) * 0.08);
      const chomp = (oppSwallowed ? 1.12 + Math.sin(t * 22) * 0.1 : 1.02) * rig.mawScale;
      rig.giantMaw.scale.set(
        chomp * (1 + rig.mawSpitPulse * 0.18),
        chomp * (1 + rig.mawSpitPulse * 0.36),
        chomp
      );
      this._setGroupAlpha(rig.giantMaw, rig.mawAlpha, rig.mawSpitPulse * 0.8);
    } else {
      rig.giantMaw.visible = false;
    }

    let wantSlash = false;
    let wantSlash2 = false;
    let wantTendril = false;

    if (fighter.state === C.STATE.ATTACK && curMoveId) {
      const move =
        fighter.currentMove && typeof fighter.currentMove === 'object'
          ? fighter.currentMove
          : AAREN_MOVES[curMoveId] || null;
      const bv = move && move.bimiVisual;
      const startup = (move && move.startup) || 4;
      const active = (move && move.active) || 4;
      const inBloom =
        move &&
        curStateFrame >= Math.max(1, startup - 1) &&
        curStateFrame <= startup + active + 3;
      if (bv && inBloom) {
        const reachM = Math.max(0.65, (bv.reach || 100) / PIXELS_PER_METER);
        const tipOffsetY = -((bv.tipY != null ? bv.tipY : -90) / PIXELS_PER_METER);
        const st = bv.style || 'claw';
        if (
          st.includes('tendril') ||
          st === 'embrace_snare' ||
          st === 'koglog_lance' ||
          st === 'koglog_wave_low'
        ) {
          wantTendril = true;
          rig.tendrilPosX = fxX + facing * 0.25;
          rig.tendrilPosY = fxY + tipOffsetY;
          rig.tendrilPosZ = 0.18;
          rig.tendrilRotY = facing < 0 ? Math.PI : 0;
          rig.tendrilRotZ = st.includes('low') ? -0.14 : 0;
          rig.tendrilTargetScaleX = reachM / 1.15;
        } else if (
          st !== 'shield_dome' &&
          st !== 'trampoline' &&
          st !== 'giant_maw' &&
          st !== 'counter_stance' &&
          st !== 'spit_orb' &&
          st !== 'koglog_burst'
        ) {
          wantSlash = true;
          rig.slashPosX = fxX + facing * (reachM * 0.45);
          rig.slashPosY = fxY + tipOffsetY;
          rig.slashPosZ = 0.22;
          rig.slashRotY = facing < 0 ? Math.PI : 0;
          rig.slashRotZ = st.includes('up') ? 1.15 : st.includes('air') ? -0.6 : -0.25;
          rig.slashTargetScale = bv.form === 'koglog' ? 1.25 : 0.92;

          if (st === 'claw_double' || st === 'claw_finisher' || bv.form === 'koglog') {
            wantSlash2 = true;
            rig.slash2PosX = fxX + facing * (reachM * 0.5);
            rig.slash2PosY = fxY + tipOffsetY + 0.08;
            rig.slash2PosZ = 0.24;
            rig.slash2RotY = facing < 0 ? Math.PI : 0;
            rig.slash2RotZ = 0.45;
            rig.slash2TargetScale = bv.form === 'koglog' ? 1.1 : 0.8;
          }
        }
      }
    }

    rig.slashAlpha = expApproach(rig.slashAlpha, wantSlash ? 1 : 0, wantSlash ? 34 : 18, fxDt);
    rig.slashScale = expApproach(rig.slashScale, wantSlash ? rig.slashTargetScale : 0.25, wantSlash ? 30 : 18, fxDt);
    if (rig.slashAlpha > 0.03) {
      rig.clawSlash.visible = true;
      rig.clawSlash.position.set(rig.slashPosX, rig.slashPosY, rig.slashPosZ);
      rig.clawSlash.rotation.set(0, rig.slashRotY, rig.slashRotZ);
      rig.clawSlash.scale.setScalar(rig.slashScale);
      this._setGroupAlpha(rig.clawSlash, rig.slashAlpha, 0);
    } else {
      rig.clawSlash.visible = false;
    }

    rig.slash2Alpha = expApproach(rig.slash2Alpha, wantSlash2 ? 1 : 0, wantSlash2 ? 32 : 18, fxDt);
    rig.slash2Scale = expApproach(rig.slash2Scale, wantSlash2 ? rig.slash2TargetScale : 0.25, wantSlash2 ? 28 : 18, fxDt);
    if (rig.slash2Alpha > 0.03) {
      rig.clawSlash2.visible = true;
      rig.clawSlash2.position.set(rig.slash2PosX, rig.slash2PosY, rig.slash2PosZ);
      rig.clawSlash2.rotation.set(0, rig.slash2RotY, rig.slash2RotZ);
      rig.clawSlash2.scale.setScalar(rig.slash2Scale);
      this._setGroupAlpha(rig.clawSlash2, rig.slash2Alpha, 0);
    } else {
      rig.clawSlash2.visible = false;
    }

    rig.tendrilAlpha = expApproach(rig.tendrilAlpha, wantTendril ? 1 : 0, wantTendril ? 32 : 16, fxDt);
    rig.tendrilScaleX = expApproach(
      rig.tendrilScaleX,
      wantTendril ? rig.tendrilTargetScaleX : 0.2,
      wantTendril ? 28 : 16,
      fxDt
    );
    if (rig.tendrilAlpha > 0.03) {
      rig.tendrilSpike.visible = true;
      rig.tendrilSpike.position.set(rig.tendrilPosX, rig.tendrilPosY, rig.tendrilPosZ);
      rig.tendrilSpike.rotation.set(0, rig.tendrilRotY, rig.tendrilRotZ);
      rig.tendrilSpike.scale.set(
        rig.tendrilScaleX,
        0.4 + 0.65 * rig.tendrilAlpha,
        0.4 + 0.65 * rig.tendrilAlpha
      );
      this._setGroupAlpha(rig.tendrilSpike, rig.tendrilAlpha, 0);
    } else {
      rig.tendrilSpike.visible = false;
    }
  }

  update(dt: number, state: CharacterFXUpdateContext): void;
  update(engine: unknown, actors: Record<string, unknown>, dt: number, C: typeof CONSTANTS): void;
  update(
    arg1: number | unknown,
    arg2: CharacterFXUpdateContext | Record<string, unknown>,
    arg3?: number,
    arg4?: typeof CONSTANTS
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
    _actors: Record<string, unknown>,
    dt: number,
    C: typeof CONSTANTS
  ): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const engine = engineAny as any;
    if (!engine || !C) return;
    const stepDt = dt == null ? 1 / 60 : dt;
    const frozen = (engine.hitstopFrames || 0) > 0 || (engine.superFlashFrames || 0) > 0;
    if (!frozen) {
      this._time += stepDt;
    }
    const t = this._time;

    this._updateFighterRig(this.rigs.p1, engine.p1, engine.p2, C, t, frozen, stepDt);
    this._updateFighterRig(this.rigs.p2, engine.p2, engine.p1, C, t, frozen, stepDt);

    const projectiles = engine.projectiles;
    let spitIdx = 0;
    if (projectiles) {
      for (let i = 0; i < projectiles.length && spitIdx < this._spitPool.length; i++) {
        const p = projectiles[i];
        if (!p || p.kind !== 'aaren_spit') continue;
        const orb = this._spitPool[spitIdx++];
        orb.visible = true;
        orb.position.set(this._toWorldX(p.x, C), this._toWorldY(p.y, C), 0.16);
        orb.rotation.set(t * 7, p.facing < 0 ? Math.PI : 0, t * 5);
        const pulse = 1 + Math.sin(t * 18 + spitIdx) * 0.08;
        orb.scale.setScalar(pulse);
      }
    }
    for (let i = spitIdx; i < this._spitPool.length; i++) {
      this._spitPool[i].visible = false;
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      if (!frozen) {
        b.life -= stepDt;
        b.mesh.position.x += b.vx * stepDt;
        b.mesh.position.y += b.vy * stepDt;
        b.mesh.position.z += b.vz * stepDt;
        b.vx *= 0.92;
        b.vy *= 0.92;
        if (b.flatGround) {
          b.mesh.rotation.y += b.spin * stepDt;
        } else {
          b.mesh.rotation.z += b.spin * stepDt;
        }
      }
      if (b.life <= 0) {
        this._releaseBurstSlot(b.slot);
        this.bursts.splice(i, 1);
        continue;
      }
      const prog = 1 - b.life / b.maxLife;
      const sc = b.baseScale * (prog < 0.22 ? 0.5 + (prog / 0.22) * 0.7 : (1 - prog) / 0.78);
      b.mesh.scale.setScalar(Math.max(0.01, sc));
      if (prog > 0.6) {
        this._setGroupAlpha(b.mesh, Math.max(0, (1 - prog) / 0.4), 0);
      }
    }
  }

  reset(): void {
    for (const b of this.bursts) {
      this._releaseBurstSlot(b.slot);
    }
    this.bursts.length = 0;
    for (const orb of this._spitPool) {
      orb.visible = false;
    }
    for (const rig of Object.values(this.rigs)) {
      rig.group.visible = false;
    }
  }

  dispose(): void {
    disposeObject3DTree(
      this.root,
      this._ownedProps,
      [this.templates],
      undefined,
      undefined,
      this.scene
    );
    this._ownedProps.length = 0;
    this.bursts.length = 0;
    this._burstPools = Object.create(null);
    this._spitPool.length = 0;
  }
}
