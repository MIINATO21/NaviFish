import * as THREE from 'three';

interface WaveDef {
  dx: number;
  dz: number;
  amplitude: number;
  wavelength: number;
  speed: number;
  steepness: number;
}

// Shared wave parameters between GPU shader and CPU buoyancy
const WAVES: WaveDef[] = [
  { dx: 0.82, dz: 0.57, amplitude: 0.30, wavelength: 28.0, speed: 1.35, steepness: 0.20 },
  { dx: -0.45, dz: 0.89, amplitude: 0.19, wavelength: 17.5, speed: 1.65, steepness: 0.18 },
  { dx: 0.94, dz: -0.34, amplitude: 0.10, wavelength: 10.5, speed: 1.95, steepness: 0.16 },
  { dx: -0.71, dz: -0.70, amplitude: 0.06, wavelength: 6.8, speed: 2.25, steepness: 0.14 }
];

export interface WaveSample {
  height: number;
  normal: THREE.Vector3;
}

export interface FishingHotspot {
  id: number;
  position: THREE.Vector3;
  radius: number;
  group: THREE.Group;
  birds: THREE.Group[];
  splashRing: THREE.Mesh;
}

export class OceanEnvironment {
  public readonly oceanMesh: THREE.Mesh;
  public readonly oceanMaterial: THREE.ShaderMaterial;
  public readonly skyGroup = new THREE.Group();
  public readonly sunDirection = new THREE.Vector3(0.55, 0.48, -0.68).normalize();
  public readonly hotspots: FishingHotspot[] = [];
  public readonly goldenSanctuaryPos = new THREE.Vector3(0, 0, 235);
  private goldenSanctuaryRing!: THREE.Mesh;
  private goldenBeam!: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    // Stationary 2200x2200 high-density ocean mesh: NEVER snaps or jumps when moving!
    const geo = new THREE.PlaneGeometry(2200, 2200, 300, 300);
    geo.rotateX(-Math.PI / 2);

    this.oceanMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: this.sunDirection.clone() },
        uCamPos: { value: new THREE.Vector3() },
        uDeepColor: { value: new THREE.Color(0x073b5c) },
        uShallowColor: { value: new THREE.Color(0x0e7c90) },
        uSkyColor: { value: new THREE.Color(0x88c4e4) },
        uSunColor: { value: new THREE.Color(0xfff1cc) },
        uIslandCenter: { value: new THREE.Vector2(0, -168) },
        uIslandRadius: { value: 118.0 },
        uIsland2Center: { value: new THREE.Vector2(345, -305) },
        uIsland2Radius: { value: 76.0 },
        uIsland3Center: { value: new THREE.Vector2(-345, 325) },
        uIsland3Radius: { value: 82.0 },
        uBoatPos: { value: new THREE.Vector2(22, -22) },
        uBoatY: { value: 0 },
        uBoatRot: { value: new THREE.Vector2(1, 0) } // cos(-heading), sin(-heading)
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec2 vBaseXZ;

        void addGerstnerPos(
          vec2 xz,
          vec2 dir,
          float amp,
          float wl,
          float spd,
          float steep,
          inout vec3 disp
        ) {
          float k = 6.2831853 / wl;
          float phase = k * dot(dir, xz) - spd * uTime;
          float qa = steep * amp;
          disp.x += dir.x * qa * cos(phase);
          disp.y += amp * sin(phase);
          disp.z += dir.y * qa * cos(phase);
        }

        void main() {
          vec4 worldBase = modelMatrix * vec4(position, 1.0);
          vec2 xz = worldBase.xz;
          vBaseXZ = xz;

          vec3 disp = vec3(0.0);
          addGerstnerPos(xz, vec2(0.82, 0.57), 0.30, 28.0, 1.35, 0.20, disp);
          addGerstnerPos(xz, vec2(-0.45, 0.89), 0.19, 17.5, 1.65, 0.18, disp);
          addGerstnerPos(xz, vec2(0.94, -0.34), 0.10, 10.5, 1.95, 0.16, disp);
          addGerstnerPos(xz, vec2(-0.71, -0.70), 0.06, 6.8, 2.25, 0.14, disp);

          vec3 finalWorld = vec3(worldBase.x + disp.x, disp.y, worldBase.z + disp.z);
          vWorldPos = finalWorld;
          gl_Position = projectionMatrix * viewMatrix * vec4(finalWorld, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uCamPos;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSkyColor;
        uniform vec3 uSunColor;
        uniform vec2 uIslandCenter;
        uniform float uIslandRadius;
        uniform vec2 uIsland2Center;
        uniform float uIsland2Radius;
        uniform vec2 uIsland3Center;
        uniform float uIsland3Radius;
        uniform vec2 uBoatPos;
        uniform float uBoatY;
        uniform vec2 uBoatRot;

        varying vec3 vWorldPos;
        varying vec2 vBaseXZ;

        // Exact flared hull half-width from waterline to sheer so ZERO water ever enters the deck, with zero outer gap!
        float getBoatHullHalfWidth(float bz, float relY) {
          float flare = clamp((relY - 0.05) / 0.80, 0.0, 1.0);
          float wWater;
          float wSheer;
          if (bz < -3.2) {
            float s = clamp((bz - (-4.78)) / 1.58, 0.0, 1.0);
            wWater = mix(1.45, 1.65, s);
            wSheer = mix(1.60, 1.78, s);
          } else if (bz <= 1.1) {
            wWater = 1.67;
            wSheer = 1.85;
          } else {
            float t = clamp((bz - 1.1) / 3.98, 0.0, 1.0);
            float curve = t * t * (1.35 - 0.35 * t);
            wWater = mix(1.65, 0.02, curve);
            wSheer = mix(1.82, 0.03, curve);
          }
          return mix(wWater, wSheer, flare);
        }

        void accumWaveNormal(
          vec2 xz,
          vec2 dir,
          float amp,
          float wl,
          float spd,
          float steep,
          inout vec3 tangent,
          inout vec3 binormal,
          inout float crest
        ) {
          float k = 6.2831853 / wl;
          float phase = k * dot(dir, xz) - spd * uTime;
          float s = sin(phase);
          float c = cos(phase);
          float qa = steep * amp;

          tangent += vec3(
            -dir.x * dir.x * k * qa * s,
            dir.x * k * amp * c,
            -dir.x * dir.y * k * qa * s
          );
          binormal += vec3(
            -dir.x * dir.y * k * qa * s,
            dir.y * k * amp * c,
            -dir.y * dir.y * k * qa * s
          );
          crest += max(0.0, s);
        }

        void main() {
          // 1. Cut out ocean surface strictly inside the boat hull footprint
          vec2 dBoat = vWorldPos.xz - uBoatPos;
          float bx = dBoat.x * uBoatRot.x + dBoat.y * uBoatRot.y;
          float bz = -dBoat.x * uBoatRot.y + dBoat.y * uBoatRot.x;

          float hullFoam = 0.0;
          if (bz > -4.78 && bz < 5.06) {
            float halfW = getBoatHullHalfWidth(bz, vWorldPos.y - uBoatY);
            float absBx = abs(bx);
            if (absBx < halfW) {
              discard;
            }
            // Subtle white hull contact foam right along the outside of the boat
            hullFoam = (1.0 - smoothstep(halfW, halfW + 0.32, absBx)) * 0.55;
          }

          // 2. Per-pixel analytical Gerstner normals (zero vertex-grid aliasing or flashing!)
          vec3 tangent = vec3(1.0, 0.0, 0.0);
          vec3 binormal = vec3(0.0, 0.0, 1.0);
          float crest = 0.0;

          accumWaveNormal(vBaseXZ, vec2(0.82, 0.57), 0.30, 28.0, 1.35, 0.20, tangent, binormal, crest);
          accumWaveNormal(vBaseXZ, vec2(-0.45, 0.89), 0.19, 17.5, 1.65, 0.18, tangent, binormal, crest);
          accumWaveNormal(vBaseXZ, vec2(0.94, -0.34), 0.10, 10.5, 1.95, 0.16, tangent, binormal, crest);
          accumWaveNormal(vBaseXZ, vec2(-0.71, -0.70), 0.06, 6.8, 2.25, 0.14, tangent, binormal, crest);

          // Gentle continuous micro-swell without discontinuous cell noise
          float swell = sin(vWorldPos.x * 1.6 + uTime * 1.1) * cos(vWorldPos.z * 1.5 - uTime * 0.9) * 0.025;
          vec3 N = normalize(cross(binormal, tangent) + vec3(swell, 0.0, -swell));

          vec3 V = normalize(uCamPos - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);

          // Shallow turquoise ring & shoreline surf foam around ALL 3 Islands!
          float dist1 = length(vWorldPos.xz - uIslandCenter);
          float dist2 = length(vWorldPos.xz - uIsland2Center);
          float dist3 = length(vWorldPos.xz - uIsland3Center);

          float shallow1 = 1.0 - smoothstep(uIslandRadius * 0.70, uIslandRadius * 1.42, dist1);
          float shallow2 = 1.0 - smoothstep(uIsland2Radius * 0.70, uIsland2Radius * 1.45, dist2);
          float shallow3 = 1.0 - smoothstep(uIsland3Radius * 0.70, uIsland3Radius * 1.45, dist3);
          float shallowFactor = max(shallow1, max(shallow2, shallow3));

          vec3 waterBase = mix(uDeepColor, uShallowColor, clamp(shallowFactor + max(0.0, vWorldPos.y) * 0.24, 0.0, 1.0));
          vec3 skyRefl = mix(waterBase, uSkyColor, clamp(fresnel * 0.68 + 0.06, 0.0, 0.78));

          // Smooth clamped sun reflection (never flashes harshly)
          vec3 H = normalize(uSunDir + V);
          float ndh = max(dot(N, H), 0.0);
          float spec = clamp(pow(ndh, 75.0) * 0.55 + pow(ndh, 16.0) * 0.12, 0.0, 0.62);

          // Shoreline surf foam across all 3 islands
          float sd1 = abs(dist1 - (uIslandRadius * 0.88));
          float sd2 = abs(dist2 - (uIsland2Radius * 0.90));
          float sd3 = abs(dist3 - (uIsland3Radius * 0.90));
          float shoreFoam1 = (1.0 - smoothstep(0.0, 14.0, sd1)) * smoothstep(0.55, 0.92, sin(dist1 * 0.68 + uTime * 2.1) * 0.5 + 0.5);
          float shoreFoam2 = (1.0 - smoothstep(0.0, 12.0, sd2)) * smoothstep(0.55, 0.92, sin(dist2 * 0.72 + uTime * 2.1) * 0.5 + 0.5);
          float shoreFoam3 = (1.0 - smoothstep(0.0, 12.0, sd3)) * smoothstep(0.55, 0.92, sin(dist3 * 0.70 + uTime * 2.1) * 0.5 + 0.5);
          float shoreFoam = max(shoreFoam1, max(shoreFoam2, shoreFoam3)) * 0.65;

          float crestFoam = smoothstep(2.35, 3.45, crest) * 0.42;
          float totalFoam = clamp(crestFoam + shoreFoam + hullFoam, 0.0, 0.88);

          vec3 col = skyRefl + uSunColor * spec;
          col = mix(col, vec3(0.92, 0.97, 1.0), totalFoam);

          // Smooth horizon fog
          float camDist = length(uCamPos.xz - vWorldPos.xz);
          float fogFactor = smoothstep(360.0, 920.0, camDist);
          col = mix(col, vec3(0.72, 0.86, 0.94), fogFactor);

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      transparent: false,
      depthWrite: true
    });

    this.oceanMesh = new THREE.Mesh(geo, this.oceanMaterial);
    this.oceanMesh.frustumCulled = false;
    scene.add(this.oceanMesh);

    this.buildSkyAndClouds(scene);
    this.buildFishingHotspots(scene);
  }

  private buildSkyAndClouds(scene: THREE.Scene): void {
    const skyGeo = new THREE.SphereGeometry(1050, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uSunDir: { value: this.sunDirection.clone() }
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y, -0.1, 1.0);
          vec3 zenith = vec3(0.18, 0.48, 0.78);
          vec3 midSky = vec3(0.47, 0.74, 0.92);
          vec3 horizon = vec3(0.78, 0.89, 0.95);

          vec3 sky = mix(horizon, midSky, smoothstep(0.0, 0.28, max(0.0, h)));
          sky = mix(sky, zenith, smoothstep(0.25, 0.88, max(0.0, h)));

          float sunDot = max(dot(normalize(vDir), uSunDir), 0.0);
          sky += vec3(1.0, 0.88, 0.62) * pow(sunDot, 12.0) * 0.28;
          sky += vec3(1.0, 0.97, 0.88) * smoothstep(0.9982, 0.9995, sunDot) * 1.2;

          gl_FragColor = vec4(sky, 1.0);
        }
      `
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyGroup.add(skyDome);

    const cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      emissive: 0x334155,
      emissiveIntensity: 0.25,
      transparent: true,
      opacity: 0.88
    });

    for (let i = 0; i < 24; i++) {
      const cluster = new THREE.Group();
      const angle = (i / 24) * Math.PI * 2 + (i % 3) * 0.2;
      const dist = 300 + (i % 5) * 90;
      cluster.position.set(Math.cos(angle) * dist, 98 + (i % 4) * 18, Math.sin(angle) * dist);

      const puffs = 4 + (i % 4);
      for (let p = 0; p < puffs; p++) {
        const r = 14 + ((i + p) % 3) * 7;
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), cloudMat);
        puff.position.set((p - puffs * 0.5) * 14, (p % 2) * 4, ((p * 7) % 11) - 5);
        puff.scale.set(1.4, 0.58, 1.1);
        cluster.add(puff);
      }
      this.skyGroup.add(cluster);
    }

    scene.add(this.skyGroup);
  }

  private buildFishingHotspots(scene: THREE.Scene): void {
    const coords = [
      new THREE.Vector3(85, 0, 45),
      new THREE.Vector3(-115, 0, 30),
      new THREE.Vector3(15, 0, 140),
      new THREE.Vector3(175, 0, -40),
      new THREE.Vector3(-160, 0, 155),
      new THREE.Vector3(135, 0, 210)
    ];

    const wingMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 });
    const tipMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
    const splashMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2
    });

    coords.forEach((pos, idx) => {
      const group = new THREE.Group();
      group.position.copy(pos);

      const splashRing = new THREE.Mesh(new THREE.RingGeometry(4.5, 9.5, 28), splashMat.clone());
      splashRing.rotation.x = -Math.PI / 2;
      splashRing.position.y = 0.25;
      group.add(splashRing);

      const birds: THREE.Group[] = [];
      for (let b = 0; b < 5; b++) {
        const bird = new THREE.Group();
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.7, 6), wingMat);
        body.rotation.x = Math.PI / 2;
        bird.add(body);

        const leftWing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.24), wingMat);
        leftWing.position.x = -0.38;
        leftWing.name = 'wingL';
        const rightWing = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.24), wingMat);
        rightWing.position.x = 0.38;
        rightWing.name = 'wingR';

        const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 5), tipMat);
        beak.rotation.x = Math.PI / 2;
        beak.position.z = 0.42;

        bird.add(leftWing, rightWing, beak);
        group.add(bird);
        birds.push(bird);
      }

      scene.add(group);
      this.hotspots.push({
        id: idx,
        position: pos.clone(),
        radius: 22,
        group,
        birds,
        splashRing
      });
    });

    // Build the Legendary GOLDEN LEVIATHAN SANCTUARY far North (0, 0, +235)!
    const goldGroup = new THREE.Group();
    goldGroup.position.copy(this.goldenSanctuaryPos);

    this.goldenSanctuaryRing = new THREE.Mesh(
      new THREE.RingGeometry(7.0, 14.5, 36),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3
      })
    );
    this.goldenSanctuaryRing.rotation.x = -Math.PI / 2;
    goldGroup.add(this.goldenSanctuaryRing);

    // Subtle vertical shimmering golden aura column visible from afar at sea!
    this.goldenBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 6.5, 42, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    this.goldenBeam.position.y = 20;
    goldGroup.add(this.goldenBeam);
    scene.add(goldGroup);
  }

  public isInsideGoldenSanctuary(x: number, z: number): boolean {
    const dx = x - this.goldenSanctuaryPos.x;
    const dz = z - this.goldenSanctuaryPos.z;
    return dx * dx + dz * dz <= 22 * 22;
  }

  public getWaveSample(x: number, z: number, time: number): WaveSample {
    let dxEst = 0;
    let dzEst = 0;
    for (const w of WAVES) {
      const k = (Math.PI * 2) / w.wavelength;
      const phase = k * (w.dx * x + w.dz * z) - w.speed * time;
      const qa = w.steepness * w.amplitude;
      dxEst += w.dx * qa * Math.cos(phase);
      dzEst += w.dz * qa * Math.cos(phase);
    }

    const sx = x - dxEst;
    const sz = z - dzEst;

    let height = 0;
    let tx = 1,
      ty = 0,
      tz = 0;
    let bx = 0,
      by = 0,
      bz = 1;

    for (const w of WAVES) {
      const k = (Math.PI * 2) / w.wavelength;
      const phase = k * (w.dx * sx + w.dz * sz) - w.speed * time;
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      const qa = w.steepness * w.amplitude;

      height += w.amplitude * s;

      tx += -w.dx * w.dx * k * qa * s;
      ty += w.dx * k * w.amplitude * c;
      tz += -w.dx * w.dz * k * qa * s;

      bx += -w.dx * w.dz * k * qa * s;
      by += w.dz * k * w.amplitude * c;
      bz += -w.dz * w.dz * k * qa * s;
    }

    const tangent = new THREE.Vector3(tx, ty, tz);
    const binormal = new THREE.Vector3(bx, by, bz);
    const normal = new THREE.Vector3().crossVectors(binormal, tangent).normalize();

    return { height, normal };
  }

  public getHotspotBonusAt(x: number, z: number): number {
    for (const hs of this.hotspots) {
      const dx = x - hs.position.x;
      const dz = z - hs.position.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= hs.radius * hs.radius) {
        return 1.0;
      }
    }
    return 0.0;
  }

  public update(
    time: number,
    cameraPos: THREE.Vector3,
    islandCenter: THREE.Vector2,
    boatPos: THREE.Vector3,
    boatHeading: number
  ): void {
    this.oceanMaterial.uniforms.uTime.value = time;
    this.oceanMaterial.uniforms.uCamPos.value.copy(cameraPos);
    this.oceanMaterial.uniforms.uIslandCenter.value.copy(islandCenter);
    this.oceanMaterial.uniforms.uBoatPos.value.set(boatPos.x, boatPos.z);
    this.oceanMaterial.uniforms.uBoatY.value = boatPos.y;
    this.oceanMaterial.uniforms.uBoatRot.value.set(Math.cos(-boatHeading), Math.sin(-boatHeading));

    this.skyGroup.position.set(cameraPos.x, 0, cameraPos.z);

    // Animate Golden Sanctuary ring
    const gWave = this.getWaveSample(this.goldenSanctuaryPos.x, this.goldenSanctuaryPos.z, time);
    this.goldenSanctuaryRing.position.y = gWave.height + 0.22;
    const gPulse = 0.9 + Math.sin(time * 2.6) * 0.14;
    this.goldenSanctuaryRing.scale.set(gPulse, gPulse, 1);
    this.goldenBeam.rotation.y = time * 0.4;

    for (const hs of this.hotspots) {
      const wave = this.getWaveSample(hs.position.x, hs.position.z, time);
      hs.splashRing.position.y = wave.height + 0.18;
      const pulse = 0.85 + Math.sin(time * 3.2 + hs.id) * 0.2;
      hs.splashRing.scale.set(pulse, pulse, 1);

      hs.birds.forEach((bird, idx) => {
        const orbitAngle = time * (0.75 + idx * 0.08) + idx * 1.25 + hs.id;
        const r = 6.5 + (idx % 3) * 2.6;
        const bx = Math.cos(orbitAngle) * r;
        const bz = Math.sin(orbitAngle) * r;
        const by = 8.5 + Math.sin(time * 1.8 + idx) * 1.6 + idx * 0.7;
        bird.position.set(bx, by, bz);
        bird.rotation.y = -orbitAngle + Math.PI;
        bird.rotation.z = 0.22;

        const flap = Math.sin(time * 8.5 + idx * 1.7) * 0.42;
        const wL = bird.getObjectByName('wingL');
        const wR = bird.getObjectByName('wingR');
        if (wL) wL.rotation.z = flap;
        if (wR) wR.rotation.z = -flap;
      });
    }
  }
}
