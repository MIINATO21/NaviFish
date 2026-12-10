import * as THREE from 'three';
import { SoundEngine } from './audio';
import { FishingBoat } from './boat';
import { FirstPersonViewModel } from './character';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';
import { GameMode } from './types';

export interface InputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  jump: boolean;
  sprint: boolean;
  mouseLeftDown: boolean;
}

export class PlayerController {
  public mode: GameMode = 'BOAT';
  public onBoat = true;
  public isSwimming = false;

  // World feet position & boat-local feet position
  public worldPos = new THREE.Vector3();
  public boatLocalPos = new THREE.Vector3(0, 0.48, 1.45);
  public velY = 0;
  public moveSpeed = 0;

  // First-person look angles (yaw: 0 faces -Z in standard Three.js camera, let's use explicit spherical/Euler YXZ)
  public fpYaw = 0;
  public fpPitch = 0;

  // Third-person boat camera orbit
  public boatCamYawOffset = 0;
  public boatCamPitch = 0.34;
  public boatCamDistance = 12.8;
  private manualOrbitDecayTimer = 0;

  // Camera transition state
  private transTargetMode: 'BOAT' | 'CHARACTER' = 'BOAT';
  private transProgress = 0;
  private readonly transDuration = 0.78;
  private readonly transStartPos = new THREE.Vector3();
  private readonly transStartQuat = new THREE.Quaternion();
  private readonly transEndPos = new THREE.Vector3();
  private readonly transEndQuat = new THREE.Quaternion();

  public readonly viewModel = new FirstPersonViewModel();
  private readonly eyeHeight = 1.64;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly boat: FishingBoat,
    private readonly island: IslandWorld,
    private readonly ocean: OceanEnvironment,
    private readonly sound: SoundEngine
  ) {
    this.camera.rotation.order = 'YXZ';
    this.camera.add(this.viewModel.group);
    this.viewModel.group.visible = false;

    // Initialize worldPos at helm
    this.syncWorldFromBoatLocal();
    this.snapBoatCameraImmediate();
  }

  public syncWorldFromBoatLocal(): void {
    this.boat.localToWorld(this.boatLocalPos, this.worldPos);
  }

  public snapBoatCameraImmediate(): void {
    const { pos, quat } = this.computeBoatCameraTransform();
    this.camera.position.copy(pos);
    this.camera.quaternion.copy(quat);
  }

  private computeBoatCameraTransform(): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    const target = this.boat.position.clone();
    target.y += 1.65;

    // Behind the boat (-fwd direction) rotated by boatCamYawOffset
    const totalYaw = this.boat.heading + this.boatCamYawOffset;
    const horizDist = Math.cos(this.boatCamPitch) * this.boatCamDistance;
    const vertDist = Math.sin(this.boatCamPitch) * this.boatCamDistance;

    const camPos = new THREE.Vector3(
      target.x - Math.sin(totalYaw) * horizDist,
      Math.max(0.9, target.y + vertDist),
      target.z - Math.cos(totalYaw) * horizDist
    );

    const lookMat = new THREE.Matrix4().lookAt(camPos, target, new THREE.Vector3(0, 1, 0));
    const quat = new THREE.Quaternion().setFromRotationMatrix(lookMat);
    return { pos: camPos, quat };
  }

  private computeFirstPersonCameraTransform(): { pos: THREE.Vector3; quat: THREE.Quaternion } {
    const eyePos = this.worldPos.clone();
    eyePos.y += this.isSwimming ? 0.42 : this.eyeHeight;

    const euler = new THREE.Euler(this.fpPitch, this.fpYaw, 0, 'YXZ');
    const quat = new THREE.Quaternion().setFromEuler(euler);
    return { pos: eyePos, quat };
  }

  public startTransitionToCharacter(): void {
    if (this.mode !== 'BOAT') return;

    // Cut throttle & gently brake boat so player can fish calmly on deck
    this.boat.throttle = 0;
    this.boat.speed *= 0.22;

    this.onBoat = true;
    this.isSwimming = false;
    this.velY = 0;
    this.boatLocalPos.set(0, this.boat.deckY, 1.38);
    this.syncWorldFromBoatLocal();

    // Face same direction boat is pointing (Three.js camera -Z forward => yaw = boat.heading + PI)
    this.fpYaw = this.boat.heading + Math.PI;
    this.fpPitch = -0.05;

    this.transStartPos.copy(this.camera.position);
    this.transStartQuat.copy(this.camera.quaternion);

    this.mode = 'TRANSITION';
    this.transTargetMode = 'CHARACTER';
    this.transProgress = 0;
    this.viewModel.group.visible = false;
  }

  public startTransitionToBoat(): void {
    if (this.mode !== 'CHARACTER') return;

    this.onBoat = true;
    this.isSwimming = false;
    this.boatLocalPos.copy(this.boat.helmLocalPos);
    this.syncWorldFromBoatLocal();
    this.boatCamYawOffset = 0;

    this.transStartPos.copy(this.camera.position);
    this.transStartQuat.copy(this.camera.quaternion);

    this.viewModel.group.visible = false;
    this.mode = 'TRANSITION';
    this.transTargetMode = 'BOAT';
    this.transProgress = 0;
  }

  public boardBoatFromOutside(): void {
    this.onBoat = true;
    this.isSwimming = false;
    this.velY = 0;
    // Place safely on aft working deck facing forward toward cabin
    this.boatLocalPos.set(0, this.boat.deckY, -2.85);
    this.syncWorldFromBoatLocal();
    this.sound.playSplash(0.5);
  }

  public adsAmount = 0;
  public adsZoomUpgraded = false; // +50% ADS optical zoom when upgraded!
  public sensitivityMultiplier = 1.0;

  public onMouseMove(dx: number, dy: number): void {
    const maxAdsSlowdown = this.adsZoomUpgraded ? 0.62 : 0.45;
    const adsSensMult = 1.0 - this.adsAmount * maxAdsSlowdown;
    const baseSens = 0.0022 * this.sensitivityMultiplier;
    const sens = baseSens * adsSensMult;
    if (this.mode === 'CHARACTER') {
      this.fpYaw -= dx * sens;
      this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dy * sens, -1.42, 1.42);
    } else if (this.mode === 'BOAT') {
      this.boatCamYawOffset -= dx * baseSens * 1.1;
      this.boatCamPitch = THREE.MathUtils.clamp(this.boatCamPitch + dy * baseSens * 0.85, 0.08, 1.12);
      this.manualOrbitDecayTimer = 2.8;
    }
  }

  public applyUnlockedEdgeTurn(dt: number, normMouseX: number): void {
    // If browser temporarily blocked PointerLock (e.g. right after pressing Escape), allow continuous turning near screen edges too!
    if (Math.abs(normMouseX) > 0.78) {
      const turnDir = Math.sign(normMouseX) * ((Math.abs(normMouseX) - 0.78) / 0.22);
      if (this.mode === 'CHARACTER') {
        this.fpYaw -= turnDir * 2.1 * dt;
      } else if (this.mode === 'BOAT') {
        this.boatCamYawOffset -= turnDir * 1.8 * dt;
        this.manualOrbitDecayTimer = 1.5;
      }
    }
  }

  public onWheelZoom(deltaY: number): void {
    if (this.mode === 'BOAT') {
      this.boatCamDistance = THREE.MathUtils.clamp(this.boatCamDistance + deltaY * 0.01, 6.8, 22.0);
    }
  }

  public isNearHelm(): boolean {
    if (!this.onBoat) return false;
    return this.boatLocalPos.distanceTo(this.boat.helmLocalPos) < 2.15;
  }

  public isNearBoatHold(): boolean {
    if (!this.onBoat) return false;
    return this.boatLocalPos.distanceTo(this.boat.holdLocalPos) < 2.15;
  }

  public isNearRifleRack(): boolean {
    if (!this.onBoat) return false;
    return this.boatLocalPos.distanceTo(this.boat.rifleRackLocalPos) < 1.9;
  }

  public canDisembarkOntoPier(): boolean {
    if (!this.onBoat) return false;
    return Math.abs(this.boatLocalPos.x) > 0.78 && this.island.canStepOntoPierFrom(this.worldPos);
  }

  public disembarkOntoPier(): void {
    if (!this.onBoat) return;
    const target = this.island.getNearestPierDisembarkPoint(this.worldPos);
    if (!target) return;
    this.onBoat = false;
    this.isSwimming = false;
    this.velY = 0;
    this.worldPos.copy(target);
  }

  public canBoardBoatFromOutside(): boolean {
    if (this.onBoat) return false;
    const rel = this.boat.worldToFlatBoatLocal(this.worldPos);
    return Math.abs(rel.x) < 3.45 && rel.z > -6.4 && rel.z < 5.6;
  }

  public isNearFishMarket(): boolean {
    if (this.onBoat) return false;
    const dx = this.worldPos.x - this.island.marketInteractPos.x;
    const dz = this.worldPos.z - this.island.marketInteractPos.z;
    return Math.hypot(dx, dz) < 4.8;
  }

  public isNearManorSite(): boolean {
    if (this.onBoat) return false;
    const dx = this.worldPos.x - this.island.manorInteractPos.x;
    const dz = this.worldPos.z - this.island.manorInteractPos.z;
    return Math.hypot(dx, dz) < 5.2;
  }

  public isNearGarage(): boolean {
    if (this.onBoat) return false;
    const dx = this.worldPos.x - this.island.garageInteractPos.x;
    const dz = this.worldPos.z - this.island.garageInteractPos.z;
    return Math.hypot(dx, dz) < 5.4;
  }

  public isNearSeaGuild(): boolean {
    if (this.onBoat) return false;
    const dx = this.worldPos.x - this.island.guildInteractPos.x;
    const dz = this.worldPos.z - this.island.guildInteractPos.z;
    return Math.hypot(dx, dz) < 5.4;
  }

  public update(dt: number, time: number, input: InputState, blockMovement: boolean): void {
    if (this.mode === 'BOAT') {
      this.syncWorldFromBoatLocal();

      // Gently recenter camera behind boat when steering if user isn't manually orbiting
      if (this.manualOrbitDecayTimer > 0) {
        this.manualOrbitDecayTimer -= dt;
      } else if (Math.abs(this.boat.speed) > 0.6) {
        // Wrap offset to [-PI, PI] and ease toward 0
        this.boatCamYawOffset = Math.atan2(Math.sin(this.boatCamYawOffset), Math.cos(this.boatCamYawOffset));
        this.boatCamYawOffset = THREE.MathUtils.lerp(this.boatCamYawOffset, 0, Math.min(1, dt * 1.8));
      }

      const { pos, quat } = this.computeBoatCameraTransform();
      this.camera.position.lerp(pos, Math.min(1, dt * 10.0));
      this.camera.quaternion.slerp(quat, Math.min(1, dt * 10.0));
      return;
    }

    if (this.mode === 'TRANSITION') {
      this.transProgress = Math.min(1, this.transProgress + dt / this.transDuration);
      const ease = this.transProgress * this.transProgress * (3 - 2 * this.transProgress);

      this.syncWorldFromBoatLocal();
      const target =
        this.transTargetMode === 'CHARACTER'
          ? this.computeFirstPersonCameraTransform()
          : this.computeBoatCameraTransform();

      this.transEndPos.copy(target.pos);
      this.transEndQuat.copy(target.quat);

      this.camera.position.lerpVectors(this.transStartPos, this.transEndPos, ease);
      this.camera.quaternion.slerpQuaternions(this.transStartQuat, this.transEndQuat, ease);

      if (this.transProgress >= 1) {
        this.mode = this.transTargetMode;
        this.viewModel.group.visible = this.mode === 'CHARACTER';
      }
      return;
    }

    // CHARACTER MODE (First-Person: Boat Deck, Pier/Island, or Ocean Swimming)
    this.updateCharacterPhysics(dt, time, input, blockMovement);

    // Smooth dynamic Sprint or Carabine ADS FOV (46° base = 1.5x zoom; 31.6° upgraded = 2.25x = +50% zoom!)
    const isActivelySprinting =
      this.mode === 'CHARACTER' && input.sprint && this.adsAmount < 0.1 && this.moveSpeed > 5.5 && !blockMovement;
    const baseOrSprintFov = isActivelySprinting ? 71.0 : 65.0;
    const adsTargetFov = this.adsZoomUpgraded ? 31.6 : 46.0;
    const targetFov = THREE.MathUtils.lerp(baseOrSprintFov, adsTargetFov, this.adsAmount);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 11.0));
      this.camera.updateProjectionMatrix();
    }

    const { pos, quat } = this.computeFirstPersonCameraTransform();
    // Add subtle headbob when walking or sprinting on deck or land
    if (!this.isSwimming && this.moveSpeed > 0.3 && Math.abs(this.velY) < 0.1) {
      const bobFreq = this.moveSpeed > 6.2 ? 14.5 : 10.5;
      const bobAmp = this.moveSpeed > 6.2 ? 0.045 : 0.032;
      pos.y += Math.sin(time * bobFreq) * bobAmp * Math.min(1, this.moveSpeed / 4.5);
    }
    this.camera.position.copy(pos);
    this.camera.quaternion.copy(quat);
  }

  private updateCharacterPhysics(dt: number, time: number, input: InputState, blockMovement: boolean): void {
    // Forward & Right horizontal unit vectors from fpYaw (Three.js -Z is forward at yaw=0)
    const fwdX = -Math.sin(this.fpYaw);
    const fwdZ = -Math.cos(this.fpYaw);
    const rightX = Math.cos(this.fpYaw);
    const rightZ = -Math.sin(this.fpYaw);

    let moveX = 0;
    let moveZ = 0;
    if (!blockMovement) {
      if (input.forward) {
        moveX += fwdX;
        moveZ += fwdZ;
      }
      if (input.backward) {
        moveX -= fwdX;
        moveZ -= fwdZ;
      }
      if (input.right) {
        moveX += rightX;
        moveZ += rightZ;
      }
      if (input.left) {
        moveX -= rightX;
        moveZ -= rightZ;
      }
    }

    const moveLen = Math.hypot(moveX, moveZ);
    if (moveLen > 0.001) {
      moveX /= moveLen;
      moveZ /= moveLen;
    }

    const baseWalk = this.isSwimming ? 4.3 : 5.2;
    const sprintMult = input.sprint ? (this.isSwimming ? 1.58 : 1.7) : 1.0;
    const walkSpeed = baseWalk * sprintMult;
    this.moveSpeed = moveLen * walkSpeed;

    if (this.onBoat) {
      // Convert world movement vector into boat's horizontal frame
      const cosB = Math.cos(-this.boat.heading);
      const sinB = Math.sin(-this.boat.heading);
      const localVelX = (moveX * cosB + moveZ * sinB) * walkSpeed;
      const localVelZ = (-moveX * sinB + moveZ * cosB) * walkSpeed;

      const prevLocal = this.boatLocalPos.clone();
      const nextLocal = this.boatLocalPos.clone();
      nextLocal.x += localVelX * dt;
      nextLocal.z += localVelZ * dt;

      const deckFloorY = this.boat.getDeckSurfaceLocalY(nextLocal.x, nextLocal.z);

      // Jump on deck or jump over the boat's gunwale into the sea / onto the pier!
      if (!blockMovement && input.jump && Math.abs(this.velY) < 0.05 && this.boatLocalPos.y <= deckFloorY + 0.08) {
        this.velY = 5.9;
      }

      this.velY -= 14.0 * dt;
      nextLocal.y += this.velY * dt;

      const jumpingOverRailing = nextLocal.y > this.boat.deckY + 0.32;
      if (!jumpingOverRailing) {
        this.boat.clampWalkOnDeck(prevLocal, nextLocal);
      }

      const clampedFloorY = this.boat.getDeckSurfaceLocalY(nextLocal.x, nextLocal.z);
      if (nextLocal.y <= clampedFloorY && this.boat.isPointInsideDeckBounds(nextLocal.x, nextLocal.z)) {
        nextLocal.y = clampedFloorY;
        this.velY = 0;
        this.boatLocalPos.copy(nextLocal);
        this.syncWorldFromBoatLocal();
      } else if (!this.boat.isPointInsideDeckBounds(nextLocal.x, nextLocal.z)) {
        // Player leaped over the bulwarks! Seamlessly detach into world space (pier or ocean)!
        this.boatLocalPos.copy(nextLocal);
        this.syncWorldFromBoatLocal();
        this.onBoat = false;
      } else {
        this.boatLocalPos.copy(nextLocal);
        this.syncWorldFromBoatLocal();
      }
      return;
    }

    // OUTSIDE BOAT (Pier, Island Terrain, or Ocean Swimming)
    this.worldPos.x += moveX * walkSpeed * dt;
    this.worldPos.z += moveZ * walkSpeed * dt;
    this.worldPos.x = THREE.MathUtils.clamp(this.worldPos.x, -540, 540);
    this.worldPos.z = THREE.MathUtils.clamp(this.worldPos.z, -540, 540);

    this.island.resolvePlayerObstacles(this.worldPos, 0.42);

    const groundY = this.island.getWalkableGroundY(this.worldPos.x, this.worldPos.z);
    const waveY = this.ocean.getWaveSample(this.worldPos.x, this.worldPos.z, time).height;

    const wasSwimming = this.isSwimming;
    const deepWater = groundY < waveY - 0.85;

    if (deepWater && this.worldPos.y <= waveY + 0.15) {
      // SWIMMING IN OCEAN
      this.isSwimming = true;
      if (!wasSwimming) {
        this.sound.playSplash(1.1);
      }
      this.velY = 0;
      this.worldPos.y = THREE.MathUtils.lerp(this.worldPos.y, waveY, Math.min(1, dt * 8.0));

      // Allow climbing pier ladder at tip of pier (-44m) by swimming right up to it + Space/Forward
      const distPierTip = Math.hypot(this.worldPos.x - 0, this.worldPos.z - -43.8);
      if (distPierTip < 2.0 && (input.jump || input.forward)) {
        this.isSwimming = false;
        this.worldPos.set(0, 1.32, -45.2);
      }
    } else {
      // WALKING / JUMPING ON LAND OR PIER
      this.isSwimming = false;
      if (!blockMovement && input.jump && Math.abs(this.velY) < 0.05 && this.worldPos.y <= groundY + 0.1) {
        this.velY = 5.5;
      }

      this.velY -= 14.5 * dt;
      this.worldPos.y += this.velY * dt;

      if (this.worldPos.y <= groundY) {
        this.worldPos.y = groundY;
        this.velY = 0;
      }

      // If player jumps from the pier right over the boat's open deck, land aboard automatically!
      const relBoat = this.boat.worldToFlatBoatLocal(this.worldPos);
      if (
        this.velY < 0 &&
        this.boat.isPointInsideDeckBounds(relBoat.x, relBoat.z) &&
        relBoat.y >= this.boat.deckY - 0.3 &&
        relBoat.y <= this.boat.deckY + 1.5
      ) {
        this.onBoat = true;
        this.velY = 0;
        this.boatLocalPos.set(relBoat.x, this.boat.getDeckSurfaceLocalY(relBoat.x, relBoat.z), relBoat.z);
        this.syncWorldFromBoatLocal();
      }
    }
  }
}
