import * as THREE from 'three';
import { Assets, CharacterRole } from './assets';
import { createMariniereTexture } from './textures';
import { FishSpecies } from './types';

let sharedMariniereTex: THREE.CanvasTexture | null = null;
function getMariniereTex(): THREE.CanvasTexture {
  if (!sharedMariniereTex) {
    sharedMariniereTex = createMariniereTexture();
  }
  return sharedMariniereTex;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

export interface FishermanAppearance {
  role?: CharacterRole;
  jacketColor?: number;
  hatColor?: number;
  pantsColor?: number;
  beardColor?: number;
  apron?: boolean;
}

function buildFallbackProceduralFish(species: FishSpecies, scale: number): THREE.Group {
  const group = new THREE.Group();
  const len = 0.42 * species.elongated * scale;
  const height = 0.16 * scale;
  const width = 0.085 * scale;

  const bodyMat = new THREE.MeshStandardMaterial({ color: species.bodyColor, roughness: 0.3, metalness: 0.3 });
  const finMat = new THREE.MeshStandardMaterial({ color: species.finColor, roughness: 0.5, side: THREE.DoubleSide });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), bodyMat);
  body.scale.set(width, height, len);
  group.add(body);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0);
  tailShape.lineTo(-0.16 * scale, 0.12 * scale);
  tailShape.lineTo(-0.07 * scale, 0);
  tailShape.lineTo(-0.16 * scale, -0.12 * scale);
  tailShape.closePath();
  const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), finMat);
  tail.rotation.y = Math.PI / 2;
  tail.position.z = -len * 0.48;
  group.add(tail);

  return group;
}

export function createFish3DMesh(
  species: FishSpecies,
  scale = 1.0,
  animMode: 'swim_fast' | 'swim_normal' | 'static' = 'static'
): THREE.Group {
  const container = new THREE.Group();
  const desiredLength = (0.36 + species.elongated * 0.24) * scale;

  const mountGlb = (): boolean => {
    const inst = Assets.instantiateFish(species.id, desiredLength, animMode);
    if (!inst) return false;
    container.clear();
    container.add(inst.group);
    if (inst.updateAnim) {
      container.userData.updateAnim = inst.updateAnim;
    }
    return true;
  };

  if (!mountGlb()) {
    container.add(buildFallbackProceduralFish(species, scale));
    Assets.onReady(() => {
      mountGlb();
    });
  }

  return container;
}

/**
 * Creates a real 3D Carabine.glb mesh (with fallback until GLB finishes loading).
 * Oriented so barrel points along -Z and +Y is up.
 */
export function createRifle3DMesh(scale = 1.0): THREE.Group {
  const container = new THREE.Group();

  const mountGlb = (): boolean => {
    const inst = Assets.instantiateRifle(scale);
    if (!inst) return false;
    container.clear();
    container.add(inst);
    return true;
  };

  if (!mountGlb()) {
    // Clean wood & steel fallback for the first ~100ms
    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.045 * scale, 0.09 * scale, 0.48 * scale),
      new THREE.MeshStandardMaterial({ color: 0x6c3f1d, roughness: 0.65 })
    );
    stock.position.set(0, -0.02 * scale, 0.06 * scale);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012 * scale, 0.015 * scale, 0.78 * scale, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.8 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03 * scale, -0.36 * scale);
    container.add(stock, barrel);

    Assets.onReady(() => {
      mountGlb();
    });
  }

  return container;
}

/**
 * Creates a real 3D Sabre.glb mesh oriented with hilt at (0,0,0), blade along +Y, and sharp edge facing -Z!
 */
export function createSabre3DMesh(scale = 1.0): THREE.Group {
  const container = new THREE.Group();

  const mountGlb = (): boolean => {
    const inst = Assets.instantiateSabre(scale);
    if (!inst) return false;
    // Sabre.glb has blade edge along X and flat in XY; rotate -90° around Y so cutting edge faces forward (-Z)!
    inst.rotation.y = -Math.PI / 2;
    container.clear();
    container.add(inst);
    return true;
  };

  if (!mountGlb()) {
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016 * scale, 0.018 * scale, 0.15 * scale, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.7 })
    );
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(0.03 * scale, 0.018 * scale, 0.13 * scale),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.85 })
    );
    guard.position.y = 0.08 * scale;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.008 * scale, 0.64 * scale, 0.036 * scale),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.92 })
    );
    blade.position.y = 0.4 * scale;
    container.add(grip, guard, blade);

    Assets.onReady(() => {
      mountGlb();
    });
  }

  return container;
}

export class FishermanModel {
  public readonly root = new THREE.Group();
  public crewRodTip: THREE.Object3D | null = null;

  private glbMounted = false;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeActionName = '';
  private headBone: THREE.Object3D | null = null;
  private chestBone: THREE.Object3D | null = null;
  private handRBone: THREE.Object3D | null = null;

  // Saved clean animation quaternions so manual steering tilt NEVER accumulates!
  private readonly savedHeadQuat = new THREE.Quaternion();
  private readonly savedChestQuat = new THREE.Quaternion();
  private hasSavedPose = false;
  private readonly tempSteerQuat = new THREE.Quaternion();

  private wantsCrewRod = false;
  private waveCycleTimer = 4.0;
  private isWaving = false;
  private readonly fallbackGroup = new THREE.Group();

  constructor(opts: FishermanAppearance = {}) {
    const role: CharacterRole = opts.role ?? 'captain';
    this.buildFallbackFigure(opts);

    const tryMount = (): void => {
      const inst = Assets.instantiateCharacter(role);
      if (!inst) {
        if (!this.fallbackGroup.parent) this.root.add(this.fallbackGroup);
        return;
      }

      this.fallbackGroup.removeFromParent();
      this.root.add(inst.model);
      this.glbMounted = true;

      inst.model.traverse((node) => {
        if (node.name === 'Head') this.headBone = node;
        if (node.name === 'Chest' || node.name === 'Torso') this.chestBone = node;
        if (node.name === 'Hand.R' || node.name === 'HandR') this.handRBone = node;
      });

      this.mixer = new THREE.AnimationMixer(inst.model);
      inst.clips.forEach((clip, name) => {
        const action = this.mixer!.clipAction(clip);
        this.actions.set(name, action);
      });

      if (
        role === 'captain' ||
        role === 'fishmonger' ||
        role === 'heloise' ||
        role === 'camille' ||
        role === 'archibald' ||
        role === 'victor'
      ) {
        this.playClip('Idle_Neutral', 0.2);
      } else {
        this.playClip('Idle_Sword', 0.2);
      }

      this.mixer.update(0.01);
      if (this.headBone) this.savedHeadQuat.copy(this.headBone.quaternion);
      if (this.chestBone) this.savedChestQuat.copy(this.chestBone.quaternion);
      this.hasSavedPose = true;

      if (this.wantsCrewRod) {
        this.mountRodOnGlbHand();
      }
    };

    if (Assets.isLoaded()) {
      tryMount();
    } else {
      Assets.onReady(tryMount);
    }
  }

  private playClip(name: string, fadeSec = 0.25): void {
    if (!this.mixer || this.activeActionName === name) return;
    const next = this.actions.get(name) ?? this.actions.get('Idle_Neutral');
    if (!next) return;

    const prev = this.actions.get(this.activeActionName);
    next.reset().fadeIn(fadeSec).play();
    if (prev && prev !== next) {
      prev.fadeOut(fadeSec);
    }
    this.activeActionName = name;
  }

  private buildFallbackFigure(opts: FishermanAppearance): void {
    const jacketMat = new THREE.MeshStandardMaterial({ color: opts.jacketColor ?? 0xeab308, roughness: 0.45 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pantsColor ?? 0x1e293b, roughness: 0.6 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
    const mariniereMat = new THREE.MeshStandardMaterial({ map: getMariniereTex(), roughness: 0.75 });

    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.9, 10), pantsMat);
    legs.position.y = 0.45;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.54, 12), jacketMat);
    torso.position.y = 1.17;
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.46, 0.24), mariniereMat);
    shirt.position.set(0, 1.18, 0.08);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), skinMat);
    head.position.y = 1.58;
    this.fallbackGroup.add(legs, torso, shirt, head);
  }

  public attachCrewRod(): void {
    this.wantsCrewRod = true;
    if (this.glbMounted) {
      this.mountRodOnGlbHand();
    }
  }

  private mountRodOnGlbHand(): void {
    const rodGroup = new THREE.Group();
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.5 });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.85 });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.38, 8), corkMat);
    handle.rotation.x = Math.PI / 2;
    rodGroup.add(handle);

    const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.013, 1.9, 8), rodMat);
    blank.rotation.x = Math.PI / 2;
    blank.position.z = 1.08;
    rodGroup.add(blank);

    const tip = new THREE.Object3D();
    tip.position.set(0, 0, 2.02);
    rodGroup.add(tip);
    this.crewRodTip = tip;

    if (this.handRBone) {
      rodGroup.scale.setScalar(0.01);
      rodGroup.rotation.set(Math.PI * 0.45, 0, 0);
      this.handRBone.add(rodGroup);
    } else {
      rodGroup.position.set(0.24, 1.05, 0.25);
      rodGroup.rotation.x = -0.45;
      this.root.add(rodGroup);
    }
  }

  public setHelmPose(steerInput: number, _time: number, dt = 0.016): void {
    if (!this.mixer) return;

    // 1. Restore pure animation quaternion before mixer step so offsets NEVER accumulate!
    if (this.hasSavedPose) {
      if (this.headBone) this.headBone.quaternion.copy(this.savedHeadQuat);
      if (this.chestBone) this.chestBone.quaternion.copy(this.savedChestQuat);
    }

    this.playClip('Idle_Neutral', 0.25);
    this.mixer.update(dt);

    // 2. Save clean mixer pose, then apply tiny bounded ±8° look into turn (never spins!)
    if (this.headBone) {
      this.savedHeadQuat.copy(this.headBone.quaternion);
      const clampedYaw = THREE.MathUtils.clamp(-steerInput * 0.14, -0.16, 0.16);
      this.tempSteerQuat.setFromAxisAngle(Y_AXIS, clampedYaw);
      this.headBone.quaternion.multiply(this.tempSteerQuat);
    }
    if (this.chestBone) {
      this.savedChestQuat.copy(this.chestBone.quaternion);
      const clampedChestYaw = THREE.MathUtils.clamp(-steerInput * 0.06, -0.07, 0.07);
      this.tempSteerQuat.setFromAxisAngle(Y_AXIS, clampedChestYaw);
      this.chestBone.quaternion.multiply(this.tempSteerQuat);
    }
    this.hasSavedPose = true;
  }

  public setCrewFishingPose(_time: number, seed: number, dt = 0.016): void {
    if (this.mixer) {
      this.playClip('Idle_Sword', 0.3);
      this.mixer.update(dt * (0.85 + (seed % 3) * 0.1));
    }
  }

  public updateFishmongerIdle(dt: number): void {
    if (!this.mixer) return;
    this.waveCycleTimer -= dt;
    if (this.waveCycleTimer <= 0) {
      if (!this.isWaving && this.actions.has('Wave')) {
        this.isWaving = true;
        this.waveCycleTimer = 2.2;
        this.playClip('Wave', 0.25);
      } else {
        this.isWaving = false;
        this.waveCycleTimer = 5.5;
        this.playClip('Idle_Neutral', 0.3);
      }
    }
    this.mixer.update(dt);
  }
}

export interface RifleAnimParams {
  adsAmount: number; // 0 = hip, 1 = iron sights centered
  recoilAmount: number; // 0..1 firing kick
  reloadProgress: number; // -1 when not reloading, 0..1 during reload!
  muzzleFlashAlpha: number; // 0..1
}

export interface SabreAnimParams {
  drawProgress: number; // 0..1 unsheathe raise
  slashProgress: number; // -1 when idle, 0..1 during slash attack
  slashDir: 1 | -1; // alternates slash direction for lively swordplay
}

// First-Person ViewModel (Rod, Carabine Rifle, Sabre Cutlass, or Held 3D Fish)
export class FirstPersonViewModel {
  public readonly group = new THREE.Group();
  private readonly rodAssembly = new THREE.Group();
  private readonly rifleAssembly = new THREE.Group();
  private readonly sabreAssembly = new THREE.Group();
  private readonly sabreTrailMesh: THREE.Mesh;
  private readonly heldFishHolder = new THREE.Group();

  // Rod parts
  private readonly reelCrank: THREE.Group;
  private readonly rodBlankMesh: THREE.Mesh;
  private rodBendAmount = 0;
  private rodSidePull = 0;
  private readonly rodCurvePoints = [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.03, -0.45),
    new THREE.Vector3(0, 0.07, -0.95),
    new THREE.Vector3(0, 0.11, -1.45),
    new THREE.Vector3(0, 0.15, -1.92)
  ];
  public readonly rodTipLocal = new THREE.Vector3(0, 0.15, -1.92);

  // Rifle parts & reload animation sub-assemblies
  private readonly boltGroup = new THREE.Group();
  private readonly leftSupportArm = new THREE.Group();
  private readonly reloadCartridge = new THREE.Group();
  private readonly muzzleFlashMesh: THREE.Mesh;
  private readonly muzzleLight: THREE.PointLight;
  public readonly muzzleLocal = new THREE.Vector3(0, 0.095, -0.64);
  public readonly breechLocal = new THREE.Vector3(0.035, 0.105, -0.06);

  constructor() {
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.4, depthTest: true });
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
    const corkMat = new THREE.MeshStandardMaterial({ color: 0xd4a373, roughness: 0.88 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.28, metalness: 0.8 });

    // 1. FISHING ROD ASSEMBLY
    this.rodAssembly.position.set(0.32, -0.31, -0.42);
    this.group.add(this.rodAssembly);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.36, 12), jacketMat);
    sleeve.rotation.set(1.15, 0.22, -0.18);
    sleeve.position.set(0.06, -0.11, 0.2);
    this.rodAssembly.add(sleeve);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.054, 0.04, 12), cuffMat);
    cuff.rotation.set(1.15, 0.22, -0.18);
    cuff.position.set(0.02, -0.03, 0.05);
    this.rodAssembly.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 10), skinMat);
    hand.scale.set(0.9, 0.9, 1.2);
    this.rodAssembly.add(hand);

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.42, 12), corkMat);
    grip.rotation.x = Math.PI / 2;
    grip.position.set(0, 0.01, 0.04);
    this.rodAssembly.add(grip);

    const reelStem = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.055, 0.024), metalMat);
    reelStem.position.set(0, -0.032, -0.08);
    this.rodAssembly.add(reelStem);

    const reelSpool = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.055, 14), metalMat);
    reelSpool.rotation.x = Math.PI / 2;
    reelSpool.position.set(0, -0.062, -0.09);
    this.rodAssembly.add(reelSpool);

    this.reelCrank = new THREE.Group();
    this.reelCrank.position.set(-0.032, -0.062, -0.09);
    const crankArm = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.055, 0.01), metalMat);
    crankArm.position.y = 0.024;
    const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.026, 8), corkMat);
    crankKnob.rotation.z = Math.PI / 2;
    crankKnob.position.set(-0.014, 0.048, 0);
    this.reelCrank.add(crankArm, crankKnob);
    this.rodAssembly.add(this.reelCrank);

    const curve = new THREE.CatmullRomCurve3(this.rodCurvePoints);
    this.rodBlankMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.0085, 8, false), darkSteelMat);
    this.rodAssembly.add(this.rodBlankMesh);

    // 2. CARABINE RIFLE ASSEMBLY (Real PBR Carabine.glb + Bolt Action + Left/Right Hands + Brass Cartridge + Muzzle Flash)
    this.rifleAssembly.position.set(0.22, -0.23, -0.38);
    this.rifleAssembly.visible = false;
    this.group.add(this.rifleAssembly);

    const glbRifle = createRifle3DMesh(1.0);
    this.rifleAssembly.add(glbRifle);

    // Animated Bolt-Action Cylinder & Handle on the receiver
    this.boltGroup.position.set(0.022, 0.102, -0.06);
    const boltBody = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 10), metalMat);
    boltBody.rotation.x = Math.PI / 2;
    const boltStem = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.045, 8), metalMat);
    boltStem.rotation.z = Math.PI / 2;
    boltStem.position.set(0.022, 0, 0.025);
    const boltKnob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), darkSteelMat);
    boltKnob.position.set(0.044, 0, 0.025);
    this.boltGroup.add(boltBody, boltStem, boltKnob);
    this.rifleAssembly.add(this.boltGroup);

    // Right Trigger Hand & Yellow Sleeve
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), skinMat);
    rHand.scale.set(0.85, 0.9, 1.15);
    rHand.position.set(0.008, -0.055, 0.06);
    const rSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.3, 10), jacketMat);
    rSleeve.rotation.set(1.25, 0.18, -0.1);
    rSleeve.position.set(0.04, -0.11, 0.21);
    this.rifleAssembly.add(rHand, rSleeve);

    // Left Forend Support Arm & Hand (Animates to load fresh brass cartridge during reload!)
    this.leftSupportArm.position.set(-0.012, 0.025, -0.28);
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 10), skinMat);
    lHand.scale.set(0.9, 0.85, 1.15);
    const lSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.34, 10), jacketMat);
    lSleeve.rotation.set(1.12, -0.45, 0.28);
    lSleeve.position.set(-0.09, -0.11, 0.16);
    const lCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.048, 0.035, 10), cuffMat);
    lCuff.rotation.set(1.12, -0.45, 0.28);
    lCuff.position.set(-0.025, -0.03, 0.04);
    this.leftSupportArm.add(lHand, lSleeve, lCuff);

    // Brass & Copper Cartridge held by Left Hand during reload!
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.22, metalness: 0.9 });
    const copperMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.28, metalness: 0.85 });
    const casing = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.007, 0.046, 10), brassMat);
    casing.rotation.x = Math.PI / 2;
    const bulletTip = new THREE.Mesh(new THREE.ConeGeometry(0.0065, 0.022, 10), copperMat);
    bulletTip.rotation.x = -Math.PI / 2;
    bulletTip.position.z = -0.034;
    this.reloadCartridge.add(casing, bulletTip);
    this.reloadCartridge.position.set(0.02, 0.035, 0);
    this.reloadCartridge.visible = false;
    this.leftSupportArm.add(this.reloadCartridge);
    this.rifleAssembly.add(this.leftSupportArm);

    // Muzzle Flash Star + PointLight
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.muzzleFlashMesh = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 6), flashMat);
    this.muzzleFlashMesh.rotation.x = -Math.PI / 2;
    this.muzzleFlashMesh.position.set(0, 0.095, -0.72);
    this.rifleAssembly.add(this.muzzleFlashMesh);

    this.muzzleLight = new THREE.PointLight(0xffb703, 0, 7);
    this.muzzleLight.position.set(0, 0.1, -0.7);
    this.rifleAssembly.add(this.muzzleLight);

    // 3. HELD FISH INSPECT HOLDER
    this.heldFishHolder.position.set(0.24, -0.22, -0.62);
    this.heldFishHolder.visible = false;
    this.group.add(this.heldFishHolder);

    // 4. SABRE CUTLASS ASSEMBLY ([V] Sidearm)
    this.sabreAssembly.position.set(0.28, -0.29, -0.44);
    this.sabreAssembly.visible = false;
    this.group.add(this.sabreAssembly);

    const sHand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 10), skinMat);
    sHand.scale.set(0.92, 0.95, 1.12);
    const sSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.34, 10), jacketMat);
    sSleeve.rotation.set(1.18, 0.2, -0.15);
    sSleeve.position.set(0.05, -0.12, 0.19);
    const sCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.052, 0.038, 10), cuffMat);
    sCuff.rotation.set(1.18, 0.2, -0.15);
    sCuff.position.set(0.015, -0.035, 0.045);
    const sabreMesh = createSabre3DMesh(0.95);
    sabreMesh.position.set(0, 0.02, -0.01);
    sabreMesh.rotation.set(-0.34, 0.08, 0.12);
    this.sabreAssembly.add(sHand, sSleeve, sCuff, sabreMesh);

    // Glowing Crescent Steel Slash Trail Ribbon during attacks!
    const trailGeo = new THREE.RingGeometry(0.32, 0.48, 22, 1, -0.4, 2.05);
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    this.sabreTrailMesh = new THREE.Mesh(trailGeo, trailMat);
    this.sabreTrailMesh.position.set(0, -0.04, -0.52);
    this.sabreTrailMesh.visible = false;
    this.group.add(this.sabreTrailMesh);
  }

  public showRod(): void {
    this.rodAssembly.visible = true;
    this.rifleAssembly.visible = false;
    this.sabreAssembly.visible = false;
    this.sabreTrailMesh.visible = false;
    this.heldFishHolder.visible = false;
  }

  public showRifle(): void {
    this.rodAssembly.visible = false;
    this.rifleAssembly.visible = true;
    this.sabreAssembly.visible = false;
    this.sabreTrailMesh.visible = false;
    this.heldFishHolder.visible = false;
  }

  public showSabre(): void {
    this.rodAssembly.visible = false;
    this.rifleAssembly.visible = false;
    this.sabreAssembly.visible = true;
    this.heldFishHolder.visible = false;
  }

  public showHeldFish(species: FishSpecies | null): void {
    this.rodAssembly.visible = false;
    this.rifleAssembly.visible = false;
    this.sabreAssembly.visible = false;
    this.sabreTrailMesh.visible = false;
    this.heldFishHolder.clear();
    if (!species) {
      this.heldFishHolder.visible = false;
      return;
    }
    const mesh = createFish3DMesh(species, 0.65, 'static');
    mesh.rotation.y = -Math.PI / 2.2;
    mesh.rotation.z = 0.1;
    this.heldFishHolder.add(mesh);
    this.heldFishHolder.visible = true;
  }

  public update(
    dt: number,
    time: number,
    moveSpeed: number,
    castCharge: number,
    castAnimTimer: number,
    bendTarget: number,
    sidePullTarget: number,
    isReeling: boolean,
    rifleAnim?: RifleAnimParams,
    sabreAnim?: SabreAnimParams
  ): void {
    const speedRatio = Math.min(1.45, moveSpeed / 4.2);
    const bobFreq = moveSpeed > 6.2 ? 11.5 : 7.5;
    const bobX = Math.cos(time * bobFreq) * 0.009 * speedRatio;
    const bobY = Math.abs(Math.sin(time * bobFreq)) * 0.014 * speedRatio;

    // Update Rod if visible
    if (this.rodAssembly.visible) {
      this.rodBendAmount = THREE.MathUtils.lerp(this.rodBendAmount, bendTarget, Math.min(1, dt * 9));
      this.rodSidePull = THREE.MathUtils.lerp(this.rodSidePull, sidePullTarget, Math.min(1, dt * 7));

      if (Math.abs(this.rodBendAmount) > 0.002 || Math.abs(bendTarget - this.rodBendAmount) > 0.002) {
        const b = this.rodBendAmount;
        const s = this.rodSidePull;
        this.rodCurvePoints[0].set(0, 0.01, -0.14);
        this.rodCurvePoints[1].set(s * 0.04, 0.04 - b * 0.04, -0.55);
        this.rodCurvePoints[2].set(s * 0.11, 0.08 - b * 0.14, -1.02);
        this.rodCurvePoints[3].set(s * 0.22, 0.12 - b * 0.32, -1.48 + b * 0.08);
        this.rodCurvePoints[4].set(s * 0.35, 0.16 - b * 0.56, -1.9 + b * 0.22);

        this.rodTipLocal.copy(this.rodCurvePoints[4]);
        const newGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(this.rodCurvePoints), 18, 0.0075, 7, false);
        this.rodBlankMesh.geometry.dispose();
        this.rodBlankMesh.geometry = newGeo;
      }

      let pitchOffset = 0;
      if (castCharge > 0) {
        pitchOffset = castCharge * 0.58;
      } else if (castAnimTimer > 0) {
        pitchOffset = -Math.sin(castAnimTimer * Math.PI) * 0.48;
      }

      this.rodAssembly.position.set(0.32 + bobX, -0.31 - bobY, -0.42);
      this.rodAssembly.rotation.set(0.18 + pitchOffset, 0.12 - this.rodSidePull * 0.12, 0);

      if (isReeling) {
        this.reelCrank.rotation.x += dt * 18.0;
      }
    }

    // Update Carabine Rifle if visible
    if (this.rifleAssembly.visible && rifleAnim) {
      const ads = rifleAnim.adsAmount;
      const rec = rifleAnim.recoilAmount;
      const swayScale = 1.0 - ads * 0.82;

      // Base hip vs Exact Iron-Sight ADS position (calibrated so white reticle dot sits dead-center inside hexagonal sight ring!)
      const baseX = THREE.MathUtils.lerp(0.22, 0.0, ads) + bobX * swayScale;
      const baseY = THREE.MathUtils.lerp(-0.23, -0.167, ads) - bobY * swayScale;
      const baseZ = THREE.MathUtils.lerp(-0.38, -0.26, ads) + rec * 0.11;

      let rotX = rec * 0.26; // Muzzle climbs upward on gunshot
      let rotY = 0;
      let rotZ = 0;
      let reloadDropY = 0;

      // 3-Stage Realistic Bolt-Action Reload Choreography (reloadProgress: 0..1)
      const rp = rifleAnim.reloadProgress;
      if (rp >= 0) {
        if (rp < 0.28) {
          // Stage 1: Tilt rifle left, lift bolt handle & pull bolt back to eject spent shell!
          const t = rp / 0.28;
          const ease = Math.sin(t * Math.PI * 0.5);
          rotZ = ease * 0.48;
          rotX = ease * 0.16;
          rotY = ease * 0.12;
          this.boltGroup.rotation.z = ease * 1.15;
          this.boltGroup.position.z = -0.06 + Math.max(0, (t - 0.35) / 0.65) * 0.085;
          this.leftSupportArm.position.set(-0.012, 0.025 - ease * 0.2, -0.28 + ease * 0.12);
          this.reloadCartridge.visible = false;
        } else if (rp < 0.72) {
          // Stage 2: Left hand brings shiny brass cartridge up from pouch and pushes it into open breech!
          const t = (rp - 0.28) / 0.44;
          rotZ = 0.48;
          rotX = 0.16 - Math.sin(t * Math.PI) * 0.06;
          rotY = 0.12;
          this.boltGroup.rotation.z = 1.15;
          this.boltGroup.position.z = 0.025;
          this.reloadCartridge.visible = t < 0.88;

          if (t < 0.65) {
            const p = t / 0.65;
            const arc = Math.sin(p * Math.PI * 0.5);
            this.leftSupportArm.position.set(
              THREE.MathUtils.lerp(-0.04, -0.01, arc),
              THREE.MathUtils.lerp(-0.22, 0.065, arc),
              THREE.MathUtils.lerp(-0.18, -0.08, arc)
            );
          } else {
            // Thumb push nudge + return toward forend
            const p = (t - 0.65) / 0.35;
            reloadDropY = -Math.sin(p * Math.PI) * 0.018;
            this.leftSupportArm.position.set(
              -0.012,
              THREE.MathUtils.lerp(0.065, 0.025, p),
              THREE.MathUtils.lerp(-0.08, -0.28, p)
            );
          }
        } else {
          // Stage 3: Push bolt forward, lock bolt handle down, and bring rifle smoothly back on target!
          const t = (rp - 0.72) / 0.28;
          const inv = 1.0 - t * t * (3 - 2 * t);
          rotZ = 0.48 * inv;
          rotX = 0.16 * inv;
          rotY = 0.12 * inv;
          this.boltGroup.position.z = THREE.MathUtils.lerp(0.025, -0.06, Math.min(1, t * 1.6));
          this.boltGroup.rotation.z = 1.15 * Math.max(0, 1 - Math.max(0, (t - 0.35) / 0.65));
          this.leftSupportArm.position.set(-0.012, 0.025, -0.28);
          this.reloadCartridge.visible = false;
        }
      } else {
        this.boltGroup.rotation.z = 0;
        this.boltGroup.position.z = -0.06;
        this.leftSupportArm.position.set(-0.012, 0.025, -0.28);
        this.reloadCartridge.visible = false;
      }

      this.rifleAssembly.position.set(baseX, baseY + reloadDropY, baseZ);
      this.rifleAssembly.rotation.set(rotX, rotY, rotZ);

      // Muzzle flash
      const flashMat = this.muzzleFlashMesh.material as THREE.MeshBasicMaterial;
      flashMat.opacity = rifleAnim.muzzleFlashAlpha;
      this.muzzleFlashMesh.rotation.z = time * 35;
      this.muzzleLight.intensity = rifleAnim.muzzleFlashAlpha * 3.8;
    }

    if (this.heldFishHolder.visible) {
      this.heldFishHolder.position.y = -0.22 + Math.sin(time * 2.5) * 0.012;
      this.heldFishHolder.rotation.y = -Math.PI / 2.2 + Math.sin(time * 1.4) * 0.15;
    }

    // Update Sabre Cutlass if visible
    if (this.sabreAssembly.visible) {
      const drawT = sabreAnim ? sabreAnim.drawProgress : 1;
      const drawEase = 1 - Math.pow(1 - drawT, 3);
      const sp = sabreAnim ? sabreAnim.slashProgress : -1;
      const dir = sabreAnim ? sabreAnim.slashDir : 1;

      const idleBreath = Math.sin(time * 2.4) * 0.008;
      let px = 0.28 + bobX * 1.15;
      let py = THREE.MathUtils.lerp(-0.56, -0.29, drawEase) - bobY * 1.15 + idleBreath;
      let pz = -0.44;
      let rx = THREE.MathUtils.lerp(-0.85, -0.06, drawEase) + Math.cos(time * 2.1) * 0.02;
      let ry = 0.14;
      let rz = THREE.MathUtils.lerp(-0.4, 0.08, drawEase);

      const trailMat = this.sabreTrailMesh.material as THREE.MeshBasicMaterial;

      if (sp >= 0) {
        if (sp < 0.20) {
          // 1. Crisp Wrist Wind-up
          const t = sp / 0.20;
          const e = Math.sin(t * Math.PI * 0.5);
          px = THREE.MathUtils.lerp(0.28, dir === 1 ? 0.39 : -0.18, e);
          py = THREE.MathUtils.lerp(-0.29, -0.14, e);
          pz = THREE.MathUtils.lerp(-0.44, -0.39, e);
          rx = THREE.MathUtils.lerp(-0.06, 0.34, e);
          ry = THREE.MathUtils.lerp(0.14, dir === 1 ? -0.32 : 0.65, e);
          rz = THREE.MathUtils.lerp(0.08, dir === 1 ? -0.46 : 0.68, e);
          this.sabreTrailMesh.visible = false;
        } else if (sp < 0.56) {
          // 2. Fast Diagonal Cleave across Center View + Glowing Blade Arc!
          const t = (sp - 0.20) / 0.36;
          const e = 1 - Math.pow(1 - t, 2.4);
          px = THREE.MathUtils.lerp(dir === 1 ? 0.39 : -0.18, dir === 1 ? -0.28 : 0.36, e);
          py = THREE.MathUtils.lerp(-0.14, -0.36, e) + Math.sin(t * Math.PI) * 0.06;
          pz = -0.44 - Math.sin(t * Math.PI) * 0.13;
          rx = THREE.MathUtils.lerp(0.34, -1.12, e);
          ry = THREE.MathUtils.lerp(dir === 1 ? -0.32 : 0.65, dir === 1 ? 0.85 : -0.48, e);
          rz = THREE.MathUtils.lerp(dir === 1 ? -0.46 : 0.68, dir === 1 ? 1.05 : -0.78, e);

          this.sabreTrailMesh.visible = true;
          this.sabreTrailMesh.rotation.set(0.32, dir === 1 ? 0.15 : -0.15, dir === 1 ? 0.55 - e * 1.4 : 2.3 + e * 1.4);
          this.sabreTrailMesh.scale.set(dir, 1, 1);
          trailMat.opacity = Math.sin(t * Math.PI) * 0.62;
        } else {
          // 3. Smooth Recovery back to Guard
          const t = (sp - 0.56) / 0.44;
          const e = t * t * (3 - 2 * t);
          px = THREE.MathUtils.lerp(dir === 1 ? -0.28 : 0.36, 0.28, e);
          py = THREE.MathUtils.lerp(-0.36, -0.29, e);
          pz = THREE.MathUtils.lerp(-0.46, -0.44, e);
          rx = THREE.MathUtils.lerp(-1.12, -0.06, e);
          ry = THREE.MathUtils.lerp(dir === 1 ? 0.85 : -0.48, 0.14, e);
          rz = THREE.MathUtils.lerp(dir === 1 ? 1.05 : -0.78, 0.08, e);
          this.sabreTrailMesh.visible = false;
        }
      } else {
        this.sabreTrailMesh.visible = false;
      }

      this.sabreAssembly.position.set(px, py, pz);
      this.sabreAssembly.rotation.set(rx, ry, rz);
    }
  }

  public getWorldRodTip(out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.rodTipLocal);
    this.rodAssembly.localToWorld(out);
    return out;
  }

  public getWorldMuzzlePos(out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.muzzleLocal);
    this.rifleAssembly.localToWorld(out);
    return out;
  }

  public getWorldBreechPos(out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.breechLocal);
    this.rifleAssembly.localToWorld(out);
    return out;
  }
}
