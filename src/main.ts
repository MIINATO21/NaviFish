import * as THREE from 'three';
import { Assets } from './assets';
import { SoundEngine } from './audio';
import { FishingBoat } from './boat';
import { FishingController } from './fishing';
import { t } from './i18n';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';
import { PirateManager } from './pirates';
import { InputState, PlayerController } from './player';
import { WorldQuestManager } from './quests';
import { RifleController } from './rifle';
import { SabreController } from './sabre';
import { GameStateManager } from './state';
import { getFishName } from './types';
import { GameUI } from './ui';
import { WorldLandmarkManager } from './world_landmarks';

class NaviFishGame {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly clock = new THREE.Clock();

  private readonly sound = new SoundEngine();
  private readonly state = new GameStateManager();
  private readonly ocean: OceanEnvironment;
  private readonly island: IslandWorld;
  private readonly landmarks: WorldLandmarkManager;
  private readonly boat: FishingBoat;
  private readonly player: PlayerController;
  private readonly pirates: PirateManager;
  private readonly quests: WorldQuestManager;
  private readonly fishing: FishingController;
  private readonly rifle: RifleController;
  private readonly sabre: SabreController;
  private readonly ui: GameUI;

  private readonly input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    sprint: false,
    mouseLeftDown: false
  };
  private rightMouseDown = false;

  private programmaticUnlock = false;
  private hasInteracted = false;
  private lastMouseX: number | null = null;
  private lastMouseY: number | null = null;
  private normMouseX = 0;
  private lastRifleSlotState = '';

  constructor() {
    const container = document.getElementById('game-container')!;

    void Assets.preloadAll();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0xb8dcf0, 0.00078);

    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.08, 1550);
    this.scene.add(this.camera);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e3a5f, 1.05);
    this.scene.add(hemiLight);

    // Subtle procedural sky/sea environment map so metallic PBR weapons & fish shine naturally!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x7dd3fc);
    const envBottom = new THREE.Mesh(
      new THREE.SphereGeometry(10, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: 0x1e3a5f, side: THREE.BackSide })
    );
    envScene.add(envBottom);
    this.scene.environment = pmrem.fromScene(envScene).texture;
    pmrem.dispose();

    const sunLight = new THREE.DirectionalLight(0xfff5dc, 2.1);
    sunLight.position.set(85, 95, -95);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 340;
    const d = 110;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0005;
    this.scene.add(sunLight);

    // World & Entities
    this.ocean = new OceanEnvironment(this.scene);
    this.island = new IslandWorld(this.scene);
    this.landmarks = new WorldLandmarkManager(this.scene, this.island, this.ocean);
    this.boat = new FishingBoat(this.scene);

    this.boat.position.set(22, 0, -22);
    this.boat.heading = 2.65;
    this.boat.group.position.copy(this.boat.position);
    this.boat.group.rotation.y = this.boat.heading;

    this.player = new PlayerController(this.camera, this.boat, this.island, this.ocean, this.sound);
    this.pirates = new PirateManager(
      this.scene,
      this.boat,
      this.player,
      this.ocean,
      this.island,
      this.sound
    );
    this.quests = new WorldQuestManager(
      this.scene,
      this.island,
      this.ocean,
      this.boat,
      this.player,
      this.pirates,
      this.state,
      this.sound
    );
    this.fishing = new FishingController(
      this.scene,
      this.camera,
      this.player,
      this.boat,
      this.ocean,
      this.island,
      this.state,
      this.sound
    );
    this.rifle = new RifleController(
      this.scene,
      this.camera,
      this.player,
      this.island,
      this.pirates,
      this.state,
      this.sound
    );
    this.sabre = new SabreController(
      this.scene,
      this.camera,
      this.player,
      this.island,
      this.pirates,
      this.state,
      this.sound
    );
    this.ui = new GameUI(
      this.state,
      this.boat,
      this.player,
      this.fishing,
      this.rifle,
      this.sabre,
      this.pirates,
      this.island,
      this.ocean,
      this.quests,
      this.sound
    );

    // Callbacks
    this.quests.onToast = (msg, style) => this.ui.showToast(msg, style);
    this.sabre.onHitFeedback = () => this.ui.flashHitmarker(true);
    this.player.adsZoomUpgraded = this.state.upgrades.rifle >= 2;

    this.state.onStateChange = () => {
      this.player.adsZoomUpgraded = this.state.upgrades.rifle >= 2;
      this.ui.refreshInventoryAndHeader();
      this.boat.syncHoldFishVisuals(this.state.boatHold);
      this.boat.syncUpgradesVisuals(this.state.upgrades.nets, this.state.upgrades.crew);
      this.boat.syncRifleOnDeck(this.state.rifleOnDeck);
      this.island.syncManorBuilt(this.state.manorBuilt);
      this.quests.syncSitesAndBadges();
    };

    this.state.onQuestStageCompleted = (stage, reward) => {
      this.sound.playCatchFanfare();
      const s = t(this.state.lang);
      if (stage >= 8) {
        this.island.triggerCelebrationFireworks(16.0);
        this.ui.showToast(s.toastQuestLegend.replace('{r}', String(reward)), 'gold');
      } else {
        this.ui.showToast(
          s.toastQuestAdvance.replace('{s}', String(stage)).replace('{r}', String(reward)),
          'gold'
        );
      }
    };

    this.ui.onBuildManorRequested = () => {
      this.tryBuildManor();
    };

    this.state.onPlayerDamaged = () => {
      this.ui.flashDamageOverlay();
    };

    this.state.onPlayerDefeated = () => {
      // Respawn safely near the island port!
      this.pirates.clearAllPirates();
      this.fishing.cancelToIdle();
      this.boat.position.set(16, 0, -48);
      this.boat.heading = 2.8;
      this.boat.speed = 0;
      this.boat.throttle = 0;
      this.player.onBoat = true;
      this.player.isSwimming = false;
      this.player.boatLocalPos.copy(this.boat.helmLocalPos);
      this.player.syncWorldFromBoatLocal();
      this.ui.showToast(t(this.state.lang).toastPlayerKO, 'warn');
    };

    this.pirates.onDamagePlayer = (dmg) => {
      this.state.damagePlayer(dmg);
    };

    this.pirates.onCrewDefeatedNecklaces = (count) => {
      this.state.addPirateNecklaces(count);
    };

    this.pirates.onAlert = (kind) => {
      const s = t(this.state.lang);
      if (kind === 'spawn') this.ui.showToast(s.toastPirateSpawn, 'warn');
      else if (kind === 'boarded') this.ui.showToast(s.toastPirateBoard, 'warn');
      else if (kind === 'ship_sunk') this.ui.showToast(s.toastPirateSunk, 'gold');
    };

    this.state.onPassiveCatch = (fish, src) => {
      const fName = getFishName(fish.speciesId, this.state.lang, fish.name);
      const icon = src === 'filets' ? '🕸️' : '👷';
      this.ui.showToast(`${icon} +1 ${fName} (${fish.value} €)`, 'normal');
    };

    this.fishing.onToast = (msg, style) => this.ui.showToast(msg, style);
    this.fishing.onCatchSuccess = (fish) => {
      this.ui.showCatchCard(fish);
    };

    this.rifle.onToast = (msg, style) => this.ui.showToast(msg, style);
    this.rifle.onTargetHitFeedback = (isHeadshot) => this.ui.flashHitmarker(Boolean(isHeadshot));

    this.ui.onUpgradesChanged = () => {
      this.player.adsZoomUpgraded = this.state.upgrades.rifle >= 2;
      this.rifle.syncAmmoCapacityOnUpgrade();
      this.boat.syncUpgradesVisuals(this.state.upgrades.nets, this.state.upgrades.crew);
      this.boat.syncRifleOnDeck(this.state.rifleOnDeck);
      this.ui.refreshInventoryAndHeader();
    };

    this.ui.onLanguageToggled = () => {
      this.resetMovementInputs();
      if (!this.ui.isAnyModalOpen()) {
        this.safeRequestPointerLock();
      }
    };

    this.ui.onModalClosedResumeLock = () => {
      this.lastMouseX = null;
      this.lastMouseY = null;
      this.normMouseX = 0;
      this.renderer.domElement.focus();
      this.safeRequestPointerLock();
    };

    // Initial visual sync
    this.boat.syncHoldFishVisuals(this.state.boatHold);
    this.boat.syncUpgradesVisuals(this.state.upgrades.nets, this.state.upgrades.crew);
    this.boat.syncRifleOnDeck(this.state.rifleOnDeck);
    this.island.syncManorBuilt(this.state.manorBuilt);

    Assets.onReady(() => {
      this.ui.refreshInventoryAndHeader();
      this.boat.syncHoldFishVisuals(this.state.boatHold);
    });

    this.bindInputs();
    this.animate();
  }

  private safeRequestPointerLock(): void {
    try {
      if (document.pointerLockElement !== this.renderer.domElement && !this.ui.isAnyModalOpen()) {
        const maybePromise = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => {});
        }
      }
    } catch {
      // Ignore
    }
  }

  private safeExitPointerLock(): void {
    if (document.pointerLockElement) {
      this.programmaticUnlock = true;
      document.exitPointerLock();
      setTimeout(() => {
        this.programmaticUnlock = false;
      }, 140);
    }
  }

  // Language-aware keyboard controls: WASD in English, ZQSD in French
  private isForwardKey(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if (e.code === 'ArrowUp') return true;
    return this.state.lang === 'en' ? k === 'w' : k === 'z' || e.code === 'KeyW';
  }
  private isBackwardKey(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    return k === 's' || e.code === 'KeyS' || e.code === 'ArrowDown';
  }
  private isLeftKey(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if (e.code === 'ArrowLeft') return true;
    return this.state.lang === 'en' ? k === 'a' : k === 'q' || e.code === 'KeyA';
  }
  private isRightKey(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    return k === 'd' || e.code === 'KeyD' || e.code === 'ArrowRight';
  }
  private isSprintKey(e: KeyboardEvent): boolean {
    return e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.key === 'Shift';
  }

  private bindInputs(): void {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('contextmenu', (e) => e.preventDefault());

    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === this.renderer.domElement;
      this.lastMouseX = null;
      this.lastMouseY = null;
      if (!locked && !this.programmaticUnlock && !this.ui.isAnyModalOpen()) {
        this.resetMovementInputs();
        this.ui.openEscapeModal();
      }
    });

    this.renderer.domElement.addEventListener('mousedown', (e) => {
      this.sound.unlock();
      this.hasInteracted = true;
      if (this.ui.isAnyModalOpen()) return;

      this.safeRequestPointerLock();

      if (e.button === 2) {
        this.rightMouseDown = true;
      }

      if (this.player.mode === 'CHARACTER') {
        if (e.button === 0) this.input.mouseLeftDown = true;
        this.sabre.onMouseDown(e.button);
        this.fishing.onMouseDown(e.button);
        this.rifle.onMouseDown(e.button);
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.input.mouseLeftDown = false;
        this.fishing.onMouseUp(0);
      }
      if (e.button === 2) {
        this.rightMouseDown = false;
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (this.ui.isAnyModalOpen()) {
        this.lastMouseX = null;
        this.lastMouseY = null;
        this.normMouseX = 0;
        return;
      }

      const isLocked = document.pointerLockElement === this.renderer.domElement;
      if (isLocked) {
        this.normMouseX = 0;
        this.player.onMouseMove(e.movementX, e.movementY);
      } else if (this.hasInteracted || this.player.mode === 'CHARACTER') {
        let dx = e.movementX;
        let dy = e.movementY;
        if (dx === 0 && dy === 0 && this.lastMouseX !== null && this.lastMouseY !== null) {
          dx = e.clientX - this.lastMouseX;
          dy = e.clientY - this.lastMouseY;
        }
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.normMouseX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        this.player.onMouseMove(dx, dy);
      }
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (this.ui.isAnyModalOpen()) return;
        if (this.player.mode === 'BOAT') {
          this.player.onWheelZoom(e.deltaY);
        } else if (this.player.mode === 'CHARACTER' && !this.fishing.isBusyFishing()) {
          const dir = e.deltaY > 0 ? 1 : -1;
          this.ui.selectInventorySlot((this.state.selectedSlot + dir + 4) % 4);
        }
      },
      { passive: true }
    );

    window.addEventListener('keydown', (e) => {
      this.sound.unlock();
      this.hasInteracted = true;

      if (e.code === 'Escape' || e.code === 'Tab') {
        e.preventDefault();
        this.resetMovementInputs();
        if (document.pointerLockElement) {
          this.safeExitPointerLock();
          this.ui.openEscapeModal();
        } else {
          this.ui.toggleEscapeModal();
        }
        return;
      }

      if (e.code === 'KeyM' && !e.repeat) {
        e.preventDefault();
        this.resetMovementInputs();
        if (this.ui.isMapOpen()) {
          this.ui.closeAllModals(true);
        } else {
          this.safeExitPointerLock();
          this.ui.openMapModal();
        }
        return;
      }

      if (e.code === 'KeyE' && !e.repeat && this.ui.isQuickCloseModalOpen()) {
        e.preventDefault();
        this.ui.closeAllModals(true);
        return;
      }

      if (this.ui.isAnyModalOpen()) return;

      if (document.pointerLockElement !== this.renderer.domElement) {
        this.safeRequestPointerLock();
      }

      if (this.isForwardKey(e)) this.input.forward = true;
      if (this.isBackwardKey(e)) this.input.backward = true;
      if (this.isLeftKey(e)) this.input.left = true;
      if (this.isRightKey(e)) this.input.right = true;
      if (this.isSprintKey(e)) this.input.sprint = true;
      if (e.code === 'Space') this.input.jump = true;

      // Reload Carabine [R]
      if (e.code === 'KeyR' && !e.repeat) {
        this.rifle.startReload();
      }

      // Inventory hotkeys 1..4 & Permanent Side Sabre [V]
      if (e.code === 'Digit1') this.ui.selectInventorySlot(0);
      if (e.code === 'Digit2') this.ui.selectInventorySlot(1);
      if (e.code === 'Digit3') this.ui.selectInventorySlot(2);
      if (e.code === 'Digit4') this.ui.selectInventorySlot(3);
      if (e.code === 'KeyV' && !e.repeat) {
        this.ui.toggleSabre();
      }

      // Toggle Boat Helm <-> First-Person Character [F]
      if (e.code === 'KeyF' && !e.repeat) {
        if (this.player.mode === 'BOAT') {
          this.player.startTransitionToCharacter();
          this.safeRequestPointerLock();
        } else if (this.player.mode === 'CHARACTER' && !this.fishing.isBusyFishing()) {
          if (this.player.isNearHelm()) {
            this.player.startTransitionToBoat();
            this.safeRequestPointerLock();
          } else if (this.player.onBoat) {
            this.ui.showToast(t(this.state.lang).toastNearHelmHint, 'normal');
          }
        }
      }

      // Contextual Interact [E] (Offshore Quest Sites in Boat/Character + Island NPCs/Market/Hold)
      if (e.code === 'KeyE' && !e.repeat && !this.fishing.isBusyFishing()) {
        if (this.quests.interactWithNearbySeaSite()) {
          return;
        }
      }

      if (e.code === 'KeyE' && !e.repeat && this.player.mode === 'CHARACTER' && !this.fishing.isBusyFishing()) {
        const s = t(this.state.lang);
        const nearbyNpc = this.quests.getNearbyIslandNpc();
        if (nearbyNpc) {
          this.resetMovementInputs();
          this.safeExitPointerLock();
          this.ui.openNpcModal(nearbyNpc);
        } else if (this.player.isNearFishMarket()) {
          this.resetMovementInputs();
          this.safeExitPointerLock();
          this.ui.openMarketModal();
        } else if (this.player.isNearGarage()) {
          this.resetMovementInputs();
          this.safeExitPointerLock();
          this.ui.openGarageModal();
        } else if (this.player.isNearSeaGuild()) {
          this.resetMovementInputs();
          this.safeExitPointerLock();
          this.ui.openGuildModal();
        } else if (!this.state.manorBuilt && this.player.isNearManorSite()) {
          this.tryBuildManor();
        } else if (this.player.isNearRifleRack()) {
          if (this.state.rifleOnDeck) {
            const slotIdx = this.state.pickupRifleFromDeck();
            if (slotIdx === -1) {
              this.ui.showToast(s.toastInvFull, 'warn');
            } else {
              this.sound.playBoltClose();
              this.ui.showToast(s.toastRiflePicked, 'gold');
            }
          } else if (this.state.storeRifleOnDeck()) {
            this.sound.playCartridgeInsert();
            this.ui.showToast(s.toastRifleStored, 'normal');
          }
        } else if (this.player.isNearBoatHold()) {
          this.resetMovementInputs();
          this.safeExitPointerLock();
          this.ui.openHoldModal();
        } else if (this.player.canDisembarkOntoPier()) {
          this.player.disembarkOntoPier();
        } else if (this.player.canBoardBoatFromOutside()) {
          this.player.boardBoatFromOutside();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (this.isForwardKey(e)) this.input.forward = false;
      if (this.isBackwardKey(e)) this.input.backward = false;
      if (this.isLeftKey(e)) this.input.left = false;
      if (this.isRightKey(e)) this.input.right = false;
      if (this.isSprintKey(e)) this.input.sprint = false;
      if (e.code === 'Space') this.input.jump = false;
    });
  }

  private tryBuildManor(): void {
    const s = t(this.state.lang);
    if (this.state.buildCaptainsManor()) {
      this.sound.playCatchFanfare();
      this.island.syncManorBuilt(true);
      this.island.triggerCelebrationFireworks(10.0);
      this.ui.showToast(s.toastManorBuilt, 'gold');
    } else {
      this.ui.showToast(s.toastNotEnoughGold, 'warn');
    }
  }

  private resetMovementInputs(): void {
    this.input.forward = false;
    this.input.backward = false;
    this.input.left = false;
    this.input.right = false;
    this.input.jump = false;
    this.input.sprint = false;
    this.input.mouseLeftDown = false;
    this.rightMouseDown = false;
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;
    const modalOpen = this.ui.isAnyModalOpen();

    const helmActive = this.player.mode === 'BOAT' && !modalOpen;
    const throttleIn = helmActive ? (this.input.forward ? 1 : 0) - (this.input.backward ? 1 : 0) : 0;
    const steerIn = helmActive ? (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0) : 0;

    // 1. Update Fishing Boat Physics & Buoyancy
    this.boat.update(
      dt,
      elapsed,
      this.ocean,
      this.state.upgrades.engine,
      throttleIn,
      steerIn,
      this.player.mode === 'BOAT',
      (x, z) => this.island.getWaterDepthAt(x, z),
      (pos, r) => this.island.resolveBoatObstacles(pos, r)
    );

    // 2. Update Ocean & Hull Cutout
    this.ocean.update(elapsed, this.camera.position, this.island.center, this.boat.position, this.boat.heading);

    // 3. Update Island, Landmarks, Targets & World Quests
    this.island.update(elapsed, dt);
    this.landmarks.update(dt, elapsed);
    this.quests.update(dt, elapsed);

    // 4. Update Pirates & Player 20s Health Regeneration!
    if (!modalOpen) {
      this.pirates.update(dt, elapsed);
      this.state.updateHealthRegen(dt);
    }

    // 5. Update Carabine Rifle & Sabre Cutlass
    this.rifle.update(dt, !modalOpen && this.rightMouseDown);
    if (!modalOpen) {
      this.sabre.update(dt);
    }
    this.player.adsAmount = this.rifle.adsAmount;

    const rifleBadgeState = `${this.rifle.ammoInChamber}-${this.state.upgrades.rifle}-${this.state.lang}`;
    if (rifleBadgeState !== this.lastRifleSlotState) {
      this.lastRifleSlotState = rifleBadgeState;
      this.ui.refreshInventoryAndHeader();
    }

    // 6. Update Player Camera & Movement
    if (!modalOpen && document.pointerLockElement !== this.renderer.domElement && this.hasInteracted) {
      this.player.applyUnlockedEdgeTurn(dt, this.normMouseX);
    }
    const freezeWalk = modalOpen || this.fishing.phase === 'FIGHTING' || this.fishing.phase === 'CHARGING';
    this.player.update(dt, elapsed, this.input, freezeWalk);

    // 7. Update Rod Fishing & 1st-Person Viewmodel
    if (!modalOpen) {
      this.fishing.update(
        dt,
        elapsed,
        this.input.mouseLeftDown,
        this.input.left,
        this.input.right,
        this.rifle.getAnimParams(),
        this.sabre.getAnimParams()
      );
    }

    // 8. Update Passive Nets & Crew
    const boatDepth = this.island.getWaterDepthAt(this.boat.position.x, this.boat.position.z);
    const boatHotspot = this.ocean.getHotspotBonusAt(this.boat.position.x, this.boat.position.z);
    this.state.updatePassiveSystems(dt, Math.abs(this.boat.speed), boatDepth, boatHotspot);

    // 9. Audio & UI
    this.sound.updateEngine(Math.abs(this.boat.throttle), this.player.mode === 'BOAT');
    const refPos = this.player.mode === 'BOAT' ? this.boat.position : this.player.worldPos;
    this.sound.updatePirateProximity(dt, modalOpen ? Infinity : this.pirates.getClosestPirateDistance(refPos));
    this.ui.refreshOpenMapCanvas();
    this.ui.updateFrame(dt, this.camera);

    // 10. Render
    this.renderer.render(this.scene, this.camera);
  };
}

new NaviFishGame();
