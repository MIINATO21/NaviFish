import * as THREE from 'three';
import { createFish3DMesh, FishermanModel } from './character';
import {
  createRoofTileTexture,
  createSignBannerTexture,
  createStoneWallTexture,
  createWoodPlankTexture
} from './textures';
import { FISH_CATALOG } from './types';

interface CircleCollider {
  x: number;
  z: number;
  r: number;
}

interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TargetHitResult {
  hitTarget: boolean;
  isBullseye: boolean;
  hitPoint: THREE.Vector3;
  distance: number;
}

interface ShootingTargetObj {
  hingeGroup: THREE.Group;
  discMesh: THREE.Mesh;
  centerWorld: THREE.Vector3;
  isDown: boolean;
  resetTimer: number;
  currentTilt: number;
}

export class IslandWorld {
  public readonly group = new THREE.Group();
  public readonly center = new THREE.Vector2(0, -168);
  public readonly emeraldCenter = new THREE.Vector2(345, -305);
  public readonly blackrockCenter = new THREE.Vector2(-345, 325);
  public readonly marketInteractPos = new THREE.Vector3(0, 2.5, -101.8);
  public readonly manorInteractPos = new THREE.Vector3(-13.5, 2.5, -99.5);
  public readonly garageInteractPos = new THREE.Vector3(284.2, 2.5, -305.0);
  public readonly guildInteractPos = new THREE.Vector3(-278.2, 2.5, 325.0);
  public readonly pierTipPos = new THREE.Vector3(0, 1.28, -44);

  private readonly circleColliders: CircleCollider[] = [];
  private readonly boatCircleColliders: CircleCollider[] = [];
  private readonly playerBoxColliders: BoxCollider[] = [];
  private readonly boatBoxColliders: BoxCollider[] = [];
  private lighthouseHead!: THREE.Group;
  private fishmonger!: FishermanModel;
  private garageMaster!: FishermanModel;
  private guildMaster!: FishermanModel;
  private terrainMesh!: THREE.Mesh;
  private readonly allTerrainMeshes: THREE.Mesh[] = [];
  private manorPlotGroup = new THREE.Group();
  private manorVillaGroup = new THREE.Group();
  private readonly fireworks: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; age: number; maxAge: number }> = [];
  private fireworkBurstTimer = 0;
  private fireworkShowRemaining = 0;
  private readonly sceneRef: THREE.Scene;
  private readonly targets: ShootingTargetObj[] = [];
  private readonly targetDiscs: THREE.Mesh[] = [];

  // Pier geometry bounds (world coordinates)
  private readonly pierMinX = -2.8;
  private readonly pierMaxX = 2.8;
  private readonly pierMinZ = -98.0;
  private readonly pierMaxZ = -44.0;
  private readonly pierDeckY = 1.28;

  constructor(scene: THREE.Scene) {
    this.sceneRef = scene;
    this.buildTerrainMesh();
    this.buildSecondaryIslandsTerrainMeshes();
    this.buildHarborPierAndPlaza();
    this.buildFishMarketBuilding();
    this.buildEmeraldGarageAndPier();
    this.buildBlackrockGuildAndPier();
    this.buildCaptainsManorSite();
    this.buildShootingRangeTargets();
    this.buildVillageCottagesAndLighthouse();
    this.buildTreesAndRocks();

    scene.add(this.group);
  }

  public addPlayerCircleCollider(x: number, z: number, r: number): void {
    this.circleColliders.push({ x, z, r });
  }

  public addBoatCircleCollider(x: number, z: number, r: number): void {
    this.boatCircleColliders.push({ x, z, r });
  }

  public addBoatBoxCollider(minX: number, maxX: number, minZ: number, maxZ: number): void {
    this.boatBoxColliders.push({ minX, maxX, minZ, maxZ });
  }

  private getMainIslandHeight(x: number, z: number): number {
    const dx = x - this.center.x;
    const dz = z - this.center.y;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const angle = Math.atan2(dz, dx);

    // Organic coastline silhouette (harbor cove on +Z side around angle = +PI/2)
    const coveIndent = Math.exp(-Math.pow(angle - Math.PI * 0.5, 2) * 3.2) * 24.0;
    const coastlineRadius =
      118.0 +
      Math.sin(angle * 3.0 + 0.6) * 11.5 +
      Math.cos(angle * 5.0 - 0.8) * 6.5 -
      coveIndent;

    // Normalized radial factor
    const norm = dist / coastlineRadius;

    if (norm >= 1.55) {
      // Deep open ocean seabed (-18m down to -48m further offshore)
      return Math.max(-52, -16 - (norm - 1.55) * 22);
    }

    // Smooth island elevation profile
    let h: number;
    if (norm < 1.0) {
      // Above sea level: gentle sandy beach rising to rolling hills
      const inland = 1.0 - norm;
      const hillNoise =
        Math.sin(x * 0.042) * Math.cos(z * 0.038) * 3.8 +
        Math.sin(x * 0.09 + 1.3) * Math.sin(z * 0.085) * 1.4;
      h = Math.pow(inland, 1.25) * 19.5 + hillNoise * Math.min(1, inland * 2.5);

      // Flatten the harbor esplanade around (x: -18..+18, z: -120..-94) for La Criée Market!
      const flatDx = Math.abs(x) / 21.0;
      const flatDz = Math.abs(z - -107.0) / 16.0;
      const flatBlend = 1.0 - THREE.MathUtils.smoothstep(Math.max(flatDx, flatDz), 0.62, 1.22);
      h = THREE.MathUtils.lerp(h, 2.45, flatBlend);
    } else {
      // Underwater coastal shelf sloping down from 0m to -16m
      const shelfT = (norm - 1.0) / 0.55;
      h = -shelfT * shelfT * 16.0;

      // Dredged harbor channel in front of pier (x in [-16, 16], z > -86) so boat docks safely!
      if (Math.abs(x) < 18 && z > -86 && z < -36) {
        const chanBlend = 1.0 - Math.abs(x) / 18;
        h = Math.min(h, -5.2 * chanBlend - 1.5);
      }
    }

    return h;
  }

  private getSecondaryIslandHeight(
    x: number,
    z: number,
    cx: number,
    cz: number,
    baseRadius: number,
    peakHeight: number,
    seed: number
  ): number {
    const dx = x - cx;
    const dz = z - cz;
    const dist = Math.sqrt(dx * dx + dz * dz);
    if (dist > baseRadius * 1.65) return -52;

    const angle = Math.atan2(dz, dx);
    const coastR =
      baseRadius +
      Math.sin(angle * 3.0 + seed) * (baseRadius * 0.11) +
      Math.cos(angle * 4.0 - seed * 1.3) * (baseRadius * 0.07);

    const norm = dist / coastR;
    if (norm >= 1.55) return -52;

    if (norm < 1.0) {
      const inland = 1.0 - norm;
      const ridge =
        Math.sin(x * 0.055 + seed) * Math.cos(z * 0.052 - seed) * 2.6 +
        Math.sin(x * 0.11) * Math.sin(z * 0.1) * 0.9;
      return Math.pow(inland, 1.18) * peakHeight + ridge * Math.min(1, inland * 2.4);
    }

    const shelfT = (norm - 1.0) / 0.55;
    return -shelfT * shelfT * 18.0;
  }

  // Deterministic smooth heightfield across all 3 Archipelago Islands + seabed depth!
  public getTerrainHeight(x: number, z: number): number {
    const hMain = this.getMainIslandHeight(x, z);
    let hEmerald = this.getSecondaryIslandHeight(
      x,
      z,
      this.emeraldCenter.x,
      this.emeraldCenter.y,
      76.0,
      14.5,
      1.7
    );
    // Dredged approach channel for Le Garage Pier on West shore of Emerald Atoll (x in [230, 274], z in [-317, -293])
    if (x >= 230 && x <= 274 && Math.abs(z - -305) < 12) {
      const chan = 1.0 - Math.abs(z - -305) / 12;
      hEmerald = Math.min(hEmerald, -4.8 * chan - 1.5);
    }

    let hBlackrock = this.getSecondaryIslandHeight(
      x,
      z,
      this.blackrockCenter.x,
      this.blackrockCenter.y,
      82.0,
      20.5,
      3.9
    );
    // Dredged approach channel for Sea Guild Pier on East shore of Blackrock Isle (x in [-268, -222], z in [313, 337])
    if (x >= -268 && x <= -222 && Math.abs(z - 325) < 12) {
      const chan = 1.0 - Math.abs(z - 325) / 12;
      hBlackrock = Math.min(hBlackrock, -4.8 * chan - 1.5);
    }

    return Math.max(hMain, hEmerald, hBlackrock);
  }

  public getWaterDepthAt(x: number, z: number): number {
    return Math.max(0, -this.getTerrainHeight(x, z));
  }

  public getWalkableGroundY(x: number, z: number): number {
    const terrainY = this.getTerrainHeight(x, z);

    // 1. Sainte-Marie Wooden Pier & Harbor Esplanade
    if (x >= this.pierMinX && x <= this.pierMaxX && z >= this.pierMinZ && z <= this.pierMaxZ) {
      if (z < -88.0) {
        const t = (-88.0 - z) / 10.0;
        return Math.max(terrainY, THREE.MathUtils.lerp(this.pierDeckY, 2.45, t));
      }
      return Math.max(terrainY, this.pierDeckY);
    }
    if (Math.abs(x) <= 13.5 && z >= -118.0 && z <= -97.5) {
      return Math.max(terrainY, 2.48);
    }

    // 2. Île d'Émeraude — Le Garage Wooden Pier (x: 242..278, z: -307.8..-302.2) & Esplanade (x: 278..298, z: -316..-294)
    if (z >= -307.8 && z <= -302.2 && x >= 242.0 && x <= 278.0) {
      if (x > 270.0) {
        const t = (x - 270.0) / 8.0;
        return Math.max(terrainY, THREE.MathUtils.lerp(this.pierDeckY, 2.48, t));
      }
      return Math.max(terrainY, this.pierDeckY);
    }
    if (x >= 278.0 && x <= 298.0 && z >= -316.0 && z <= -294.0) {
      return Math.max(terrainY, 2.48);
    }

    // 3. Île des Roches Noires — Guilde Wooden Pier (x: -272..-236, z: 322.2..327.8) & Esplanade (x: -292..-272, z: 314..336)
    if (z >= 322.2 && z <= 327.8 && x >= -272.0 && x <= -236.0) {
      if (x < -264.0) {
        const t = (-264.0 - x) / 8.0;
        return Math.max(terrainY, THREE.MathUtils.lerp(this.pierDeckY, 2.48, t));
      }
      return Math.max(terrainY, this.pierDeckY);
    }
    if (x >= -292.0 && x <= -272.0 && z >= 314.0 && z <= 336.0) {
      return Math.max(terrainY, 2.48);
    }

    return terrainY;
  }

  public isNearPierForBoatSale(boatPos: THREE.Vector3): boolean {
    const dx = boatPos.x - 0;
    const dz = boatPos.z - -64;
    return Math.sqrt(dx * dx + dz * dz) < 46;
  }

  public getNearestPierDisembarkPoint(worldPt: THREE.Vector3): THREE.Vector3 | null {
    // 1. Sainte-Marie Pier
    if (Math.abs(worldPt.x) < 8.2 && worldPt.z >= this.pierMinZ + 4 && worldPt.z <= this.pierMaxZ + 2.5) {
      return new THREE.Vector3(0, 1.32, THREE.MathUtils.clamp(worldPt.z, -90, -45.5));
    }
    // 2. Emerald Atoll Garage Pier
    if (Math.abs(worldPt.z - -305.0) < 8.2 && worldPt.x >= 240.0 && worldPt.x <= 275.0) {
      return new THREE.Vector3(THREE.MathUtils.clamp(worldPt.x, 243.5, 272.0), 1.32, -305.0);
    }
    // 3. Blackrock Isle Sea Guild Pier
    if (Math.abs(worldPt.z - 325.0) < 8.2 && worldPt.x >= -269.0 && worldPt.x <= -234.0) {
      return new THREE.Vector3(THREE.MathUtils.clamp(worldPt.x, -266.0, -237.5), 1.32, 325.0);
    }
    return null;
  }

  public canStepOntoPierFrom(worldPt: THREE.Vector3): boolean {
    return this.getNearestPierDisembarkPoint(worldPt) !== null;
  }

  private buildTerrainMesh(): void {
    const size = 380;
    const segs = 150;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const col = new THREE.Color();

    const sandWarm = new THREE.Color(0xe6cfa3);
    const wetSand = new THREE.Color(0xb89f74);
    const grassLush = new THREE.Color(0x4d7c3f);
    const grassHigh = new THREE.Color(0x3f6a34);
    const rockCliff = new THREE.Color(0x6b7280);

    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i) + this.center.x;
      const vz = posAttr.getZ(i) + this.center.y;
      const vy = this.getTerrainHeight(vx, vz);

      posAttr.setX(i, vx);
      posAttr.setY(i, vy);
      posAttr.setZ(i, vz);

      if (vy < 0.25) {
        col.copy(wetSand);
      } else if (vy < 2.2) {
        col.copy(sandWarm).lerp(grassLush, THREE.MathUtils.smoothstep(vy, 1.35, 2.2));
      } else if (vy < 11.5) {
        col.copy(grassLush).lerp(grassHigh, (vy - 2.2) / 9.3);
      } else {
        col.copy(grassHigh).lerp(rockCliff, THREE.MathUtils.smoothstep(vy, 11.5, 16.5));
      }

      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02
    });
    this.terrainMesh = new THREE.Mesh(geo, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.allTerrainMeshes.push(this.terrainMesh);
    this.group.add(this.terrainMesh);
  }

  private buildSecondaryIslandsTerrainMeshes(): void {
    const specs = [
      {
        center: this.emeraldCenter,
        size: 260,
        wetSand: new THREE.Color(0xc9b489),
        sand: new THREE.Color(0xf3dfb2),
        mid: new THREE.Color(0x3ca35c),
        high: new THREE.Color(0x277946),
        peak: new THREE.Color(0x64748b)
      },
      {
        center: this.blackrockCenter,
        size: 280,
        wetSand: new THREE.Color(0x6e6a63),
        sand: new THREE.Color(0x9e9585),
        mid: new THREE.Color(0x4b5d3f),
        high: new THREE.Color(0x475569),
        peak: new THREE.Color(0x334155)
      }
    ];

    for (const sp of specs) {
      const geo = new THREE.PlaneGeometry(sp.size, sp.size, 110, 110);
      geo.rotateX(-Math.PI / 2);
      const posAttr = geo.attributes.position;
      const colors = new Float32Array(posAttr.count * 3);
      const col = new THREE.Color();

      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i) + sp.center.x;
        const vz = posAttr.getZ(i) + sp.center.y;
        const vy = this.getTerrainHeight(vx, vz);

        posAttr.setX(i, vx);
        posAttr.setY(i, vy);
        posAttr.setZ(i, vz);

        if (vy < 0.25) {
          col.copy(sp.wetSand);
        } else if (vy < 2.4) {
          col.copy(sp.sand).lerp(sp.mid, THREE.MathUtils.smoothstep(vy, 1.3, 2.4));
        } else if (vy < 10.5) {
          col.copy(sp.mid).lerp(sp.high, (vy - 2.4) / 8.1);
        } else {
          col.copy(sp.high).lerp(sp.peak, THREE.MathUtils.smoothstep(vy, 10.5, 16.5));
        }

        colors[i * 3] = col.r;
        colors[i * 3 + 1] = col.g;
        colors[i * 3 + 2] = col.b;
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();

      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.03 })
      );
      mesh.receiveShadow = true;
      this.allTerrainMeshes.push(mesh);
      this.group.add(mesh);
    }
  }

  private buildHarborPierAndPlaza(): void {
    const pierWoodTex = createWoodPlankTexture('#855836', '#4a2e18', 2, 10);
    const pierMat = new THREE.MeshStandardMaterial({ map: pierWoodTex, roughness: 0.82 });
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x452c1a, roughness: 0.9 });
    const stoneTex = createStoneWallTexture();
    stoneTex.repeat.set(5, 4);
    const plazaMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });

    // Flat Harbor Stone Plaza in front of Fish Market
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(27, 1.4, 21), plazaMat);
    plaza.position.set(0, 1.78, -107.5);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Sloped Wooden Access Ramp (-98m down to -88m)
    const rampLen = Math.hypot(10.0, 2.45 - this.pierDeckY);
    const rampAngle = Math.atan2(2.45 - this.pierDeckY, 10.0);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.24, rampLen), pierMat);
    ramp.position.set(0, (2.45 + this.pierDeckY) * 0.5 - 0.1, -93.0);
    ramp.rotation.x = rampAngle;
    ramp.receiveShadow = true;
    ramp.castShadow = true;
    this.group.add(ramp);

    // Main Horizontal Pier Deck (-88m out to -44m = 44m long over harbor water!)
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.26, 44.0), pierMat);
    pierDeck.position.set(0, this.pierDeckY - 0.13, -66.0);
    pierDeck.receiveShadow = true;
    pierDeck.castShadow = true;
    this.group.add(pierDeck);

    // Boat collision box for Pier so boat bumps softly alongside the dock instead of passing through!
    this.boatBoxColliders.push({
      minX: this.pierMinX - 0.2,
      maxX: this.pierMaxX + 0.2,
      minZ: this.pierMinZ,
      maxZ: this.pierMaxZ
    });

    // Timber Pilings, Mooring Bollards & Warm Harbor Lanterns along Pier
    for (let z = -88; z <= -45; z += 6.2) {
      for (const side of [-2.45, 2.45]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 6.8, 10), pilingMat);
        piling.position.set(side, -1.5, z);
        piling.castShadow = true;
        this.group.add(piling);
      }

      // Cast-iron mooring bollards
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.36, 10), ironMat);
      bollard.position.set(z % 2 === 0 ? 2.45 : -2.45, this.pierDeckY + 0.18, z + 2);
      this.group.add(bollard);
    }

    // Pier Lamp Posts
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const lz of [-84, -66, -46.5]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.1, 8), ironMat);
      post.position.set(-2.5, this.pierDeckY + 1.55, lz);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.06), ironMat);
      arm.position.set(-2.25, this.pierDeckY + 3.05, lz);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), bulbMat);
      lantern.position.set(-2.0, this.pierDeckY + 2.92, lz);
      this.group.add(post, arm, lantern);
    }

    // Swim Ladder at the Seaward Tip of the Pier (-44m) so swimmers can climb straight onto the dock too!
    for (const lx of [-0.3, 0.3]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 8), ironMat);
      rail.position.set(lx, 0.55, -43.92);
      this.group.add(rail);
    }
    for (let ry = -0.3; ry <= 1.25; ry += 0.3) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.6, 8), ironMat);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, ry, -43.92);
      this.group.add(rung);
    }
  }

  private buildFishMarketBuilding(): void {
    // LA CRIÉE — POISSONNERIE DU PORT on the harbor plaza at (0, 2.48, -109.5)
    const market = new THREE.Group();
    market.position.set(0, 2.48, -109.5);

    const wallMat = new THREE.MeshStandardMaterial({ map: createStoneWallTexture(), roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ map: createRoofTileTexture(), roughness: 0.72 });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.78 });
    const awningMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.6, side: THREE.DoubleSide });
    const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

    // Main Stone Hall (11.6m wide x 4.4m tall x 7.6m deep)
    const walls = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.4, 7.6), wallMat);
    walls.position.y = 2.2;
    walls.castShadow = true;
    walls.receiveShadow = true;
    market.add(walls);

    // Pitched Gable Roof
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-6.3, 0);
    roofShape.lineTo(0, 2.55);
    roofShape.lineTo(6.3, 0);
    roofShape.closePath();

    const roofExtrude = new THREE.ExtrudeGeometry(roofShape, { depth: 8.4, bevelEnabled: false });
    const roofMesh = new THREE.Mesh(roofExtrude, roofMat);
    roofMesh.position.set(0, 4.38, -4.2);
    roofMesh.castShadow = true;
    market.add(roofMesh);

    // Timber corner beams & door frame
    for (const cx of [-5.75, 5.75]) {
      for (const cz of [-3.75, 3.75]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 4.45, 0.24), timberMat);
        beam.position.set(cx, 2.22, cz);
        market.add(beam);
      }
    }

    // Warm Glowing Windows & Open Market Doorway
    for (const wx of [-3.6, 3.6]) {
      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.35, 0.14), timberMat);
      winFrame.position.set(wx, 2.4, 3.8);
      const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 1.12), warmWindowMat);
      winGlass.position.set(wx, 2.4, 3.88);
      market.add(winFrame, winGlass);
    }

    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.75, 0.16), timberMat);
    doorFrame.position.set(0, 1.38, 3.8);
    market.add(doorFrame);

    // Big Facade Sign ("LA CRIÉE DU PORT — ACHETEUR DE POISSONS")
    const signTex = createSignBannerTexture(
      'LA CRIÉE DU PORT',
      'ACHAT DE POISSONS FRAIS [E]',
      '#0c2742',
      '#fbbf24'
    );
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 1.45),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 })
    );
    signBoard.position.set(0, 4.15, 4.25);
    market.add(signBoard);

    // Front Market Awning Canopy + Wooden Posts
    const awning = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.1, 3.1), awningMat);
    awning.position.set(0, 3.12, 5.25);
    awning.rotation.x = 0.22;
    awning.castShadow = true;
    market.add(awning);

    for (const px of [-4.5, 4.5]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.85, 8), timberMat);
      post.position.set(px, 1.42, 6.6);
      market.add(post);
    }

    // Outdoor Fishmonger Counter with Ice & Fresh 3D Display Fish
    const counter = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.02, 1.15), timberMat);
    counter.position.set(0, 0.51, 5.65);
    counter.castShadow = true;
    market.add(counter);

    const iceTray = new THREE.Mesh(
      new THREE.BoxGeometry(4.1, 0.1, 0.92),
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25 })
    );
    iceTray.position.set(0, 1.05, 5.65);
    market.add(iceTray);

    // Display sample 3D fish on the market stall ice
    for (let i = 0; i < 5; i++) {
      const spec = FISH_CATALOG[i % FISH_CATALOG.length];
      const dispFish = createFish3DMesh(spec, 0.65);
      dispFish.position.set(-1.5 + i * 0.75, 1.13, 5.65);
      dispFish.rotation.set(Math.PI / 2, 0.4 + i * 0.3, 0);
      market.add(dispFish);
    }

    // Wooden Crates & Barrels beside the market
    for (let b = 0; b < 3; b++) {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.34, 0.86, 12), timberMat);
      barrel.position.set(-4.2 + b * 0.82, 0.43, 4.75);
      barrel.castShadow = true;
      market.add(barrel);
    }

    // Fishmonger NPC ("Marcel le Mareyeur") standing behind the counter! (Real Casual.glb character)
    this.fishmonger = new FishermanModel({
      role: 'fishmonger',
      jacketColor: 0x0369a1,
      hatColor: 0x1e3a8a,
      pantsColor: 0x334155,
      beardColor: 0x94a3b8,
      apron: true
    });
    this.fishmonger.root.position.set(0, 0, 4.72);
    market.add(this.fishmonger.root);

    this.group.add(market);

    // Solid player collision box for building + counter
    this.playerBoxColliders.push({
      minX: -6.0,
      maxX: 6.0,
      minZ: -113.6,
      maxZ: -103.2
    });
  }

  private buildEmeraldGarageAndPier(): void {
    // === LE GARAGE NAVAL (Chantier & Améliorations) on West Coast of Île d'Émeraude (289.8, 2.48, -305) ===
    const pierWoodTex = createWoodPlankTexture('#855836', '#4a2e18', 2, 10);
    const pierMat = new THREE.MeshStandardMaterial({ map: pierWoodTex, roughness: 0.82 });
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x452c1a, roughness: 0.9 });
    const stoneTex = createStoneWallTexture();
    stoneTex.repeat.set(4, 4);
    const plazaMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.85 });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.65, metalness: 0.2 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.78 });
    const yellowTrim = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.4 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.85 });
    const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

    // Stone Shipyard Esplanade (x: 278..298, z: -316..-294)
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(20, 2.6, 22), plazaMat);
    plaza.position.set(288.0, 1.18, -305.0);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Sloped Ramp (x: 270..278) & Wooden Pier Deck (x: 242..270) jutting West into lagoon
    const rampLen = Math.hypot(8.0, 2.48 - this.pierDeckY);
    const rampAng = Math.atan2(2.48 - this.pierDeckY, 8.0);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.24, 5.6), pierMat);
    ramp.position.set(274.0, (2.48 + this.pierDeckY) * 0.5 - 0.1, -305.0);
    ramp.rotation.z = rampAng;
    ramp.receiveShadow = true;
    this.group.add(ramp);

    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.26, 5.6), pierMat);
    pierDeck.position.set(256.0, this.pierDeckY - 0.13, -305.0);
    pierDeck.receiveShadow = true;
    pierDeck.castShadow = true;
    this.group.add(pierDeck);

    this.boatBoxColliders.push({ minX: 242.0, maxX: 278.2, minZ: -308.0, maxZ: -302.0 });

    for (let px = 243.5; px <= 270; px += 6.5) {
      for (const sz of [-2.45, 2.45]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 6.8, 10), pilingMat);
        piling.position.set(px, -1.5, -305.0 + sz);
        this.group.add(piling);
      }
    }

    // Garage Workshop Building facing West (-X)
    const garage = new THREE.Group();
    garage.position.set(291.2, 2.48, -305.0);
    garage.rotation.y = -Math.PI / 2;

    const hall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.6, 7.6), wallMat);
    hall.position.y = 2.3;
    hall.castShadow = true;
    hall.receiveShadow = true;
    garage.add(hall);

    const roofShape = new THREE.Shape();
    roofShape.moveTo(-6.3, 0);
    roofShape.lineTo(0, 2.3);
    roofShape.lineTo(6.3, 0);
    roofShape.closePath();
    const roofMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 8.4, bevelEnabled: false }), roofMat);
    roofMesh.position.set(0, 4.58, -4.2);
    roofMesh.castShadow = true;
    garage.add(roofMesh);

    // Wide Workshop Bay Frame & Warm Interior Glow
    const bayFrame = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.1, 0.2), yellowTrim);
    bayFrame.position.set(0, 1.55, 3.82);
    const bayLight = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.75), warmWindowMat);
    bayLight.position.set(0, 1.5, 3.94);
    garage.add(bayFrame, bayLight);

    // Big Facade Sign ("LE GARAGE NAVAL — AMÉLIORATIONS & ÉQUIPAGE [E]")
    const signTex = createSignBannerTexture(
      'LE GARAGE NAVAL',
      'AMÉLIORATIONS & ÉQUIPAGE [E]',
      '#0f172a',
      '#38bdf8'
    );
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(6.6, 1.5),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 })
    );
    signBoard.position.set(0, 4.3, 4.28);
    garage.add(signBoard);

    // Awning & Mechanic Workbench with Spare Brass Propeller & Oil Drums
    const awning = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.12, 3.0), yellowTrim);
    awning.position.set(0, 3.25, 5.2);
    awning.rotation.x = 0.2;
    garage.add(awning);

    const bench = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 1.1), timberMat);
    bench.position.set(0, 0.5, 5.6);
    bench.castShadow = true;
    const propHub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.25, 12), brassMat);
    propHub.position.set(0.9, 1.14, 5.6);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.04, 0.18), brassMat);
      blade.rotation.y = (b / 3) * Math.PI * 2;
      blade.position.set(0.9, 1.16, 5.6);
      garage.add(blade);
    }
    garage.add(bench, propHub);

    for (let d = 0; d < 2; d++) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.92, 12), yellowTrim);
      drum.position.set(-3.6 + d * 0.85, 0.46, 4.8);
      garage.add(drum);
    }

    this.garageMaster = new FishermanModel({ role: 'captain' });
    this.garageMaster.root.position.set(0, 0, 4.7);
    garage.add(this.garageMaster.root);

    this.group.add(garage);
    this.playerBoxColliders.push({ minX: 285.2, maxX: 295.5, minZ: -311.0, maxZ: -299.0 });
  }

  private buildBlackrockGuildAndPier(): void {
    // === GUILDE DÉFENSEUR DE LA MER on East Coast of Île des Roches Noires (-283.8, 2.48, 325) ===
    const pierWoodTex = createWoodPlankTexture('#855836', '#4a2e18', 2, 10);
    const pierMat = new THREE.MeshStandardMaterial({ map: pierWoodTex, roughness: 0.82 });
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x452c1a, roughness: 0.9 });
    const stoneTex = createStoneWallTexture();
    stoneTex.repeat.set(4, 4);
    const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({ map: createRoofTileTexture(), roughness: 0.7 });
    const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.6, side: THREE.DoubleSide });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x452719, roughness: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.25, metalness: 0.85 });
    const warmWindowMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

    // Fortified Guild Stone Esplanade (x: -292..-272, z: 314..336)
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(20, 2.6, 22), stoneMat);
    plaza.position.set(-282.0, 1.18, 325.0);
    plaza.receiveShadow = true;
    this.group.add(plaza);

    // Sloped Ramp (x: -272..-264) & Wooden Pier Deck (x: -264..-236) jutting East into sea
    const rampLen = Math.hypot(8.0, 2.48 - this.pierDeckY);
    const rampAng = Math.atan2(2.48 - this.pierDeckY, 8.0);
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampLen, 0.24, 5.6), pierMat);
    ramp.position.set(-268.0, (2.48 + this.pierDeckY) * 0.5 - 0.1, 325.0);
    ramp.rotation.z = -rampAng;
    ramp.receiveShadow = true;
    this.group.add(ramp);

    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(28.0, 0.26, 5.6), pierMat);
    pierDeck.position.set(-250.0, this.pierDeckY - 0.13, 325.0);
    pierDeck.receiveShadow = true;
    pierDeck.castShadow = true;
    this.group.add(pierDeck);

    this.boatBoxColliders.push({ minX: -272.2, maxX: -236.0, minZ: 322.0, maxZ: 328.0 });

    for (let px = -264; px <= -237.5; px += 6.5) {
      for (const sz of [-2.45, 2.45]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 6.8, 10), pilingMat);
        piling.position.set(px, -1.5, 325.0 + sz);
        this.group.add(piling);
      }
    }

    // Fortified Guildhall Building facing East (+X)
    const guild = new THREE.Group();
    guild.position.set(-285.2, 2.48, 325.0);
    guild.rotation.y = Math.PI / 2;

    const hall = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.8, 7.6), stoneMat);
    hall.position.y = 2.4;
    hall.castShadow = true;
    hall.receiveShadow = true;
    guild.add(hall);

    const roofShape = new THREE.Shape();
    roofShape.moveTo(-6.3, 0);
    roofShape.lineTo(0, 2.5);
    roofShape.lineTo(6.3, 0);
    roofShape.closePath();
    const roofMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(roofShape, { depth: 8.4, bevelEnabled: false }), roofMat);
    roofMesh.position.set(0, 4.78, -4.2);
    roofMesh.castShadow = true;
    guild.add(roofMesh);

    for (const wx of [-3.5, 3.5]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.2), warmWindowMat);
      win.position.set(wx, 2.5, 3.84);
      guild.add(win);
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.9, 0.18), timberMat);
    door.position.set(0, 1.45, 3.82);
    const shieldCrest = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.08, 10, 20), goldMat);
    shieldCrest.position.set(0, 3.35, 3.9);
    guild.add(door, shieldCrest);

    // Big Facade Sign ("GUILDE DÉFENSEUR DE LA MER — 2 COLLIERS = 50 € [E]")
    const signTex = createSignBannerTexture(
      'GUILDE DÉFENSEUR DE LA MER',
      '2 COLLIERS PIRATES = 50 € [E]',
      '#450a0a',
      '#fbbf24'
    );
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.5),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35 })
    );
    signBoard.position.set(0, 4.45, 4.28);
    guild.add(signBoard);

    const awning = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.12, 3.0), crimsonMat);
    awning.position.set(0, 3.25, 5.2);
    awning.rotation.x = 0.2;
    guild.add(awning);

    const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.0, 1.1), timberMat);
    counter.position.set(0, 0.5, 5.6);
    counter.castShadow = true;
    const bountyBox = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42, 0.5), goldMat);
    bountyBox.position.set(-0.8, 1.21, 5.6);
    guild.add(counter, bountyBox);

    this.guildMaster = new FishermanModel({ role: 'crew2' });
    this.guildMaster.root.position.set(0, 0, 4.7);
    guild.add(this.guildMaster.root);

    this.group.add(guild);
    this.playerBoxColliders.push({ minX: -289.5, maxX: -279.2, minZ: 319.0, maxZ: 331.0 });
  }

  private buildCaptainsManorSite(): void {
    const siteRoot = new THREE.Group();
    const yBase = this.getWalkableGroundY(-16.5, -103.5);
    siteRoot.position.set(-16.5, yBase, -103.5);
    siteRoot.rotation.y = 0.35;

    const timberMat = new THREE.MeshStandardMaterial({ color: 0x6c3f1d, roughness: 0.8 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.8 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: createStoneWallTexture(), roughness: 0.78 });
    const roofMat = new THREE.MeshStandardMaterial({ map: createRoofTileTexture(), roughness: 0.68 });
    const blueTrim = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.45 });
    const warmGlow = new THREE.MeshBasicMaterial({ color: 0xfef08a });

    // 1. UNBUILT PLOT: Staked Timber Perimeter + Sign ("MANOIR DU CAPITAINE — 2000 € [E]")
    for (const sx of [-3.8, 3.8]) {
      for (const sz of [-2.8, 2.8]) {
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 8), timberMat);
        stake.position.set(sx, 0.55, sz);
        this.manorPlotGroup.add(stake);
      }
    }
    const signTex = createSignBannerTexture('MANOIR DU CAPITAINE', 'CONSTRUIRE (2000 €) [E]', '#0f172a', '#fbbf24');
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.85),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.35, side: THREE.DoubleSide })
    );
    signBoard.position.set(1.2, 1.55, 2.85);
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 8), timberMat);
    signPost.position.set(1.2, 0.8, 2.8);
    this.manorPlotGroup.add(signBoard, signPost);
    siteRoot.add(this.manorPlotGroup);

    // 2. BUILT MANOR: Grand 2-Story Seaside Captain's Villa with Balcony, Golden Crest & Flag!
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.35, 7.6), stoneMat);
    terrace.position.y = 0.17;
    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(8.2, 3.4, 6.2), stoneMat);
    floor1.position.y = 1.85;
    floor1.castShadow = true;
    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.9, 5.2), stoneMat);
    floor2.position.y = 4.95;
    floor2.castShadow = true;

    const roof = new THREE.Mesh(new THREE.ConeGeometry(5.9, 2.6, 4), roofMat);
    roof.position.y = 7.65;
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;

    // Sea-View Wooden Balcony + Blue Shutters + Warm Windows
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.18, 1.5), timberMat);
    balcony.position.set(0, 3.6, 3.1);
    const railing = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.75, 0.1), blueTrim);
    railing.position.set(0, 4.02, 3.8);

    for (const wx of [-2.1, 2.1]) {
      const win1 = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), warmGlow);
      win1.position.set(wx, 2.0, 3.12);
      const win2 = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.2), warmGlow);
      win2.position.set(wx * 0.85, 4.9, 2.62);
      this.manorVillaGroup.add(win1, win2);
    }

    // Golden Captain's Crest Trophy above entrance & Flagpole
    const goldCrest = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 10, 20), goldMat);
    goldCrest.position.set(0, 5.2, 2.66);
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.8, 8), goldMat);
    flagPole.position.set(0, 9.5, 0);
    const pennant = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.75), goldMat);
    pennant.position.set(0.7, 10.4, 0);

    this.manorVillaGroup.add(terrace, floor1, floor2, roof, balcony, railing, goldCrest, flagPole, pennant);
    this.manorVillaGroup.visible = false;
    siteRoot.add(this.manorVillaGroup);

    this.group.add(siteRoot);
  }

  public syncManorBuilt(built: boolean): void {
    this.manorPlotGroup.visible = !built;
    this.manorVillaGroup.visible = built;
  }

  public triggerCelebrationFireworks(durationSec = 10.0): void {
    this.fireworkShowRemaining = Math.max(this.fireworkShowRemaining, durationSec);
    this.fireworkBurstTimer = 0.05;
  }

  private createBullseyeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const cx = 128;
    const cy = 128;

    const rings = [
      { r: 124, color: '#f8fafc' },
      { r: 100, color: '#1e293b' },
      { r: 76, color: '#0284c7' },
      { r: 50, color: '#ef4444' },
      { r: 24, color: '#fbbf24' }
    ];
    for (const ring of rings) {
      ctx.fillStyle = ring.color;
      ctx.beginPath();
      ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildShootingRangeTargets(): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6c3f1d, roughness: 0.8 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x452719, roughness: 0.85 });
    const bullseyeTex = this.createBullseyeTexture();
    const bullseyeFaceMat = new THREE.MeshStandardMaterial({ map: bullseyeTex, roughness: 0.5 });

    // Shooting Range Sign & Bench on the East side of the Harbor Esplanade (x = 11.5, z = -99.5)
    const benchY = this.getWalkableGroundY(11.5, -99.5);
    const rangeBooth = new THREE.Group();
    rangeBooth.position.set(11.5, benchY, -99.5);
    rangeBooth.rotation.y = -0.75;

    const table = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.92, 0.85), woodMat);
    table.position.y = 0.46;
    table.castShadow = true;
    rangeBooth.add(table);

    const signTex = createSignBannerTexture('STAND DE TIR • RANGE', 'TEST CARABINE [CLIC GAUCHE]', '#0f172a', '#ef4444');
    const signPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), darkWoodMat);
    signPostL.position.set(-0.9, 1.25, -0.35);
    const signPostR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), darkWoodMat);
    signPostR.position.set(0.9, 1.25, -0.35);
    const signBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, 0.55),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, side: THREE.DoubleSide })
    );
    signBoard.position.set(0, 2.28, -0.35);
    rangeBooth.add(signPostL, signPostR, signBoard);
    this.group.add(rangeBooth);

    // 6 Knockdown Bullseye Targets (4 along the island shooting range + 2 along the shoreline facing the sea/boat!)
    const targetSpecs = [
      { x: 17.5, z: -105.0, faceX: 11.5, faceZ: -99.5 },
      { x: 23.5, z: -110.5, faceX: 11.5, faceZ: -99.5 },
      { x: 30.5, z: -116.5, faceX: 11.5, faceZ: -99.5 },
      { x: 39.0, z: -123.5, faceX: 11.5, faceZ: -99.5 },
      { x: -15.5, z: -87.5, faceX: 0, faceZ: -35 }, // Shoreline target visible from pier & boat!
      { x: 20.5, z: -85.5, faceX: 22, faceZ: -30 } // Shoreline target visible right from boat spawn!
    ];

    targetSpecs.forEach((sp, idx) => {
      const groundY = this.getTerrainHeight(sp.x, sp.z);
      const stand = new THREE.Group();
      stand.position.set(sp.x, groundY, sp.z);
      stand.rotation.y = Math.atan2(sp.faceX - sp.x, sp.faceZ - sp.z);

      // Base posts & crossbar
      for (const px of [-0.46, 0.46]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.15, 0.12), darkWoodMat);
        post.position.set(px, 0.55, 0);
        post.castShadow = true;
        stand.add(post);
      }
      const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.08, 8), woodMat);
      crossBar.rotation.z = Math.PI / 2;
      crossBar.position.set(0, 1.05, 0);
      stand.add(crossBar);

      // Hinged Target Arm & Bullseye Disc
      const hingeGroup = new THREE.Group();
      hingeGroup.position.set(0, 1.05, 0);

      const uprightArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.72, 0.08), woodMat);
      uprightArm.position.set(0, 0.36, 0);
      hingeGroup.add(uprightArm);

      // Cylinder rotated so flat circular faces point along +Z and -Z!
      const discGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.09, 28);
      discGeo.rotateX(Math.PI / 2);
      const discMesh = new THREE.Mesh(discGeo, [woodMat, bullseyeFaceMat, bullseyeFaceMat]);
      discMesh.position.set(0, 0.88, 0);
      discMesh.castShadow = true;
      discMesh.userData.targetIdx = idx;
      hingeGroup.add(discMesh);

      stand.add(hingeGroup);
      this.group.add(stand);
      stand.updateMatrixWorld(true);

      const centerWorld = new THREE.Vector3();
      discMesh.getWorldPosition(centerWorld);

      this.targets.push({
        hingeGroup,
        discMesh,
        centerWorld,
        isDown: false,
        resetTimer: 0,
        currentTilt: 0
      });
      this.targetDiscs.push(discMesh);
      this.circleColliders.push({ x: sp.x, z: sp.z, r: 0.65 });
    });
  }

  public raycastRifleShot(raycaster: THREE.Raycaster): TargetHitResult | null {
    // 1. Check active upright targets first
    const activeDiscs = this.targets.filter((t) => !t.isDown).map((t) => t.discMesh);
    const targetHits = raycaster.intersectObjects(activeDiscs, false);

    if (targetHits.length > 0) {
      const hit = targetHits[0];
      const idx = hit.object.userData.targetIdx as number;
      const targetObj = this.targets[idx];
      if (targetObj) {
        targetObj.discMesh.getWorldPosition(targetObj.centerWorld);
        const radialDist = hit.point.distanceTo(targetObj.centerWorld);
        const isBullseye = radialDist <= 0.22;

        targetObj.isDown = true;
        targetObj.resetTimer = 2.8;

        return {
          hitTarget: true,
          isBullseye,
          hitPoint: hit.point.clone(),
          distance: Math.round(hit.distance)
        };
      }
    }

    // 2. Check terrain / world impact for dust/spark feedback
    const envHits = raycaster.intersectObjects(this.allTerrainMeshes, false);
    if (envHits.length > 0) {
      return {
        hitTarget: false,
        isBullseye: false,
        hitPoint: envHits[0].point.clone(),
        distance: Math.round(envHits[0].distance)
      };
    }

    return null;
  }

  private buildVillageCottagesAndLighthouse(): void {
    const whitePlaster = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
    const redStripe = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
    const slateRoof = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 });

    // Two scenic coastal fishermen cottages flanking the harbor hills
    const cottageSpots = [
      { x: 28, z: -124, rot: -0.45 },
      { x: -29, z: -120, rot: 0.52 }
    ];

    for (const c of cottageSpots) {
      const y = this.getTerrainHeight(c.x, c.z);
      const house = new THREE.Group();
      house.position.set(c.x, y - 0.3, c.z);
      house.rotation.y = c.rot;

      const body = new THREE.Mesh(new THREE.BoxGeometry(6.8, 3.6, 5.4), whitePlaster);
      body.position.y = 1.8;
      body.castShadow = true;
      house.add(body);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(5.1, 2.4, 4), slateRoof);
      roof.position.y = 4.8;
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      house.add(roof);

      this.group.add(house);
      this.circleColliders.push({ x: c.x, z: c.z, r: 4.2 });
    }

    // Tall Headland Lighthouse ("Phare de Sainte-Marie") on the western cliff
    const lx = -62;
    const lz = -148;
    const ly = this.getTerrainHeight(lx, lz);
    const lighthouse = new THREE.Group();
    lighthouse.position.set(lx, ly - 0.5, lz);

    const bands = 5;
    for (let i = 0; i < bands; i++) {
      const rBot = 2.9 - i * 0.28;
      const rTop = 2.9 - (i + 1) * 0.28;
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBot, 3.6, 18),
        i % 2 === 0 ? whitePlaster : redStripe
      );
      seg.position.y = 1.8 + i * 3.6;
      seg.castShadow = true;
      lighthouse.add(seg);
    }

    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.8, 0.45, 18), slateRoof);
    gallery.position.y = 18.2;
    lighthouse.add(gallery);

    this.lighthouseHead = new THREE.Group();
    this.lighthouseHead.position.y = 19.4;
    const lanternCore = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.15, 2.0, 14),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(4.2, 26, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    beamCone.rotation.x = Math.PI / 2;
    beamCone.position.z = 13.5;
    this.lighthouseHead.add(lanternCore, beamCone);
    lighthouse.add(this.lighthouseHead);

    const domeCap = new THREE.Mesh(new THREE.ConeGeometry(1.5, 1.8, 16), redStripe);
    domeCap.position.y = 21.1;
    lighthouse.add(domeCap);

    this.group.add(lighthouse);
    this.circleColliders.push({ x: lx, z: lz, r: 3.4 });
  }

  private buildTreesAndRocks(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
    const pineDark = new THREE.MeshStandardMaterial({ color: 0x24532d, roughness: 0.85 });
    const pineMid = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.82 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });

    // Deterministic pseudo-random scatter across island hills (avoiding the harbor esplanade)
    let seed = 42;
    const rand = (): number => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 68; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 24 + rand() * 88;
      const tx = this.center.x + Math.cos(ang) * dist;
      const tz = this.center.y + Math.sin(ang) * dist;

      // Keep harbor plaza, path & shooting range line-of-sight clear
      if (Math.abs(tx) < 22 && tz > -130) continue;
      if (tx > 8 && tx < 45 && tz > -130 && tz < -80) continue;
      if (Math.hypot(tx - -62, tz - -148) < 12) continue;

      const ty = this.getTerrainHeight(tx, tz);
      if (ty < 2.6) continue;

      const scale = 0.85 + rand() * 0.65;
      const tree = new THREE.Group();
      tree.position.set(tx, ty - 0.15, tz);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, 2.4 * scale, 7), trunkMat);
      trunk.position.y = 1.2 * scale;
      trunk.castShadow = true;
      tree.add(trunk);

      for (let tier = 0; tier < 3; tier++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry((1.85 - tier * 0.42) * scale, (2.4 - tier * 0.3) * scale, 8),
          tier % 2 === 0 ? pineDark : pineMid
        );
        cone.position.y = (2.6 + tier * 1.35) * scale;
        cone.castShadow = true;
        tree.add(cone);
      }

      this.group.add(tree);
      this.circleColliders.push({ x: tx, z: tz, r: 0.55 * scale });
    }

    // Coastal boulders along shoreline coves
    for (let r = 0; r < 32; r++) {
      const ang = rand() * Math.PI * 2;
      const dist = 92 + rand() * 28;
      const rx = this.center.x + Math.cos(ang) * dist;
      const rz = this.center.y + Math.sin(ang) * dist;
      if (Math.abs(rx) < 26 && rz > -115) continue;

      const ry = this.getTerrainHeight(rx, rz);
      if (ry < -1.2 || ry > 4.5) continue;

      const rad = 1.1 + rand() * 1.9;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), rockMat);
      rock.position.set(rx, ry + rad * 0.35, rz);
      rock.scale.set(1.2, 0.72, 1.0);
      rock.rotation.set(rand(), rand() * 3, rand());
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
      this.circleColliders.push({ x: rx, z: rz, r: rad * 0.85 });
    }
  }

  public resolvePlayerObstacles(pos: THREE.Vector3, radius = 0.42): void {
    for (const c of this.circleColliders) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const distSq = dx * dx + dz * dz;
      const minD = c.r + radius;
      if (distSq < minD * minD && distSq > 0.0001) {
        const d = Math.sqrt(distSq);
        pos.x = c.x + (dx / d) * minD;
        pos.z = c.z + (dz / d) * minD;
      }
    }

    for (const b of this.playerBoxColliders) {
      this.pushOutOfBox(pos, radius, b);
    }
  }

  public resolveBoatObstacles(boatPos: THREE.Vector3, boatRadius = 3.1): boolean {
    let collided = false;

    // Pier & offshore structure box collisions
    for (const b of this.boatBoxColliders) {
      if (this.pushOutOfBox(boatPos, boatRadius * 0.72, b)) {
        collided = true;
      }
    }

    // Offshore circle colliders (Oil Rig legs, Wind Turbines, Shipwrecks, Floating Containers)
    for (const c of this.boatCircleColliders) {
      const dx = boatPos.x - c.x;
      const dz = boatPos.z - c.z;
      const distSq = dx * dx + dz * dz;
      const minD = c.r + boatRadius * 0.85;
      if (distSq < minD * minD && distSq > 0.0001) {
        const d = Math.sqrt(distSq);
        boatPos.x = c.x + (dx / d) * minD;
        boatPos.z = c.z + (dz / d) * minD;
        collided = true;
      }
    }

    // Prevent boat from beaching onto dry land (keep depth >= 1.15m)
    const depth = this.getWaterDepthAt(boatPos.x, boatPos.z);
    if (depth < 1.15) {
      collided = true;
      // Push outward along terrain gradient toward deeper water
      const eps = 1.5;
      const gx = this.getTerrainHeight(boatPos.x + eps, boatPos.z) - this.getTerrainHeight(boatPos.x - eps, boatPos.z);
      const gz = this.getTerrainHeight(boatPos.x, boatPos.z + eps) - this.getTerrainHeight(boatPos.x, boatPos.z - eps);
      const len = Math.hypot(gx, gz) || 1;
      // Deeper water is opposite to rising terrain gradient
      boatPos.x -= (gx / len) * (1.25 - depth) * 1.4;
      boatPos.z -= (gz / len) * (1.25 - depth) * 1.4;
    }

    return collided;
  }

  private pushOutOfBox(pos: THREE.Vector3, radius: number, box: BoxCollider): boolean {
    const cx = THREE.MathUtils.clamp(pos.x, box.minX, box.maxX);
    const cz = THREE.MathUtils.clamp(pos.z, box.minZ, box.maxZ);
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;

    if (d2 < radius * radius) {
      if (d2 > 0.0001) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * radius;
        pos.z = cz + (dz / d) * radius;
      } else {
        // Inside box: push out nearest edge
        const toLeft = Math.abs(pos.x - box.minX);
        const toRight = Math.abs(box.maxX - pos.x);
        const toFront = Math.abs(box.maxZ - pos.z);
        const m = Math.min(toLeft, toRight, toFront);
        if (m === toLeft) pos.x = box.minX - radius;
        else if (m === toRight) pos.x = box.maxX + radius;
        else pos.z = box.maxZ + radius;
      }
      return true;
    }
    return false;
  }

  public update(time: number, dt = 0.016): void {
    this.lighthouseHead.rotation.y = time * 0.65;
    this.fishmonger.updateFishmongerIdle(dt);
    this.garageMaster.updateFishmongerIdle(dt);
    this.guildMaster.updateFishmongerIdle(dt);

    // Animate hinged shooting targets knocking down & springing back upright!
    for (const t of this.targets) {
      if (t.isDown) {
        t.resetTimer -= dt;
        if (t.resetTimer <= 0) {
          t.isDown = false;
        }
      }
      const goalTilt = t.isDown ? -Math.PI * 0.48 : 0;
      const speed = t.isDown ? 16.0 : 9.0;
      t.currentTilt = THREE.MathUtils.lerp(t.currentTilt, goalTilt, Math.min(1, dt * speed));
      t.hingeGroup.rotation.x = t.currentTilt;
    }

    // Update celebratory harbor fireworks!
    if (this.fireworkShowRemaining > 0) {
      this.fireworkShowRemaining -= dt;
      this.fireworkBurstTimer -= dt;
      if (this.fireworkBurstTimer <= 0) {
        this.fireworkBurstTimer = 0.65;
        const fx = (Math.random() - 0.5) * 44;
        const fy = 26 + Math.random() * 18;
        const fz = -95 + (Math.random() - 0.5) * 30;
        const palette = [0xfbbf24, 0x38bdf8, 0x34d399, 0xfb7185, 0xc084fc];
        const col = palette[Math.floor(Math.random() * palette.length)];
        for (let i = 0; i < 22; i++) {
          const spark = new THREE.Mesh(
            new THREE.SphereGeometry(0.24, 6, 6),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 })
          );
          spark.position.set(fx, fy, fz);
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const spd = 8 + Math.random() * 9;
          const vel = new THREE.Vector3(
            Math.sin(phi) * Math.cos(theta) * spd,
            Math.cos(phi) * spd,
            Math.sin(phi) * Math.sin(theta) * spd
          );
          this.sceneRef.add(spark);
          this.fireworks.push({ mesh: spark, vel, age: 0, maxAge: 1.35 });
        }
      }
    }

    for (let i = this.fireworks.length - 1; i >= 0; i--) {
      const fw = this.fireworks[i];
      fw.age += dt;
      if (fw.age >= fw.maxAge) {
        this.sceneRef.remove(fw.mesh);
        fw.mesh.geometry.dispose();
        (fw.mesh.material as THREE.Material).dispose();
        this.fireworks.splice(i, 1);
        continue;
      }
      fw.vel.y -= 5.5 * dt;
      fw.mesh.position.addScaledVector(fw.vel, dt);
      (fw.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - fw.age / fw.maxAge;
    }
  }
}
