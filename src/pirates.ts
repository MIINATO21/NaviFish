import * as THREE from 'three';
import { Assets } from './assets';
import { SoundEngine } from './audio';
import { FishingBoat } from './boat';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';
import { PlayerController } from './player';

export type PirateState = 'ON_SHIP' | 'JUMPING' | 'BOARDED' | 'WORLD_CHASE' | 'DEAD';

export interface PirateHitResult {
  isHeadshot: boolean;
  died: boolean;
  hitPoint: THREE.Vector3;
}

interface PirateUnit {
  id: number;
  hp: number; // 2 HP: 2 body shots OR 1 headshot
  state: PirateState;
  root: THREE.Group;
  headHitbox: THREE.Mesh;
  bodyHitbox: THREE.Mesh;
  mixer: THREE.AnimationMixer | null;
  actions: Map<string, THREE.AnimationAction>;
  activeClip: string;

  shipSlotOffset: THREE.Vector3;
  jumpProgress: number;
  jumpStartWorld: THREE.Vector3;
  targetDeckLocal: THREE.Vector3;
  deckLocalPos: THREE.Vector3;
  worldPos: THREE.Vector3;

  staggerTimer: number;
  attackCooldown: number;
  slashAnimTimer: number;
  deathTimer: number;
}

interface PirateVessel {
  id: number;
  group: THREE.Group;
  hullContainer: THREE.Group;
  position: THREE.Vector3;
  heading: number;
  speed: number;
  crew: PirateUnit[];
  boardDelayTimer: number;
  sinking: boolean;
  retreating: boolean;
  sinkTimer: number;
  bountyAwarded: boolean;
}

const HITBOX_MAT = new THREE.MeshBasicMaterial({
  colorWrite: false,
  depthWrite: false,
  transparent: true,
  opacity: 0
});

/**
 * Builds an unmistakable, solid, multi-part 3D Pirate Brigantine hull + cannons + deck + masts + black sails,
 * guaranteed visible from Frame 0 even before external GLB finishes loading!
 */
function buildSolidPirateBrigantine(): THREE.Group {
  const ship = new THREE.Group();

  const darkOak = new THREE.MeshStandardMaterial({ color: 0x2b1a10, roughness: 0.8, side: THREE.DoubleSide });
  const deckWood = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.82 });
  const crimsonTrim = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.55 });
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.75 });
  const sailBlack = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    side: THREE.DoubleSide
  });

  // Lofted/sculpted solid hull body (~10.8m long, 3.5m wide, sitting well above waterline!)
  const mainHull = new THREE.Mesh(new THREE.BoxGeometry(3.3, 1.65, 8.2), darkOak);
  mainHull.position.set(0, 0.55, -0.3);
  mainHull.castShadow = true;
  mainHull.receiveShadow = true;
  ship.add(mainHull);

  // Pointed raked Pirate Bow
  const bowWedge = new THREE.Mesh(new THREE.ConeGeometry(2.35, 3.4, 4), darkOak);
  bowWedge.rotation.x = Math.PI / 2;
  bowWedge.rotation.z = Math.PI / 4;
  bowWedge.scale.set(1.0, 1.0, 0.52);
  bowWedge.position.set(0, 0.68, 5.1);
  bowWedge.castShadow = true;
  ship.add(bowWedge);

  // Bowsprit spar
  const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 3.2, 8), deckWood);
  bowsprit.rotation.x = Math.PI / 2 - 0.28;
  bowsprit.position.set(0, 1.65, 6.4);
  ship.add(bowsprit);

  // Raised Stern Quarterdeck (Château arrière pirate)
  const sternCabin = new THREE.Mesh(new THREE.BoxGeometry(3.35, 1.15, 2.6), darkOak);
  sternCabin.position.set(0, 1.75, -3.2);
  sternCabin.castShadow = true;
  ship.add(sternCabin);

  // Walkable Upper Deck & Crimson Gunwale Stripes
  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.18, 0.14, 8.1), deckWood);
  deck.position.set(0, 1.38, -0.25);
  ship.add(deck);

  for (const side of [-1, 1]) {
    const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 8.2), crimsonTrim);
    gunwale.position.set(side * 1.66, 1.48, -0.3);
    ship.add(gunwale);

    // 2 Black Iron Broadside Cannons per side!
    for (const cz of [-1.2, 1.4]) {
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.95, 10), ironMat);
      cannon.rotation.z = side * (Math.PI / 2);
      cannon.position.set(side * 1.85, 1.05, cz);
      ship.add(cannon);
    }
  }

  // Tall Mainmast & Foremast + Billowing Black Pirate Sails
  for (const mz of [-0.6, 2.5]) {
    const h = mz < 0 ? 7.4 : 6.2;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, h, 10), deckWood);
    mast.position.set(0, 1.3 + h * 0.5, mz);
    mast.castShadow = true;
    ship.add(mast);

    const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 4.2, 8), deckWood);
    yard.rotation.z = Math.PI / 2;
    yard.position.set(0, 1.3 + h * 0.78, mz);
    ship.add(yard);

    // Curved billowing black square sail
    const sailGeo = new THREE.CylinderGeometry(2.1, 2.1, h * 0.52, 14, 1, true, -0.65, 1.3);
    sailGeo.rotateZ(Math.PI / 2);
    const sail = new THREE.Mesh(sailGeo, sailBlack);
    sail.position.set(0, 1.3 + h * 0.52, mz - 1.55);
    sail.castShadow = true;
    ship.add(sail);
  }

  // Eerie Amber Stern Lantern
  const lantern = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xf97316 })
  );
  lantern.position.set(0, 2.55, -4.55);
  ship.add(lantern);

  return ship;
}

function createJollyRogerFlag(): THREE.Group {
  const flagGroup = new THREE.Group();
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 256, 160);

  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(68, 125);
  ctx.lineTo(188, 45);
  ctx.moveTo(68, 45);
  ctx.lineTo(188, 125);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(128, 74, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(112, 92, 32, 18);

  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  ctx.arc(117, 72, 7, 0, Math.PI * 2);
  ctx.arc(139, 72, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.65, 1.05),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide })
  );
  mesh.position.set(0, 8.95, -0.65);
  mesh.rotation.y = Math.PI / 2;
  flagGroup.add(mesh);
  return flagGroup;
}

export class PirateManager {
  private readonly vessels: PirateVessel[] = [];
  private readonly looseBoardedPirates: PirateUnit[] = [];
  private nextId = 1;
  private spawnTimer = 10.0;

  public onAlert: ((kind: 'spawn' | 'boarded' | 'ship_sunk') => void) | null = null;
  public onDamagePlayer: ((dmg: number) => void) | null = null;
  public onCrewDefeatedNecklaces: ((necklaces: number) => void) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly playerBoat: FishingBoat,
    private readonly player: PlayerController,
    private readonly ocean: OceanEnvironment,
    private readonly island: IslandWorld,
    private readonly sound: SoundEngine
  ) {}

  private isPlayerAboardBoat(): boolean {
    return this.player.mode === 'BOAT' || this.player.onBoat;
  }

  private getActualPlayerWorldPos(out = new THREE.Vector3()): THREE.Vector3 {
    if (this.player.mode === 'BOAT') {
      return this.playerBoat.localToWorld(this.playerBoat.helmLocalPos, out);
    }
    return out.copy(this.player.worldPos);
  }

  public clearAllPirates(): void {
    for (const v of this.vessels) {
      for (const p of v.crew) {
        this.scene.remove(p.root);
      }
      this.scene.remove(v.group);
    }
    this.vessels.length = 0;
    for (const p of this.looseBoardedPirates) {
      this.scene.remove(p.root);
    }
    this.looseBoardedPirates.length = 0;
    this.spawnTimer = 18.0;
  }

  public getActivePirateThreatCount(): number {
    let count = 0;
    for (const v of this.vessels) {
      if (!v.retreating) {
        count += v.crew.filter((p) => p.state !== 'DEAD').length;
      }
    }
    count += this.looseBoardedPirates.filter((p) => p.state !== 'DEAD').length;
    return count;
  }

  /**
   * Returns distance in meters to the closest living non-retreating pirate or pirate ship (Infinity if none).
   */
  public getClosestPirateDistance(refPos: THREE.Vector3): number {
    let minD = Infinity;
    for (const v of this.vessels) {
      if (!v.sinking && !v.retreating) {
        minD = Math.min(minD, v.position.distanceTo(refPos));
      }
      for (const p of v.crew) {
        if (p.state !== 'DEAD') {
          minD = Math.min(minD, p.root.position.distanceTo(refPos));
        }
      }
    }
    for (const p of this.looseBoardedPirates) {
      if (p.state !== 'DEAD') {
        minD = Math.min(minD, p.root.position.distanceTo(refPos));
      }
    }
    return minD;
  }

  public spawnPirateAmbushNear(x: number, z: number): void {
    if (this.vessels.length >= 2) return;
    const angle = Math.random() * Math.PI * 2;
    const sx = THREE.MathUtils.clamp(x + Math.cos(angle) * 65, -490, 490);
    const sz = THREE.MathUtils.clamp(z + Math.sin(angle) * 65, -490, 490);
    if (this.island.getWaterDepthAt(sx, sz) < 5.0) return;
    this.spawnPirateShipAt(sx, sz);
  }

  private getAllPirates(): PirateUnit[] {
    const all: PirateUnit[] = [...this.looseBoardedPirates];
    for (const v of this.vessels) {
      for (const p of v.crew) {
        if (!all.includes(p)) all.push(p);
      }
    }
    return all;
  }

  private spawnPirateShip(): void {
    const dirFromIsland = new THREE.Vector2(
      this.playerBoat.position.x - this.island.center.x,
      this.playerBoat.position.z - this.island.center.y
    ).normalize();

    const spreadAngle = (Math.random() - 0.5) * 1.4;
    const cosA = Math.cos(spreadAngle);
    const sinA = Math.sin(spreadAngle);
    const dirX = dirFromIsland.x * cosA - dirFromIsland.y * sinA;
    const dirZ = dirFromIsland.x * sinA + dirFromIsland.y * cosA;

    const dist = 88 + Math.random() * 20;
    const sx = THREE.MathUtils.clamp(this.playerBoat.position.x + dirX * dist, -490, 490);
    const sz = THREE.MathUtils.clamp(this.playerBoat.position.z + dirZ * dist, -490, 490);

    if (this.island.getWaterDepthAt(sx, sz) < 5.5) return;
    this.spawnPirateShipAt(sx, sz);
  }

  private spawnPirateShipAt(sx: number, sz: number): void {

    const shipGroup = new THREE.Group();
    shipGroup.position.set(sx, 0, sz);

    // Mount temporary hull only until real textured PirateShip.glb finishes loading, then display 100% pure GLB!
    const hullContainer = new THREE.Group();
    hullContainer.add(buildSolidPirateBrigantine());

    const mountPureGlbShip = (): void => {
      const glbShip = Assets.instantiatePirateShip();
      if (glbShip) {
        hullContainer.clear();
        hullContainer.add(glbShip);
      }
    };
    if (Assets.isLoaded()) mountPureGlbShip();
    else Assets.onReady(mountPureGlbShip);

    shipGroup.add(hullContainer);
    shipGroup.add(createJollyRogerFlag());
    this.scene.add(shipGroup);

    // 3 to 4 Sword-Wielding Pirates standing on the compact Pirate Sloop deck (y = 1.06m)!
    const crewCount = 3 + (Math.random() < 0.45 ? 1 : 0);
    const deckSlots = [
      new THREE.Vector3(-0.68, 1.06, 1.45),
      new THREE.Vector3(0.68, 1.06, 1.25),
      new THREE.Vector3(-0.62, 1.06, -0.75),
      new THREE.Vector3(0.62, 1.06, -0.95)
    ];
    const landingSpots = [
      new THREE.Vector3(-0.95, this.playerBoat.deckY, -2.4),
      new THREE.Vector3(0.95, this.playerBoat.deckY, -2.1),
      new THREE.Vector3(0, this.playerBoat.deckY, -3.2),
      new THREE.Vector3(-0.85, this.playerBoat.deckY, -0.6)
    ];

    const crew: PirateUnit[] = [];
    for (let i = 0; i < crewCount; i++) {
      const p = this.createPirateUnit(deckSlots[i], landingSpots[i]);
      crew.push(p);
      this.scene.add(p.root);
    }

    const heading = Math.atan2(this.playerBoat.position.x - sx, this.playerBoat.position.z - sz);
    this.vessels.push({
      id: this.nextId++,
      group: shipGroup,
      hullContainer,
      position: new THREE.Vector3(sx, 0, sz),
      heading,
      speed: 6.16, // Reduced by 30% from 8.8!
      crew,
      boardDelayTimer: 0.35,
      sinking: false,
      retreating: false,
      sinkTimer: 0,
      bountyAwarded: false
    });

    this.sound.playPirateSpawnHorn();
    this.onAlert?.('spawn');
  }

  private createPirateUnit(shipSlot: THREE.Vector3, targetDeckLocal: THREE.Vector3): PirateUnit {
    const id = this.nextId++;
    const root = new THREE.Group();

    const headHitbox = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), HITBOX_MAT);
    headHitbox.position.set(0, 1.58, 0.02);
    headHitbox.userData = { pirateId: id, hitZone: 'head' };
    root.add(headHitbox);

    const bodyHitbox = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.3, 1.34, 8), HITBOX_MAT);
    bodyHitbox.position.set(0, 0.68, 0);
    bodyHitbox.userData = { pirateId: id, hitZone: 'body' };
    root.add(bodyHitbox);

    const unit: PirateUnit = {
      id,
      hp: 2,
      state: 'ON_SHIP',
      root,
      headHitbox,
      bodyHitbox,
      mixer: null,
      actions: new Map(),
      activeClip: '',
      shipSlotOffset: shipSlot.clone(),
      jumpProgress: 0,
      jumpStartWorld: new THREE.Vector3(),
      targetDeckLocal: targetDeckLocal.clone(),
      deckLocalPos: targetDeckLocal.clone(),
      worldPos: new THREE.Vector3(),
      staggerTimer: 0,
      attackCooldown: 0.6,
      slashAnimTimer: 0,
      deathTimer: 3.4
    };

    const role = id % 2 === 0 ? 'pirate1' : 'pirate2';
    const mountChar = (): void => {
      const inst = Assets.instantiateCharacter(role);
      if (!inst) return;
      root.add(inst.model);

      let rightHand: THREE.Object3D | null = null;
      inst.model.traverse((n) => {
        if (n.name === 'Hand.R' || n.name === 'HandR') rightHand = n;
      });

      const sabre = Assets.instantiateSabre(1.0);
      if (sabre) {
        if (rightHand) {
          sabre.scale.setScalar(0.011);
          sabre.rotation.set(Math.PI * 0.48, 0, 0);
          sabre.position.set(0, 0.001, 0.001);
          (rightHand as THREE.Object3D).add(sabre);
        } else {
          sabre.position.set(0.28, 0.95, 0.25);
          sabre.rotation.x = Math.PI * 0.38;
          root.add(sabre);
        }
      }

      unit.mixer = new THREE.AnimationMixer(inst.model);
      inst.clips.forEach((clip, name) => {
        const act = unit.mixer!.clipAction(clip);
        if (name === 'Death') {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        } else if (name === 'Run' || name === 'Walk') {
          act.timeScale = 0.74; // Sync stride animation with 30% slower movement!
        }
        unit.actions.set(name, act);
      });

      this.playPirateClip(unit, 'Idle_Sword', 0.15);
    };

    if (Assets.isLoaded()) mountChar();
    else Assets.onReady(mountChar);

    return unit;
  }

  private playPirateClip(unit: PirateUnit, clipName: string, fade = 0.2): void {
    if (!unit.mixer || unit.activeClip === clipName) return;
    const next = unit.actions.get(clipName) ?? unit.actions.get('Idle_Neutral');
    if (!next) return;
    const prev = unit.actions.get(unit.activeClip);
    next.reset().fadeIn(fade).play();
    if (prev && prev !== next) prev.fadeOut(fade);
    unit.activeClip = clipName;
  }

  public raycastShot(raycaster: THREE.Raycaster): PirateHitResult | null {
    const living = this.getAllPirates().filter((p) => p.state !== 'DEAD');
    if (living.length === 0) return null;

    const hitboxes: THREE.Object3D[] = [];
    for (const p of living) {
      p.root.updateMatrixWorld(true);
      hitboxes.push(p.headHitbox, p.bodyHitbox);
    }

    const hits = raycaster.intersectObjects(hitboxes, false);
    if (hits.length === 0) return null;

    let chosenHit = hits[0];
    const firstPirateId = chosenHit.object.userData.pirateId as number;
    const headMatch = hits.find(
      (h) => h.object.userData.pirateId === firstPirateId && h.object.userData.hitZone === 'head'
    );
    if (headMatch && headMatch.distance <= chosenHit.distance + 0.45) {
      chosenHit = headMatch;
    }

    const targetPirate = living.find((p) => p.id === (chosenHit.object.userData.pirateId as number));
    if (!targetPirate) return null;

    const isHeadshot = chosenHit.object.userData.hitZone === 'head';
    const dmg = isHeadshot ? 2 : 1;
    targetPirate.hp = Math.max(0, targetPirate.hp - dmg);

    const died = targetPirate.hp <= 0;
    if (isHeadshot) {
      this.sound.playBulletHeadshotAndScream();
    } else {
      this.sound.playBulletBodyHitAndScream(died);
    }

    if (died) {
      targetPirate.state = 'DEAD';
      targetPirate.deathTimer = 3.2;
      this.playPirateClip(targetPirate, 'Death', 0.12);
    } else {
      targetPirate.staggerTimer = 0.48;
      this.playPirateClip(targetPirate, 'HitRecieve', 0.1);
    }

    return {
      isHeadshot,
      died,
      hitPoint: chosenHit.point.clone()
    };
  }

  /**
   * 1-Hit Kill Melee Sabre Cleave! Checks living pirates within melee range & forward slash arc.
   */
  public trySabreKill(origin: THREE.Vector3, forward: THREE.Vector3, maxRange = 3.15): THREE.Vector3 | null {
    const living = this.getAllPirates().filter((p) => p.state !== 'DEAD');
    if (living.length === 0) return null;

    let bestPirate: PirateUnit | null = null;
    let bestDist = Infinity;

    for (const p of living) {
      const center = p.root.position.clone();
      center.y += 1.05;
      const toPirate = center.clone().sub(origin);
      const dist = toPirate.length();
      if (dist > maxRange) continue;

      const dir = dist > 0.001 ? toPirate.divideScalar(dist) : forward;
      const dot = dir.dot(forward);
      // Generous wide slash arc in front of the player (plus ultra-close point-blank clinch)
      if (dot > 0.30 || (dist < 1.45 && dot > -0.1)) {
        if (dist < bestDist) {
          bestDist = dist;
          bestPirate = p;
        }
      }
    }

    if (!bestPirate) return null;

    bestPirate.hp = 0;
    bestPirate.state = 'DEAD';
    bestPirate.deathTimer = 3.2;
    this.playPirateClip(bestPirate, 'Death', 0.1);
    this.sound.playSabreKillAndScream();

    return bestPirate.root.position.clone().add(new THREE.Vector3(0, 1.15, 0));
  }

  public update(dt: number, time: number): void {
    const playerAboard = this.isPlayerAboardBoat();
    const playerWorldPos = this.getActualPlayerWorldPos();

    const distBoatFromIsland = Math.hypot(
      this.playerBoat.position.x - this.island.center.x,
      this.playerBoat.position.z - this.island.center.y
    );

    // 1. ONLY spawn new Pirate Ships when the player is ACTUALLY ABOARD their boat AND far offshore!
    if (playerAboard && distBoatFromIsland > 188 && this.vessels.length < 2) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 25 + Math.random() * 12;
        this.spawnPirateShip();
      }
    }

    // 2. Update Pirate Ships
    for (let vIdx = this.vessels.length - 1; vIdx >= 0; vIdx--) {
      const vessel = this.vessels[vIdx];
      const shipCrewAlive = vessel.crew.filter((p) => p.state === 'ON_SHIP');
      const anyVesselCrewAlive = vessel.crew.some((p) => p.state !== 'DEAD');

      if (!anyVesselCrewAlive && !vessel.sinking) {
        vessel.sinking = true;
        if (!vessel.bountyAwarded) {
          vessel.bountyAwarded = true;
          this.onCrewDefeatedNecklaces?.(2);
          this.onAlert?.('ship_sunk');
        }
      }

      // If player is NOT on their boat (e.g. swimming away or walking on the island) or reached safe harbor,
      // Pirate Ships break off and sail away instead of attacking an unmanned empty boat!
      vessel.retreating = !playerAboard || distBoatFromIsland < 138;

      const distShipToBoat = vessel.position.distanceTo(this.playerBoat.position);
      if (!vessel.sinking && (distShipToBoat > 235 || (vessel.retreating && distShipToBoat > 95 && shipCrewAlive.length === vessel.crew.length))) {
        for (const p of vessel.crew) {
          if (p.state === 'ON_SHIP') this.scene.remove(p.root);
          else this.looseBoardedPirates.push(p);
        }
        this.scene.remove(vessel.group);
        this.vessels.splice(vIdx, 1);
        continue;
      }

      if (vessel.sinking) {
        vessel.sinkTimer += dt;
        vessel.position.y -= dt * 0.9;
        vessel.group.position.copy(vessel.position);
        vessel.group.rotation.z += dt * 0.14;
        vessel.group.rotation.x += dt * 0.08;
        if (vessel.sinkTimer > 6.0) {
          for (const p of vessel.crew) {
            if (p.state === 'ON_SHIP' || p.state === 'DEAD') this.scene.remove(p.root);
            else this.looseBoardedPirates.push(p);
          }
          this.scene.remove(vessel.group);
          this.vessels.splice(vIdx, 1);
        }
        continue;
      }

      // Steer toward player boat ONLY if player is aboard; otherwise turn out to open sea!
      const goalX = vessel.retreating
        ? vessel.position.x + (vessel.position.x - this.island.center.x)
        : this.playerBoat.position.x;
      const goalZ = vessel.retreating
        ? vessel.position.z + (vessel.position.z - this.island.center.y)
        : this.playerBoat.position.z;

      const toTargetX = goalX - vessel.position.x;
      const toTargetZ = goalZ - vessel.position.z;
      const distHoriz = vessel.position.distanceTo(this.playerBoat.position);
      const desiredHeading = Math.atan2(toTargetX, toTargetZ);

      let angleDiff = desiredHeading - vessel.heading;
      angleDiff = Math.atan2(Math.sin(angleDiff), Math.cos(angleDiff));
      vessel.heading += THREE.MathUtils.clamp(angleDiff, -1.2 * dt, 1.2 * dt);

      // Pirate boat speed reduced by 30% (6.23 m/s chase, 5.95 m/s retreat)
      const targetSpd = vessel.retreating
        ? 5.95
        : shipCrewAlive.length === 0
          ? 1.05
          : distHoriz > 9.2
            ? 6.23
            : 0.9;
      vessel.speed = THREE.MathUtils.lerp(vessel.speed, targetSpd, Math.min(1, dt * 2.5));

      vessel.position.x += Math.sin(vessel.heading) * vessel.speed * dt;
      vessel.position.z += Math.cos(vessel.heading) * vessel.speed * dt;

      // Hull bumper with player boat (compact 7.7m pirate sloop)
      const minHullSep = 5.2;
      const dxB = vessel.position.x - this.playerBoat.position.x;
      const dzB = vessel.position.z - this.playerBoat.position.z;
      const dHull = Math.hypot(dxB, dzB);
      if (dHull < minHullSep && dHull > 0.01) {
        vessel.position.x = this.playerBoat.position.x + (dxB / dHull) * minHullSep;
        vessel.position.z = this.playerBoat.position.z + (dzB / dHull) * minHullSep;
      }

      this.island.resolveBoatObstacles(vessel.position, 4.0);

      const wave = this.ocean.getWaveSample(vessel.position.x, vessel.position.z, time);
      vessel.position.y = THREE.MathUtils.lerp(vessel.position.y, wave.height, Math.min(1, dt * 6.5));
      vessel.group.position.copy(vessel.position);
      vessel.group.rotation.y = vessel.heading;
      vessel.group.rotation.z = Math.sin(time * 1.7 + vessel.id) * 0.05;

      // ONLY jump onto the player's boat if the player is ACTUALLY ABOARD their boat!
      if (playerAboard && !vessel.retreating && distHoriz < 11.4 && shipCrewAlive.length > 0) {
        vessel.boardDelayTimer -= dt;
        if (vessel.boardDelayTimer <= 0) {
          vessel.boardDelayTimer = 0.65;
          const jumper = shipCrewAlive[0];
          jumper.state = 'JUMPING';
          jumper.jumpProgress = 0;
          jumper.jumpStartWorld.copy(jumper.root.position);
          this.sound.playPirateBoardingYell();
          this.playPirateClip(jumper, 'Jump', 0.12);
          this.onAlert?.('boarded');
        }
      }

      for (let cIdx = vessel.crew.length - 1; cIdx >= 0; cIdx--) {
        const p = vessel.crew[cIdx];
        if (this.updateSinglePirate(p, vessel, dt, time, playerAboard, playerWorldPos)) {
          this.scene.remove(p.root);
          vessel.crew.splice(cIdx, 1);
        }
      }
    }

    // 3. Update Loose Boarded Pirates
    for (let i = this.looseBoardedPirates.length - 1; i >= 0; i--) {
      const p = this.looseBoardedPirates[i];
      if (this.updateSinglePirate(p, null, dt, time, playerAboard, playerWorldPos)) {
        this.scene.remove(p.root);
        this.looseBoardedPirates.splice(i, 1);
      }
    }
  }

  private updateSinglePirate(
    p: PirateUnit,
    vessel: PirateVessel | null,
    dt: number,
    time: number,
    playerAboard: boolean,
    playerWorldPos: THREE.Vector3
  ): boolean {
    if (p.state === 'DEAD') {
      p.mixer?.update(dt);
      if (p.deckLocalPos && !vessel) {
        this.playerBoat.localToWorld(p.deckLocalPos, p.root.position);
      }
      p.deathTimer -= dt;
      if (p.deathTimer < 0.8) {
        p.root.position.y -= dt * 0.8;
      }
      return p.deathTimer <= 0;
    }

    if (p.staggerTimer > 0) {
      p.staggerTimer -= dt;
      p.mixer?.update(dt);
      if (p.state === 'ON_SHIP' && vessel) {
        const worldPt = p.shipSlotOffset
          .clone()
          .applyAxisAngle(new THREE.Vector3(0, 1, 0), vessel.heading)
          .add(vessel.position);
        p.root.position.copy(worldPt);
      } else if (p.state === 'BOARDED') {
        this.playerBoat.localToWorld(p.deckLocalPos, p.root.position);
      }
      return false;
    }

    if (p.state === 'ON_SHIP' && vessel) {
      const worldPt = p.shipSlotOffset
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), vessel.heading)
        .add(vessel.position);
      p.root.position.copy(worldPt);
      p.root.rotation.y = Math.atan2(
        playerWorldPos.x - worldPt.x,
        playerWorldPos.z - worldPt.z
      );
      this.playPirateClip(p, 'Idle_Sword', 0.2);
      p.mixer?.update(dt);
      return false;
    }

    if (p.state === 'JUMPING') {
      p.jumpProgress = Math.min(1, p.jumpProgress + dt / 0.82);
      const endWorld = this.playerBoat.localToWorld(p.targetDeckLocal, new THREE.Vector3());
      p.root.position.lerpVectors(p.jumpStartWorld, endWorld, p.jumpProgress);
      p.root.position.y += Math.sin(p.jumpProgress * Math.PI) * 3.1;
      p.root.rotation.y = Math.atan2(
        endWorld.x - p.jumpStartWorld.x,
        endWorld.z - p.jumpStartWorld.z
      );
      p.mixer?.update(dt);

      if (p.jumpProgress >= 1) {
        p.state = 'BOARDED';
        p.deckLocalPos.copy(p.targetDeckLocal);
        this.sound.playSplash(0.4);
      }
      return false;
    }

    if (p.state === 'BOARDED') {
      this.playerBoat.localToWorld(p.deckLocalPos, p.root.position);

      // CRITICAL FIX: If the player jumped off their boat, NEVER slash empty air on the boat or deal ghost damage!
      if (!playerAboard) {
        const distToSwimmer = p.root.position.distanceTo(playerWorldPos);
        if (this.player.isSwimming && distToSwimmer < 22) {
          // Jump into the water after the swimming player!
          p.worldPos.copy(p.root.position);
          p.state = 'WORLD_CHASE';
          return false;
        }
        // Player is far away or on the island -> pirate stands idle on deck (0 attacks!) or despawns if player is far on land
        if (distToSwimmer > 55) {
          return true;
        }
        this.playPirateClip(p, 'Idle_Sword', 0.25);
        p.root.rotation.y = Math.atan2(
          playerWorldPos.x - p.root.position.x,
          playerWorldPos.z - p.root.position.z
        );
        p.mixer?.update(dt);
        return false;
      }

      // Player IS aboard the boat: chase player on deck & attack ONLY within real 3D world melee range!
      const goalLocal =
        this.player.mode === 'BOAT' ? this.playerBoat.helmLocalPos : this.player.boatLocalPos;

      const dx = goalLocal.x - p.deckLocalPos.x;
      const dz = goalLocal.z - p.deckLocalPos.z;
      const localDist = Math.hypot(dx, dz);

      p.attackCooldown = Math.max(0, p.attackCooldown - dt);
      if (p.slashAnimTimer > 0) p.slashAnimTimer -= dt;

      if (localDist > 1.55) {
        const moveSpd = 2.62; // Reduced by 30% from 3.75!
        p.deckLocalPos.x += (dx / localDist) * moveSpd * dt;
        p.deckLocalPos.z += (dz / localDist) * moveSpd * dt;
        p.deckLocalPos.x = THREE.MathUtils.clamp(p.deckLocalPos.x, -1.48, 1.48);
        p.deckLocalPos.z = THREE.MathUtils.clamp(p.deckLocalPos.z, -4.4, 2.0);
        p.deckLocalPos.y = this.playerBoat.getDeckSurfaceLocalY(p.deckLocalPos.x, p.deckLocalPos.z);
        if (p.slashAnimTimer <= 0) {
          this.playPirateClip(p, 'Run', 0.18);
        }
      }

      this.playerBoat.localToWorld(p.deckLocalPos, p.root.position);
      const true3DDist = p.root.position.distanceTo(playerWorldPos);

      if (localDist <= 1.55 && true3DDist <= 2.2) {
        if (p.attackCooldown <= 0) {
          p.attackCooldown = 1.38;
          p.slashAnimTimer = 0.55;
          this.playPirateClip(p, 'Sword_Slash', 0.1);
          this.sound.playPirateSwordSlashHit();
          this.onDamagePlayer?.(1);
        } else if (p.slashAnimTimer <= 0) {
          this.playPirateClip(p, 'Idle_Sword', 0.2);
        }
      }

      p.root.rotation.y = Math.atan2(
        playerWorldPos.x - p.root.position.x,
        playerWorldPos.z - p.root.position.z
      );
      p.mixer?.update(dt);
      return false;
    }

    if (p.state === 'WORLD_CHASE') {
      // If player climbed onto dry land on the island or moved > 45m away, pirates abandon chase in the sea!
      if (!this.player.isSwimming && !playerAboard) {
        const playerGround = this.island.getWalkableGroundY(playerWorldPos.x, playerWorldPos.z);
        if (playerGround > 1.1) {
          return true;
        }
      }
      if (p.worldPos.distanceTo(playerWorldPos) > 48) {
        return true;
      }

      const dx = playerWorldPos.x - p.worldPos.x;
      const dz = playerWorldPos.z - p.worldPos.z;
      const distHoriz = Math.hypot(dx, dz);

      p.attackCooldown = Math.max(0, p.attackCooldown - dt);
      if (p.slashAnimTimer > 0) p.slashAnimTimer -= dt;

      if (distHoriz > 1.6) {
        const spd = 2.59; // Reduced by 30% from 3.70!
        p.worldPos.x += (dx / distHoriz) * spd * dt;
        p.worldPos.z += (dz / distHoriz) * spd * dt;
        if (p.slashAnimTimer <= 0) this.playPirateClip(p, 'Run', 0.2);
      }

      const groundY = this.island.getWalkableGroundY(p.worldPos.x, p.worldPos.z);
      const waveY = this.ocean.getWaveSample(p.worldPos.x, p.worldPos.z, time).height;
      p.worldPos.y = Math.max(groundY, waveY - 0.55);
      p.root.position.copy(p.worldPos);

      // Strict true 3D distance check before sword damage!
      if (p.root.position.distanceTo(playerWorldPos) <= 2.15 && p.attackCooldown <= 0) {
        p.attackCooldown = 1.4;
        p.slashAnimTimer = 0.55;
        this.playPirateClip(p, 'Sword_Slash', 0.1);
        this.sound.playPirateSwordSlashHit();
        this.onDamagePlayer?.(1);
      }

      p.root.rotation.y = Math.atan2(dx, dz);
      p.mixer?.update(dt);
    }

    return false;
  }
}
