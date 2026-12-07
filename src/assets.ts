import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type CharacterRole =
  | 'captain'
  | 'crew1'
  | 'crew2'
  | 'crew3'
  | 'fishmonger'
  | 'pirate1'
  | 'pirate2'
  | 'heloise'
  | 'camille'
  | 'archibald'
  | 'victor';

const CHARACTER_URLS: Record<CharacterRole, string> = {
  captain: '/models/characters/Worker.glb',
  crew1: '/models/characters/Farmer.glb',
  crew2: '/models/characters/Adventurer.glb',
  crew3: '/models/characters/Worker.glb',
  fishmonger: '/models/characters/Casual.glb',
  pirate1: '/models/pirates/Pirate1.glb',
  pirate2: '/models/pirates/Pirate2.glb',
  heloise: '/models/characters/HeloiseFemale.glb?v=2',
  camille: '/models/characters/EngineerCamille.glb?v=1',
  archibald: '/models/characters/ExplorerArchibald.glb?v=1',
  victor: '/models/characters/InspectorVictor.glb?v=1'
};

const FISH_URLS: Record<string, string> = {
  sardine: '/models/fish/Fish1.glb',
  maquereau: '/models/fish/Fish2.glb',
  lieu: '/models/fish/Turbot.glb',
  dorade: '/models/fish/RedSnapper.glb',
  bar: '/models/fish/BarramundiFish.glb',
  cabillaud: '/models/fish/CoralGrouper.glb',
  lotte: '/models/fish/Anglerfish.glb',
  thon: '/models/fish/Tuna.glb',
  espadon: '/models/fish/Swordfish.glb',
  leviathan_or: '/models/fish/Swordfish.glb'
};

export const WORLD_MODEL_URLS = {
  windTurbine: '/models/world/WindTurbine.glb?v=3',
  cargoContainer: '/models/world/CargoContainer.glb?v=3',
  cruiseShip: '/models/world/CruiseShip.glb?v=3',
  sailShip: '/models/world/SailShip.glb?v=3',
  vikingBoat: '/models/world/VikingBoat.glb?v=3',
  lifeboat: '/models/world/Lifeboat.glb?v=3',
  rigPlatform: '/models/world/RigPlatform.glb?v=3',
  rigBuilding: '/models/world/RigBuilding.glb?v=3',
  rigTank: '/models/world/RigTank.glb?v=3',
  rigSupport: '/models/world/RigSupport.glb?v=3',
  rigAntenna: '/models/world/RigAntenna.glb?v=3',
  palmTree1: '/models/world/PalmTree1.glb?v=3',
  palmTree3: '/models/world/PalmTree3.glb?v=3',
  commonTree1: '/models/world/CommonTree1.glb?v=3',
  commonTree3: '/models/world/CommonTree3.glb?v=3',
  bush1: '/models/world/Bush1.glb?v=3',
  gazebo: '/models/world/Gazebo.glb?v=3',
  islandDock: '/models/world/IslandDock.glb?v=3',
  watchTower: '/models/world/WatchTower.glb?v=3',
  islandHouse: '/models/world/IslandHouse.glb?v=3',
  mountainGroup: '/models/world/MountainGroup1.glb?v=3',
  cliffRock: '/models/world/CliffRock2.glb?v=3',
  deadTree: '/models/world/DeadTree2.glb?v=3',
  pineTree: '/models/world/PineTree2.glb?v=3'
} as const;

export type WorldModelKey = keyof typeof WORLD_MODEL_URLS;

interface NormalizedFishAsset {
  gltf: GLTF;
  unitScale: number;
  centerOffset: THREE.Vector3;
}

class AssetRegistry {
  private readonly loader = new GLTFLoader();
  private readonly charGltfs = new Map<string, GLTF>();
  private readonly fishAssets = new Map<string, NormalizedFishAsset>();
  private readonly worldGltfs = new Map<WorldModelKey, GLTF>();
  private readonly charClips = new Map<string, THREE.AnimationClip>();
  private rifleGltf: GLTF | null = null;
  private pirateShipGltf: GLTF | null = null;
  private sabreGltf: GLTF | null = null;
  private loaded = false;
  private worldLoaded = false;
  private readonly listeners: Array<() => void> = [];
  private readonly worldListeners: Array<() => void> = [];
  private readonly perWorldModelListeners = new Map<WorldModelKey, Array<() => void>>();

  public isLoaded(): boolean {
    return this.loaded;
  }

  public onReady(cb: () => void): void {
    if (this.loaded) {
      cb();
    } else {
      this.listeners.push(cb);
    }
  }

  public onWorldReady(cb: () => void): void {
    if (this.worldLoaded) {
      cb();
    } else {
      this.worldListeners.push(cb);
    }
  }

  public onWorldModelReady(key: WorldModelKey, cb: () => void): void {
    if (this.worldGltfs.has(key)) {
      cb();
      return;
    }
    const list = this.perWorldModelListeners.get(key) ?? [];
    list.push(cb);
    this.perWorldModelListeners.set(key, list);
  }

  public async preloadAll(): Promise<void> {
    const loadOne = (url: string): Promise<GLTF | null> =>
      new Promise((resolve) => {
        this.loader.load(
          url,
          (gltf) => resolve(gltf),
          undefined,
          () => resolve(null)
        );
      });

    const uniqueCharUrls = Array.from(new Set(Object.values(CHARACTER_URLS)));
    const charPromises = uniqueCharUrls.map(async (url) => {
      const gltf = await loadOne(url);
      if (gltf) this.charGltfs.set(url, gltf);
    });

    const animPromise = loadOne('/models/characters/Animations.glb').then((gltf) => {
      if (!gltf) return;
      for (const clip of gltf.animations) {
        const shortName = clip.name.includes('|') ? clip.name.split('|')[1] : clip.name;
        this.charClips.set(shortName, clip);
      }
    });

    const fishPromises = Object.entries(FISH_URLS).map(async ([speciesId, url]) => {
      const gltf = await loadOne(url);
      if (!gltf) return;

      const tempClone = SkeletonUtils.clone(gltf.scene);
      tempClone.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(tempClone);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const unitScale = 1.0 / maxDim;
      this.fishAssets.set(speciesId, {
        gltf,
        unitScale,
        centerOffset: center.multiplyScalar(-unitScale)
      });
    });

    const riflePromise = loadOne('/models/weapons/Carabine.glb').then((gltf) => {
      this.rifleGltf = gltf;
    });
    const pirateShipPromise = loadOne('/models/pirates/PirateSloop_v2.glb?v=2').then((gltf) => {
      this.pirateShipGltf = gltf;
    });
    const sabrePromise = loadOne('/models/pirates/Sabre.glb').then((gltf) => {
      this.sabreGltf = gltf;
    });

    // Load core gameplay models (characters, rifle, pirate ship, sabre) FIRST so nothing waits on large fish textures!
    await Promise.all([...charPromises, animPromise, riflePromise, pirateShipPromise, sabrePromise]);
    this.loaded = true;
    for (const cb of this.listeners) cb();
    this.listeners.length = 0;

    // Finish fish & world landmark 3D models in parallel right after (mounting each world model as soon as it arrives!)
    const worldPromises = (Object.entries(WORLD_MODEL_URLS) as Array<[WorldModelKey, string]>).map(
      async ([key, url]) => {
        const gltf = await loadOne(url);
        if (gltf) {
          this.worldGltfs.set(key, gltf);
          const cbs = this.perWorldModelListeners.get(key);
          if (cbs) {
            for (const fn of cbs) fn();
            this.perWorldModelListeners.delete(key);
          }
        }
      }
    );

    await Promise.all([
      Promise.all(fishPromises),
      Promise.all(worldPromises).then(() => {
        this.worldLoaded = true;
        for (const cb of this.worldListeners) cb();
        this.worldListeners.length = 0;
      })
    ]);
  }

  public instantiateCharacter(role: CharacterRole): {
    model: THREE.Object3D;
    clips: Map<string, THREE.AnimationClip>;
  } | null {
    const url = CHARACTER_URLS[role];
    const gltf = this.charGltfs.get(url);
    if (!gltf) return null;

    const clone = SkeletonUtils.clone(gltf.scene);
    clone.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(clone);
    const rawHeight = box.max.y - box.min.y;
    const minY = Number.isFinite(box.min.y) ? box.min.y : 0;
    const height = Number.isFinite(rawHeight) && rawHeight > 0.1 ? rawHeight : 1.84;
    const targetHeight = role === 'heloise' || role === 'camille' ? 1.72 : 1.76;
    const s = targetHeight / height;
    clone.scale.setScalar(s);
    clone.position.y = -minY * s;

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        if (role === 'crew3' && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mesh.material = mats.map((m) => {
            const mc = m.clone() as THREE.MeshStandardMaterial;
            if (mc.name.includes('Yellow') || mc.name.includes('Vest')) {
              mc.color.setHex(0x0284c7);
            }
            return mc;
          });
        }
      }
    });

    return { model: clone, clips: this.charClips };
  }

  public instantiateFish(
    speciesId: string,
    desiredLengthMeters: number,
    animMode: 'swim_fast' | 'swim_normal' | 'static' = 'static'
  ): { group: THREE.Group; updateAnim?: (dt: number) => void } | null {
    const entry = this.fishAssets.get(speciesId);
    if (!entry) return null;

    const wrapper = new THREE.Group();
    const clone = SkeletonUtils.clone(entry.gltf.scene);

    const finalScale = entry.unitScale * desiredLengthMeters;
    clone.scale.setScalar(finalScale);
    clone.position.copy(entry.centerOffset).multiplyScalar(desiredLengthMeters);

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        // Shimmering 24k Gold finish for the Mythic Golden Leviathan boss fish!
        if (speciesId === 'leviathan_or' && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mesh.material = mats.map((m) => {
            const mc = m.clone() as THREE.MeshStandardMaterial;
            mc.color.setHex(0xfbbf24);
            mc.emissive = new THREE.Color(0xb45309);
            mc.emissiveIntensity = 0.35;
            mc.metalness = 0.78;
            mc.roughness = 0.22;
            return mc;
          });
        }
      }
    });

    wrapper.add(clone);

    let updateAnim: ((dt: number) => void) | undefined;
    if (animMode !== 'static' && entry.gltf.animations.length > 0) {
      const mixer = new THREE.AnimationMixer(clone);
      const clips = entry.gltf.animations;
      const preferred =
        animMode === 'swim_fast'
          ? clips.find((c) => /Fast|Swim/i.test(c.name)) ?? clips[0]
          : clips.find((c) => /Normal|Swim/i.test(c.name)) ?? clips[0];

      if (preferred) {
        const action = mixer.clipAction(preferred);
        action.timeScale = animMode === 'swim_fast' ? 1.55 : 1.0;
        action.play();
        updateAnim = (dt: number) => mixer.update(dt);
      }
    }

    return { group: wrapper, updateAnim };
  }

  /**
   * Instantiates the high-detail PBR textured Rifle mesh from Carabine.glb (gunner_props.glb),
   * stripping out the extra Pistol node and orienting the barrel cleanly along -Z!
   */
  public instantiateRifle(scale = 1.0): THREE.Group | null {
    if (!this.rifleGltf) return null;
    const wrapper = new THREE.Group();
    const clone = this.rifleGltf.scene.clone(true);

    // Remove the unused Pistol sibling mesh inside gunner_props.glb
    const toRemove: THREE.Object3D[] = [];
    clone.traverse((child) => {
      if (child.name === 'Pistol') {
        toRemove.push(child);
      } else if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        child.frustumCulled = false;
      }
    });
    for (const r of toRemove) r.removeFromParent();

    // Rifle mesh in Carabine.glb has barrel pointing +Z (0.544m) and stock at -Z (-0.296m).
    // Rotate 180° around Y so barrel points along -Z (Camera Forward), scaled slightly to 0.96m!
    const s = 1.14 * scale;
    clone.scale.setScalar(s);
    clone.rotation.y = Math.PI;

    wrapper.add(clone);
    return wrapper;
  }

  /**
   * Instantiates the 3-sail Pirate Ship GLB (~11.5m long) with darkened pirate sails & Jolly Roger flag!
   */
  /**
   * Instantiates the compact, textured real 3D Pirate Sloop GLB (~8.0m hull length),
   * using runtime Box3 auto-alignment so regardless of export axis it ALWAYS sits upright above the water!
   */
  public instantiatePirateShip(): THREE.Group | null {
    if (!this.pirateShipGltf) return null;
    const wrapper = new THREE.Group();
    const clone = this.pirateShipGltf.scene.clone(true);

    // Measure unrotated bounding box first
    clone.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(clone);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);

    // In PirateSloop_v2.glb, mast (19.0) is along +Z while Y (16.6) is length -> rotate -90° around X so mast is +Y!
    if (rawSize.z > rawSize.y * 1.05) {
      clone.rotation.x = -Math.PI / 2;
    }

    clone.updateMatrixWorld(true);
    const uprightBox = new THREE.Box3().setFromObject(clone);
    const uprightSize = new THREE.Vector3();
    uprightBox.getSize(uprightSize);

    // Scale cleanly so total mast height is ~9.4m (~7.8m compact hull length)
    const targetHeight = 9.4;
    const s = targetHeight / Math.max(0.5, uprightSize.y);
    clone.scale.setScalar(s);
    clone.updateMatrixWorld(true);

    const finalBox = new THREE.Box3().setFromObject(clone);
    // Place bottom of hull 0.35m below y=0 waterline so hull & deck sit high and visible above the waves!
    clone.position.y = -finalBox.min.y - 0.35;

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        // Keep original GLTFLoader material & embedded PNG texture intact (already doubleSided: true!)
      }
    });

    wrapper.add(clone);
    return wrapper;
  }

  /**
   * Instantiates the steel Pirate Sabre / Cutlass (~0.85m long along +Y).
   */
  public instantiateSabre(scale = 1.0): THREE.Group | null {
    if (!this.sabreGltf) return null;
    const wrapper = new THREE.Group();
    const clone = this.sabreGltf.scene.clone(true);
    clone.scale.setScalar(0.155 * scale);
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.frustumCulled = false;
      }
    });
    wrapper.add(clone);
    return wrapper;
  }

  /**
   * Clones any loaded World Landmark GLB model cleanly with shadows & double-sided visibility enabled!
   */
  public instantiateWorldModel(key: WorldModelKey): THREE.Group | null {
    const gltf = this.worldGltfs.get(key);
    if (!gltf) return null;
    const wrapper = new THREE.Group();
    const clone = gltf.scene.clone(true);

    const turbineWhiteMat =
      key === 'windTurbine'
        ? new THREE.MeshStandardMaterial({
            color: 0xf1f5f9,
            roughness: 0.34,
            metalness: 0.14,
            side: THREE.DoubleSide
          })
        : null;

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        if (turbineWhiteMat) {
          mesh.material = turbineWhiteMat;
        } else if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            m.side = THREE.DoubleSide;
          }
        }
      }
    });
    wrapper.add(clone);
    return wrapper;
  }
}

export const Assets = new AssetRegistry();
