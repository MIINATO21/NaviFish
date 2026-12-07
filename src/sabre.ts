import * as THREE from 'three';
import { SoundEngine } from './audio';
import { SabreAnimParams } from './character';
import { IslandWorld } from './island';
import { PirateManager } from './pirates';
import { PlayerController } from './player';
import { GameStateManager } from './state';

interface SlashParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

export class SabreController {
  private drawTimer = 1.0;
  private slashTimer = -1;
  private readonly slashDuration = 0.36;
  private slashHitDone = false;
  private slashDir: 1 | -1 = -1;

  private readonly raycaster = new THREE.Raycaster();
  private readonly particles: SlashParticle[] = [];

  public onHitFeedback: (() => void) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly player: PlayerController,
    private readonly island: IslandWorld,
    private readonly pirates: PirateManager,
    private readonly state: GameStateManager,
    private readonly sound: SoundEngine
  ) {}

  public isSabreEquipped(): boolean {
    return this.player.mode === 'CHARACTER' && this.state.sabreEquipped;
  }

  public triggerDraw(): void {
    this.drawTimer = 0;
    this.slashTimer = -1;
    this.slashHitDone = false;
    this.sound.playSabreDraw();
  }

  public onMouseDown(button: number): void {
    if (!this.isSabreEquipped() || button !== 0) return;
    // Allow crisp follow-up swings near the end of recovery
    if (this.slashTimer >= 0 && this.slashTimer < this.slashDuration * 0.76) return;

    this.slashTimer = 0;
    this.slashHitDone = false;
    this.slashDir = this.slashDir === 1 ? -1 : 1;
    this.sound.playSabreAttack();
  }

  private spawnBloodAndSteelSparks(pt: THREE.Vector3, isPirate: boolean): void {
    const count = isPirate ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const col = isPirate ? (i % 4 === 0 ? 0xfef08a : 0xdc2626) : 0xfbbf24;
      const p = new THREE.Mesh(
        new THREE.SphereGeometry(isPirate ? 0.038 : 0.03, 6, 6),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 })
      );
      p.position.copy(pt);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 4.4,
        1.2 + Math.random() * 3.0,
        (Math.random() - 0.5) * 4.4
      );
      this.scene.add(p);
      this.particles.push({ mesh: p, vel, age: 0, maxAge: 0.45 });
    }
  }

  public getAnimParams(): SabreAnimParams {
    return {
      drawProgress: this.drawTimer,
      slashProgress: this.slashTimer >= 0 ? this.slashTimer / this.slashDuration : -1,
      slashDir: this.slashDir
    };
  }

  public update(dt: number): void {
    if (!this.isSabreEquipped()) {
      this.slashTimer = -1;
      this.drawTimer = 1.0;
    } else {
      if (this.drawTimer < 1.0) {
        this.drawTimer = Math.min(1.0, this.drawTimer + dt / 0.2);
      }

      if (this.slashTimer >= 0) {
        this.slashTimer += dt;
        const p = this.slashTimer / this.slashDuration;

        // Active cleave window: 1 Sabre hit kills a pirate!
        if (p >= 0.16 && p <= 0.54 && !this.slashHitDone) {
          const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
          const pirateHitPt = this.pirates.trySabreKill(this.camera.position, fwd, 3.15);
          if (pirateHitPt) {
            this.slashHitDone = true;
            this.spawnBloodAndSteelSparks(pirateHitPt, true);
            this.state.recordPirateDefeated();
            this.onHitFeedback?.();
          } else {
            // Also allow close-range melee knock-down on island practice targets
            this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
            this.raycaster.far = 2.6;
            const targetHit = this.island.raycastRifleShot(this.raycaster);
            if (targetHit && targetHit.hitTarget) {
              this.slashHitDone = true;
              this.sound.playTargetHit(targetHit.isBullseye);
              this.spawnBloodAndSteelSparks(targetHit.hitPoint, false);
              this.onHitFeedback?.();
            }
          }
        }

        if (this.slashTimer >= this.slashDuration) {
          this.slashTimer = -1;
        }
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.scene.remove(pt.mesh);
        pt.mesh.geometry.dispose();
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= 6.5 * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      (pt.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - pt.age / pt.maxAge);
    }
  }
}
