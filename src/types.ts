export type GameMode = 'BOAT' | 'TRANSITION' | 'CHARACTER';
export type Language = 'fr' | 'en';

export type FishRarity = 'Commun' | 'Peu commun' | 'Rare' | 'Épique' | 'Légendaire';

export interface FishSpecies {
  id: string;
  name: string;
  nameEn: string;
  rarity: FishRarity;
  rarityEn: string;
  rarityColor: string;
  icon: string;
  minWeight: number;
  maxWeight: number;
  pricePerKg: number;
  minDepth: number;
  difficulty: number;
  bodyColor: number;
  bellyColor: number;
  finColor: number;
  elongated: number;
  description: string;
  descriptionEn: string;
}

export interface CaughtFish {
  uid: string;
  speciesId: string;
  name: string;
  rarity: FishRarity;
  rarityColor: string;
  icon: string;
  weight: number;
  value: number;
}

export type InventorySlot =
  | { kind: 'rod' }
  | { kind: 'rifle' }
  | { kind: 'fish'; fish: CaughtFish }
  | null;

export interface UpgradeLevels {
  engine: number;
  hold: number;
  luck: number;
  rod: number;
  nets: number;
  crew: number;
  rifle: number;
}

export interface NpcQuestSaveState {
  barnabeStep: number; // 0..3 (3 = all 3 treasure hunts completed)
  barnabePhase: 'idle' | 'active' | 'found';
  heloiseStep: number; // 0..3 (3 = all 3 sea investigations completed)
  heloisePhase: 'idle' | 'active' | 'found';
  chefStep: number; // 0..4 (4 = all 4 gourmet orders completed)
  camilleStep?: number; // 0..3 (Wind Turbines & Oil Rig)
  camillePhase?: 'idle' | 'active' | 'found';
  archibaldStep?: number; // 0..3 (Emerald Atoll & Blackrock Isle on-foot expeditions)
  archibaldPhase?: 'idle' | 'active' | 'found';
  victorStep?: number; // 0..3 (Shipwreck Graveyard & Floating Containers)
  victorPhase?: 'idle' | 'active' | 'found';
}

export interface SaveData {
  lang?: Language;
  mouseSensitivity?: number;
  money: number;
  pirateNecklaces?: number;
  upgrades: UpgradeLevels;
  inventory: InventorySlot[];
  rifleOnDeck?: boolean;
  boatHold: CaughtFish[];
  discoveredSpecies: Record<string, { count: number; maxWeight: number }>;
  totalEarned: number;
  piratesDefeated?: number;
  manorBuilt?: boolean;
  questStage?: number; // 1..8 (9 = completed all!)
  npcQuests?: NpcQuestSaveState;
}

export const FISH_CATALOG: FishSpecies[] = [
  {
    id: 'sardine',
    name: 'Sardine Argentée',
    nameEn: 'Silver Sardine',
    rarity: 'Commun',
    rarityEn: 'Common',
    rarityColor: '#94a3b8',
    icon: '🐟',
    minWeight: 0.15,
    maxWeight: 0.45,
    pricePerKg: 17,
    minDepth: 2,
    difficulty: 0.85,
    bodyColor: 0x6488a8,
    bellyColor: 0xe2e8f0,
    finColor: 0x94a3b8,
    elongated: 1.3,
    description: 'Petit poisson côtier vif qui nage en bancs serrés près de la surface.',
    descriptionEn: 'Lively coastal fish swimming in tight schools near the surface.'
  },
  {
    id: 'maquereau',
    name: 'Maquereau Bleu',
    nameEn: 'Atlantic Mackerel',
    rarity: 'Commun',
    rarityEn: 'Common',
    rarityColor: '#94a3b8',
    icon: '🐟',
    minWeight: 0.4,
    maxWeight: 1.1,
    pricePerKg: 14,
    minDepth: 4,
    difficulty: 1.0,
    bodyColor: 0x1d6fa5,
    bellyColor: 0xdbeafe,
    finColor: 0x38bdf8,
    elongated: 1.45,
    description: 'Reconnaissable à ses zébrures bleues brillantes, rapide et abondant.',
    descriptionEn: 'Known for its bright blue stripes, swift and abundant along the coast.'
  },
  {
    id: 'lieu',
    name: 'Lieu Jaune',
    nameEn: 'Pollack / Turbot',
    rarity: 'Commun',
    rarityEn: 'Common',
    rarityColor: '#94a3b8',
    icon: '🐠',
    minWeight: 1.0,
    maxWeight: 2.8,
    pricePerKg: 10.5,
    minDepth: 7,
    difficulty: 1.2,
    bodyColor: 0x85752a,
    bellyColor: 0xfef08a,
    finColor: 0xca8a04,
    elongated: 1.25,
    description: 'Poisson de roche aux reflets cuivrés très apprécié sur les étals.',
    descriptionEn: 'Copper-tinted reef fish prized at local harbor markets.'
  },
  {
    id: 'dorade',
    name: 'Dorade Royale',
    nameEn: 'Gilthead Sea Bream',
    rarity: 'Peu commun',
    rarityEn: 'Uncommon',
    rarityColor: '#34d399',
    icon: '🐠',
    minWeight: 1.2,
    maxWeight: 3.8,
    pricePerKg: 13,
    minDepth: 8,
    difficulty: 1.45,
    bodyColor: 0x7c93a8,
    bellyColor: 0xf8fafc,
    finColor: 0xfbbf24,
    elongated: 0.9,
    description: 'Noble poisson côtier au sourcil d’or, combatif et recherché des restaurateurs.',
    descriptionEn: 'Noble coastal bream with a golden brow, feisty and sought after by chefs.'
  },
  {
    id: 'bar',
    name: 'Bar de Ligne',
    nameEn: 'Wild Sea Bass',
    rarity: 'Peu commun',
    rarityEn: 'Uncommon',
    rarityColor: '#34d399',
    icon: '🐟',
    minWeight: 1.8,
    maxWeight: 5.5,
    pricePerKg: 14.5,
    minDepth: 11,
    difficulty: 1.7,
    bodyColor: 0x475569,
    bellyColor: 0xf1f5f9,
    finColor: 0x64748b,
    elongated: 1.35,
    description: 'Prédateur côtier puissant qui adore les courants agités.',
    descriptionEn: 'Powerful coastal predator thriving in choppy marine currents.'
  },
  {
    id: 'cabillaud',
    name: 'Cabillaud Franc',
    nameEn: 'Atlantic Cod / Grouper',
    rarity: 'Rare',
    rarityColor: '#38bdf8',
    rarityEn: 'Rare',
    icon: '🐡',
    minWeight: 3.0,
    maxWeight: 8.5,
    pricePerKg: 12,
    minDepth: 16,
    difficulty: 1.95,
    bodyColor: 0x6b705c,
    bellyColor: 0xe7e5e4,
    finColor: 0xa5a58d,
    elongated: 1.3,
    description: 'Grand poisson des eaux froides et profondes à la chair nacrée.',
    descriptionEn: 'Large deep-water fish prized for its pearly white flesh.'
  },
  {
    id: 'lotte',
    name: 'Lotte des Fonds',
    nameEn: 'Deep-Sea Anglerfish',
    rarity: 'Rare',
    rarityEn: 'Rare',
    rarityColor: '#38bdf8',
    icon: '🐡',
    minWeight: 3.8,
    maxWeight: 11.0,
    pricePerKg: 13.5,
    minDepth: 20,
    difficulty: 2.15,
    bodyColor: 0x5c4033,
    bellyColor: 0xd6d3d1,
    finColor: 0x78350f,
    elongated: 1.15,
    description: 'Chasseur tapi dans les profondeurs, lourd et très prisé à la Criée.',
    descriptionEn: 'Ambush hunter lurking on the seabed, heavy and valuable at market.'
  },
  {
    id: 'thon',
    name: 'Thon Rouge',
    nameEn: 'Bluefin Tuna',
    rarity: 'Épique',
    rarityEn: 'Epic',
    rarityColor: '#c084fc',
    icon: '🦈',
    minWeight: 10.0,
    maxWeight: 32.0,
    pricePerKg: 9.5,
    minDepth: 25,
    difficulty: 2.55,
    bodyColor: 0x0f2c59,
    bellyColor: 0xe2e8f0,
    finColor: 0xfacc15,
    elongated: 1.5,
    description: 'Torpille océanique du grand large livrant des combats mémorables.',
    descriptionEn: 'Open-ocean torpedo delivering unforgettable rod-bending battles.'
  },
  {
    id: 'espadon',
    name: 'Espadon Impérial',
    nameEn: 'Imperial Swordfish',
    rarity: 'Légendaire',
    rarityEn: 'Legendary',
    rarityColor: '#fbbf24',
    icon: '🗡️',
    minWeight: 22.0,
    maxWeight: 58.0,
    pricePerKg: 10.5,
    minDepth: 32,
    difficulty: 2.95,
    bodyColor: 0x1e3a8a,
    bellyColor: 0xf8fafc,
    finColor: 0x3b82f6,
    elongated: 1.95,
    description: 'Seigneur mythique de haute mer doté d’un rostre redoutable et d’une vitesse fulgurante.',
    descriptionEn: 'Mythic lord of the high seas armed with a fearsome bill and blistering speed.'
  },
  {
    id: 'leviathan_or',
    name: "Léviathan d'Or",
    nameEn: 'Golden Leviathan',
    rarity: 'Légendaire',
    rarityEn: 'Mythic Boss',
    rarityColor: '#fde047',
    icon: '👑',
    minWeight: 65.0,
    maxWeight: 110.0,
    pricePerKg: 24,
    minDepth: 30,
    difficulty: 2.8,
    bodyColor: 0xfbbf24,
    bellyColor: 0xfef9c3,
    finColor: 0xf59e0b,
    elongated: 2.2,
    description:
      'Créature royale mythique introuvable à l’œil nu, dont les coordonnées secrètes ne sont connues que du Chef Auguste.',
    descriptionEn:
      'Mythic royal sea legend invisible from the surface, whose secret coordinates are known only to Chef Auguste.'
  }
];

export function getFishName(speciesId: string, lang: Language, fallbackName = ''): string {
  const sp = FISH_CATALOG.find((s) => s.id === speciesId);
  if (!sp) return fallbackName;
  return lang === 'en' ? sp.nameEn : sp.name;
}

export function getFishRarityLabel(speciesId: string, lang: Language, fallbackRarity = ''): string {
  const sp = FISH_CATALOG.find((s) => s.id === speciesId);
  if (!sp) return fallbackRarity;
  return lang === 'en' ? sp.rarityEn : sp.rarity;
}

export interface UpgradeSpec {
  key: keyof UpgradeLevels;
  title: string;
  titleEn: string;
  icon: string;
  maxLevel: number;
  minLevel: number;
  description: string;
  descriptionEn: string;
  costs: number[];
  statFormatter: (lvl: number, lang: Language) => string;
}

export const UPGRADE_SPECS: UpgradeSpec[] = [
  {
    key: 'engine',
    title: 'Moteur Diesel Marin',
    titleEn: 'Marine Diesel Engine',
    icon: '⚙️',
    minLevel: 1,
    maxLevel: 6,
    description: 'Augmente la vitesse de croisière en nœuds, le couple et la réactivité du gouvernail.',
    descriptionEn: 'Increases cruising speed in knots, torque, and rudder responsiveness.',
    costs: [180, 420, 880, 1700, 3100],
    statFormatter: (lvl, lang) =>
      lang === 'en'
        ? `Max speed: ${(10 + (lvl - 1) * 3.2).toFixed(1)} knots`
        : `Vitesse max : ${(10 + (lvl - 1) * 3.2).toFixed(1)} nœuds`
  },
  {
    key: 'hold',
    title: 'Entrepôt Frigorifique',
    titleEn: 'Refrigerated Fish Hold',
    icon: '🧊',
    minLevel: 1,
    maxLevel: 6,
    description: 'Agrandit la cale à poissons du bateau pour stocker davantage de prises en mer.',
    descriptionEn: 'Expands the boat’s refrigerated hold to store more fish at sea.',
    costs: [150, 360, 760, 1520, 2800],
    statFormatter: (lvl, lang) =>
      lang === 'en' ? `Hold capacity: ${getHoldCapacity(lvl)} fish` : `Capacité cale : ${getHoldCapacity(lvl)} poissons`
  },
  {
    key: 'rod',
    title: 'Technique & Canne Carbone',
    titleEn: 'Technique & Carbon Rod',
    icon: '🎣',
    minLevel: 1,
    maxLevel: 6,
    description: 'Améliore la portée de lancer, la solidité du fil et la puissance du moulinet.',
    descriptionEn: 'Improves cast distance, line strength, and reel pulling power.',
    costs: [160, 390, 840, 1640, 3000],
    statFormatter: (lvl, lang) =>
      lang === 'en'
        ? `Line power: +${(lvl - 1) * 24}% • Range: ${18 + (lvl - 1) * 4}m`
        : `Puissance ligne : +${(lvl - 1) * 24}% • Portée : ${18 + (lvl - 1) * 4}m`
  },
  {
    key: 'luck',
    title: 'Appâts Vifs & Amorces',
    titleEn: 'Live Bait & Lures',
    icon: '🪱',
    minLevel: 1,
    maxLevel: 6,
    description: 'Attire les poissons plus vite et augmente fortement les chances d’espèces rares.',
    descriptionEn: 'Attracts fish faster and greatly boosts rare species odds.',
    costs: [200, 480, 1000, 1920, 3500],
    statFormatter: (lvl, lang) =>
      lang === 'en'
        ? `Rare luck: +${(lvl - 1) * 22}% • Bite speed: +${(lvl - 1) * 12}%`
        : `Chance rareté : +${(lvl - 1) * 22}% • Touche : +${(lvl - 1) * 12}%`
  },
  {
    key: 'nets',
    title: 'Filets de Chalut Latéraux',
    titleEn: 'Side Trawling Nets',
    icon: '🕸️',
    minLevel: 0,
    maxLevel: 5,
    description: 'Déploie des tangons et filets sur le bateau qui capturent passivement des poissons en mer.',
    descriptionEn: 'Deploys outriggers and nets on the boat that passively catch fish while sailing.',
    costs: [320, 680, 1360, 2500, 4400],
    statFormatter: (lvl, lang) =>
      lvl === 0
        ? lang === 'en'
          ? 'Not installed'
          : 'Non installé'
        : lang === 'en'
          ? `Active (1 catch / ~${Math.max(9, 26 - lvl * 3.5).toFixed(0)}s while sailing)`
          : `Actif (1 prise / ~${Math.max(9, 26 - lvl * 3.5).toFixed(0)}s en navigation)`
  },
  {
    key: 'crew',
    title: 'Employer des Pêcheurs',
    titleEn: 'Hire Deck Fishermen',
    icon: '👷',
    minLevel: 0,
    maxLevel: 2,
    description: 'Recrute jusqu’à 2 marins-pêcheurs à bord qui pêchent à la canne et remplissent l’entrepôt.',
    descriptionEn: 'Recruits up to 2 deckhand fishermen who angle automatically and fill the hold.',
    costs: [520, 1300],
    statFormatter: (lvl, lang) =>
      lvl === 0
        ? lang === 'en'
          ? 'No crew hired (Solo aboard)'
          : 'Aucun marin recruté (Seul à bord)'
        : lang === 'en'
          ? `${lvl}/2 active fisherman${lvl > 1 ? 's' : ''} (~1 catch / ${Math.round(36 / lvl)}s)`
          : `${lvl}/2 pêcheur${lvl > 1 ? 's' : ''} actif${lvl > 1 ? 's' : ''} (~1 prise / ${Math.round(36 / lvl)}s)`
  },
  {
    key: 'rifle',
    title: 'Perfectionnement Carabine',
    titleEn: 'Carbine Upgrades',
    icon: '🔫',
    minLevel: 0,
    maxLevel: 3,
    description:
      'Niv. 1 : Rechargement -25 % • Niv. 2 : Zoom de visée +50 % • Niv. 3 : +1 Munition chargée (2 / ∞).',
    descriptionEn:
      'Lv. 1: -25% Reload time • Lv. 2: +50% Sight zoom • Lv. 3: +1 Loaded ammo (2 / ∞).',
    costs: [440, 560, 720],
    statFormatter: (lvl, lang) => {
      if (lang === 'en') {
        if (lvl === 0) return 'Next (Lv. 1): -25% Reload time (1.42s → 1.07s)';
        if (lvl === 1) return '✓ Reload -25% • Next (Lv. 2): +50% Sight zoom';
        if (lvl === 2) return '✓ Reload -25% • ✓ Zoom +50% • Next (Lv. 3): +1 Ammo';
        return '✓ Reload -25% • ✓ Zoom +50% • ✓ 2 / ∞ Ammo';
      }
      if (lvl === 0) return 'Niv. 1 : Temps de rechargement -25 % (1.42s → 1.07s)';
      if (lvl === 1) return '✓ Rechargement -25 % • Niv. 2 : Zoom visée +50 %';
      if (lvl === 2) return '✓ Rechargement -25 % • ✓ Zoom +50 % • Niv. 3 : +1 Munition';
      return '✓ Rechargement -25 % • ✓ Zoom +50 % • ✓ 2 / ∞ Munitions';
    }
  }
];

export function getHoldCapacity(level: number): number {
  const caps = [10, 18, 30, 48, 75, 120];
  return caps[Math.min(caps.length - 1, Math.max(0, level - 1))];
}

export function getBoatMaxSpeedMps(level: number): number {
  return 7.5 + (level - 1) * 2.4;
}
