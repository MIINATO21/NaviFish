import * as THREE from 'three';
import { SoundEngine } from './audio';
import { RifleAnimParams } from './character';
import { t } from './i18n';
import { IslandWorld } from './island';
import { PirateManager } from './pirates';
import { PlayerController } from './player';
import { GameStateManager } from './state';

interface EjectedShell {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  age: number;
}

interface BulletTracer {
  line: THREE.Line;
  age: number;
}

interface ImpactParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

export class RifleController {
  public ammoInChamber = 1; // 1 loaded round by default (2 with Extended Magazine upgrade), infinite reserve (∞)
  public isReloading = false;
  private reloadTimer = 0;
  private readonly baseReloadDuration = 1.42;
  private fireCooldown = 0;

  private playedBoltOpen = false;
  private playedInsert = false;
  private playedBoltClose = false;

  public adsAmount = 0; // 0..1 Aim Down Sights
  public recoilAmount = 0; // 0..1 Firing recoil kick
  public muzzleFlashAlpha = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly shells: EjectedShell[] = [];
  private readonly tracers: BulletTracer[] = [];
  private readonly impacts: ImpactParticle[] = [];

  public onToast: ((msg: string, style?: 'normal' | 'gold' | 'warn') => void) | null = null;
  public onTargetHitFeedback: ((isHeadshot?: boolean) => void) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly player: PlayerController,
    private readonly island: IslandWorld,
    private readonly pirates: PirateManager,
    private readonly state: GameStateManager,
    private readonly sound: SoundEngine
  ) {
    this.ammoInChamber = this.getMaxAmmo();
  }

  public getMaxAmmo(): number {
    return 1 + (this.state.upgrades.rifle >= 3 ? 1 : 0);
  }

  public getEffectiveReloadDuration(): number {
    return this.state.upgrades.rifle >= 1 ? this.baseReloadDuration * 0.75 : this.baseReloadDuration;
  }

  public syncAmmoCapacityOnUpgrade(): void {
    if (!this.isReloading) {
      this.ammoInChamber = this.getMaxAmmo();
    }
  }

  public isRifleEquipped(): boolean {
    const slot = this.state.inventory[this.state.selectedSlot];
    // Can shoot & reload both on deck/land AND while swimming!
    return this.player.mode === 'CHARACTER' && !this.state.sabreEquipped && slot?.kind === 'rifle';
  }

  public onMouseDown(button: number): void {
    if (!this.isRifleEquipped()) return;
    if (button === 0) {
      if (this.isReloading || this.fireCooldown > 0) return;
      if (this.ammoInChamber > 0) {
        this.fireShot();
      } else {
        // Clicking when empty triggers the bolt-action reload!
        this.startReload();
      }
    }
  }

  public startReload(): void {
    if (!this.isRifleEquipped() || this.isReloading || this.ammoInChamber >= this.getMaxAmmo()) return;
    this.isReloading = true;
    this.reloadTimer = 0;
    this.playedBoltOpen = false;
    this.playedInsert = false;
    this.playedBoltClose = false;
  }

  private fireShot(): void {
    this.ammoInChamber = Math.max(0, this.ammoInChamber - 1);
    this.fireCooldown = 0.24;
    this.recoilAmount = 1.0;
    this.muzzleFlashAlpha = 1.0;
    this.sound.playRifleShot();

    // Realistic upward muzzle climb on camera
    this.player.fpPitch = Math.min(1.42, this.player.fpPitch + 0.036);

    // Muzzle world position & gunpowder smoke puff
    const muzzleWorld = this.player.viewModel.getWorldMuzzlePos(new THREE.Vector3());
    this.spawnGunsmoke(muzzleWorld);

    // Raycast from exact center of screen (crosshair / iron sights)
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = 360;

    // 1. Check Pirate Head / Body Hitboxes first!
    const pirateHit = this.pirates.raycastShot(this.raycaster);
    if (pirateHit) {
      this.spawnTracer(muzzleWorld, pirateHit.hitPoint);
      this.spawnBloodAndSparks(pirateHit.hitPoint, pirateHit.isHeadshot);
      this.onTargetHitFeedback?.(pirateHit.isHeadshot);
      if (pirateHit.died) {
        this.state.recordPirateDefeated();
      }
      if (pirateHit.isHeadshot) {
        this.onToast?.(t(this.state.lang).toastHeadshot, 'gold');
      }
      return;
    }

    // 2. Otherwise check Island Practice Targets & Terrain
    const hit = this.island.raycastRifleShot(this.raycaster);
    const endPoint = hit
      ? hit.hitPoint
      : this.camera.position.clone().addScaledVector(this.raycaster.ray.direction, 180);

    this.spawnTracer(muzzleWorld, endPoint);

    if (hit) {
      this.spawnImpactSparks(hit.hitPoint, hit.hitTarget, hit.isBullseye);
      if (hit.hitTarget) {
        this.sound.playTargetHit(hit.isBullseye);
        this.onTargetHitFeedback?.(hit.isBullseye);
        const strings = t(this.state.lang);
        const template = hit.isBullseye ? strings.toastTargetBullseye : strings.toastTargetHit;
        this.onToast?.(template.replace('{d}', String(hit.distance)), hit.isBullseye ? 'gold' : 'normal');
      }
    }
  }

  private spawnBloodAndSparks(pt: THREE.Vector3, isHeadshot: boolean): void {
    const count = isHeadshot ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const col = isHeadshot && i % 3 === 0 ? 0xfbbf24 : 0xdc2626;
      const drop = new THREE.Mesh(
        new THREE.SphereGeometry(isHeadshot ? 0.042 : 0.032, 6, 6),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92 })
      );
      drop.position.copy(pt);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 4.2,
        1.2 + Math.random() * 3.2,
        (Math.random() - 0.5) * 4.2
      );
      this.scene.add(drop);
      this.impacts.push({ mesh: drop, vel, age: 0, maxAge: 0.48 });
    }
  }

  private spawnEjectedBrassShell(): void {
    const breechPos = this.player.viewModel.getWorldBreechPos(new THREE.Vector3());
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.9 });
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.0065, 0.044, 8), brassMat);
    shell.position.copy(breechPos);

    // Eject up and to the right of camera
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const vel = camRight.multiplyScalar(1.6 + Math.random() * 0.5).addScaledVector(camUp, 1.85);

    this.scene.add(shell);
    this.shells.push({
      mesh: shell,
      vel,
      rotVel: new THREE.Vector3(14, 9, 18),
      age: 0
    });
  }

  private spawnGunsmoke(muzzlePos: THREE.Vector3): void {
    for (let i = 0; i < 4; i++) {
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.055 + i * 0.02, 7, 7),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.36, depthWrite: false })
      );
      puff.position.copy(muzzlePos);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const vel = fwd
        .multiplyScalar(1.2 + i * 0.6)
        .add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.45 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4));
      this.scene.add(puff);
      this.impacts.push({ mesh: puff, vel, age: 0, maxAge: 0.65 });
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
    const mat = new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, age: 0 });
  }

  private spawnImpactSparks(pt: THREE.Vector3, isTarget: boolean, isBullseye: boolean): void {
    const count = isBullseye ? 14 : 8;
    const col = isBullseye ? 0xfbbf24 : isTarget ? 0xef4444 : 0xd6d3d1;
    for (let i = 0; i < count; i++) {
      const spark = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, 0.045, 0.045),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 })
      );
      spark.position.copy(pt);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 4.5,
        1.5 + Math.random() * 3.5,
        (Math.random() - 0.5) * 4.5
      );
      this.scene.add(spark);
      this.impacts.push({ mesh: spark, vel, age: 0, maxAge: 0.52 });
    }
  }

  public getAnimParams(): RifleAnimParams {
    const dur = this.getEffectiveReloadDuration();
    return {
      adsAmount: this.adsAmount,
      recoilAmount: this.recoilAmount,
      reloadProgress: this.isReloading ? this.reloadTimer / dur : -1,
      muzzleFlashAlpha: this.muzzleFlashAlpha
    };
  }

  public update(dt: number, rightMouseDown: boolean): void {
    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }
    const equipped = this.isRifleEquipped();

    if (!equipped) {
      this.isReloading = false;
      this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, 0, Math.min(1, dt * 12));
      this.recoilAmount = 0;
      this.muzzleFlashAlpha = 0;
    } else {
      // ADS zooming (disabled during reload so bolt animation is seen in full!)
      const targetAds = rightMouseDown && !this.isReloading ? 1.0 : 0.0;
      this.adsAmount = THREE.MathUtils.lerp(this.adsAmount, targetAds, Math.min(1, dt * 11.5));

      // Recoil & muzzle flash decay
      this.recoilAmount = THREE.MathUtils.lerp(this.recoilAmount, 0, Math.min(1, dt * 12.0));
      this.muzzleFlashAlpha = Math.max(0, this.muzzleFlashAlpha - dt * 18.0);

      // Multi-stage Bolt Reload progression & sound cues (-25% duration when upgraded!)
      if (this.isReloading) {
        const dur = this.getEffectiveReloadDuration();
        this.reloadTimer += dt;
        const p = this.reloadTimer / dur;

        if (p >= 0.06 && !this.playedBoltOpen) {
          this.playedBoltOpen = true;
          this.sound.playBoltOpen();
          this.spawnEjectedBrassShell();
        }
        if (p >= 0.52 && !this.playedInsert) {
          this.playedInsert = true;
          this.sound.playCartridgeInsert();
        }
        if (p >= 0.82 && !this.playedBoltClose) {
          this.playedBoltClose = true;
          this.sound.playBoltClose();
        }

        if (this.reloadTimer >= dur) {
          this.isReloading = false;
          this.reloadTimer = 0;
          this.ammoInChamber = this.getMaxAmmo();
        }
      }
    }

    // Update ejected brass casings, bullet tracers & impact sparks
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.age += dt;
      if (s.age > 1.2) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.shells.splice(i, 1);
        continue;
      }
      s.vel.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      s.mesh.rotation.z += s.rotVel.z * dt;
    }

    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age > 0.09) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        (tr.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.line.material as THREE.LineBasicMaterial).opacity = 0.85 * (1 - tr.age / 0.09);
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.age += dt;
      if (imp.age >= imp.maxAge) {
        this.scene.remove(imp.mesh);
        imp.mesh.geometry.dispose();
        (imp.mesh.material as THREE.Material).dispose();
        this.impacts.splice(i, 1);
        continue;
      }
      imp.vel.y -= 5.0 * dt;
      imp.mesh.position.addScaledVector(imp.vel, dt);
      const ratio = imp.age / imp.maxAge;
      (imp.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - ratio) * 0.7;
    }
  }
}
