import * as THREE from 'three';
import { SoundEngine } from './audio';
import { FishingBoat } from './boat';
import { createFish3DMesh, RifleAnimParams, SabreAnimParams } from './character';
import { t } from './i18n';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';
import { PlayerController } from './player';
import { GameStateManager } from './state';
import { CaughtFish, FishSpecies } from './types';

export type FishingPhase = 'IDLE' | 'CHARGING' | 'FLYING' | 'WAITING' | 'BITE' | 'FIGHTING';

interface SplashRipple {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

export class FishingController {
  public phase: FishingPhase = 'IDLE';
  public castPower = 0; // 0..1
  private castPowerDir = 1;
  public castSnapAnim = 0;

  // Bobber & Line 3D objects
  private readonly bobberGroup = new THREE.Group();
  private readonly bobberPos = new THREE.Vector3();
  private readonly bobberVel = new THREE.Vector3();
  private readonly fishingLine: THREE.Line;
  private readonly linePoints: THREE.Vector3[] = [];
  private readonly ripples: SplashRipple[] = [];

  // Bite & Hook state
  private targetSpecies: FishSpecies | null = null;
  private waitTimer = 0;
  private nextNibbleTimer = 0;
  private nibbleDip = 0;
  private biteReactionTimer = 0;

  // Fighting state
  private hookedFishMesh: THREE.Group | null = null;
  public fishDistance = 0;
  public lineTension = 0.25; // 0..1
  public fishStamina = 1.0; // 0..1
  public fishPullDir = 0; // -1 (left), 0 (neutral), +1 (right)
  public uncounteredDanger = 0; // 0..1: reaches 1.0 -> fish escapes if player doesn't hold counter key!
  public isCounteringNow = false;
  public isFishSurging = false;
  private pullDecisionTimer = 0;
  private overTensionTimer = 0;
  private slackTimer = 0;
  private splashVfxTimer = 0;

  // Flying caught fish leap celebration
  private leapingFish: { mesh: THREE.Group; start: THREE.Vector3; t: number } | null = null;

  public onToast: ((msg: string, style?: 'normal' | 'gold' | 'warn') => void) | null = null;
  public onCatchSuccess: ((fish: CaughtFish) => void) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly player: PlayerController,
    private readonly boat: FishingBoat,
    private readonly ocean: OceanEnvironment,
    private readonly island: IslandWorld,
    private readonly state: GameStateManager,
    private readonly sound: SoundEngine
  ) {
    // Build classic Red & White Fishing Float Bobber
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const tipMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

    const topHalf = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
      redMat
    );
    const botHalf = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      whiteMat
    );
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.16, 6), tipMat);
    antenna.position.y = 0.12;
    this.bobberGroup.add(topHalf, botHalf, antenna);
    this.bobberGroup.visible = false;
    this.scene.add(this.bobberGroup);

    for (let i = 0; i < 18; i++) {
      this.linePoints.push(new THREE.Vector3());
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(this.linePoints);
    const lineMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.85 });
    this.fishingLine = new THREE.Line(lineGeo, lineMat);
    this.fishingLine.frustumCulled = false;
    this.fishingLine.visible = false;
    this.scene.add(this.fishingLine);
  }

  public isRodEquippedAndReady(): boolean {
    const slot = this.state.inventory[this.state.selectedSlot];
    return this.player.mode === 'CHARACTER' && !this.player.isSwimming && !this.state.sabreEquipped && slot?.kind === 'rod';
  }

  public isBusyFishing(): boolean {
    return this.phase !== 'IDLE';
  }

  public onMouseDown(button: number): void {
    if (this.state.sabreEquipped) return;
    const slot = this.state.inventory[this.state.selectedSlot];
    if (this.player.mode === 'CHARACTER' && this.player.isSwimming && slot?.kind === 'rod' && button === 0) {
      this.onToast?.(t(this.state.lang).toastNoSwimFish, 'warn');
      return;
    }
    if (!this.isRodEquippedAndReady()) return;

    if (button === 0) {
      // Left Click
      if (this.phase === 'IDLE') {
        if (this.state.getFreeInventorySlotIndex() === -1) {
          this.onToast?.(t(this.state.lang).toastInvFull, 'warn');
          return;
        }
        this.phase = 'CHARGING';
        this.castPower = 0.08;
        this.castPowerDir = 1;
      } else if (this.phase === 'BITE') {
        this.hookFish();
      } else if (this.phase === 'WAITING') {
        // Gentle lure twitch! Attracts fish faster
        this.nibbleDip = -0.09;
        this.waitTimer = Math.max(0.35, this.waitTimer - 0.55);
        this.spawnRipple(this.bobberPos.x, this.bobberPos.z, 0.45);
        this.sound.playSplash(0.3);
      }
    } else if (button === 2) {
      if (this.phase !== 'IDLE') {
        this.cancelToIdle(t(this.state.lang).toastLineRetracted);
      }
    }
  }

  public onMouseUp(button: number): void {
    if (button === 0 && this.phase === 'CHARGING') {
      this.launchCast();
    }
  }

  private launchCast(): void {
    const tipWorld = this.player.viewModel.getWorldRodTip(new THREE.Vector3());
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    const rodBonus = (this.state.upgrades.rod - 1) * 3.2;
    const speed = 9.5 + this.castPower * (11.5 + rodBonus);

    this.bobberPos.copy(tipWorld);
    this.bobberVel.copy(fwd).multiplyScalar(speed);
    this.bobberVel.y += 3.2 + this.castPower * 2.8;

    this.phase = 'FLYING';
    this.castSnapAnim = 1.0;
    this.castPower = 0;
    this.bobberGroup.visible = true;
    this.fishingLine.visible = true;
    this.sound.playCastWhoosh();
  }

  private hookFish(): void {
    if (!this.targetSpecies) return;
    this.phase = 'FIGHTING';
    this.sound.playSplash(1.3);
    this.spawnRipple(this.bobberPos.x, this.bobberPos.z, 1.35);

    const horizDist = Math.hypot(
      this.bobberPos.x - this.player.worldPos.x,
      this.bobberPos.z - this.player.worldPos.z
    );
    this.fishDistance = Math.max(5.5, horizDist);
    this.lineTension = 0.42;
    this.fishStamina = 1.0;
    this.overTensionTimer = 0;
    this.slackTimer = 0;
    this.uncounteredDanger = 0;
    this.isCounteringNow = false;
    this.pullDecisionTimer = 2.2;
    this.fishPullDir = Math.random() < 0.5 ? -1 : 1;
    this.isFishSurging = false;

    // Spawn 3D GLB fish thrashing in water with skeletal swimming animation!
    if (this.hookedFishMesh) {
      this.scene.remove(this.hookedFishMesh);
    }
    this.hookedFishMesh = createFish3DMesh(this.targetSpecies, 1.15, 'swim_fast');
    this.hookedFishMesh.position.copy(this.bobberPos);
    this.scene.add(this.hookedFishMesh);
  }

  public cancelToIdle(reason?: string): void {
    this.phase = 'IDLE';
    this.castPower = 0;
    this.bobberGroup.visible = false;
    this.fishingLine.visible = false;
    if (this.hookedFishMesh) {
      this.scene.remove(this.hookedFishMesh);
      this.hookedFishMesh = null;
    }
    if (reason && this.onToast) {
      this.onToast(reason, 'normal');
    }
  }

  private spawnRipple(x: number, z: number, scale = 1.0): void {
    const waveY = this.ocean.getWaveSample(x, z, performance.now() * 0.001).height;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.1 * scale, 0.24 * scale, 18),
      new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, waveY + 0.12, z);
    this.scene.add(ring);
    this.ripples.push({ mesh: ring, age: 0, maxAge: 1.05 });
  }

  public update(
    dt: number,
    time: number,
    mouseLeftHeld: boolean,
    counterLeftKey: boolean,
    counterRightKey: boolean,
    rifleAnim?: RifleAnimParams,
    sabreAnim?: SabreAnimParams
  ): void {
    // Cancel fishing cleanly if player switches slot away from rod, jumps into water, or enters boat helm
    if (this.phase !== 'IDLE' && !this.isRodEquippedAndReady()) {
      this.cancelToIdle();
    }

    if (this.castSnapAnim > 0) {
      this.castSnapAnim = Math.max(0, this.castSnapAnim - dt * 3.5);
    }

    let rodBend = 0;
    let rodSide = 0;
    let isReelingNow = false;

    if (this.phase === 'CHARGING') {
      this.castPower += this.castPowerDir * dt * 1.15;
      if (this.castPower >= 1) {
        this.castPower = 1;
        this.castPowerDir = -1;
      } else if (this.castPower <= 0.08) {
        this.castPower = 0.08;
        this.castPowerDir = 1;
      }
    } else if (this.phase === 'FLYING') {
      this.bobberVel.y -= 13.5 * dt;
      this.bobberPos.addScaledVector(this.bobberVel, dt);
      this.bobberGroup.position.copy(this.bobberPos);

      const wave = this.ocean.getWaveSample(this.bobberPos.x, this.bobberPos.z, time);
      const groundY = this.island.getWalkableGroundY(this.bobberPos.x, this.bobberPos.z);

      // Check if bobber landed on boat deck or dry land
      const relBoat = this.boat.worldToFlatBoatLocal(this.bobberPos);
      if (
        this.boat.isPointInsideDeckBounds(relBoat.x, relBoat.z) &&
        this.bobberPos.y <= this.boat.position.y + 1.1
      ) {
        this.cancelToIdle(t(this.state.lang).toastHitDeck);
      } else if (this.bobberPos.y <= groundY && groundY >= wave.height - 0.35) {
        this.cancelToIdle(t(this.state.lang).toastHitLand);
      } else if (this.bobberPos.y <= wave.height) {
        const depth = this.island.getWaterDepthAt(this.bobberPos.x, this.bobberPos.z);
        if (depth < 1.2) {
          this.cancelToIdle(t(this.state.lang).toastShallow);
        } else {
          this.bobberPos.y = wave.height;
          this.sound.playSplash(0.95);
          this.spawnRipple(this.bobberPos.x, this.bobberPos.z, 1.0);

          const hsBonus = this.ocean.getHotspotBonusAt(this.bobberPos.x, this.bobberPos.z);
          const inGoldenSanctuary = this.ocean.isInsideGoldenSanctuary(this.bobberPos.x, this.bobberPos.z);
          this.targetSpecies = this.state.rollSpeciesForLocation(depth, hsBonus, inGoldenSanctuary);

          const luckSpeedup = (this.state.upgrades.luck - 1) * 0.42 + (hsBonus + (inGoldenSanctuary ? 1 : 0)) * 1.3;
          this.waitTimer = Math.max(1.8, 5.4 - luckSpeedup + Math.random() * 2.4);
          this.nextNibbleTimer = this.waitTimer * 0.48;
          this.nibbleDip = 0;
          this.phase = 'WAITING';
        }
      }
    } else if (this.phase === 'WAITING') {
      const wave = this.ocean.getWaveSample(this.bobberPos.x, this.bobberPos.z, time);
      this.nibbleDip = THREE.MathUtils.lerp(this.nibbleDip, 0, Math.min(1, dt * 6));
      this.bobberPos.y = wave.height + this.nibbleDip;
      this.bobberGroup.position.copy(this.bobberPos);

      this.waitTimer -= dt;
      this.nextNibbleTimer -= dt;

      if (this.nextNibbleTimer <= 0 && this.waitTimer > 0.8) {
        // Subtle fake nibble dip!
        this.nextNibbleTimer = 99;
        this.nibbleDip = -0.11;
        this.spawnRipple(this.bobberPos.x, this.bobberPos.z, 0.55);
        this.sound.playSplash(0.35);
      }

      if (this.waitTimer <= 0) {
        // REAL BITE!
        this.phase = 'BITE';
        this.biteReactionTimer = 1.65 + (this.state.upgrades.rod - 1) * 0.16;
        this.sound.playBiteAlert();
        this.spawnRipple(this.bobberPos.x, this.bobberPos.z, 1.25);
      }
    } else if (this.phase === 'BITE') {
      const wave = this.ocean.getWaveSample(this.bobberPos.x, this.bobberPos.z, time);
      this.bobberPos.y = wave.height - 0.32 + Math.sin(time * 24) * 0.05;
      this.bobberGroup.position.copy(this.bobberPos);
      rodBend = 0.32;

      this.biteReactionTimer -= dt;
      if (this.biteReactionTimer <= 0) {
        this.cancelToIdle(t(this.state.lang).toastTooLate);
      }
    } else if (this.phase === 'FIGHTING' && this.targetSpecies) {
      const diff = this.targetSpecies.difficulty;
      const rodStrength = 1 + (this.state.upgrades.rod - 1) * 0.24;

      // Update fish pull behavior (mostly pulls Left or Right so player must actively counter!)
      this.pullDecisionTimer -= dt;
      if (this.pullDecisionTimer <= 0) {
        this.pullDecisionTimer = 1.8 + Math.random() * 1.4;
        const r = Math.random();
        if (r < 0.45) this.fishPullDir = -1;
        else if (r < 0.9) this.fishPullDir = 1;
        else this.fishPullDir = 0;
        this.isFishSurging = this.fishPullDir !== 0 && this.fishStamina > 0.3 && Math.random() < 0.22 * diff;
      }

      // Check if player is holding the required counter key (Fish Left -1 -> hold Right D; Fish Right +1 -> hold Left Q/A)
      const isCountering =
        this.fishPullDir === 0 ||
        (this.fishPullDir === -1 && counterRightKey && !counterLeftKey) ||
        (this.fishPullDir === 1 && counterLeftKey && !counterRightKey);
      this.isCounteringNow = isCountering;

      // Mandatory Counter-Pull Penalty: if fish pulls sideways and player does NOT hold the counter key, fish escapes!
      if (this.fishPullDir !== 0 && !isCountering) {
        this.uncounteredDanger += dt / 1.95;
        this.fishDistance += (2.3 + diff * 0.65) * dt;
        if (this.uncounteredDanger >= 1.0) {
          this.sound.playSplash(1.1);
          this.cancelToIdle(t(this.state.lang).toastUncounteredEscape);
          return;
        }
      } else {
        this.uncounteredDanger = Math.max(0, this.uncounteredDanger - dt * 1.8);
      }

      // Drain fish stamina ONLY when properly countering (or neutral)
      if (isCountering) {
        const staminaDrain = (0.12 + (mouseLeftHeld ? 0.08 : 0)) / Math.max(0.8, diff * 0.75);
        this.fishStamina = Math.max(0.05, this.fishStamina - staminaDrain * dt);
      }

      // Update Line Tension & Fish Distance
      if (mouseLeftHeld) {
        isReelingNow = true;
        const surgeMult = this.isFishSurging ? 1.55 : 1.0;
        const uncounteredPenalty = isCountering ? 0.68 : 1.65;
        const tensionRise =
          ((0.36 * diff * surgeMult * uncounteredPenalty) / rodStrength) * (0.45 + this.fishStamina * 0.65);
        this.lineTension = Math.min(1.05, this.lineTension + tensionRise * dt);

        // Reeling ONLY pulls the fish closer if the player is holding the right counter key!
        if (isCountering) {
          const reelSpeed = (3.6 + (this.state.upgrades.rod - 1) * 0.78) * (1.28 - this.fishStamina * 0.42);
          this.fishDistance -= reelSpeed * dt;
        }
        this.sound.playReelTick(this.lineTension);
      } else {
        const relaxRate = 0.52 * (isCountering ? 1.25 : 0.85);
        this.lineTension = Math.max(0, this.lineTension - relaxRate * dt);
        if (this.isFishSurging && this.fishStamina > 0.25) {
          this.fishDistance += (1.1 + diff * 0.45) * dt;
        }
      }

      // Move bobber & 3D fish in water relative to player
      const toBobber = new THREE.Vector3(
        this.bobberPos.x - this.player.worldPos.x,
        0,
        this.bobberPos.z - this.player.worldPos.z
      );
      if (toBobber.lengthSq() < 0.01) toBobber.set(0, 0, -1);
      toBobber.normalize();

      // Lateral swim velocity from fishPullDir
      const sideVec = new THREE.Vector3(-toBobber.z, 0, toBobber.x);
      const lateralSwim = this.fishPullDir * (1.8 + diff * 0.7) * (0.4 + this.fishStamina * 0.6) * dt;

      const newHoriz = this.player.worldPos
        .clone()
        .addScaledVector(toBobber, this.fishDistance)
        .addScaledVector(sideVec, lateralSwim);

      const wave = this.ocean.getWaveSample(newHoriz.x, newHoriz.z, time);
      this.bobberPos.set(newHoriz.x, wave.height - 0.08, newHoriz.z);
      this.bobberGroup.position.copy(this.bobberPos);

      if (this.hookedFishMesh) {
        this.hookedFishMesh.userData.updateAnim?.(dt);
        this.hookedFishMesh.position.set(newHoriz.x, wave.height - 0.12, newHoriz.z);
        const swimHeading = Math.atan2(
          toBobber.x + sideVec.x * this.fishPullDir * 0.7,
          toBobber.z + sideVec.z * this.fishPullDir * 0.7
        );
        this.hookedFishMesh.rotation.y = swimHeading + Math.sin(time * 16) * 0.22;
      }

      this.splashVfxTimer -= dt;
      if (this.splashVfxTimer <= 0) {
        this.splashVfxTimer = this.isFishSurging ? 0.18 : 0.38;
        this.spawnRipple(this.bobberPos.x, this.bobberPos.z, this.isFishSurging ? 0.95 : 0.6);
      }

      rodBend = 0.28 + this.lineTension * 0.85;
      rodSide = this.fishPullDir * 0.55 - (counterRightKey ? 0.25 : 0) + (counterLeftKey ? 0.25 : 0);

      // Check Line Break or Slack Escape
      if (this.lineTension >= 0.98) {
        this.overTensionTimer += dt;
        if (this.overTensionTimer > 0.42) {
          this.sound.playSplash(1.0);
          this.cancelToIdle(t(this.state.lang).toastLineSnap);
          return;
        }
      } else {
        this.overTensionTimer = Math.max(0, this.overTensionTimer - dt * 1.5);
      }

      if (this.lineTension <= 0.03) {
        this.slackTimer += dt;
        if (this.slackTimer > 3.8) {
          this.cancelToIdle(t(this.state.lang).toastLineSlack);
          return;
        }
      } else {
        this.slackTimer = Math.max(0, this.slackTimer - dt);
      }

      // Check Catch Victory!
      if (this.fishDistance <= 2.2) {
        this.completeCatch(this.targetSpecies);
        return;
      }
    }

    // Update 1st-person viewmodel animation (Rod, Carabine Rifle, Sabre, or Held Fish) & curved 3D fishing line
    this.player.viewModel.update(
      dt,
      time,
      this.player.moveSpeed,
      this.phase === 'CHARGING' ? this.castPower : 0,
      this.castSnapAnim,
      rodBend,
      rodSide,
      isReelingNow,
      rifleAnim,
      sabreAnim
    );

    if (this.fishingLine.visible) {
      const tipWorld = this.player.viewModel.getWorldRodTip(new THREE.Vector3());
      const sag =
        this.phase === 'FIGHTING'
          ? Math.max(0.02, (1 - this.lineTension) * 0.45)
          : this.phase === 'BITE'
            ? 0.08
            : 0.48;

      for (let i = 0; i < this.linePoints.length; i++) {
        const t = i / (this.linePoints.length - 1);
        this.linePoints[i].lerpVectors(tipWorld, this.bobberPos, t);
        this.linePoints[i].y -= Math.sin(t * Math.PI) * sag;
      }
      this.fishingLine.geometry.setFromPoints(this.linePoints);
    }

    this.updateRipplesAndLeap(dt);
  }

  private completeCatch(species: FishSpecies): void {
    const caught = this.state.createCaughtFish(species);
    const startPos = this.bobberPos.clone();

    this.cancelToIdle();
    this.sound.playCatchFanfare();

    // Launch quick celebratory 3D fish leap from ocean toward player!
    const leapMesh = createFish3DMesh(species, 0.95, 'swim_fast');
    leapMesh.position.copy(startPos);
    this.scene.add(leapMesh);
    this.leapingFish = { mesh: leapMesh, start: startPos, t: 0 };

    const added = this.state.addCaughtFishToInventory(caught);
    if (!added) {
      this.onToast?.(t(this.state.lang).toastInvFull, 'warn');
    } else {
      this.onCatchSuccess?.(caught);
    }
  }

  private updateRipplesAndLeap(dt: number): void {
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.ripples.splice(i, 1);
        continue;
      }
      const p = r.age / r.maxAge;
      r.mesh.scale.setScalar(1 + p * 3.8);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - p);
    }

    if (this.leapingFish) {
      this.leapingFish.t += dt * 2.1;
      const t = Math.min(1, this.leapingFish.t);
      const target = this.camera.position.clone().add(new THREE.Vector3(0, -0.35, 0));
      this.leapingFish.mesh.position.lerpVectors(this.leapingFish.start, target, t);
      this.leapingFish.mesh.position.y += Math.sin(t * Math.PI) * 1.85;
      this.leapingFish.mesh.rotation.x += dt * 9;
      this.leapingFish.mesh.rotation.y += dt * 5;
      if (t >= 1) {
        this.scene.remove(this.leapingFish.mesh);
        this.leapingFish = null;
      }
    }
  }
}
