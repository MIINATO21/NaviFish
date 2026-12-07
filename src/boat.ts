import * as THREE from 'three';
import { createFish3DMesh, createRifle3DMesh, FishermanModel } from './character';
import { OceanEnvironment } from './ocean';
import { createNetMeshTexture, createSignBannerTexture, createWoodPlankTexture } from './textures';
import { CaughtFish, FISH_CATALOG, getBoatMaxSpeedMps } from './types';

interface HullStation {
  z: number;
  halfBeamDeck: number;
  halfBeamChine: number;
  keelY: number;
  chineY: number;
  sheerY: number;
}

// Naval cross-sections from stern (-4.8m) to raked bow stem (+5.1m)
const HULL_STATIONS: HullStation[] = [
  { z: -4.8, halfBeamDeck: 1.62, halfBeamChine: 1.42, keelY: -0.62, chineY: -0.22, sheerY: 1.16 },
  { z: -3.6, halfBeamDeck: 1.76, halfBeamChine: 1.56, keelY: -0.78, chineY: -0.34, sheerY: 1.15 },
  { z: -2.0, halfBeamDeck: 1.85, halfBeamChine: 1.64, keelY: -0.92, chineY: -0.42, sheerY: 1.16 },
  { z: -0.4, halfBeamDeck: 1.88, halfBeamChine: 1.66, keelY: -0.98, chineY: -0.45, sheerY: 1.2 },
  { z: 1.2, halfBeamDeck: 1.82, halfBeamChine: 1.54, keelY: -1.0, chineY: -0.44, sheerY: 1.26 },
  { z: 2.6, halfBeamDeck: 1.56, halfBeamChine: 1.18, keelY: -0.96, chineY: -0.38, sheerY: 1.35 },
  { z: 3.8, halfBeamDeck: 1.05, halfBeamChine: 0.62, keelY: -0.84, chineY: -0.26, sheerY: 1.46 },
  { z: 4.65, halfBeamDeck: 0.42, halfBeamChine: 0.16, keelY: -0.58, chineY: -0.1, sheerY: 1.56 },
  { z: 5.12, halfBeamDeck: 0.03, halfBeamChine: 0.01, keelY: -0.15, chineY: 0.35, sheerY: 1.64 }
];

interface SmokeParticle {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  vel: THREE.Vector3;
}

interface WakeParticle {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

export class FishingBoat {
  public readonly group = new THREE.Group();
  public readonly hullTiltGroup = new THREE.Group(); // Pitches & rolls with waves while group holds world X,Y,Z & heading
  public readonly captainModel: FishermanModel;
  public readonly deckY = 0.48;

  // Physics state
  public position = new THREE.Vector3(22, 0, -48); // Starts in ocean near the island pier!
  public heading = 0.35; // Radians (0 = +Z)
  public speed = 0; // Forward m/s
  public throttle = 0; // -0.45 .. +1.0
  public steerAngle = 0; // -1 .. +1
  public angularVel = 0;
  public currentPitch = 0;
  public currentRoll = 0;

  // Interactive local coordinates (in hullTiltGroup space)
  public readonly helmLocalPos = new THREE.Vector3(0, 0.48, 1.68);
  public readonly holdLocalPos = new THREE.Vector3(0, 0.48, -1.45);
  public readonly rifleRackLocalPos = new THREE.Vector3(-0.78, 0.48, 0.54);
  public readonly ladderLocalPos = new THREE.Vector3(0, 0.2, -4.85);

  // Animated sub-parts
  private shipWheel!: THREE.Group;
  private throttleLever!: THREE.Group;
  private propeller!: THREE.Group;
  private rudderMesh!: THREE.Mesh;
  private radarBar!: THREE.Mesh;
  private deckRifleVisual!: THREE.Group;
  private holdFishVisuals = new THREE.Group();
  private netsGroup = new THREE.Group();
  private crewGroup = new THREE.Group();
  private crewModels: FishermanModel[] = [];
  private crewLines: THREE.Line[] = [];

  // VFX
  private smokeParticles: SmokeParticle[] = [];
  private smokeTimer = 0;
  private wakeParticles: WakeParticle[] = [];
  private wakeTimer = 0;
  private sceneRef: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.sceneRef = scene;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.group.add(this.hullTiltGroup);

    this.buildLoftedHull();
    this.buildDeckAndHold();
    this.buildWheelhouse();
    this.buildDetailsAndRigging();
    this.buildNetsAttachment();

    // Captain standing at the helm (real Worker.glb character)
    this.captainModel = new FishermanModel({
      role: 'captain',
      jacketColor: 0xeab308,
      hatColor: 0xdc2626,
      pantsColor: 0x1e293b
    });
    this.captainModel.root.position.copy(this.helmLocalPos);
    this.hullTiltGroup.add(this.captainModel.root);

    this.hullTiltGroup.add(this.crewGroup);
    scene.add(this.group);
  }

  private buildLoftedHull(): void {
    // Build smooth multi-band lofted hull:
    // Band 1: Keel -> Chine -> Waterline (Red anti-fouling paint)
    // Band 2: Waterline -> Sheer (Deep marine navy blue)
    // Inner bulwark walls so deck interior is enclosed & solid from inside!

    const buildQuadStrip = (
      getP0: (s: HullStation, side: number) => THREE.Vector3,
      getP1: (s: HullStation, side: number) => THREE.Vector3,
      flipWinding = false
    ): THREE.BufferGeometry => {
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (const side of [-1, 1]) {
        const baseVertex = positions.length / 3;
        for (let i = 0; i < HULL_STATIONS.length; i++) {
          const st = HULL_STATIONS[i];
          const p0 = getP0(st, side);
          const p1 = getP1(st, side);
          positions.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
          const u = i / (HULL_STATIONS.length - 1);
          uvs.push(u, 0, u, 1);
        }

        for (let i = 0; i < HULL_STATIONS.length - 1; i++) {
          const a = baseVertex + i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          const invert = (side === 1) !== flipWinding;
          if (invert) {
            indices.push(a, c, b, b, c, d);
          } else {
            indices.push(a, b, c, b, d, c);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    const redBottomMat = new THREE.MeshStandardMaterial({
      color: 0x8c2323,
      roughness: 0.55,
      side: THREE.DoubleSide
    });
    const navyHullMat = new THREE.MeshStandardMaterial({
      color: 0x12385b,
      roughness: 0.36,
      metalness: 0.1,
      side: THREE.DoubleSide
    });
    const innerBulwarkMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.65,
      side: THREE.DoubleSide
    });
    const whiteStripeMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.35,
      side: THREE.DoubleSide
    });

    // Keel to Chine (Underwater bottom)
    const bottomGeo = buildQuadStrip(
      (s) => new THREE.Vector3(0, s.keelY, s.z),
      (s, side) => new THREE.Vector3(side * s.halfBeamChine, s.chineY, s.z)
    );
    this.hullTiltGroup.add(new THREE.Mesh(bottomGeo, redBottomMat));

    // Chine to Waterline (+0.12m)
    const lowerSideGeo = buildQuadStrip(
      (s, side) => new THREE.Vector3(side * s.halfBeamChine, s.chineY, s.z),
      (s, side) =>
        new THREE.Vector3(
          side * THREE.MathUtils.lerp(s.halfBeamChine, s.halfBeamDeck, 0.35),
          0.12,
          s.z
        )
    );
    this.hullTiltGroup.add(new THREE.Mesh(lowerSideGeo, redBottomMat));

    // Crisp White Waterline Stripe (+0.12m to +0.22m)
    const waterStripeGeo = buildQuadStrip(
      (s, side) =>
        new THREE.Vector3(
          side * THREE.MathUtils.lerp(s.halfBeamChine, s.halfBeamDeck, 0.35),
          0.12,
          s.z
        ),
      (s, side) =>
        new THREE.Vector3(
          side * THREE.MathUtils.lerp(s.halfBeamChine, s.halfBeamDeck, 0.44),
          0.22,
          s.z
        )
    );
    this.hullTiltGroup.add(new THREE.Mesh(waterStripeGeo, whiteStripeMat));

    // Navy Blue Topsides (+0.22m to Sheer)
    const topsideGeo = buildQuadStrip(
      (s, side) =>
        new THREE.Vector3(
          side * THREE.MathUtils.lerp(s.halfBeamChine, s.halfBeamDeck, 0.44),
          0.22,
          s.z
        ),
      (s, side) => new THREE.Vector3(side * s.halfBeamDeck, s.sheerY, s.z)
    );
    const topsideMesh = new THREE.Mesh(topsideGeo, navyHullMat);
    topsideMesh.castShadow = true;
    topsideMesh.receiveShadow = true;
    this.hullTiltGroup.add(topsideMesh);

    // Inner Bulwarks (from deck height 0.48m to sheerY)
    const innerGeo = buildQuadStrip(
      (s, side) => new THREE.Vector3(side * (s.halfBeamDeck - 0.09), this.deckY, s.z),
      (s, side) => new THREE.Vector3(side * (s.halfBeamDeck - 0.07), s.sheerY, s.z),
      true
    );
    this.hullTiltGroup.add(new THREE.Mesh(innerGeo, innerBulwarkMat));

    // Gunwale Wooden Cap-Rail & Black Rubber Rub-Rail along both sides
    const woodRailMat = new THREE.MeshStandardMaterial({ color: 0x7c4a27, roughness: 0.55 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85 });

    for (const side of [-1, 1]) {
      const railPts = HULL_STATIONS.map((s) => new THREE.Vector3(side * (s.halfBeamDeck - 0.03), s.sheerY, s.z));
      const railCurve = new THREE.CatmullRomCurve3(railPts);
      const capRail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 28, 0.065, 8, false), woodRailMat);
      this.hullTiltGroup.add(capRail);

      const rubPts = HULL_STATIONS.map((s) => new THREE.Vector3(side * (s.halfBeamDeck + 0.03), s.sheerY - 0.08, s.z));
      const rubCurve = new THREE.CatmullRomCurve3(rubPts);
      const rubRail = new THREE.Mesh(new THREE.TubeGeometry(rubCurve, 28, 0.042, 7, false), rubberMat);
      this.hullTiltGroup.add(rubRail);
    }

    // Flat Stern Transom Wall (-4.8m)
    const st0 = HULL_STATIONS[0];
    const transomShape = new THREE.Shape();
    transomShape.moveTo(-st0.halfBeamChine, st0.chineY);
    transomShape.lineTo(0, st0.keelY);
    transomShape.lineTo(st0.halfBeamChine, st0.chineY);
    transomShape.lineTo(st0.halfBeamDeck, st0.sheerY);
    transomShape.lineTo(-st0.halfBeamDeck, st0.sheerY);
    transomShape.closePath();

    const transomMesh = new THREE.Mesh(new THREE.ShapeGeometry(transomShape), navyHullMat);
    transomMesh.position.z = st0.z;
    transomMesh.castShadow = true;
    this.hullTiltGroup.add(transomMesh);

    // Stern Nameplate Banner ("L'ÉTOILE DES MERS")
    const nameTex = createSignBannerTexture("L'ÉTOILE DES MERS", 'PORT DE SAINTE-MARIE', '#0c2742', '#fbbf24');
    const namePlate = new THREE.Mesh(
      new THREE.PlaneGeometry(1.75, 0.42),
      new THREE.MeshStandardMaterial({ map: nameTex, roughness: 0.4 })
    );
    namePlate.rotation.y = Math.PI;
    namePlate.position.set(0, 0.78, st0.z - 0.02);
    this.hullTiltGroup.add(namePlate);

    // Underwater Keel Skeg, Brass Propeller & Rudder
    const keelSkeg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.35, 6.2), redBottomMat);
    keelSkeg.position.set(0, -1.04, -0.8);
    this.hullTiltGroup.add(keelSkeg);

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, metalness: 0.85 });
    this.propeller = new THREE.Group();
    this.propeller.position.set(0, -0.78, -4.45);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.18, 10), brassMat);
    hub.rotation.x = Math.PI / 2;
    this.propeller.add(hub);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.02), brassMat);
      const ang = (b / 3) * Math.PI * 2;
      blade.position.set(Math.cos(ang) * 0.12, Math.sin(ang) * 0.12, 0);
      blade.rotation.z = ang;
      blade.rotation.y = 0.4;
      this.propeller.add(blade);
    }
    this.hullTiltGroup.add(this.propeller);

    this.rudderMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.42), redBottomMat);
    this.rudderMesh.position.set(0, -0.74, -4.82);
    this.hullTiltGroup.add(this.rudderMesh);
  }

  private buildDeckAndHold(): void {
    const deckTex = createWoodPlankTexture('#9a6b44', '#5c3c20', 4, 7);
    const deckMat = new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.78 });

    // Walkable Main Deck polygon matching hull contour from stern (-4.8m) to forecastle (+3.3m)
    const deckShape = new THREE.Shape();
    const aftStations = HULL_STATIONS.filter((s) => s.z <= 3.9);
    deckShape.moveTo(-aftStations[0].halfBeamDeck + 0.06, aftStations[0].z);
    for (let i = 1; i < aftStations.length; i++) {
      deckShape.lineTo(-aftStations[i].halfBeamDeck + 0.06, aftStations[i].z);
    }
    for (let i = aftStations.length - 1; i >= 0; i--) {
      deckShape.lineTo(aftStations[i].halfBeamDeck - 0.06, aftStations[i].z);
    }
    deckShape.closePath();

    const deckGeo = new THREE.ShapeGeometry(deckShape);
    deckGeo.rotateX(Math.PI / 2);
    const mainDeck = new THREE.Mesh(deckGeo, deckMat);
    mainDeck.position.y = this.deckY;
    mainDeck.receiveShadow = true;
    this.hullTiltGroup.add(mainDeck);

    // Raised Forecastle Bow Deck (+3.25m to +5.1m)
    const bowShape = new THREE.Shape();
    const bowStations = HULL_STATIONS.filter((s) => s.z >= 2.6);
    bowShape.moveTo(-bowStations[0].halfBeamDeck + 0.05, bowStations[0].z);
    for (let i = 1; i < bowStations.length; i++) {
      bowShape.lineTo(-bowStations[i].halfBeamDeck + 0.02, bowStations[i].z);
    }
    for (let i = bowStations.length - 1; i >= 0; i--) {
      bowShape.lineTo(bowStations[i].halfBeamDeck - 0.02, bowStations[i].z);
    }
    bowShape.closePath();
    const bowGeo = new THREE.ShapeGeometry(bowShape);
    bowGeo.rotateX(Math.PI / 2);
    const bowDeck = new THREE.Mesh(bowGeo, deckMat);
    bowDeck.position.y = 1.24;
    bowDeck.receiveShadow = true;
    this.hullTiltGroup.add(bowDeck);

    // Bulkhead wall under forecastle
    const bulkhead = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.78, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.6 })
    );
    bulkhead.position.set(0, 0.86, 2.85);
    this.hullTiltGroup.add(bulkhead);

    // ENTREPÔT À POISSONS (Insulated Fish Hold Coaming Hatch on Aft Deck at z = -1.45m)
    const holdGroup = new THREE.Group();
    holdGroup.position.copy(this.holdLocalPos);

    const coamingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.35 });
    const rimWoodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.65 });
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.25,
      metalness: 0.1,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.08
    });

    const holdBox = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.36, 1.18), coamingMat);
    holdBox.position.y = 0.18;
    holdBox.castShadow = true;
    holdBox.receiveShadow = true;
    holdGroup.add(holdBox);

    // Crushed Ice Bed on top inside coaming
    const iceBed = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.08, 1.02), iceMat);
    iceBed.position.y = 0.35;
    holdGroup.add(iceBed);

    // Coaming Rim Frame
    for (const sx of [-0.62, 0.62]) {
      const sideRim = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.22), rimWoodMat);
      sideRim.position.set(sx, 0.38, 0);
      holdGroup.add(sideRim);
    }
    for (const sz of [-0.57, 0.57]) {
      const endRim = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.08, 0.08), rimWoodMat);
      endRim.position.set(0, 0.38, sz);
      holdGroup.add(endRim);
    }

    // Hinged Hatch Lid propped open at 65° toward forward so player sees ice & stored fish!
    const openLid = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.06, 0.85), rimWoodMat);
    openLid.position.set(0, 0.68, 0.68);
    openLid.rotation.x = -1.1;
    holdGroup.add(openLid);

    const holdSignTex = createSignBannerTexture('ENTREPÔT À POISSONS', 'CALE FRIGORIFIQUE [E]', '#0f172a', '#38bdf8');
    const holdSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.3),
      new THREE.MeshStandardMaterial({ map: holdSignTex, roughness: 0.4 })
    );
    holdSign.position.set(0, 0.66, 0.64);
    holdSign.rotation.x = 0.47;
    holdSign.rotation.y = Math.PI;
    holdGroup.add(holdSign);

    this.holdFishVisuals.position.set(0, 0.41, 0);
    holdGroup.add(this.holdFishVisuals);

    this.hullTiltGroup.add(holdGroup);

    // WOODEN RIFLE RACK ON DECK (Against port rear pilothouse wall / aft deck crate!)
    const rackGroup = new THREE.Group();
    rackGroup.position.copy(this.rifleRackLocalPos);

    const crateMat = new THREE.MeshStandardMaterial({ color: 0x6c3f1d, roughness: 0.78 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.8 });

    const ammoCrate = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.52, 0.46), crateMat);
    ammoCrate.position.set(0, 0.26, 0);
    ammoCrate.castShadow = true;
    ammoCrate.receiveShadow = true;
    rackGroup.add(ammoCrate);

    // Two notched wooden gun-rest brackets on top of the crate
    for (const bx of [-0.28, 0.28]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.14), rimWoodMat);
      stand.position.set(bx, 0.62, 0);
      const brassPin = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), brassMat);
      brassPin.position.set(bx, 0.72, 0);
      rackGroup.add(stand, brassPin);
    }

    // The Pickable PBR 3D Carabine resting prominently on the deck rack!
    this.deckRifleVisual = createRifle3DMesh(1.18);
    this.deckRifleVisual.rotation.y = Math.PI / 2;
    this.deckRifleVisual.rotation.x = 0.35;
    this.deckRifleVisual.position.set(0.08, 0.74, 0.02);
    rackGroup.add(this.deckRifleVisual);

    const rackSignTex = createSignBannerTexture('CARABINE', '[E]', '#0f172a', '#fbbf24');
    const rackSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.2),
      new THREE.MeshStandardMaterial({ map: rackSignTex, roughness: 0.4 })
    );
    rackSign.rotation.y = Math.PI;
    rackSign.position.set(0, 0.34, -0.24);
    rackGroup.add(rackSign);

    this.hullTiltGroup.add(rackGroup);
  }

  public syncRifleOnDeck(isOnDeck: boolean): void {
    if (this.deckRifleVisual) {
      this.deckRifleVisual.visible = isOnDeck;
    }
  }

  private buildWheelhouse(): void {
    // Open-back Coastal Pilothouse (Timonerie) from z = +0.65m to z = +2.82m
    // Clearly visible from 3rd-person camera behind boat AND walkable in 1st-person!
    const cabinGroup = new THREE.Group();
    const cabinWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 });
    const cabinTrim = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.4 });
    const woodConsoleMat = new THREE.MeshStandardMaterial({ color: 0x6c3f1d, roughness: 0.5 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.28,
      roughness: 0.08,
      metalness: 0.1
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.28, metalness: 0.85 });

    // Lower forward wall below windshield
    const frontLower = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.92, 0.1), cabinWhite);
    frontLower.position.set(0, this.deckY + 0.46, 2.75);
    frontLower.castShadow = true;
    cabinGroup.add(frontLower);

    // Side cabin walls (lower solid + upper window pillars) leaving wide open doorway at rear (z = +0.68m)
    for (const side of [-1, 1]) {
      const sideLower = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.92, 2.12), cabinWhite);
      sideLower.position.set(side * 1.07, this.deckY + 0.46, 1.72);
      sideLower.castShadow = true;
      cabinGroup.add(sideLower);

      const trimStripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 2.14), cabinTrim);
      trimStripe.position.set(side * 1.07, this.deckY + 0.88, 1.72);
      cabinGroup.add(trimStripe);

      // Side Glass Window
      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.92), glassMat);
      sideGlass.rotation.y = side * (Math.PI / 2);
      sideGlass.position.set(side * 1.07, this.deckY + 1.4, 1.72);
      cabinGroup.add(sideGlass);

      // Corner Pillars (Rear at z=0.68, Mid at z=1.75, Front slanted at z=2.72)
      for (const pz of [0.7, 1.75, 2.72]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.05, 0.1), cabinWhite);
        pillar.position.set(side * 1.07, this.deckY + 1.42, pz);
        pillar.castShadow = true;
        cabinGroup.add(pillar);
      }
    }

    // Center Windshield Divider & Front Panoramic Glass
    const centerMullion = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.05, 0.08), cabinWhite);
    centerMullion.position.set(0, this.deckY + 1.42, 2.75);
    cabinGroup.add(centerMullion);

    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.12, 0.98), glassMat);
    frontGlass.position.set(0, this.deckY + 1.42, 2.75);
    cabinGroup.add(frontGlass);

    // Wheelhouse Roof with Visor Overhang
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.12, 2.48), cabinWhite);
    roof.position.set(0, this.deckY + 1.98, 1.78);
    roof.castShadow = true;
    cabinGroup.add(roof);

    const roofRim = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.06, 2.52), cabinTrim);
    roofRim.position.set(0, this.deckY + 2.04, 1.78);
    cabinGroup.add(roofRim);

    // HELM CONSOLE, SPOKED SHIP'S WHEEL & THROTTLE LEVER
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.88, 0.48), woodConsoleMat);
    consoleBox.position.set(0, this.deckY + 0.44, 2.42);
    cabinGroup.add(consoleBox);

    // Brass Compass Binnacle on console
    const compassDome = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), brassMat);
    compassDome.position.set(0, this.deckY + 0.94, 2.45);
    cabinGroup.add(compassDome);

    // Spoked Wooden Ship's Wheel (Barre à roue)
    this.shipWheel = new THREE.Group();
    this.shipWheel.position.set(0, this.deckY + 0.96, 2.14);
    this.shipWheel.rotation.x = -0.25;

    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.026, 10, 24), woodConsoleMat);
    const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.06, 12), brassMat);
    wheelHub.rotation.x = Math.PI / 2;
    this.shipWheel.add(wheelRim, wheelHub);

    for (let s = 0; s < 8; s++) {
      const ang = (s / 8) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.68, 8), woodConsoleMat);
      spoke.rotation.z = ang;
      this.shipWheel.add(spoke);
    }
    cabinGroup.add(this.shipWheel);

    // Throttle Lever (Manette des gaz à droite de la barre)
    this.throttleLever = new THREE.Group();
    this.throttleLever.position.set(0.42, this.deckY + 0.9, 2.28);
    const leverRod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.22, 8), brassMat);
    leverRod.position.y = 0.11;
    const leverKnob = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3 })
    );
    leverKnob.position.y = 0.22;
    this.throttleLever.add(leverRod, leverKnob);
    cabinGroup.add(this.throttleLever);

    this.hullTiltGroup.add(cabinGroup);
  }

  private buildDetailsAndRigging(): void {
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.7 });
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xd6b88d, roughness: 0.9 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });

    // Navigation Mast & Spinning Radar on Wheelhouse Roof
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.75, 10), whiteMat);
    mast.position.set(0, this.deckY + 2.88, 1.9);
    this.hullTiltGroup.add(mast);

    const crossYard = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 8), whiteMat);
    crossYard.rotation.z = Math.PI / 2;
    crossYard.position.set(0, this.deckY + 3.45, 1.9);
    this.hullTiltGroup.add(crossYard);

    // Port (Red) & Starboard (Green) Navigation Lights + Masthead Beacon
    const portLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    portLight.position.set(1.16, this.deckY + 1.98, 2.5);
    const stbdLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    stbdLight.position.set(-1.16, this.deckY + 1.98, 2.5);
    const mastLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
    );
    mastLight.position.set(0, this.deckY + 3.78, 1.9);
    this.hullTiltGroup.add(portLight, stbdLight, mastLight);

    // Rotating Marine Radar Scanner
    const radarPedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.22, 12), whiteMat);
    radarPedestal.position.set(0, this.deckY + 2.15, 2.35);
    this.radarBar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.09, 0.16), whiteMat);
    this.radarBar.position.set(0, this.deckY + 2.3, 2.35);
    this.hullTiltGroup.add(radarPedestal, this.radarBar);

    // Diesel Exhaust Stack (Port Aft corner of wheelhouse)
    const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.25, 10), metalMat);
    exhaustPipe.position.set(1.14, this.deckY + 1.12, 0.62);
    this.hullTiltGroup.add(exhaustPipe);

    // Lifebuoys (Bouées de sauvetage) on both sides of the wheelhouse
    for (const side of [-1, 1]) {
      const buoy = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.065, 10, 20), orangeMat);
      buoy.rotation.y = Math.PI / 2;
      buoy.position.set(side * 1.14, this.deckY + 0.56, 1.65);
      this.hullTiltGroup.add(buoy);
    }

    // Hanging Hull Fenders (Pare-battages)
    for (const side of [-1, 1]) {
      for (const fz of [-3.1, -0.6, 1.8]) {
        const fender = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 6, 10), darkMat);
        fender.position.set(side * 1.88, 0.72, fz);
        this.hullTiltGroup.add(fender);
      }
    }

    // Bow Bollard & Coiled Rope on Forecastle
    const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.28, 10), metalMat);
    bollard.position.set(0, 1.38, 4.15);
    this.hullTiltGroup.add(bollard);

    for (let r = 0; r < 3; r++) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.22 - r * 0.03, 0.032, 8, 16), ropeMat);
      coil.rotation.x = Math.PI / 2;
      coil.position.set(-0.48, 1.27 + r * 0.04, 3.55);
      this.hullTiltGroup.add(coil);
    }

    // Stern Boarding Swim Ladder (Échelle de coupée à la poupe)
    for (const lx of [-0.24, 0.24]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.45, 8), metalMat);
      rail.position.set(lx, 0.42, -4.86);
      this.hullTiltGroup.add(rail);
    }
    for (let rungY = -0.2; rungY <= 0.95; rungY += 0.28) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.48, 8), metalMat);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, rungY, -4.86);
      this.hullTiltGroup.add(rung);
    }
  }

  private buildNetsAttachment(): void {
    // Upgradable Outrigger Trawling Booms & Woven Fishing Nets!
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.75 });
    const netTex = createNetMeshTexture();
    const netMat = new THREE.MeshStandardMaterial({
      map: netTex,
      color: 0x99f6e4,
      transparent: true,
      alphaTest: 0.15,
      side: THREE.DoubleSide,
      roughness: 0.8
    });
    const floatMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 });

    // Stern A-frame Gantry
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 2.4, 8), steelMat);
      leg.position.set(side * 1.45, this.deckY + 1.15, -4.25);
      leg.rotation.z = side * 0.16;
      this.netsGroup.add(leg);

      // Outrigger boom extending over the water
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 3.1, 8), steelMat);
      boom.position.set(side * 2.65, this.deckY + 1.55, -2.6);
      boom.rotation.z = side * -1.18;
      this.netsGroup.add(boom);

      // Trailing Trawl Net Cone in the water
      const netCone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.4, 12, 1, true), netMat);
      netCone.rotation.x = -Math.PI / 2 + 0.18;
      netCone.position.set(side * 3.15, -0.18, -4.35);
      this.netsGroup.add(netCone);

      // Yellow cork floats along net mouth
      for (let f = -2; f <= 2; f++) {
        const cork = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), floatMat);
        cork.position.set(side * 3.15 + f * 0.24, 0.14, -2.75);
        this.netsGroup.add(cork);
      }
    }

    const crossBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.55, 8), steelMat);
    crossBeam.rotation.z = Math.PI / 2;
    crossBeam.position.set(0, this.deckY + 2.28, -4.25);
    this.netsGroup.add(crossBeam);

    this.netsGroup.visible = false;
    this.hullTiltGroup.add(this.netsGroup);
  }

  public syncUpgradesVisuals(netsLevel: number, crewCount: number): void {
    this.netsGroup.visible = netsLevel > 0;

    // Rebuild hired crew fishermen if count changed
    if (this.crewModels.length !== crewCount) {
      this.crewGroup.clear();
      this.crewModels = [];
      this.crewLines = [];

      const crewSpots: Array<{
        pos: THREE.Vector3;
        rotY: number;
        role: 'crew1' | 'crew2' | 'crew3';
        jacket: number;
        hat: number;
      }> = [
        { pos: new THREE.Vector3(-1.32, this.deckY, -2.95), rotY: -Math.PI * 0.55, role: 'crew1', jacket: 0x0284c7, hat: 0x1e3a8a },
        { pos: new THREE.Vector3(1.32, this.deckY, -2.95), rotY: Math.PI * 0.55, role: 'crew2', jacket: 0xea580c, hat: 0x0f172a },
        { pos: new THREE.Vector3(-0.78, this.deckY, -4.15), rotY: Math.PI, role: 'crew3', jacket: 0x16a34a, hat: 0xb91c1c }
      ];

      const lineMat = new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.7 });

      for (let i = 0; i < crewCount && i < crewSpots.length; i++) {
        const spot = crewSpots[i];
        const sailor = new FishermanModel({
          role: spot.role,
          jacketColor: spot.jacket,
          hatColor: spot.hat,
          pantsColor: 0x1e293b
        });
        sailor.attachCrewRod();
        sailor.root.position.copy(spot.pos);
        sailor.root.rotation.y = spot.rotY;
        this.crewGroup.add(sailor.root);
        this.crewModels.push(sailor);

        const lineGeo = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(),
          new THREE.Vector3(0, -1, 2)
        ]);
        const line = new THREE.Line(lineGeo, lineMat);
        this.crewGroup.add(line);
        this.crewLines.push(line);
      }
    }
  }

  public syncHoldFishVisuals(fishList: CaughtFish[]): void {
    this.holdFishVisuals.clear();
    const visibleCount = Math.min(14, fishList.length);
    for (let i = 0; i < visibleCount; i++) {
      const item = fishList[fishList.length - 1 - i];
      const spec = FISH_CATALOG.find((s) => s.id === item.speciesId) ?? FISH_CATALOG[0];
      const mesh = createFish3DMesh(spec, 0.52);
      const col = i % 3;
      const row = Math.floor(i / 3) % 3;
      const layer = Math.floor(i / 9);
      mesh.position.set((col - 1) * 0.3, layer * 0.06, (row - 1) * 0.26);
      mesh.rotation.set(Math.PI / 2, (i * 1.1) % Math.PI, 0.2);
      this.holdFishVisuals.add(mesh);
    }
  }

  public localToWorld(localPt: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    out.copy(localPt);
    this.hullTiltGroup.updateWorldMatrix(true, false);
    this.hullTiltGroup.localToWorld(out);
    return out;
  }

  public worldToFlatBoatLocal(worldPt: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    // Converts world (x, y, z) into un-tilted boat deck local space so walking on deck never slides off due to roll!
    const dx = worldPt.x - this.position.x;
    const dz = worldPt.z - this.position.z;
    const cosH = Math.cos(-this.heading);
    const sinH = Math.sin(-this.heading);
    out.set(dx * cosH + dz * sinH, worldPt.y - this.position.y, -dx * sinH + dz * cosH);
    return out;
  }

  public isPointInsideDeckBounds(localX: number, localZ: number): boolean {
    if (localZ < -4.72 || localZ > 4.65) return false;
    // Interpolate half-beam at localZ
    const maxHalfW = localZ > 2.8 ? THREE.MathUtils.lerp(1.5, 0.35, (localZ - 2.8) / 2.0) : 1.66;
    return Math.abs(localX) <= maxHalfW;
  }

  public getDeckSurfaceLocalY(localX: number, localZ: number): number {
    // Forecastle step forward of z = +2.85m
    if (localZ > 2.85) return 1.24;
    // Fish hold top surface if player steps right onto the hold box
    if (Math.abs(localX) < 0.68 && Math.abs(localZ - this.holdLocalPos.z) < 0.6) {
      return this.deckY + 0.4;
    }
    return this.deckY;
  }

  public clampWalkOnDeck(prevLocal: THREE.Vector3, nextLocal: THREE.Vector3): void {
    // Keep player inside bulwarks unless jumping, and collide with wheelhouse front console & cabin walls
    if (nextLocal.z < -4.55) nextLocal.z = -4.55;
    if (nextLocal.z > 4.35) nextLocal.z = 4.35;

    const maxHalfW = nextLocal.z > 2.8 ? THREE.MathUtils.lerp(1.45, 0.35, (nextLocal.z - 2.8) / 1.8) : 1.56;
    nextLocal.x = THREE.MathUtils.clamp(nextLocal.x, -maxHalfW, maxHalfW);

    // Wheelhouse side walls at x = ±1.07 for z in [0.68, 2.78]
    if (nextLocal.z > 0.65 && nextLocal.z < 2.82) {
      // Prevent walking through side walls between inside cabin (|x| < 0.85) and outer side walkway (|x| > 1.28)
      if (Math.abs(prevLocal.x) < 0.92 && Math.abs(nextLocal.x) > 0.82) {
        nextLocal.x = Math.sign(nextLocal.x) * 0.82;
      } else if (Math.abs(prevLocal.x) > 1.22 && Math.abs(nextLocal.x) < 1.28) {
        nextLocal.x = Math.sign(prevLocal.x) * 1.28;
      }
      // Console front block inside cabin
      if (Math.abs(nextLocal.x) < 0.92 && nextLocal.z > 1.92) {
        nextLocal.z = 1.92;
      }
    }
  }

  public update(
    dt: number,
    time: number,
    ocean: OceanEnvironment,
    engineLevel: number,
    throttleInput: number, // -1, 0, +1
    steerInput: number, // -1 (left/port), 0, +1 (right/starboard)
    isHelmControlled: boolean,
    getWaterDepthAt: (x: number, z: number) => number,
    pushOutFromObstacles: (pos: THREE.Vector3, radius: number) => boolean
  ): void {
    const maxSpd = getBoatMaxSpeedMps(engineLevel);

    if (isHelmControlled) {
      if (Math.abs(throttleInput) > 0.01) {
        this.throttle = THREE.MathUtils.clamp(this.throttle + throttleInput * dt * 0.85, -0.45, 1.0);
      } else {
        // Gentle throttle decay toward neutral only if very close to 0, otherwise maintains notched cruise!
        // Actually, smooth responsive Z/S acceleration where releasing Z coasts gradually is super intuitive & pleasant!
        this.throttle = THREE.MathUtils.lerp(this.throttle, 0, Math.min(1, dt * 1.65));
      }
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, steerInput, Math.min(1, dt * 5.0));
    } else {
      // Anchor / idle when player leaves the helm
      this.throttle = THREE.MathUtils.lerp(this.throttle, 0, Math.min(1, dt * 3.5));
      this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, 0, Math.min(1, dt * 4.0));
    }

    // Hydrodynamic thrust & quadratic water drag
    const targetSpeed = this.throttle * maxSpd;
    const accelRate = Math.abs(targetSpeed) > Math.abs(this.speed) ? 1.85 : 1.35;
    this.speed = THREE.MathUtils.lerp(this.speed, targetSpeed, Math.min(1, dt * accelRate));
    if (Math.abs(this.speed) < 0.015 && Math.abs(this.throttle) < 0.02) {
      this.speed = 0;
    }

    // Rudder turning authority scales with water flow + prop wash
    const flowFactor = Math.min(1, Math.abs(this.speed) / 2.2 + Math.abs(this.throttle) * 0.35);
    const reverseSign = this.speed < -0.15 ? -1 : 1;
    const targetTurnRate = -this.steerAngle * (0.72 + engineLevel * 0.05) * flowFactor * reverseSign;
    this.angularVel = THREE.MathUtils.lerp(this.angularVel, targetTurnRate, Math.min(1, dt * 4.2));
    this.heading += this.angularVel * dt;

    const fwdX = Math.sin(this.heading);
    const fwdZ = Math.cos(this.heading);
    this.position.x += fwdX * this.speed * dt;
    this.position.z += fwdZ * this.speed * dt;

    // World boundary clamp so player stays in playable ocean
    this.position.x = THREE.MathUtils.clamp(this.position.x, -520, 520);
    this.position.z = THREE.MathUtils.clamp(this.position.z, -520, 520);

    // Island shallow-water grounding & pier bumper collision
    const hitObstacle = pushOutFromObstacles(this.position, 3.1);
    const depth = getWaterDepthAt(this.position.x, this.position.z);
    if (hitObstacle || depth < 1.15) {
      this.speed *= 0.45;
    }

    // 4-point Gerstner Wave Buoyancy (Bow, Stern, Port, Starboard)
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    const wBow = ocean.getWaveSample(this.position.x + fwdX * 3.6, this.position.z + fwdZ * 3.6, time);
    const wStern = ocean.getWaveSample(this.position.x - fwdX * 3.6, this.position.z - fwdZ * 3.6, time);
    const wPort = ocean.getWaveSample(this.position.x + rightX * 1.6, this.position.z + rightZ * 1.6, time);
    const wStbd = ocean.getWaveSample(this.position.x - rightX * 1.6, this.position.z - rightZ * 1.6, time);

    const avgWaveY = (wBow.height + wStern.height + wPort.height + wStbd.height) * 0.25;
    this.position.y = THREE.MathUtils.lerp(this.position.y, avgWaveY, Math.min(1, dt * 7.5));

    // Pitch from bow-vs-stern waves + dynamic bow rise under throttle!
    const wavePitch = Math.atan2(wStern.height - wBow.height, 7.2);
    const squatPitch = -Math.max(0, this.speed / maxSpd) * 0.045;
    const targetPitch = wavePitch * 0.72 + squatPitch;

    // Roll from port-vs-starboard waves + bank heel into turns!
    const waveRoll = Math.atan2(wPort.height - wStbd.height, 3.2);
    const turnHeel = this.angularVel * (this.speed / maxSpd) * 0.14;
    const targetRoll = waveRoll * 0.65 + turnHeel;

    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, targetPitch, Math.min(1, dt * 5.5));
    this.currentRoll = THREE.MathUtils.lerp(this.currentRoll, targetRoll, Math.min(1, dt * 5.5));

    this.group.position.copy(this.position);
    this.group.rotation.y = this.heading;
    this.hullTiltGroup.rotation.set(this.currentPitch, 0, this.currentRoll);

    // Animate Ship's Wheel, Throttle Lever, Propeller, Rudder & Radar
    this.shipWheel.rotation.z = -this.steerAngle * 1.65;
    this.throttleLever.rotation.x = this.throttle * 0.65;
    this.propeller.rotation.z += (2.5 + this.speed * 4.5) * dt;
    this.rudderMesh.rotation.y = this.steerAngle * 0.48;
    this.radarBar.rotation.y = time * 2.2;

    // Captain & Crew Animations
    this.captainModel.root.visible = isHelmControlled;
    if (isHelmControlled) {
      this.captainModel.setHelmPose(this.steerAngle, time, dt);
    }

    this.crewModels.forEach((sailor, idx) => {
      sailor.setCrewFishingPose(time, idx + 1, dt);
      if (sailor.crewRodTip && this.crewLines[idx]) {
        const tipLocal = new THREE.Vector3();
        sailor.crewRodTip.getWorldPosition(tipLocal);
        this.crewGroup.worldToLocal(tipLocal);
        const dropPt = tipLocal.clone().add(new THREE.Vector3(0, -1.65 + Math.sin(time * 2 + idx) * 0.15, 0));
        this.crewLines[idx].geometry.setFromPoints([tipLocal, dropPt]);
      }
    });

    this.updateVFX(dt);
  }

  private updateVFX(dt: number): void {
    // Exhaust diesel smoke puffs
    this.smokeTimer -= dt;
    const smokeInterval = Math.max(0.08, 0.28 - Math.abs(this.throttle) * 0.18);
    if (this.smokeTimer <= 0) {
      this.smokeTimer = smokeInterval;
      const stackWorld = this.localToWorld(new THREE.Vector3(1.14, this.deckY + 2.28, 0.62));
      const puff = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 7, 7),
        new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.36 })
      );
      puff.position.copy(stackWorld);
      this.sceneRef.add(puff);
      this.smokeParticles.push({
        mesh: puff,
        age: 0,
        maxAge: 1.5,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.85 + Math.abs(this.throttle) * 0.7, (Math.random() - 0.5) * 0.4)
      });
    }

    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const p = this.smokeParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.sceneRef.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.smokeParticles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      const t = p.age / p.maxAge;
      p.mesh.scale.setScalar(1 + t * 2.4);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.34 * (1 - t);
    }

    // White Foam Stern Wake when moving
    this.wakeTimer -= dt;
    if (Math.abs(this.speed) > 0.6 && this.wakeTimer <= 0) {
      this.wakeTimer = 0.07;
      for (const side of [-0.75, 0.75]) {
        const sternPt = this.localToWorld(new THREE.Vector3(side, 0.08, -4.85));
        sternPt.y = this.position.y + 0.14;
        const foam = new THREE.Mesh(
          new THREE.RingGeometry(0.15, 0.52, 12),
          new THREE.MeshBasicMaterial({
            color: 0xf0f9ff,
            transparent: true,
            opacity: 0.48,
            side: THREE.DoubleSide,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2
          })
        );
        foam.rotation.x = -Math.PI / 2;
        foam.position.copy(sternPt);
        this.sceneRef.add(foam);
        this.wakeParticles.push({ mesh: foam, age: 0, maxAge: 2.1 });
      }
    }

    for (let i = this.wakeParticles.length - 1; i >= 0; i--) {
      const w = this.wakeParticles[i];
      w.age += dt;
      if (w.age >= w.maxAge) {
        this.sceneRef.remove(w.mesh);
        w.mesh.geometry.dispose();
        (w.mesh.material as THREE.Material).dispose();
        this.wakeParticles.splice(i, 1);
        continue;
      }
      const t = w.age / w.maxAge;
      w.mesh.scale.setScalar(1 + t * 3.8);
      (w.mesh.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - t);
    }
  }

  public getKnots(): number {
    // Scaled to crisp authentic coastal trawler readout
    return Math.abs(this.speed) * 1.45;
  }
}
