import * as THREE from 'three';
import { Assets, WorldModelKey } from './assets';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';

interface FloatingObject {
  group: THREE.Group;
  baseX: number;
  baseZ: number;
  sinkOffset: number;
  basePitch: number;
  baseRoll: number;
  baseYaw: number;
  bobPhase: number;
}

interface AnimatedWindTurbine {
  holder: THREE.Group;
  rotor: THREE.Object3D | null;
  beaconMat: THREE.MeshBasicMaterial;
  spinSpeed: number;
  phase: number;
}

interface FlareParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  isSmoke: boolean;
}

export class WorldLandmarkManager {
  public readonly oilRigPos = new THREE.Vector3(380, 0, 95);
  public readonly shipwreckGraveyardCenter = new THREE.Vector3(-355, 0, -245);
  public readonly windTurbineCoords: Array<{ x: number; z: number }> = [
    { x: 95, z: 385 },
    { x: 185, z: 365 },
    { x: 275, z: 385 },
    { x: 135, z: 455 },
    { x: 225, z: 445 },
    { x: 320, z: 455 }
  ];
  public readonly containerZones: Array<{ x: number; z: number }> = [
    { x: -265, z: -85 },
    { x: 275, z: -55 },
    { x: -95, z: 355 },
    { x: 135, z: 115 },
    { x: -255, z: 205 }
  ];

  private readonly floatingObjects: FloatingObject[] = [];
  private readonly windTurbines: AnimatedWindTurbine[] = [];
  private readonly rigBeaconMats: THREE.MeshBasicMaterial[] = [];
  private readonly flareParticles: FlareParticle[] = [];
  private flareTimer = 0;
  private readonly flareTipWorld = new THREE.Vector3(406, 27.5, 95);

  constructor(
    private readonly scene: THREE.Scene,
    private readonly island: IslandWorld,
    private readonly ocean: OceanEnvironment
  ) {
    this.buildSecondaryIslandsProps();
    this.buildOffshoreOilRig();
    this.buildShipwreckGraveyard();
    this.buildOffshoreWindFarm();
    this.buildFloatingContainerWrecks();
  }

  /**
   * Mounts a real 3D GLB model into targetGroup once Assets.onWorldReady() resolves!
   */
  private mountWorldGlb(
    targetGroup: THREE.Group,
    key: WorldModelKey,
    opts: {
      scale?: number;
      pos?: THREE.Vector3;
      rot?: THREE.Euler;
      tintMainColor?: number;
      onMounted?: (inst: THREE.Group) => void;
    } = {}
  ): void {
    const apply = () => {
      const inst = Assets.instantiateWorldModel(key);
      if (!inst) return;
      if (opts.scale !== undefined) inst.scale.setScalar(opts.scale);
      if (opts.pos) inst.position.copy(opts.pos);
      if (opts.rot) inst.rotation.copy(opts.rot);

      inst.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          const m = c as THREE.Mesh;
          m.frustumCulled = false;
          if (opts.tintMainColor !== undefined && m.material) {
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            m.material = mats.map((mat) => {
              const cloned = mat.clone() as THREE.MeshStandardMaterial;
              if (!cloned.name || /Main|Yellow|White|Body/i.test(cloned.name)) {
                cloned.color.setHex(opts.tintMainColor!);
              }
              return cloned;
            });
          }
        }
      });

      targetGroup.add(inst);
      opts.onMounted?.(inst);
    };

    Assets.onWorldModelReady(key, apply);
  }

  private buildSecondaryIslandsProps(): void {
    // === 1. ÎLE D'ÉMERAUDE (345, -305) — Lush Tropical Forest of Palms, Broadleaf Trees, Bushes, Pier & Cabin ===
    const em = this.island.emeraldCenter;
    const emeraldGroup = new THREE.Group();

    // Deterministic dense tropical tree & bush rings across Île d'Émeraude (38 trees + 16 bushes!)
    for (let i = 0; i < 38; i++) {
      const goldenAngle = i * 2.39996 + 0.4;
      const rNorm = Math.sqrt((i + 0.6) / 38);
      const dist = 10 + rNorm * 53;
      const wx = em.x + Math.cos(goldenAngle) * dist;
      const wz = em.y + Math.sin(goldenAngle) * dist;

      // Keep clear of Gazebo summit (2, -4), Beach Cabin (-16, 18), and Le Garage Esplanade (288, -305)
      if (Math.hypot(wx - (em.x + 2), wz - (em.y - 4)) < 7.5) continue;
      if (Math.hypot(wx - (em.x - 16), wz - (em.y + 18)) < 8.0) continue;
      if (wx < 303 && Math.abs(wz - -305) < 15) continue;

      const wy = this.island.getTerrainHeight(wx, wz);
      if (wy < 1.05) continue;

      const modelKey: WorldModelKey =
        i % 3 === 0 ? 'palmTree1' : i % 3 === 1 ? 'palmTree3' : i % 2 === 0 ? 'commonTree1' : 'commonTree3';
      const scale =
        modelKey === 'palmTree1' || modelKey === 'palmTree3'
          ? 1.55 + (i % 4) * 0.16
          : 1.75 + (i % 3) * 0.22;

      this.mountWorldGlb(emeraldGroup, modelKey, {
        scale,
        pos: new THREE.Vector3(wx, wy - 0.14, wz),
        rot: new THREE.Euler(0, (i * 1.73) % (Math.PI * 2), 0)
      });
      this.island.addPlayerCircleCollider(wx, wz, 0.55);
    }

    // Lush tropical undergrowth bushes
    for (let b = 0; b < 16; b++) {
      const ang = b * 1.92 + 0.2;
      const dist = 14 + (b % 5) * 9.5;
      const bx = em.x + Math.cos(ang) * dist;
      const bz = em.y + Math.sin(ang) * dist;
      const by = this.island.getTerrainHeight(bx, bz);
      if (by < 1.3) continue;
      this.mountWorldGlb(emeraldGroup, 'bush1', {
        scale: 1.35 + (b % 3) * 0.25,
        pos: new THREE.Vector3(bx, by - 0.08, bz),
        rot: new THREE.Euler(0, b * 1.1, 0)
      });
    }

    // Tropical Lookout Gazebo at summit of Île d'Émeraude
    const gazX = em.x + 2;
    const gazZ = em.y - 4;
    const gazY = this.island.getTerrainHeight(gazX, gazZ);
    this.mountWorldGlb(emeraldGroup, 'gazebo', {
      scale: 3.4,
      pos: new THREE.Vector3(gazX, gazY - 0.15, gazZ),
      rot: new THREE.Euler(0, 0.6, 0)
    });

    // Fisherman's Lagoon House & Wooden Dock on SW shore facing Sainte-Marie
    const house1X = em.x - 16;
    const house1Z = em.y + 18;
    this.mountWorldGlb(emeraldGroup, 'islandHouse', {
      scale: 1.35,
      pos: new THREE.Vector3(house1X, this.island.getTerrainHeight(house1X, house1Z) - 0.2, house1Z),
      rot: new THREE.Euler(0, -0.75, 0)
    });
    this.island.addPlayerCircleCollider(house1X, house1Z, 2.6);

    const dockX = em.x - 48;
    const dockZ = em.y + 48;
    this.mountWorldGlb(emeraldGroup, 'islandDock', {
      scale: 8.5,
      pos: new THREE.Vector3(dockX, 0.95, dockZ),
      rot: new THREE.Euler(0, -Math.PI * 0.75, 0)
    });

    // Coastal boulders on Île d'Émeraude
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + 0.3;
      const rx = em.x + Math.cos(ang) * 58;
      const rz = em.y + Math.sin(ang) * 58;
      if (rx < 303 && Math.abs(rz - -305) < 15) continue;
      const ry = this.island.getTerrainHeight(rx, rz);
      this.mountWorldGlb(emeraldGroup, 'cliffRock', {
        scale: 3.2 + (i % 3) * 1.1,
        pos: new THREE.Vector3(rx, ry - 0.2, rz),
        rot: new THREE.Euler(0, i * 1.3, 0)
      });
      this.island.addPlayerCircleCollider(rx, rz, 1.2);
    }
    this.scene.add(emeraldGroup);

    // === 2. ÎLE DES ROCHES NOIRES (-345, 325) — Fortress Watchtower, Basalt Crags & Dense Pine/Deadwood Forest ===
    const br = this.island.blackrockCenter;
    const blackrockGroup = new THREE.Group();

    // Stone Watchtower Fortress crowning the summit
    const twX = br.x;
    const twZ = br.y;
    const twY = this.island.getTerrainHeight(twX, twZ);
    this.mountWorldGlb(blackrockGroup, 'watchTower', {
      scale: 7.2,
      pos: new THREE.Vector3(twX, twY - 0.35, twZ),
      rot: new THREE.Euler(0, 0.7, 0)
    });
    this.island.addPlayerCircleCollider(twX, twZ, 3.2);

    // Old Smugglers' Stone House on NE slope
    const bhX = br.x + 22;
    const bhZ = br.y - 18;
    this.mountWorldGlb(blackrockGroup, 'islandHouse', {
      scale: 1.4,
      pos: new THREE.Vector3(bhX, this.island.getTerrainHeight(bhX, bhZ) - 0.25, bhZ),
      rot: new THREE.Euler(0, 0.85, 0)
    });
    this.island.addPlayerCircleCollider(bhX, bhZ, 2.7);

    // Dramatic Basalt Mountain Crags around cliffs
    const cragOffsets = [
      { dx: -28, dz: -24, s: 3.6, r: 0.4 },
      { dx: 26, dz: 28, s: 3.2, r: 2.1 },
      { dx: -32, dz: 22, s: 2.9, r: 4.0 }
    ];
    for (const cg of cragOffsets) {
      const cx = br.x + cg.dx;
      const cz = br.y + cg.dz;
      this.mountWorldGlb(blackrockGroup, 'mountainGroup', {
        scale: cg.s,
        pos: new THREE.Vector3(cx, this.island.getTerrainHeight(cx, cz) - 0.5, cz),
        rot: new THREE.Euler(0, cg.r, 0)
      });
      this.island.addPlayerCircleCollider(cx, cz, 4.2);
    }

    // Dense Coastal Pine, Dark Broadleaf & Weathered Deadwood Forest (36 trees + 12 bushes!)
    for (let i = 0; i < 36; i++) {
      const goldenAngle = i * 2.39996 + 1.1;
      const rNorm = Math.sqrt((i + 0.8) / 36);
      const dist = 12 + rNorm * 56;
      const tx = br.x + Math.cos(goldenAngle) * dist;
      const tz = br.y + Math.sin(goldenAngle) * dist;

      // Keep clear of Watchtower summit (0, 0), Stone House (+22, -18), Crags, and Sea Guild Esplanade (-282, 325)
      if (Math.hypot(tx - twX, tz - twZ) < 8.5) continue;
      if (Math.hypot(tx - bhX, tz - bhZ) < 8.0) continue;
      if (tx > -298 && Math.abs(tz - 325) < 15) continue;
      if (cragOffsets.some((cg) => Math.hypot(tx - (br.x + cg.dx), tz - (br.y + cg.dz)) < 7.0)) continue;

      const ty = this.island.getTerrainHeight(tx, tz);
      if (ty < 1.15) continue;

      const treeKey: WorldModelKey = i % 3 === 0 ? 'deadTree' : i % 4 === 1 ? 'commonTree3' : 'pineTree';
      const scale = treeKey === 'pineTree' ? 1.8 + (i % 4) * 0.2 : 1.75 + (i % 3) * 0.22;

      this.mountWorldGlb(blackrockGroup, treeKey, {
        scale,
        pos: new THREE.Vector3(tx, ty - 0.15, tz),
        rot: new THREE.Euler(0, i * 1.7, 0)
      });
      this.island.addPlayerCircleCollider(tx, tz, 0.6);
    }

    for (let b = 0; b < 12; b++) {
      const ang = b * 2.1 + 0.5;
      const dist = 16 + (b % 4) * 11;
      const bx = br.x + Math.cos(ang) * dist;
      const bz = br.y + Math.sin(ang) * dist;
      const by = this.island.getTerrainHeight(bx, bz);
      if (by < 1.4) continue;
      this.mountWorldGlb(blackrockGroup, 'bush1', {
        scale: 1.3 + (b % 3) * 0.2,
        pos: new THREE.Vector3(bx, by - 0.08, bz),
        rot: new THREE.Euler(0, b * 1.4, 0)
      });
    }
    this.scene.add(blackrockGroup);
  }

  private createHelipadTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(128, 128, 102, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 124px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', 128, 134);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildOffshoreOilRig(): void {
    // === 3. PLATEFORME PÉTROLIÈRE OFFSHORE "GOLIATH" at (380, 0, 95) ===
    const rig = new THREE.Group();
    rig.position.copy(this.oilRigPos);

    const yellowSteel = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45, metalness: 0.65 });
    const darkSteel = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.75 });
    const rustSteel = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.7, metalness: 0.5 });
    const hazardYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.5 });

    // 4 Massive Offshore Jacket Legs anchored into the seabed + Cross-Bracing
    const legSpan = 12.5;
    for (const lx of [-legSpan, legSpan]) {
      for (const lz of [-legSpan, legSpan]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 2.25, 34, 16), yellowSteel);
        leg.position.set(lx, -5.5, lz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        rig.add(leg);

        // Splash-zone anti-corrosion dark collar near waterline
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.25, 3.6, 16), rustSteel);
        collar.position.set(lx, 0.6, lz);
        rig.add(collar);

        // Physical Boat & Swimmer Collider around each steel leg!
        this.island.addBoatCircleCollider(this.oilRigPos.x + lx, this.oilRigPos.z + lz, 2.8);
        this.island.addPlayerCircleCollider(this.oilRigPos.x + lx, this.oilRigPos.z + lz, 2.3);
      }
    }

    // Horizontal & Diagonal Steel Jacket Braces between legs
    for (const side of [-legSpan, legSpan]) {
      const beamX = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, legSpan * 2, 10), darkSteel);
      beamX.rotation.z = Math.PI / 2;
      beamX.position.set(0, 6.2, side);
      const beamZ = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, legSpan * 2, 10), darkSteel);
      beamZ.rotation.x = Math.PI / 2;
      beamZ.position.set(side, 6.2, 0);
      rig.add(beamX, beamZ);
    }

    // Main Structural Sub-Deck Girder Frame at y = 11.2m
    const subDeck = new THREE.Mesh(new THREE.BoxGeometry(31.5, 1.4, 31.5), darkSteel);
    subDeck.position.y = 11.2;
    subDeck.castShadow = true;
    subDeck.receiveShadow = true;
    rig.add(subDeck);

    // 2x2 Tiled Real 3D Industrial Platform Modules (RigPlatform.glb, top at y=0, bottom at -3.71*scale)
    for (const px of [-7.4, 7.4]) {
      for (const pz of [-7.0, 7.0]) {
        this.mountWorldGlb(rig, 'rigPlatform', {
          scale: 3.4,
          pos: new THREE.Vector3(px, 12.15, pz)
        });
      }
    }

    // Real 3D Multi-Story Crew Quarters & Control Module (RigBuilding.glb)
    this.mountWorldGlb(rig, 'rigBuilding', {
      scale: 2.35,
      pos: new THREE.Vector3(-6.8, 12.15, -6.5)
    });

    // 4 Real 3D Crude Oil Storage Silos / Separators (RigTank.glb)
    const tankColors = [0xea580c, 0xf8fafc, 0xea580c, 0x94a3b8];
    tankColors.forEach((col, idx) => {
      this.mountWorldGlb(rig, 'rigTank', {
        scale: 7.4,
        pos: new THREE.Vector3(7.5 + (idx % 2) * 3.8, 12.15, -8.2 + Math.floor(idx / 2) * 4.0),
        tintMainColor: col
      });
    });

    // Towering Central Drilling Derrick Lattice Tower (4 solid corner legs + 3 tiers of RigSupport.glb + RigAntenna.glb!)
    const derrickGroup = new THREE.Group();
    derrickGroup.position.set(1.5, 12.15, 2.5);

    // 4 Tapered Steel Corner Columns connecting deck (y=0) seamlessly to crown (y=23.5m)
    const baseSpread = 3.1;
    const topSpread = 1.45;
    const derrickH = 23.5;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const startPt = new THREE.Vector3(sx * baseSpread, 0, sz * baseSpread);
        const endPt = new THREE.Vector3(sx * topSpread, derrickH, sz * topSpread);
        const midPt = startPt.clone().add(endPt).multiplyScalar(0.5);
        const len = startPt.distanceTo(endPt);
        const colMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, len, 8), darkSteel);
        colMesh.position.copy(midPt);
        colMesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          endPt.clone().sub(startPt).normalize()
        );
        colMesh.castShadow = true;
        derrickGroup.add(colMesh);
      }
    }

    for (let tier = 0; tier < 3; tier++) {
      const y = 3.9 + tier * 7.4;
      const spread = THREE.MathUtils.lerp(baseSpread, topSpread, (y / derrickH));
      const tilt = 0.07;
      const s = 2.25 - tier * 0.28;
      this.mountWorldGlb(derrickGroup, 'rigSupport', {
        scale: s,
        pos: new THREE.Vector3(0, y, spread),
        rot: new THREE.Euler(-tilt, 0, 0)
      });
      this.mountWorldGlb(derrickGroup, 'rigSupport', {
        scale: s,
        pos: new THREE.Vector3(0, y, -spread),
        rot: new THREE.Euler(tilt, Math.PI, 0)
      });
      this.mountWorldGlb(derrickGroup, 'rigSupport', {
        scale: s,
        pos: new THREE.Vector3(spread, y, 0),
        rot: new THREE.Euler(0, Math.PI / 2, tilt)
      });
      this.mountWorldGlb(derrickGroup, 'rigSupport', {
        scale: s,
        pos: new THREE.Vector3(-spread, y, 0),
        rot: new THREE.Euler(0, -Math.PI / 2, -tilt)
      });
    }

    // Derrick Crown Platform & Real 3D Radar/Radio Mast (RigAntenna.glb, minY=-0.36 -> height ~4m at scale 5.5)
    const crown = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.75, 3.5), hazardYellow);
    crown.position.y = derrickH;
    derrickGroup.add(crown);
    this.mountWorldGlb(derrickGroup, 'rigAntenna', {
      scale: 5.5,
      pos: new THREE.Vector3(0, derrickH + 2.35, 0)
    });
    rig.add(derrickGroup);

    // Cantilevered Helicopter Landing Pad ("H") on the West side
    const helipad = new THREE.Mesh(
      new THREE.CylinderGeometry(7.2, 6.8, 0.55, 8),
      new THREE.MeshStandardMaterial({ map: this.createHelipadTexture(), roughness: 0.65 })
    );
    helipad.position.set(-19.5, 13.8, 4.0);
    helipad.castShadow = true;
    const heliStrut = new THREE.Mesh(new THREE.BoxGeometry(10, 0.9, 4.2), darkSteel);
    heliStrut.position.set(-14.5, 12.8, 4.0);
    heliStrut.rotation.z = -0.15;
    rig.add(helipad, heliStrut);

    // Offshore Yellow Deck Crane Boom on South-East Corner
    const cranePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 4.8, 12), hazardYellow);
    cranePedestal.position.set(11.5, 14.5, 10.5);
    const craneCab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.8), hazardYellow);
    craneCab.position.set(11.5, 17.6, 10.5);
    const craneBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, 22, 8), hazardYellow);
    craneBoom.position.set(17.5, 23.5, 15.5);
    craneBoom.rotation.set(0.55, 0, -0.62);
    rig.add(cranePedestal, craneCab, craneBoom);

    // Inclined Gas Flare Boom on East Side -> blazing flame at (406, 27.5, 95)
    const flareBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.42, 28, 8), rustSteel);
    flareBoom.position.set(20.5, 19.5, 0);
    flareBoom.rotation.z = -0.82;
    rig.add(flareBoom);

    // Blinking Red Aviation Warning Beacons on Antenna Tip & Helipad
    const beaconPositions = [
      new THREE.Vector3(1.5, 12.15 + 23.5 + 4.45, 2.5),
      new THREE.Vector3(-25.5, 14.3, 4.0),
      new THREE.Vector3(-19.5, 14.3, 10.2),
      new THREE.Vector3(-19.5, 14.3, -2.2)
    ];
    for (const bp of beaconPositions) {
      const bMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 8), bMat);
      bulb.position.copy(bp);
      rig.add(bulb);
      this.rigBeaconMats.push(bMat);
    }

    this.scene.add(rig);
  }

  private buildShipwreckGraveyard(): void {
    // === 4. CIMETIÈRE DE BATEAUX BRISÉS at (-355, 0, -245) ===
    const gy = this.shipwreckGraveyardCenter;
    const graveyard = new THREE.Group();

    // Jagged Reef Sea-Stacks jutting out of the graveyard waters
    const reefRocks = [
      { dx: -6, dz: 8, s: 4.8, r: 0.5, colR: 7.5 },
      { dx: 28, dz: -18, s: 3.9, r: 2.2, colR: 6.2 },
      { dx: -34, dz: -22, s: 4.2, r: 3.8, colR: 6.5 },
      { dx: 18, dz: 32, s: 3.4, r: 1.1, colR: 5.4 }
    ];
    for (const rk of reefRocks) {
      const wx = gy.x + rk.dx;
      const wz = gy.z + rk.dz;
      this.mountWorldGlb(graveyard, 'mountainGroup', {
        scale: rk.s,
        pos: new THREE.Vector3(wx, -1.4, wz),
        rot: new THREE.Euler(0, rk.r, 0)
      });
      this.island.addBoatCircleCollider(wx, wz, rk.colR);
      this.island.addPlayerCircleCollider(wx, wz, rk.colR * 0.85);
    }

    // Centerpiece Wreck: Giant Broken Cruise Ship / Ocean Liner (CruiseShip.glb, 18.05m * 1.55 = 28m long!) half-sunken bow-down!
    this.mountWorldGlb(graveyard, 'cruiseShip', {
      scale: 1.55,
      pos: new THREE.Vector3(gy.x + 2, -1.35, gy.z - 2),
      rot: new THREE.Euler(0.32, 0.65, 0.26)
    });
    this.island.addBoatCircleCollider(gy.x + 2, gy.z - 2, 10.5);

    // Capsized 3-Masted Galleons / Sailing Ships (SailShip.glb, 6.38m * 3.2 = 20.4m long!)
    this.mountWorldGlb(graveyard, 'sailShip', {
      scale: 3.2,
      pos: new THREE.Vector3(gy.x + 34, -0.65, gy.z + 18),
      rot: new THREE.Euler(-0.22, -1.1, 0.72)
    });
    this.island.addBoatCircleCollider(gy.x + 34, gy.z + 18, 7.2);

    this.mountWorldGlb(graveyard, 'sailShip', {
      scale: 3.0,
      pos: new THREE.Vector3(gy.x - 36, -0.85, gy.z + 14),
      rot: new THREE.Euler(-0.38, 2.1, -0.34)
    });
    this.island.addBoatCircleCollider(gy.x - 36, gy.z + 14, 6.8);

    // Shattered Wooden Hulls (VikingBoat.glb) impaled around the outer shoal
    const hullWrecks = [
      { dx: -18, dz: -36, s: 2.9, rx: 0.32, ry: 0.4, rz: -0.55 },
      { dx: 38, dz: -28, s: 2.6, rx: -0.28, ry: 2.5, rz: 0.62 },
      { dx: -8, dz: 38, s: 2.75, rx: 0.18, ry: -1.6, rz: 0.88 }
    ];
    for (const hw of hullWrecks) {
      const wx = gy.x + hw.dx;
      const wz = gy.z + hw.dz;
      this.mountWorldGlb(graveyard, 'vikingBoat', {
        scale: hw.s,
        pos: new THREE.Vector3(wx, -0.45, wz),
        rot: new THREE.Euler(hw.rx, hw.ry, hw.rz)
      });
      this.island.addBoatCircleCollider(wx, wz, 4.4);
    }

    // Drifting Swamped Lifeboats bobbing on the waves inside the graveyard
    for (const lb of [
      { dx: 14, dz: -10, yaw: 0.8 },
      { dx: -22, dz: -4, yaw: -1.4 }
    ]) {
      const holder = new THREE.Group();
      const wx = gy.x + lb.dx;
      const wz = gy.z + lb.dz;
      holder.position.set(wx, 0, wz);
      this.mountWorldGlb(holder, 'lifeboat', { scale: 3.6 });
      this.scene.add(holder);
      this.floatingObjects.push({
        group: holder,
        baseX: wx,
        baseZ: wz,
        sinkOffset: -0.18,
        basePitch: 0.14,
        baseRoll: 0.32,
        baseYaw: lb.yaw,
        bobPhase: wx * 0.13
      });
    }

    this.scene.add(graveyard);
  }

  private buildOffshoreWindFarm(): void {
    // === 5. PARC D'ÉOLIENNES MARITIMES (6 Towering Animated Offshore Wind Turbines) ===
    const yellowMonopile = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.45 });
    const darkCollar = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6, metalness: 0.6 });

    this.windTurbineCoords.forEach((coord, idx) => {
      const unit = new THREE.Group();
      unit.position.set(coord.x, 0, coord.z);
      // Face prevailing WNW sea breeze
      unit.rotation.y = -0.45;

      // Yellow Offshore Transition Monopile Base anchored to seabed
      const monopile = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 2.05, 24, 18), yellowMonopile);
      monopile.position.y = -8.5;
      monopile.castShadow = true;
      monopile.receiveShadow = true;

      const hazardBand = new THREE.Mesh(new THREE.CylinderGeometry(1.82, 1.86, 0.9, 18), darkCollar);
      hazardBand.position.y = 1.6;

      const servicePlatform = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 0.35, 16), darkCollar);
      servicePlatform.position.y = 3.35;
      unit.add(monopile, hazardBand, servicePlatform);

      // Red Nacelle Aviation Warning Light sitting directly atop the nacelle roof (y = 24.4m)
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 8), beaconMat);
      beacon.position.set(0, 24.45, 0);
      unit.add(beacon);

      const entry: AnimatedWindTurbine = {
        holder: unit,
        rotor: null,
        beaconMat,
        spinSpeed: 1.05 + (idx % 3) * 0.14,
        phase: idx * 1.15
      };

      // Mount Real 3D WindTurbine.glb (minY is -10.01, so y = +13.35 sits cleanly atop servicePlatform y=3.35!)
      this.mountWorldGlb(unit, 'windTurbine', {
        scale: 1.0,
        pos: new THREE.Vector3(0, 13.35, -2.08),
        onMounted: (inst) => {
          inst.traverse((child) => {
            if (child.name === 'Rotor') {
              entry.rotor = child;
              child.rotation.z = entry.phase;
            }
          });
        }
      });

      this.island.addBoatCircleCollider(coord.x, coord.z, 3.2);
      this.island.addPlayerCircleCollider(coord.x, coord.z, 2.5);
      this.windTurbines.push(entry);
      this.scene.add(unit);
    });
  }

  private buildFloatingContainerWrecks(): void {
    // === 6. ÉPAVES DE CONTENEURS FLOTTANTS (5 Cargo Spill Drift Zones bobbing on Gerstner waves!) ===
    const shippingColors = [0x0284c7, 0xc2410c, 0xb91c1c, 0x15803d, 0xca8a04];

    const clusterLayouts = [
      [
        { dx: 0, dz: 0, yaw: 0.4, pitch: 0.14, roll: -0.22, sink: -1.15, colIdx: 0 },
        { dx: 8.5, dz: 5.5, yaw: 1.85, pitch: -0.26, roll: 0.18, sink: -1.35, colIdx: 1 },
        { dx: -6.5, dz: 7.0, yaw: -0.7, pitch: 0.08, roll: 0.34, sink: -1.25, colIdx: 4 }
      ],
      [
        { dx: 0, dz: 0, yaw: -0.9, pitch: -0.18, roll: 0.25, sink: -1.2, colIdx: 2 },
        { dx: -9.0, dz: -4.5, yaw: 0.55, pitch: 0.22, roll: -0.19, sink: -1.3, colIdx: 3 }
      ],
      [
        { dx: 0, dz: 0, yaw: 1.2, pitch: 0.19, roll: 0.28, sink: -1.18, colIdx: 1 },
        { dx: 7.8, dz: -6.5, yaw: -0.35, pitch: -0.15, roll: -0.3, sink: -1.28, colIdx: 0 },
        { dx: -7.2, dz: -5.0, yaw: 2.4, pitch: 0.29, roll: 0.12, sink: -1.42, colIdx: 2 }
      ],
      [
        { dx: 0, dz: 0, yaw: 0.15, pitch: -0.21, roll: 0.24, sink: -1.22, colIdx: 3 },
        { dx: 8.2, dz: 4.8, yaw: -1.25, pitch: 0.16, roll: -0.26, sink: -1.32, colIdx: 4 }
      ],
      [
        { dx: 0, dz: 0, yaw: 2.1, pitch: 0.24, roll: -0.18, sink: -1.15, colIdx: 0 },
        { dx: -8.0, dz: 6.2, yaw: 0.75, pitch: -0.19, roll: 0.29, sink: -1.3, colIdx: 2 },
        { dx: 6.5, dz: 8.0, yaw: -1.6, pitch: 0.12, roll: 0.22, sink: -1.25, colIdx: 1 }
      ]
    ];

    this.containerZones.forEach((zone, zIdx) => {
      const specs = clusterLayouts[zIdx % clusterLayouts.length];
      specs.forEach((sp, cIdx) => {
        const wx = zone.x + sp.dx;
        const wz = zone.z + sp.dz;
        const holder = new THREE.Group();
        holder.position.set(wx, 0, wz);

        // Scale CargoContainer.glb (1.20x0.58x0.75) by 5.1x -> realistic ~6.1m 20-foot TEU shipping container!
        this.mountWorldGlb(holder, 'cargoContainer', {
          scale: 5.1,
          tintMainColor: shippingColors[sp.colIdx % shippingColors.length]
        });

        this.island.addBoatCircleCollider(wx, wz, 3.2);
        this.scene.add(holder);

        this.floatingObjects.push({
          group: holder,
          baseX: wx,
          baseZ: wz,
          sinkOffset: sp.sink,
          basePitch: sp.pitch,
          baseRoll: sp.roll,
          baseYaw: sp.yaw,
          bobPhase: zIdx * 1.9 + cIdx * 1.1
        });
      });
    });
  }

  public update(dt: number, time: number): void {
    // 1. Spin all 6 Offshore Wind Turbine 3-blade Rotors & blink nacelle aviation lights!
    const blinkOn = Math.sin(time * 3.4) > 0.35;
    for (const wt of this.windTurbines) {
      if (wt.rotor) {
        wt.rotor.rotation.z += wt.spinSpeed * dt;
      }
      wt.beaconMat.color.setHex(blinkOn ? 0xff2a2a : 0x450a0a);
    }

    // 2. Blink Oil Rig warning beacons & emit Gas Flare fire + dark smoke puffs!
    for (const bMat of this.rigBeaconMats) {
      bMat.color.setHex(blinkOn ? 0xff2a2a : 0x450a0a);
    }

    this.flareTimer -= dt;
    if (this.flareTimer <= 0) {
      this.flareTimer = 0.11;
      const isSmoke = Math.random() < 0.45;
      const p = new THREE.Mesh(
        new THREE.SphereGeometry(isSmoke ? 0.55 : 0.42, 7, 7),
        new THREE.MeshBasicMaterial({
          color: isSmoke ? 0x334155 : Math.random() < 0.5 ? 0xf97316 : 0xfacc15,
          transparent: true,
          opacity: isSmoke ? 0.42 : 0.88,
          depthWrite: false
        })
      );
      p.position.copy(this.flareTipWorld);
      this.scene.add(p);
      this.flareParticles.push({
        mesh: p,
        vel: new THREE.Vector3(
          1.2 + (Math.random() - 0.5) * 1.1,
          isSmoke ? 4.2 + Math.random() * 1.8 : 2.6 + Math.random() * 1.5,
          (Math.random() - 0.5) * 1.1
        ),
        age: 0,
        maxAge: isSmoke ? 2.6 : 0.65,
        isSmoke
      });
    }

    for (let i = this.flareParticles.length - 1; i >= 0; i--) {
      const fp = this.flareParticles[i];
      fp.age += dt;
      if (fp.age >= fp.maxAge) {
        this.scene.remove(fp.mesh);
        fp.mesh.geometry.dispose();
        (fp.mesh.material as THREE.Material).dispose();
        this.flareParticles.splice(i, 1);
        continue;
      }
      fp.mesh.position.addScaledVector(fp.vel, dt);
      const t = fp.age / fp.maxAge;
      fp.mesh.scale.setScalar(fp.isSmoke ? 1 + t * 4.5 : 1 + t * 1.4 - t * t * 0.8);
      (fp.mesh.material as THREE.MeshBasicMaterial).opacity = (fp.isSmoke ? 0.42 : 0.88) * (1 - t);
    }

    // 3. Bob & roll all Floating Shipping Containers and Drifting Wreck Lifeboats on Gerstner Waves!
    for (const fo of this.floatingObjects) {
      const wave = this.ocean.getWaveSample(fo.baseX, fo.baseZ, time);
      fo.group.position.y = wave.height + fo.sinkOffset;
      const swellPitch = Math.sin(time * 1.45 + fo.bobPhase) * 0.06 - wave.normal.z * 0.45;
      const swellRoll = Math.cos(time * 1.25 + fo.bobPhase) * 0.07 + wave.normal.x * 0.45;
      fo.group.rotation.set(fo.basePitch + swellPitch, fo.baseYaw, fo.baseRoll + swellRoll);
    }
  }
}
