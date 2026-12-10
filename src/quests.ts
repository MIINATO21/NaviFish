import * as THREE from 'three';
import { SoundEngine } from './audio';
import { FishingBoat } from './boat';
import { FishermanModel } from './character';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';
import { PirateManager } from './pirates';
import { PlayerController } from './player';
import { GameStateManager } from './state';
import { Language } from './types';

export type NpcId = 'barnabe' | 'heloise' | 'chef' | 'camille' | 'archibald' | 'victor';

type MapQuestOwner = 'barnabe' | 'heloise' | 'camille' | 'archibald' | 'victor';

interface SeaSiteDef {
  id: string;
  owner: MapQuestOwner;
  stepIndex: number; // 0, 1, 2
  pos: THREE.Vector3;
  group: THREE.Group;
  interactLabelFr: string;
  interactLabelEn: string;
  foundToastFr: string;
  foundToastEn: string;
  triggersPirateAmbush: boolean;
  floatsOnWaves?: boolean;
  landOnly?: boolean;
}

interface NpcActor {
  id: NpcId;
  pos: THREE.Vector3;
  model: FishermanModel;
  badgeSprite: THREE.Sprite;
  badgeCanvas: HTMLCanvasElement;
  badgeTex: THREE.CanvasTexture;
  lastBadgeSymbol: string;
}

export interface NpcDialogueView {
  npcName: string;
  npcRole: string;
  questTitle: string;
  dialogueText: string;
  primaryBtnLabel: string | null;
  canClickPrimary: boolean;
  openMapHint: boolean;
}

const BARNABE_HUNTS = [
  {
    pos: new THREE.Vector3(195, 0, -145),
    reward: 350,
    titleFr: "Carte I : L'Épave du Récif de l'Est",
    titleEn: 'Map I: Wreck of the Eastern Reef',
    giveFr:
      "« Ahoy moussaillon ! J'ai repéré une vieille épave échouée sur un récif à l'Est-Sud-Est de l'île. J'ai marqué la croix rouge sur ta carte [M]. Va fouiller l'épave et rapporte-moi le Coffret d'Émeraude ! »",
    giveEn:
      "“Ahoy sailor! An old galleon lies wrecked on a rocky reef East-South-East of the island. I marked a red X on your sea chart [M]. Search the wreck and bring back the Emerald Coffer!”",
    activeFr:
      "« Consulte ta carte maritime avec [M] ! L'épave se trouve à l'Est-Sud-Est (195, -145). Méfie-toi des pirates qui rôdent autour du récif ! »",
    activeEn:
      '“Check your sea chart with [M]! The shipwreck lies East-South-East. Watch out for pirates prowling near the reef!”',
    turnInFr:
      "« Par barbe de Neptune, tu as trouvé le Coffret d'Émeraude ! Tiens, voici ta part du butin : 350 € bien mérités ! »",
    turnInEn:
      '“By Neptune’s beard, you recovered the Emerald Coffer! Here is your share of the plunder: 350 €!”'
  },
  {
    pos: new THREE.Vector3(-235, 0, 85),
    reward: 680,
    titleFr: "Carte II : L'Îlot de l'Arche du Crâne",
    titleEn: 'Map II: Skull Arch Islet',
    giveFr:
      "« Tu as le pied marin ! Voici une carte plus ancienne : un îlot sablonneux caché au Sud-Ouest avec une arche de pierre. Un coffre corsaire y est enterré sous une croix rouge ! »",
    giveEn:
      '“You’ve got true sea legs! Here is an older chart: a hidden sandbar to the South-West with a stone arch. A corsair chest lies buried beneath a red X!”',
    activeFr:
      "« Cap au Sud-Ouest (ouvre ta carte [M]) ! Déterre le coffre sous l'arche rocheuse et reviens me voir. »",
    activeEn:
      '“Sail South-West (press [M] for your chart)! Dig up the chest beneath the stone arch and return to me.”',
    turnInFr:
      "« L'Idole d'Or des Corsaires ! Quelle merveille ! Prends ces 680 €, tu es un vrai chasseur de trésors ! »",
    turnInEn:
      '“The Golden Corsair Idol! Magnificent! Take this 680 €, you are a true treasure hunter!”'
  },
  {
    pos: new THREE.Vector3(255, 0, 225),
    reward: 1350,
    titleFr: 'Carte III : Le Sanctuaire Englouti des Rois',
    titleEn: 'Map III: Sunken Sanctuary of Kings',
    giveFr:
      "« Ma dernière carte, la plus précieuse... Loin au Sud-Est émergent les colonnes d'un temple englouti. Le Coffre Royal y repose. Garde ta carabine prête ! »",
    giveEn:
      '“My final and most precious map... Far to the South-East rise the pillars of a sunken temple holding the Royal Chest. Keep your carbine loaded!”',
    activeFr:
      "« Le Sanctuaire Englouti t'attend loin au Sud-Est sur ta carte [M]. Rapporte la Couronne Engloutie ! »",
    activeEn:
      '“The Sunken Sanctuary awaits far to the South-East on your chart [M]. Bring back the Sunken Crown!”',
    turnInFr:
      "« La Couronne Engloutie ! Ton nom restera gravé dans l'histoire de Sainte-Marie ! Voici 1 350 € ! »",
    turnInEn:
      '“The Sunken Crown! Your name will go down in Saint-Mary history! Here is 1,350 €!”'
  }
];

const HELOISE_MYSTERIES = [
  {
    pos: new THREE.Vector3(-195, 0, -65),
    reward: 320,
    titleFr: 'Enquête I : Fusée de Détresse à l’Ouest',
    titleEn: 'Investigation I: Western Distress Flare',
    giveFr:
      "« Bonjour Capitaine ! Depuis la coupole du phare, j'ai aperçu une fumée rouge de détresse plein Ouest. J'ai noté la zone sur ta carte [M]. Peux-tu aller voir sur place ce qui s'y passe ? »",
    giveEn:
      '“Hello Captain! From the lighthouse lantern, I spotted red distress smoke due West. I marked the area on your chart [M]. Could you sail out and see what happened?”',
    activeFr:
      "« La fumée rouge s'élève à l'Ouest de l'île (marqueur bleu 🔍 sur ta carte [M]). Va examiner les lieux ! »",
    activeEn:
      '“Red smoke is rising West of the island (blue 🔍 marker on your chart [M]). Sail there and investigate!”',
    turnInFr:
      "« Le journal de bord d'un navire marchand attaqué par les pirates... Merci d'avoir éclairci ce mystère ! Voici 320 € de la Capitainerie. »",
    turnInEn:
      '“The logbook of a merchant vessel ambushed by pirates... Thank you for investigating! Here is 320 € from the Harbor Authority.”'
  },
  {
    pos: new THREE.Vector3(215, 0, 65),
    reward: 580,
    titleFr: 'Enquête II : Les Lueurs Étranges du Levant',
    titleEn: 'Investigation II: Strange Eastern Glow',
    giveFr:
      "« Une lueur turquoise surnaturelle brille chaque nuit en mer à l'Est ! Personne n'ose s'en approcher. J'ai indiqué la position sur ta carte [M] — va découvrir ce que c'est ! »",
    giveEn:
      '“An eerie turquoise glow shines out East on the water! Nobody dares go near it. I marked the coordinates on your chart [M] — go see what is causing it!”',
    activeFr:
      "« Navigue vers l'Est jusqu'au cercle lumineux indiqué sur ta carte [M] et examine l'anomalie de près. »",
    activeEn:
      '“Sail East to the glowing circle marked on your chart [M] and examine the anomaly up close.”',
    turnInFr:
      "« Des monolithes anciens qui attirent les bancs de poissons ! Tes relevés sont précieux. Voici 580 € ! »",
    turnInEn:
      '“Ancient monoliths drawing schools of rare fish! Your findings are invaluable. Here is 580 €!”'
  },
  {
    pos: new THREE.Vector3(-145, 0, 225),
    reward: 1150,
    titleFr: 'Enquête III : Le Ponton des Contrebandiers',
    titleEn: 'Investigation III: Smugglers’ Floating Dock',
    giveFr:
      "« Des contrebandiers ont volé la lentille de secours du phare et ont établi un ponton flottant au Sud-Ouest ! Va sur place (carte [M]) et récupère notre lentille de cristal ! »",
    giveEn:
      '“Smugglers stole our spare lighthouse lens and set up a floating pontoon in the South-West! Sail to the marker on your chart [M] and recover the crystal lens!”',
    activeFr:
      "« Le ponton des contrebandiers flotte au Sud-Ouest sur ta carte [M]. Sois prudent, des pirates protègent sûrement la zone ! »",
    activeEn:
      '“The smugglers’ pontoon floats in the South-West on your chart [M]. Stay sharp, pirates likely guard it!”',
    turnInFr:
      "« Tu as retrouvé la Lentille de Cristal ! Le phare brillera deux fois plus fort grâce à toi ! Voici 1 150 € ! »",
    turnInEn:
      '“You recovered the Crystal Lens! The lighthouse will shine twice as bright thanks to you! Here is 1,150 €!”'
  }
];

const CHEF_ORDERS = [
  {
    acceptedIds: ['sardine', 'maquereau'],
    reward: 130,
    titleFr: 'Commande I : La Soupe du Port',
    titleEn: 'Order I: Harbor Fish Soup',
    descFr:
      "« Bienvenue devant mon bistrot ! Pour ma soupe du jour, apporte-moi dans tes poches 1 Sardine Argentée ou 1 Maquereau Bleu tout frais ! Je te le paie 130 € ! »",
    descEn:
      '“Welcome to my bistro! For today’s soup, bring 1 fresh Silver Sardine or Atlantic Mackerel in your pockets! I’ll pay 130 €!”'
  },
  {
    acceptedIds: ['dorade'],
    reward: 260,
    titleFr: 'Commande II : Dorade en Croûte de Sel',
    titleEn: 'Order II: Salt-Crusted Sea Bream',
    descFr:
      "« Le maire attend son plat favori ! Pêche-moi 1 Dorade Royale (dans les fonds de 8m+) et garde-la dans tes poches pour 260 € ! »",
    descEn:
      '“The mayor awaits his favorite dish! Catch 1 Gilthead Sea Bream (8m+ waters) and bring it in your pockets for 260 €!”'
  },
  {
    acceptedIds: ['bar', 'cabillaud', 'lotte'],
    reward: 480,
    titleFr: 'Commande III : Rôti du Grand Large',
    titleEn: 'Order III: Deep-Sea Roast',
    descFr:
      "« Il me faut une chair noble des profondeurs ! Apporte-moi en poche 1 Bar de Ligne, 1 Cabillaud Franc ou 1 Lotte des Fonds pour 480 € ! »",
    descEn:
      '“I need noble deep-water fare! Bring 1 Sea Bass, Cod, or Anglerfish in your pockets for 480 €!”'
  },
  {
    acceptedIds: ['thon', 'espadon'],
    reward: 1100,
    titleFr: 'Commande IV : Le Banquet des Capitaines',
    titleEn: 'Order IV: Captains’ Grand Banquet',
    descFr:
      "« Pour le grand banquet de l'île, j'ai besoin d'un géant des mers : 1 Thon Rouge ou 1 Espadon Impérial en poche ! En échange, je te paierai 1 100 € et te révélerai le secret du Léviathan d'Or ! »",
    descEn:
      '“For the island’s grand banquet, I need an ocean giant: 1 Bluefin Tuna or Imperial Swordfish in your pockets! I’ll pay 1,100 € AND reveal the secret of the Golden Leviathan!”'
  }
];

const CAMILLE_MISSIONS = [
  {
    pos: new THREE.Vector3(185, 0, 355),
    reward: 420,
    titleFr: 'Offshore I : Surtension aux Éoliennes Maritimes',
    titleEn: 'Offshore I: Marine Wind Farm Surge',
    giveFr:
      "« Capitaine ! L'éolienne centrale du parc maritime au Sud-Sud-Est (185, 365) envoie une alerte de surtension ! J'ai marqué la bouée technique ⚙️ sur ta carte [M]. Peux-tu aller réinitialiser son relais ? »",
    giveEn:
      '“Captain! The central turbine of the offshore wind farm South-South-East is reporting a voltage surge! I marked its service buoy ⚙️ on your chart [M]. Could you sail out and reset its relay?”',
    activeFr:
      "« Cap au Sud-Sud-Est vers le Parc d'Éoliennes Maritimes (marqueur orange ⚙️ sur ta carte [M]) ! Approche-toi de la bouée technique devant l'éolienne. »",
    activeEn:
      '“Head South-South-East to the Offshore Wind Farm (orange ⚙️ marker on your chart [M]) and reset the telemetry buoy!”',
    turnInFr:
      '« Les pales tournent à nouveau à plein régime ! Beau travail Capitaine, voici 420 € d’indemnité offshore ! »',
    turnInEn:
      '“The turbine rotor is spinning at full output again! Great work Captain, here is 420 € hazard pay!”'
  },
  {
    pos: new THREE.Vector3(356, 0, 95),
    reward: 760,
    titleFr: 'Offshore II : Vanne Critique de la Plateforme Pétrolière',
    titleEn: 'Offshore II: Oil Rig Emergency Valve',
    giveFr:
      "« Urgence sur la Plateforme Pétrolière Goliath à l'Est (380, 95) ! Une conduite sous-marine est en surpression côté Ouest. Va fermer la vanne sur le module flottant marqué ⚙️ sur ta carte [M] ! »",
    giveEn:
      '“Emergency at the Goliath Oil Rig due East! A subsea manifold on its West flank is over-pressurized. Sail to the ⚙️ marker on your chart [M] and shut the safety valve!”',
    activeFr:
      "« La Plateforme Pétrolière se dresse loin à l'Est sur ta carte [M]. Ferme la vanne orange au pied de ses piliers Ouest et garde ta carabine prête ! »",
    activeEn:
      '“The Oil Rig rises far East on your chart [M]. Shut the orange valve manifold beside its West legs and watch for pirates!”',
    turnInFr:
      '« Pression stabilisée sur toute la plateforme ! Tu nous as évité une catastrophe. Voici 760 € bien mérités ! »',
    turnInEn:
      '“Pressure stabilized across the entire rig! You averted a disaster. Here is a well-earned 760 €!”'
  },
  {
    pos: new THREE.Vector3(320, 0, 444),
    reward: 1250,
    titleFr: 'Offshore III : L’Éolienne Australe du Grand Large',
    titleEn: 'Offshore III: Far Southern Wind Turbine',
    giveFr:
      "« Notre éolienne la plus éloignée tout au Sud-Est (320, 455) ne répond plus depuis la dernière tempête. Va récupérer son enregistreur de vol au marqueur ⚙️ sur ta carte [M] ! »",
    giveEn:
      '“Our farthest wind turbine deep in the South-East stopped responding after the storm. Sail to the ⚙️ marker on your chart [M] and retrieve its blackbox recorder!”',
    activeFr:
      "« Navigue jusqu'à l'éolienne la plus au Sud-Est du parc (marqueur ⚙️ sur ta carte [M]) et récupère l'enregistreur. »",
    activeEn:
      '“Sail to the farthest South-East wind turbine (⚙️ on your chart [M]) and recover the recorder.”',
    turnInFr:
      "« L'enregistreur est intact ! Tout le réseau énergétique de l'archipel est opérationnel grâce à toi. Voici 1 250 € ! »",
    turnInEn:
      '“The recorder is intact! The archipelago’s entire power grid is online thanks to you. Here is 1,250 €!”'
  }
];

const ARCHIBALD_EXPEDITIONS = [
  {
    pos: new THREE.Vector3(347, 0, -298),
    reward: 460,
    titleFr: "Archipel I : L'Orchidée de l'Île d'Émeraude",
    titleEn: 'Archipelago I: Orchid of Emerald Atoll',
    giveFr:
      "« Quel plaisir, Capitaine ! Au Nord-Est se trouve la luxuriante Île d'Émeraude (345, -305). Accoste près de sa plage, débarque À PIED sur l'île et grimpe jusqu'au kiosque (marqueur 🌴 sur ta carte [M]) pour cueillir une Orchidée Marine ! »",
    giveEn:
      '“Splendid to meet you, Captain! Far North-East lies lush Emerald Atoll. Moor near its beach, go ASHORE on foot, and climb to the summit gazebo (🌴 on your chart [M]) to collect a Sea Orchid!”',
    activeFr:
      "« Navigue vers l'Île d'Émeraude au Nord-Est (carte [M]), quitte la barre [F] pour marcher sur l'île jusqu'au kiosque et cueille l'Orchidée ! »",
    activeEn:
      '“Sail North-East to Emerald Atoll (chart [M]), step ashore on foot [F], and walk up to the gazebo to pick the Sea Orchid!”',
    turnInFr:
      "« Une Orchidée d'Émeraude en pleine floraison ! La Société Botanique va être émerveillée ! Voici 460 € pour cette expédition ! »",
    turnInEn:
      '“A blooming Emerald Sea Orchid! The Botanical Society will be thrilled! Here is 460 € for your expedition!”'
  },
  {
    pos: new THREE.Vector3(-345, 0, 317),
    reward: 840,
    titleFr: "Archipel II : La Tour de l'Île des Roches Noires",
    titleEn: 'Archipelago II: Watchtower of Blackrock Isle',
    giveFr:
      "« Loin au Sud-Ouest s'élève l'Île des Roches Noires (-345, 325) et son antique tour de guet ! Accoste là-bas, grimpe à pied jusqu'au pied de la tour (marqueur 🌴 sur ta carte [M]) et rapporte les Chroniques de Basalte ! »",
    giveEn:
      '“Far South-West rises volcanic Blackrock Isle and its ancient watchtower! Land on its shore, hike up to the watchtower (🌴 on your chart [M]), and bring back the Basalt Chronicles!”',
    activeFr:
      "« Cap au Sud-Ouest vers l'Île des Roches Noires (carte [M]) ! Débarque à pied et grimpe jusqu'à la grande tour de pierre au sommet. »",
    activeEn:
      '“Sail South-West to Blackrock Isle (chart [M]), go ashore on foot, and hike up to the stone watchtower at the summit!”',
    turnInFr:
      "« Les Chroniques gravées des premiers navigateurs ! C'est une découverte historique majeure ! Voici 840 € ! »",
    turnInEn:
      '“The carved Chronicles of the first navigators! A landmark historical discovery! Here is 840 €!”'
  },
  {
    pos: new THREE.Vector3(329, 0, -281),
    reward: 1320,
    titleFr: 'Archipel III : La Relique d’Ambre du Lagon',
    titleEn: 'Archipelago III: Amber Relic of the Lagoon',
    giveFr:
      "« Les chroniques révèlent qu'un coffret d'ambre fossile est caché à pied près de la maison côtière de l'Île d'Émeraude (Nord-Est, marqueur 🌴 sur ta carte [M]). Va le chercher, mais attention aux pirates au large ! »",
    giveEn:
      '“The chronicles reveal a fossil amber coffer hidden on foot near the coastal house on Emerald Atoll (North-East, 🌴 on your chart [M]). Retrieve it, and beware of pirates offshore!”',
    activeFr:
      "« Retourne débarquer sur l'Île d'Émeraude au Nord-Est (carte [M]) et fouille le campement près de la maison côtière ! »",
    activeEn:
      '“Land on Emerald Atoll in the North-East (chart [M]) and search the camp beside the coastal cabin!”',
    turnInFr:
      "« L'Ambre Impérial de Sainte-Marie ! Tu es le plus grand explorateur de cet archipel, Capitaine ! Voici 1 320 € ! »",
    turnInEn:
      '“The Imperial Amber of Saint-Mary! You are the greatest explorer in this archipelago, Captain! Here is 1,320 €!”'
  }
];

const VICTOR_SALVAGES = [
  {
    pos: new THREE.Vector3(-341, 0, -242),
    reward: 480,
    titleFr: 'Épaves I : Le Paquebot du Cimetière de Bateaux',
    titleEn: 'Salvage I: Liner of the Shipwreck Graveyard',
    giveFr:
      "« Repos, Capitaine ! Au Nord-Ouest gît le redoutable Cimetière de Bateaux Brisés (-355, -245). Un grand paquebot y a sombré. Navigue entre les carcasses (marqueur ⚓ sur ta carte [M]) et récupère son journal coffré ! »",
    giveEn:
      '“At ease, Captain! In the North-West lies the treacherous Shipwreck Graveyard. A great liner went down there. Weave through the hulls (⚓ on your chart [M]) and recover its sealed strongbox!”',
    activeFr:
      "« Cap au Nord-Ouest vers le Cimetière de Bateaux (marqueur violet ⚓ sur ta carte [M]) ! Attention aux coques brisées et aux récifs en approchant du paquebot. »",
    activeEn:
      '“Steer North-West to the Shipwreck Graveyard (purple ⚓ marker on your chart [M])! Watch the jagged hulls near the sunken liner.”',
    turnInFr:
      "« Le coffre étanche du paquebot ! L'Amirauté attendait ces documents depuis des années. Voici 480 € de prime de sauvetage ! »",
    turnInEn:
      '“The liner’s watertight strongbox! The Admiralty waited years for these manifests. Here is 480 € in salvage pay!”'
  },
  {
    pos: new THREE.Vector3(275, 0, -45),
    reward: 790,
    titleFr: 'Épaves II : Conteneurs Flottants à la Dérive',
    titleEn: 'Salvage II: Drifting Cargo Containers',
    giveFr:
      "« Des conteneurs maritimes flottent à demi immergés à l'Est (275, -55) après le naufrage d'un cargo. J'ai noté la dérive ⚓ sur ta carte [M] : va récupérer la caisse de sextants en laiton avant les pirates ! »",
    giveEn:
      '“Shipping containers are drifting half-submerged out East after a freighter spill. I marked the drift zone ⚓ on your chart [M]: recover the crate of brass sextants before pirates loot it!”',
    activeFr:
      "« Rejoins les conteneurs flottants à l'Est (marqueur ⚓ sur ta carte [M]) et récupère la cargaison flottante ! »",
    activeEn:
      '“Sail East to the floating shipping containers (⚓ on your chart [M]) and salvage the floating crate!”',
    turnInFr:
      '« Tous les instruments de précision sont saufs ! Superbe manœuvre au milieu des conteneurs. Voici 790 € ! »',
    turnInEn:
      '“Every precision instrument saved! Superb seamanship among those drifting containers. Here is 790 €!”'
  },
  {
    pos: new THREE.Vector3(-391, 0, -219),
    reward: 1450,
    titleFr: 'Épaves III : L’Or du Trois-Mâts Chaviré',
    titleEn: 'Salvage III: Gold of the Capsized Galleon',
    giveFr:
      "« Dernière mission de haute volée : à l'extrémité Ouest du Cimetière de Bateaux (-391, -231), un vieux trois-mâts chaviré renferme encore la solde royale ! Va la repêcher (carte [M]), armé jusqu'aux dents ! »",
    giveEn:
      '“One final high-stakes salvage: on the far West edge of the Shipwreck Graveyard lies a capsized three-master still holding royal bullion! Sail to ⚓ on your chart [M] armed and ready!”',
    activeFr:
      "« Contourne le Cimetière de Bateaux au Nord-Ouest jusqu'au trois-mâts chaviré (marqueur ⚓ sur ta carte [M]) ! »",
    activeEn:
      '“Skirt the North-West Shipwreck Graveyard to the capsized three-master (⚓ on your chart [M])!”',
    turnInFr:
      "« Le Coffre de l'Amirauté retrouvé intact ! Tu es une légende du sauvetage en mer, Capitaine ! Voici 1 450 € ! »",
    turnInEn:
      '“The Admiralty Bullion Chest recovered intact! You are a legend of maritime salvage, Captain! Here is 1,450 €!”'
  }
];

export class WorldQuestManager {
  public readonly npcs: NpcActor[] = [];
  private readonly seaSites: SeaSiteDef[] = [];
  private readonly flareParticles: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; age: number }> = [];
  private flareSpawnTimer = 0;

  public onToast: ((msg: string, style?: 'normal' | 'gold' | 'warn') => void) | null = null;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly island: IslandWorld,
    private readonly ocean: OceanEnvironment,
    private readonly boat: FishingBoat,
    private readonly player: PlayerController,
    private readonly pirates: PirateManager,
    private readonly state: GameStateManager,
    private readonly sound: SoundEngine
  ) {
    this.buildIslandNpcs();
    this.buildOffshoreSites();
    this.syncSitesAndBadges();
  }

  private makeBadgeSprite(): {
    sprite: THREE.Sprite;
    canvas: HTMLCanvasElement;
    tex: THREE.CanvasTexture;
  } {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(0.85, 0.85, 1);
    sprite.position.set(0, 2.35, 0);
    return { sprite, canvas, tex };
  }

  private drawBadgeSymbol(actor: NpcActor, symbol: string, bgHex: string): void {
    if (actor.lastBadgeSymbol === `${symbol}-${bgHex}`) return;
    actor.lastBadgeSymbol = `${symbol}-${bgHex}`;
    const ctx = actor.badgeCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);

    if (!symbol) {
      actor.badgeSprite.visible = false;
      return;
    }
    actor.badgeSprite.visible = true;

    ctx.fillStyle = bgHex;
    ctx.beginPath();
    ctx.arc(64, 64, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#f8fafc';
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 54px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(symbol, 64, 66);
    actor.badgeTex.needsUpdate = true;
  }

  private buildIslandNpcs(): void {
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6c3f1d, roughness: 0.8 });
    const clothRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7, side: THREE.DoubleSide });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.3, metalness: 0.8 });

    // 1. Vieux Barnabé (Treasure Hunter on West Harbor Stone Plaza: x = -8.5, z = -100.0)
    const bY = this.island.getWalkableGroundY(-8.5, -100.0);
    const barnabePos = new THREE.Vector3(-8.5, bY, -100.0);
    const barnabeModel = new FishermanModel({ role: 'pirate2' });
    barnabeModel.root.position.copy(barnabePos);
    barnabeModel.root.rotation.y = 0.65;

    // Map table prop beside Barnabé
    const mapTable = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.88, 0.75), woodMat);
    mapTable.position.set(-9.8, bY + 0.44, -99.8);
    mapTable.castShadow = true;
    const parchment = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 0.5),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.9 })
    );
    parchment.rotation.x = -Math.PI / 2;
    parchment.position.set(-9.8, bY + 0.9, -99.8);
    this.scene.add(mapTable, parchment, barnabeModel.root);

    const bBadge = this.makeBadgeSprite();
    barnabeModel.root.add(bBadge.sprite);
    this.npcs.push({
      id: 'barnabe',
      pos: barnabePos,
      model: barnabeModel,
      badgeSprite: bBadge.sprite,
      badgeCanvas: bBadge.canvas,
      badgeTex: bBadge.tex,
      lastBadgeSymbol: ''
    });

    // 2. Héloïse la Gardienne (Outside Lighthouse on Western Cliff: x = -56.5, z = -142.5)
    const hY = this.island.getWalkableGroundY(-56.5, -142.5);
    const heloisePos = new THREE.Vector3(-56.5, hY, -142.5);
    const heloiseModel = new FishermanModel({ role: 'heloise' });
    heloiseModel.root.position.copy(heloisePos);
    heloiseModel.root.rotation.y = 0.85;

    // Brass telescope tripod beside Héloïse
    const tripod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.25, 1.35, 8), woodMat);
    tripod.position.set(-55.6, hY + 0.67, -141.7);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.7, 10), brassMat);
    scope.rotation.x = Math.PI / 2 - 0.15;
    scope.rotation.z = -0.6;
    scope.position.set(-55.6, hY + 1.4, -141.7);
    this.scene.add(tripod, scope, heloiseModel.root);

    const hBadge = this.makeBadgeSprite();
    heloiseModel.root.add(hBadge.sprite);
    this.npcs.push({
      id: 'heloise',
      pos: heloisePos,
      model: heloiseModel,
      badgeSprite: hBadge.sprite,
      badgeCanvas: hBadge.canvas,
      badgeTex: hBadge.tex,
      lastBadgeSymbol: ''
    });

    // 3. Chef Auguste (Bistro Stand on East Harbor Stone Plaza: x = 9.5, z = -108.5)
    const cY = this.island.getWalkableGroundY(9.5, -108.5);
    const chefPos = new THREE.Vector3(9.5, cY, -108.5);
    const chefModel = new FishermanModel({ role: 'crew1' });
    chefModel.root.position.copy(chefPos);
    chefModel.root.rotation.y = -0.75;

    // Bistro counter & red parasol
    const bistroTable = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.9, 14), woodMat);
    bistroTable.position.set(10.8, cY + 0.45, -108.2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8), woodMat);
    pole.position.set(10.8, cY + 1.25, -108.2);
    const umbrella = new THREE.Mesh(new THREE.ConeGeometry(1.65, 0.65, 12), clothRed);
    umbrella.position.set(10.8, cY + 2.55, -108.2);
    this.scene.add(bistroTable, pole, umbrella, chefModel.root);

    const cBadge = this.makeBadgeSprite();
    chefModel.root.add(cBadge.sprite);
    this.npcs.push({
      id: 'chef',
      pos: chefPos,
      model: chefModel,
      badgeSprite: cBadge.sprite,
      badgeCanvas: cBadge.canvas,
      badgeTex: cBadge.tex,
      lastBadgeSymbol: ''
    });

    // 4. Camille l'Ingénieure Offshore (Outside East Cottage overlooking Harbor: x = 22.5, z = -116.5)
    const camY = this.island.getWalkableGroundY(22.5, -116.5);
    const camillePos = new THREE.Vector3(22.5, camY, -116.5);
    const camilleModel = new FishermanModel({ role: 'camille' });
    camilleModel.root.position.copy(camillePos);
    camilleModel.root.rotation.y = -0.55;

    const yellowCabinet = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.35, 0.65),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.5 })
    );
    yellowCabinet.position.set(23.8, camY + 0.67, -116.1);
    yellowCabinet.castShadow = true;
    const screenGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.35),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    screenGlow.position.set(23.8, camY + 0.95, -115.76);
    this.scene.add(yellowCabinet, screenGlow, camilleModel.root);

    const camBadge = this.makeBadgeSprite();
    camilleModel.root.add(camBadge.sprite);
    this.npcs.push({
      id: 'camille',
      pos: camillePos,
      model: camilleModel,
      badgeSprite: camBadge.sprite,
      badgeCanvas: camBadge.canvas,
      badgeTex: camBadge.tex,
      lastBadgeSymbol: ''
    });

    // 5. Professeur Archibald — Naturaliste & Explorateur des Îles (Outside West Cottage: x = -23.0, z = -114.5)
    const arcY = this.island.getWalkableGroundY(-23.0, -114.5);
    const archibaldPos = new THREE.Vector3(-23.0, arcY, -114.5);
    const archibaldModel = new FishermanModel({ role: 'archibald' });
    archibaldModel.root.position.copy(archibaldPos);
    archibaldModel.root.rotation.y = 0.52;

    const specimenDesk = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.88, 0.72), woodMat);
    specimenDesk.position.set(-24.3, arcY + 0.44, -114.1);
    specimenDesk.castShadow = true;
    const emeraldPlant = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.26, 1),
      new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x059669, emissiveIntensity: 0.35 })
    );
    emeraldPlant.position.set(-24.3, arcY + 1.08, -114.1);
    this.scene.add(specimenDesk, emeraldPlant, archibaldModel.root);

    const arcBadge = this.makeBadgeSprite();
    archibaldModel.root.add(arcBadge.sprite);
    this.npcs.push({
      id: 'archibald',
      pos: archibaldPos,
      model: archibaldModel,
      badgeSprite: arcBadge.sprite,
      badgeCanvas: arcBadge.canvas,
      badgeTex: arcBadge.tex,
      lastBadgeSymbol: ''
    });

    // 6. Commandant Victor — Commissaire des Épaves (West Harbor Shoreline Salvage Post: x = -21.5, z = -93.5)
    const vicY = this.island.getWalkableGroundY(-21.5, -93.5);
    const victorPos = new THREE.Vector3(-21.5, vicY, -93.5);
    const victorModel = new FishermanModel({ role: 'victor' });
    victorModel.root.position.copy(victorPos);
    victorModel.root.rotation.y = 0.45;

    const salvageCrate1 = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.85, 0.95), woodMat);
    salvageCrate1.position.set(-22.8, vicY + 0.42, -93.2);
    salvageCrate1.castShadow = true;
    const salvageLantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.14, 0.34, 8),
      brassMat
    );
    salvageLantern.position.set(-22.8, vicY + 1.02, -93.2);
    this.scene.add(salvageCrate1, salvageLantern, victorModel.root);

    const vicBadge = this.makeBadgeSprite();
    victorModel.root.add(vicBadge.sprite);
    this.npcs.push({
      id: 'victor',
      pos: victorPos,
      model: victorModel,
      badgeSprite: vicBadge.sprite,
      badgeCanvas: vicBadge.canvas,
      badgeTex: vicBadge.tex,
      lastBadgeSymbol: ''
    });
  }

  private createChestMesh(): THREE.Group {
    const chest = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.25,
      metalness: 0.85,
      emissive: 0xb45309,
      emissiveIntensity: 0.25
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.65), wood);
    base.position.y = 0.27;
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 12, 1, false, 0, Math.PI), wood);
    lid.rotation.z = Math.PI / 2;
    lid.position.y = 0.55;
    const bandL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.68), gold);
    bandL.position.set(-0.32, 0.36, 0);
    const bandR = bandL.clone();
    bandR.position.x = 0.32;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.7), gold);
    lock.position.set(0, 0.52, 0);
    chest.add(base, lid, bandL, bandR, lock);
    return chest;
  }

  private buildOffshoreSites(): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.9 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe6cfa3, roughness: 0.9 });
    const darkWood = new THREE.MeshStandardMaterial({ color: 0x452719, roughness: 0.85 });
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 });
    const cyanRuneMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.75,
      roughness: 0.3
    });

    // === BARNABÉ SITE 1: Wreck of the Eastern Reef (195, 0, -145) ===
    const b1 = new THREE.Group();
    b1.position.copy(BARNABE_HUNTS[0].pos);
    for (let r = 0; r < 5; r++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 - r * 0.3, 1), rockMat);
      rock.position.set(Math.cos(r * 1.3) * 3.2, 0.4, Math.sin(r * 1.3) * 3.2);
      rock.scale.set(1.3, 0.7, 1.1);
      b1.add(rock);
    }
    const wreckHull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.5, 6.8), darkWood);
    wreckHull.position.set(0, 0.95, 0);
    wreckHull.rotation.set(0.28, 0.4, 0.36);
    const brokenMast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 5.2, 8), darkWood);
    brokenMast.position.set(0.4, 3.1, 0.5);
    brokenMast.rotation.z = 0.42;
    const chest1 = this.createChestMesh();
    chest1.position.set(-1.2, 1.15, 1.4);
    b1.add(wreckHull, brokenMast, chest1);
    this.scene.add(b1);
    this.seaSites.push({
      id: 'b1',
      owner: 'barnabe',
      stepIndex: 0,
      pos: BARNABE_HUNTS[0].pos,
      group: b1,
      interactLabelFr: "Fouiller le Coffre de l'Épave",
      interactLabelEn: 'Loot Shipwreck Chest',
      foundToastFr: "💎 Coffret d'Émeraude récupéré ! Rapportez-le à Barnabé sur l'île !",
      foundToastEn: '💎 Emerald Coffer found! Bring it back to Barnaby on the island!',
      triggersPirateAmbush: true
    });

    // === BARNABÉ SITE 2: Skull Arch Islet (-235, 0, 85) ===
    const b2 = new THREE.Group();
    b2.position.copy(BARNABE_HUNTS[1].pos);
    const sandbar = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 9.5, 1.8, 18), sandMat);
    sandbar.position.y = 0.25;
    const archPillarL = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 1), rockMat);
    archPillarL.scale.set(0.9, 2.3, 0.9);
    archPillarL.position.set(-2.6, 2.8, 0);
    const archPillarR = archPillarL.clone();
    archPillarR.position.set(2.6, 2.8, 0);
    const archTop = new THREE.Mesh(new THREE.DodecahedronGeometry(2.5, 1), rockMat);
    archTop.scale.set(1.8, 0.75, 0.9);
    archTop.position.set(0, 5.6, 0);
    const chest2 = this.createChestMesh();
    chest2.position.set(0, 1.08, 0.4);
    b2.add(sandbar, archPillarL, archPillarR, archTop, chest2);
    this.scene.add(b2);
    this.seaSites.push({
      id: 'b2',
      owner: 'barnabe',
      stepIndex: 1,
      pos: BARNABE_HUNTS[1].pos,
      group: b2,
      interactLabelFr: 'Déterrer le Coffre Corsaire',
      interactLabelEn: 'Dig up Corsair Chest',
      foundToastFr: "🏆 Idole d'Or trouvée ! Retournez voir Barnabé au port !",
      foundToastEn: '🏆 Golden Idol unearthed! Return to Barnaby at the port!',
      triggersPirateAmbush: true
    });

    // === BARNABÉ SITE 3: Sunken Sanctuary of Kings (255, 0, 225) ===
    const b3 = new THREE.Group();
    b3.position.copy(BARNABE_HUNTS[2].pos);
    const altar = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.4, 1.9, 12), marbleMat);
    altar.position.y = 0.35;
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.4;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 5.8, 12), marbleMat);
      col.position.set(Math.cos(ang) * 3.4, 3.1, Math.sin(ang) * 3.4);
      b3.add(col);
    }
    const chest3 = this.createChestMesh();
    chest3.scale.setScalar(1.25);
    chest3.position.set(0, 1.32, 0);
    b3.add(altar, chest3);
    this.scene.add(b3);
    this.seaSites.push({
      id: 'b3',
      owner: 'barnabe',
      stepIndex: 2,
      pos: BARNABE_HUNTS[2].pos,
      group: b3,
      interactLabelFr: 'Ouvrir le Coffre Royal Englouti',
      interactLabelEn: 'Open Royal Sunken Chest',
      foundToastFr: '👑 Couronne Engloutie récupérée ! Rapportez-la à Barnabé !',
      foundToastEn: '👑 Sunken Crown recovered! Bring it back to Barnaby!',
      triggersPirateAmbush: true
    });

    // === HÉLOÏSE SITE 1: Western Distress Flare Raft (-195, 0, -65) ===
    const h1 = new THREE.Group();
    h1.position.copy(HELOISE_MYSTERIES[0].pos);
    for (let log = -2; log <= 2; log++) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.8, 8), darkWood);
      beam.rotation.x = Math.PI / 2;
      beam.position.set(log * 0.46, 0.15, 0);
      h1.add(beam);
    }
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.65, 0.85), darkWood);
    crate.position.set(0.3, 0.6, -0.4);
    const flareTorch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.5, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    flareTorch.position.set(-0.4, 0.55, 0.5);
    h1.add(crate, flareTorch);
    this.scene.add(h1);
    this.seaSites.push({
      id: 'h1',
      owner: 'heloise',
      stepIndex: 0,
      pos: HELOISE_MYSTERIES[0].pos,
      group: h1,
      interactLabelFr: 'Examiner le radeau & prendre le Journal de Bord',
      interactLabelEn: 'Inspect raft & recover Logbook',
      foundToastFr: '📖 Journal de bord récupéré ! Rapportez-le à Héloïse au Phare !',
      foundToastEn: '📖 Logbook recovered! Return to Heloise at the Lighthouse!',
      triggersPirateAmbush: false
    });

    // === HÉLOÏSE SITE 2: Bioluminescent Monoliths (215, 0, 65) ===
    const h2 = new THREE.Group();
    h2.position.copy(HELOISE_MYSTERIES[1].pos);
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * Math.PI * 2;
      const mono = new THREE.Mesh(new THREE.ConeGeometry(0.65, 4.4, 5), cyanRuneMat);
      mono.position.set(Math.cos(ang) * 4.2, 1.5, Math.sin(ang) * 4.2);
      h2.add(mono);
    }
    const centerStele = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), cyanRuneMat);
    centerStele.position.set(0, 1.85, 0);
    h2.add(centerStele);
    this.scene.add(h2);
    this.seaSites.push({
      id: 'h2',
      owner: 'heloise',
      stepIndex: 1,
      pos: HELOISE_MYSTERIES[1].pos,
      group: h2,
      interactLabelFr: 'Étudier la Stèle Bioluminescente',
      interactLabelEn: 'Examine Bioluminescent Stele',
      foundToastFr: '✨ Relevés de la stèle effectués ! Rapportez-les à Héloïse au Phare !',
      foundToastEn: '✨ Anomaly surveyed! Bring your report back to Heloise!',
      triggersPirateAmbush: false
    });

    // === HÉLOÏSE SITE 3: Smugglers' Floating Dock (-145, 0, 225) ===
    const h3 = new THREE.Group();
    h3.position.copy(HELOISE_MYSTERIES[2].pos);
    const pontoon = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.45, 5.2), darkWood);
    pontoon.position.y = 0.3;
    const lensCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55, 1),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    lensCrystal.position.set(0, 1.35, 0);
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.8), rockMat);
    pedestal.position.set(0, 0.7, 0);
    h3.add(pontoon, pedestal, lensCrystal);
    this.scene.add(h3);
    this.seaSites.push({
      id: 'h3',
      owner: 'heloise',
      stepIndex: 2,
      pos: HELOISE_MYSTERIES[2].pos,
      group: h3,
      interactLabelFr: 'Récupérer la Lentille de Cristal du Phare',
      interactLabelEn: 'Recover Lighthouse Crystal Lens',
      foundToastFr: '🔦 Lentille de Cristal récupérée ! Rapportez-la à Héloïse au Phare !',
      foundToastEn: '🔦 Crystal Lens recovered! Return it to Heloise at the Lighthouse!',
      triggersPirateAmbush: true,
      floatsOnWaves: true
    });

    // === CAMILLE OFFSHORE SITES (Wind Farm, Oil Rig, Far Wind Turbine) ===
    const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.5 });
    const yellowHazard = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.4 });
    const amberBeaconMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

    const makeTechBuoy = (pos: THREE.Vector3): THREE.Group => {
      const g = new THREE.Group();
      g.position.copy(pos);
      const floatBase = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.85, 0.75, 16), orangeMat);
      floatBase.position.y = 0.2;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.75), yellowHazard);
      box.position.y = 1.15;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.2, 8), darkWood);
      mast.position.set(0.55, 1.7, 0);
      const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 10), amberBeaconMat);
      strobe.position.set(0.55, 2.85, 0);
      g.add(floatBase, box, mast, strobe);
      this.scene.add(g);
      return g;
    };

    this.seaSites.push({
      id: 'c1',
      owner: 'camille',
      stepIndex: 0,
      pos: CAMILLE_MISSIONS[0].pos,
      group: makeTechBuoy(CAMILLE_MISSIONS[0].pos),
      interactLabelFr: "Réinitialiser le Relais de l'Éolienne Maritime",
      interactLabelEn: 'Reset Offshore Wind Turbine Relay',
      foundToastFr: '⚙️ Relais éolien réinitialisé ! Retournez voir Camille sur Sainte-Marie !',
      foundToastEn: '⚙️ Wind turbine relay reset! Return to Camille on Saint-Mary!',
      triggersPirateAmbush: false,
      floatsOnWaves: true
    });

    this.seaSites.push({
      id: 'c2',
      owner: 'camille',
      stepIndex: 1,
      pos: CAMILLE_MISSIONS[1].pos,
      group: makeTechBuoy(CAMILLE_MISSIONS[1].pos),
      interactLabelFr: 'Fermer la Vanne de Sécurité de la Plateforme Pétrolière',
      interactLabelEn: 'Shut Oil Rig Emergency Valve',
      foundToastFr: '🛢️ Vanne sécurisée ! Rapportez le relevé à Camille (attention aux pirates) !',
      foundToastEn: '🛢️ Oil Rig valve secured! Return to Camille (watch for pirates)!',
      triggersPirateAmbush: true,
      floatsOnWaves: true
    });

    this.seaSites.push({
      id: 'c3',
      owner: 'camille',
      stepIndex: 2,
      pos: CAMILLE_MISSIONS[2].pos,
      group: makeTechBuoy(CAMILLE_MISSIONS[2].pos),
      interactLabelFr: "Récupérer l'Enregistreur de l'Éolienne Australe",
      interactLabelEn: 'Retrieve Southern Wind Turbine Recorder',
      foundToastFr: '⚡ Enregistreur récupéré ! Rapportez-le à Camille sur Sainte-Marie !',
      foundToastEn: '⚡ Recorder retrieved! Bring it back to Camille on Saint-Mary!',
      triggersPirateAmbush: true,
      floatsOnWaves: true
    });

    // === ARCHIBALD ON-FOOT ISLAND EXPEDITION SITES (Emerald Atoll & Blackrock Isle) ===
    const emeraldGlowMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.75,
      roughness: 0.25
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const makeIslandSite = (rawPos: THREE.Vector3, withChest: boolean): { group: THREE.Group; pos: THREE.Vector3 } => {
      const groundY = this.island.getWalkableGroundY(rawPos.x, rawPos.z);
      const pos = new THREE.Vector3(rawPos.x, groundY, rawPos.z);
      const g = new THREE.Group();
      g.position.copy(pos);

      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.2, 0.75, 10), marbleMat);
      plinth.position.y = 0.37;
      if (withChest) {
        const chest = this.createChestMesh();
        chest.position.y = 0.75;
        g.add(chest);
      } else {
        const crystalOrchid = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 1), emeraldGlowMat);
        crystalOrchid.position.y = 1.28;
        g.add(crystalOrchid);
      }
      const beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.85, 16, 12, 1, true), beamMat);
      beaconBeam.position.y = 8.2;
      g.add(plinth, beaconBeam);
      this.scene.add(g);
      return { group: g, pos };
    };

    const a1Site = makeIslandSite(ARCHIBALD_EXPEDITIONS[0].pos, false);
    ARCHIBALD_EXPEDITIONS[0].pos.copy(a1Site.pos);
    this.seaSites.push({
      id: 'a1',
      owner: 'archibald',
      stepIndex: 0,
      pos: a1Site.pos,
      group: a1Site.group,
      interactLabelFr: "Cueillir l'Orchidée Marine d'Émeraude",
      interactLabelEn: 'Collect Emerald Sea Orchid',
      foundToastFr: '🌿 Orchidée Marine cueillie ! Rapportez-la au Professeur Archibald !',
      foundToastEn: '🌿 Emerald Sea Orchid collected! Return it to Professor Archibald!',
      triggersPirateAmbush: false,
      landOnly: true
    });

    const a2Site = makeIslandSite(ARCHIBALD_EXPEDITIONS[1].pos, true);
    ARCHIBALD_EXPEDITIONS[1].pos.copy(a2Site.pos);
    this.seaSites.push({
      id: 'a2',
      owner: 'archibald',
      stepIndex: 1,
      pos: a2Site.pos,
      group: a2Site.group,
      interactLabelFr: 'Prendre les Chroniques de la Tour des Roches Noires',
      interactLabelEn: 'Recover Blackrock Watchtower Chronicles',
      foundToastFr: '📜 Chroniques de Basalte trouvées ! Rapportez-les à Archibald !',
      foundToastEn: '📜 Basalt Chronicles recovered! Bring them back to Archibald!',
      triggersPirateAmbush: false,
      landOnly: true
    });

    const a3Site = makeIslandSite(ARCHIBALD_EXPEDITIONS[2].pos, true);
    ARCHIBALD_EXPEDITIONS[2].pos.copy(a3Site.pos);
    this.seaSites.push({
      id: 'a3',
      owner: 'archibald',
      stepIndex: 2,
      pos: a3Site.pos,
      group: a3Site.group,
      interactLabelFr: "Ouvrir le Coffret d'Ambre Impérial",
      interactLabelEn: 'Open Imperial Amber Coffer',
      foundToastFr: "✨ Ambre Impérial récupéré ! Regagnez votre bateau et retournez voir Archibald !",
      foundToastEn: '✨ Imperial Amber recovered! Head back to your boat and return to Archibald!',
      triggersPirateAmbush: true,
      landOnly: true
    });

    // === VICTOR SHIPWRECK & CONTAINER SALVAGE SITES ===
    const makeSalvageRaft = (pos: THREE.Vector3): THREE.Group => {
      const g = new THREE.Group();
      g.position.copy(pos);
      const planks = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.32, 2.6), darkWood);
      planks.position.y = 0.12;
      const chest = this.createChestMesh();
      chest.position.set(0, 0.28, 0);
      const markerPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8), darkWood);
      markerPole.position.set(-1.1, 1.25, -0.8);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.85, 0.5),
        new THREE.MeshBasicMaterial({ color: 0xa855f7, side: THREE.DoubleSide })
      );
      flag.position.set(-0.68, 2.15, -0.8);
      g.add(planks, chest, markerPole, flag);
      this.scene.add(g);
      return g;
    };

    this.seaSites.push({
      id: 'v1',
      owner: 'victor',
      stepIndex: 0,
      pos: VICTOR_SALVAGES[0].pos,
      group: makeSalvageRaft(VICTOR_SALVAGES[0].pos),
      interactLabelFr: 'Repêcher le Coffre Étanche du Paquebot Brisé',
      interactLabelEn: 'Salvage Sunken Liner Strongbox',
      foundToastFr: '⚓ Coffre du paquebot récupéré ! Rapportez-le au Commandant Victor !',
      foundToastEn: '⚓ Liner strongbox salvaged! Return it to Commander Victor!',
      triggersPirateAmbush: false,
      floatsOnWaves: true
    });

    this.seaSites.push({
      id: 'v2',
      owner: 'victor',
      stepIndex: 1,
      pos: VICTOR_SALVAGES[1].pos,
      group: makeSalvageRaft(VICTOR_SALVAGES[1].pos),
      interactLabelFr: 'Récupérer la Caisse de Sextants près des Conteneurs',
      interactLabelEn: 'Salvage Brass Sextants Crate by Containers',
      foundToastFr: '📦 Caisse de sextants repêchée ! Rapportez-la au Commandant Victor !',
      foundToastEn: '📦 Brass sextants salvaged! Bring them back to Commander Victor!',
      triggersPirateAmbush: true,
      floatsOnWaves: true
    });

    this.seaSites.push({
      id: 'v3',
      owner: 'victor',
      stepIndex: 2,
      pos: VICTOR_SALVAGES[2].pos,
      group: makeSalvageRaft(VICTOR_SALVAGES[2].pos),
      interactLabelFr: "Repêcher le Trésor de l'Amirauté du Trois-Mâts",
      interactLabelEn: 'Salvage Admiralty Bullion from Capsized Galleon',
      foundToastFr: "👑 Coffre de l'Amirauté récupéré ! Rapportez-le au Commandant Victor !",
      foundToastEn: '👑 Admiralty Chest salvaged! Return to Commander Victor!',
      triggersPirateAmbush: true,
      floatsOnWaves: true
    });
  }

  private getOwnerStepAndPhase(owner: MapQuestOwner): {
    step: number;
    maxSteps: number;
    phase: 'idle' | 'active' | 'found';
  } {
    const q = this.state.npcQuests;
    if (owner === 'barnabe') {
      return { step: q.barnabeStep, maxSteps: BARNABE_HUNTS.length, phase: q.barnabePhase };
    }
    if (owner === 'heloise') {
      return { step: q.heloiseStep, maxSteps: HELOISE_MYSTERIES.length, phase: q.heloisePhase };
    }
    if (owner === 'camille') {
      return {
        step: q.camilleStep ?? 0,
        maxSteps: CAMILLE_MISSIONS.length,
        phase: q.camillePhase ?? 'idle'
      };
    }
    if (owner === 'archibald') {
      return {
        step: q.archibaldStep ?? 0,
        maxSteps: ARCHIBALD_EXPEDITIONS.length,
        phase: q.archibaldPhase ?? 'idle'
      };
    }
    return {
      step: q.victorStep ?? 0,
      maxSteps: VICTOR_SALVAGES.length,
      phase: q.victorPhase ?? 'idle'
    };
  }

  private setOwnerStepAndPhase(owner: MapQuestOwner, step: number, phase: 'idle' | 'active' | 'found'): void {
    const q = this.state.npcQuests;
    if (owner === 'barnabe') {
      q.barnabeStep = step;
      q.barnabePhase = phase;
    } else if (owner === 'heloise') {
      q.heloiseStep = step;
      q.heloisePhase = phase;
    } else if (owner === 'camille') {
      q.camilleStep = step;
      q.camillePhase = phase;
    } else if (owner === 'archibald') {
      q.archibaldStep = step;
      q.archibaldPhase = phase;
    } else {
      q.victorStep = step;
      q.victorPhase = phase;
    }
  }

  public syncSitesAndBadges(): void {
    const q = this.state.npcQuests;

    for (const site of this.seaSites) {
      const st = this.getOwnerStepAndPhase(site.owner);
      site.group.visible = st.step === site.stepIndex && st.phase === 'active';
    }

    // Update 3D floating badges above all 6 Island NPCs
    for (const actor of this.npcs) {
      if (actor.id === 'chef') {
        if (q.chefStep >= CHEF_ORDERS.length) this.drawBadgeSymbol(actor, '', '#000');
        else if (this.findMatchingChefFishSlot() !== -1) this.drawBadgeSymbol(actor, '✓', '#34d399');
        else this.drawBadgeSymbol(actor, '!', '#fbbf24');
      } else {
        const st = this.getOwnerStepAndPhase(actor.id);
        if (st.step >= st.maxSteps) this.drawBadgeSymbol(actor, '', '#000');
        else if (st.phase === 'idle') this.drawBadgeSymbol(actor, '!', '#fbbf24');
        else if (st.phase === 'active') this.drawBadgeSymbol(actor, '?', '#38bdf8');
        else this.drawBadgeSymbol(actor, '✓', '#34d399');
      }
    }
  }

  private findMatchingChefFishSlot(): number {
    const step = this.state.npcQuests.chefStep;
    if (step >= CHEF_ORDERS.length) return -1;
    const order = CHEF_ORDERS[step];
    return this.state.inventory.findIndex(
      (sl) => sl?.kind === 'fish' && order.acceptedIds.includes(sl.fish.speciesId)
    );
  }

  public getNearbyIslandNpc(): NpcId | null {
    if (this.player.mode !== 'CHARACTER' || this.player.onBoat) return null;
    for (const actor of this.npcs) {
      const d = Math.hypot(this.player.worldPos.x - actor.pos.x, this.player.worldPos.z - actor.pos.z);
      if (d < 3.6) return actor.id;
    }
    return null;
  }

  public getNpcPromptLabel(id: NpcId, lang: Language): string {
    const en = lang === 'en';
    if (id === 'barnabe') return en ? 'Talk to Old Barnaby (Treasure Maps)' : 'Parler au Vieux Barnabé (Chasse au Trésor)';
    if (id === 'heloise') return en ? 'Talk to Heloise (Lighthouse Keeper)' : 'Parler à Héloïse (Gardienne du Phare)';
    if (id === 'camille') return en ? 'Talk to Camille (Wind Farm & Oil Rig)' : 'Parler à Camille (Éoliennes & Plateforme)';
    if (id === 'archibald') return en ? 'Talk to Prof. Archibald (Island Explorer)' : 'Parler au Prof. Archibald (Nouvelles Îles)';
    if (id === 'victor') return en ? 'Talk to Cmdr. Victor (Shipwrecks & Salvage)' : 'Parler au Cmdt. Victor (Cimetière & Épaves)';
    return en ? 'Talk to Chef Auguste (Gourmet Orders)' : 'Parler au Chef Auguste (Commandes)';
  }

  public getActiveNearbySeaSite(): SeaSiteDef | null {
    const ref = this.player.mode === 'BOAT' ? this.boat.position : this.player.worldPos;
    for (const site of this.seaSites) {
      if (!site.group.visible) continue;
      if (site.landOnly && (this.player.mode !== 'CHARACTER' || this.player.onBoat)) continue;
      const maxD = site.landOnly ? 7.5 : 12.5;
      const d = Math.hypot(ref.x - site.pos.x, ref.z - site.pos.z);
      if (d < maxD) return site;
    }
    return null;
  }

  public getNearbySeaSitePrompt(lang: Language): string | null {
    const site = this.getActiveNearbySeaSite();
    if (!site) return null;
    return lang === 'en' ? site.interactLabelEn : site.interactLabelFr;
  }

  public interactWithNearbySeaSite(): boolean {
    const site = this.getActiveNearbySeaSite();
    if (!site) return false;

    const st = this.getOwnerStepAndPhase(site.owner);
    this.setOwnerStepAndPhase(site.owner, st.step, 'found');
    this.state.notify();
    this.syncSitesAndBadges();
    this.sound.playCatchFanfare();

    const en = this.state.lang === 'en';
    this.onToast?.(en ? site.foundToastEn : site.foundToastFr, 'gold');

    if (site.triggersPirateAmbush) {
      const ambX = site.landOnly ? this.boat.position.x : site.pos.x;
      const ambZ = site.landOnly ? this.boat.position.z : site.pos.z;
      this.pirates.spawnPirateAmbushNear(ambX, ambZ);
    }
    return true;
  }

  public getDialogueView(id: NpcId): NpcDialogueView {
    const en = this.state.lang === 'en';
    const q = this.state.npcQuests;

    if (id === 'barnabe') {
      const npcName = en ? '🗺️ Old Barnaby' : '🗺️ Le Vieux Barnabé';
      const npcRole = en ? 'Retired Corsair & Cartographer' : 'Ancien Corsaire & Cartographe';
      if (q.barnabeStep >= BARNABE_HUNTS.length) {
        return {
          npcName,
          npcRole,
          questTitle: en ? 'All Treasures Recovered!' : 'Tous les Trésors Découverts !',
          dialogueText: en
            ? '“You found every last treasure of the archipelago, Captain! Even Blackbeard himself would tip his hat to you!”'
            : "« Tu as déniché tous les trésors perdus de l'archipel, Capitaine ! Même Barbe-Noire te tirerait son chapeau ! »",
          primaryBtnLabel: null,
          canClickPrimary: false,
          openMapHint: false
        };
      }
      const hunt = BARNABE_HUNTS[q.barnabeStep];
      const title = en ? hunt.titleEn : hunt.titleFr;
      if (q.barnabePhase === 'idle') {
        return {
          npcName,
          npcRole,
          questTitle: title,
          dialogueText: en ? hunt.giveEn : hunt.giveFr,
          primaryBtnLabel: en ? '🗺️ Accept Treasure Map' : '🗺️ Accepter la Carte au Trésor',
          canClickPrimary: true,
          openMapHint: true
        };
      }
      if (q.barnabePhase === 'active') {
        return {
          npcName,
          npcRole,
          questTitle: title,
          dialogueText: en ? hunt.activeEn : hunt.activeFr,
          primaryBtnLabel: en ? '🗺️ Open Sea Chart [M]' : '🗺️ Voir sur la Carte [M]',
          canClickPrimary: true,
          openMapHint: true
        };
      }
      return {
        npcName,
        npcRole,
        questTitle: title,
        dialogueText: en ? hunt.turnInEn : hunt.turnInFr,
        primaryBtnLabel: en ? `💰 Claim Reward (+${hunt.reward} €)` : `💰 Recevoir la Prime (+${hunt.reward} €)`,
        canClickPrimary: true,
        openMapHint: false
      };
    }

    if (id === 'heloise') {
      const npcName = en ? '🔦 Heloise' : '🔦 Héloïse';
      const npcRole = en ? 'Saint-Mary Lighthouse Keeper' : 'Gardienne du Phare de Sainte-Marie';
      if (q.heloiseStep >= HELOISE_MYSTERIES.length) {
        return {
          npcName,
          npcRole,
          questTitle: en ? 'All Sea Mysteries Solved!' : 'Mystères de la Mer Résolus !',
          dialogueText: en
            ? '“Thanks to you, our waters are charted and the lighthouse shines brighter than ever!”'
            : '« Grâce à toi, nos eaux sont sûres et le phare de Sainte-Marie brille de mille feux ! »',
          primaryBtnLabel: null,
          canClickPrimary: false,
          openMapHint: false
        };
      }
      const mys = HELOISE_MYSTERIES[q.heloiseStep];
      const title = en ? mys.titleEn : mys.titleFr;
      if (q.heloisePhase === 'idle') {
        return {
          npcName,
          npcRole,
          questTitle: title,
          dialogueText: en ? mys.giveEn : mys.giveFr,
          primaryBtnLabel: en ? '🔍 Mark Coordinates on Map' : '🔍 Noter sur ma Carte & Enquêter',
          canClickPrimary: true,
          openMapHint: true
        };
      }
      if (q.heloisePhase === 'active') {
        return {
          npcName,
          npcRole,
          questTitle: title,
          dialogueText: en ? mys.activeEn : mys.activeFr,
          primaryBtnLabel: en ? '🗺️ Open Sea Chart [M]' : '🗺️ Voir sur la Carte [M]',
          canClickPrimary: true,
          openMapHint: true
        };
      }
      return {
        npcName,
        npcRole,
        questTitle: title,
        dialogueText: en ? mys.turnInEn : mys.turnInFr,
        primaryBtnLabel: en ? `💰 Deliver Report (+${mys.reward} €)` : `💰 Remettre le Rapport (+${mys.reward} €)`,
        canClickPrimary: true,
        openMapHint: false
      };
    }

    if (id === 'camille' || id === 'archibald' || id === 'victor') {
      const meta =
        id === 'camille'
          ? {
              list: CAMILLE_MISSIONS,
              npcName: en ? '⚙️ Engineer Camille' : '⚙️ Ingénieure Camille',
              npcRole: en ? 'Offshore Wind & Oil Rig Specialist' : 'Ingénieure Éoliennes & Plateforme Offshore',
              doneTitle: en ? 'All Offshore Installations Secured!' : 'Installations Offshore Sécurisées !',
              doneText: en
                ? '“Every wind turbine and the Goliath oil rig are running like clockwork thanks to you, Captain!”'
                : '« Les éoliennes maritimes et la plateforme pétrolière tournent comme une horloge grâce à toi, Capitaine ! »',
              acceptLabel: en ? '⚙️ Mark Offshore Site on Map' : '⚙️ Noter la Mission Offshore [M]',
              claimLabel: en ? '💰 Claim Pay' : '💰 Recevoir la Prime'
            }
          : id === 'archibald'
            ? {
                list: ARCHIBALD_EXPEDITIONS,
                npcName: en ? '🌿 Prof. Archibald' : '🌿 Professeur Archibald',
                npcRole: en ? 'Archipelago Naturalist & Historian' : 'Naturaliste & Explorateur des Îles',
                doneTitle: en ? 'All Archipelago Islands Explored!' : 'Toutes les Îles Explorées !',
                doneText: en
                  ? '“Emerald Atoll and Blackrock Isle hold no more secrets! Your discoveries are legendary!”'
                  : "« L'Île d'Émeraude et l'Île des Roches Noires n'ont plus aucun secret pour nous ! Tes découvertes sont historiques ! »",
                acceptLabel: en ? '🌴 Start Island Expedition [M]' : "🌴 Accepter l'Expédition [M]",
                claimLabel: en ? '💰 Deliver Discovery' : '💰 Remettre la Découverte'
              }
            : {
                list: VICTOR_SALVAGES,
                npcName: en ? '⚓ Commander Victor' : '⚓ Commandant Victor',
                npcRole: en ? 'Harbor Wreck & Salvage Commissioner' : 'Commissaire des Épaves & Sauvetages',
                doneTitle: en ? 'All Shipwrecks Salvaged!' : 'Toutes les Épaves Secourues !',
                doneText: en
                  ? '“From the Shipwreck Graveyard to the drifting cargo containers, you recovered every last strongbox!”'
                  : '« Du Cimetière de Bateaux aux conteneurs à la dérive, tu as repêché tous nos coffres perdus ! »',
                acceptLabel: en ? '⚓ Accept Salvage Charter [M]' : '⚓ Accepter la Mission Épave [M]',
                claimLabel: en ? '💰 Claim Salvage Bounty' : '💰 Toucher la Prime de Sauvetage'
              };

      const st = this.getOwnerStepAndPhase(id);
      if (st.step >= meta.list.length) {
        return {
          npcName: meta.npcName,
          npcRole: meta.npcRole,
          questTitle: meta.doneTitle,
          dialogueText: meta.doneText,
          primaryBtnLabel: null,
          canClickPrimary: false,
          openMapHint: false
        };
      }
      const quest = meta.list[st.step];
      const title = en ? quest.titleEn : quest.titleFr;
      if (st.phase === 'idle') {
        return {
          npcName: meta.npcName,
          npcRole: meta.npcRole,
          questTitle: title,
          dialogueText: en ? quest.giveEn : quest.giveFr,
          primaryBtnLabel: meta.acceptLabel,
          canClickPrimary: true,
          openMapHint: true
        };
      }
      if (st.phase === 'active') {
        return {
          npcName: meta.npcName,
          npcRole: meta.npcRole,
          questTitle: title,
          dialogueText: en ? quest.activeEn : quest.activeFr,
          primaryBtnLabel: en ? '🗺️ Open Sea Chart [M]' : '🗺️ Voir sur la Carte [M]',
          canClickPrimary: true,
          openMapHint: true
        };
      }
      return {
        npcName: meta.npcName,
        npcRole: meta.npcRole,
        questTitle: title,
        dialogueText: en ? quest.turnInEn : quest.turnInFr,
        primaryBtnLabel: `${meta.claimLabel} (+${quest.reward} €)`,
        canClickPrimary: true,
        openMapHint: false
      };
    }

    // Chef Auguste
    const npcName = en ? '🍲 Chef Auguste' : '🍲 Chef Auguste';
    const npcRole = en ? 'Harbor Master Chef' : 'Chef du Bistrot du Port';
    if (q.chefStep >= CHEF_ORDERS.length) {
      return {
        npcName,
        npcRole,
        questTitle: en ? '👑 Secret of the Golden Leviathan Revealed!' : "👑 Secret du Léviathan d'Or Révélé !",
        dialogueText: en
          ? '“Magnifique! As promised, I marked the secret coordinates of the Golden Leviathan on your Sea Chart [M]! No golden glow marks the water—navigate there using only your chart and compass!”'
          : "« Magnifique ! Comme promis, j'ai inscrit sur ta Carte Maritime [M] la position secrète du légendaire Léviathan d'Or ! Aucun repère visuel ne brille sur l'eau : fie-toi uniquement à ta carte et ta boussole ! »",
        primaryBtnLabel: en ? '🗺️ View Secret on Map [M]' : '🗺️ Voir sur la Carte [M]',
        canClickPrimary: true,
        openMapHint: true
      };
    }
    const order = CHEF_ORDERS[q.chefStep];
    const matchSlot = this.findMatchingChefFishSlot();
    return {
      npcName,
      npcRole,
      questTitle: en ? order.titleEn : order.titleFr,
      dialogueText: en ? order.descEn : order.descFr,
      primaryBtnLabel:
        matchSlot !== -1
          ? en
            ? `🍲 Deliver Fish (+${order.reward} €)`
            : `🍲 Livrer le Poisson (+${order.reward} €)`
          : en
            ? 'Carry required fish in pockets (1–4)'
            : 'Ayez le poisson demandé en poche (1–4)',
      canClickPrimary: matchSlot !== -1,
      openMapHint: false
    };
  }

  /**
   * Returns 'open_map' if clicking the primary button while active should open the Sea Map!
   */
  public advanceNpcDialogueAction(id: NpcId): 'accepted' | 'rewarded' | 'open_map' | 'none' {
    const q = this.state.npcQuests;
    const en = this.state.lang === 'en';

    if (id === 'barnabe' && q.barnabeStep < BARNABE_HUNTS.length) {
      if (q.barnabePhase === 'idle') {
        q.barnabePhase = 'active';
        this.state.notify();
        this.syncSitesAndBadges();
        this.onToast?.(
          en ? '🗺️ Treasure marked on your Sea Chart [M]!' : '🗺️ Croix au trésor ajoutée sur votre Carte [M] !',
          'gold'
        );
        return 'accepted';
      }
      if (q.barnabePhase === 'active') {
        return 'open_map';
      }
      if (q.barnabePhase === 'found') {
        const reward = BARNABE_HUNTS[q.barnabeStep].reward;
        q.barnabeStep += 1;
        q.barnabePhase = 'idle';
        this.state.addQuestReward(reward);
        this.sound.playCashRegister();
        this.syncSitesAndBadges();
        return 'rewarded';
      }
    }

    if (id === 'heloise' && q.heloiseStep < HELOISE_MYSTERIES.length) {
      if (q.heloisePhase === 'idle') {
        q.heloisePhase = 'active';
        this.state.notify();
        this.syncSitesAndBadges();
        this.onToast?.(
          en ? '🔍 Coordinates added to your Sea Chart [M]!' : '🔍 Zone d’enquête ajoutée sur votre Carte [M] !',
          'gold'
        );
        return 'accepted';
      }
      if (q.heloisePhase === 'active') {
        return 'open_map';
      }
      if (q.heloisePhase === 'found') {
        const reward = HELOISE_MYSTERIES[q.heloiseStep].reward;
        q.heloiseStep += 1;
        q.heloisePhase = 'idle';
        this.state.addQuestReward(reward);
        this.sound.playCashRegister();
        this.syncSitesAndBadges();
        return 'rewarded';
      }
    }

    if (id === 'camille' || id === 'archibald' || id === 'victor') {
      const list =
        id === 'camille' ? CAMILLE_MISSIONS : id === 'archibald' ? ARCHIBALD_EXPEDITIONS : VICTOR_SALVAGES;
      const st = this.getOwnerStepAndPhase(id);
      if (st.step < list.length) {
        if (st.phase === 'idle') {
          this.setOwnerStepAndPhase(id, st.step, 'active');
          this.state.notify();
          this.syncSitesAndBadges();
          this.onToast?.(
            en
              ? '🗺️ New quest destination added to your Sea Chart [M]!'
              : '🗺️ Nouvelle destination ajoutée sur votre Carte Maritime [M] !',
            'gold'
          );
          return 'accepted';
        }
        if (st.phase === 'active') {
          return 'open_map';
        }
        if (st.phase === 'found') {
          const reward = list[st.step].reward;
          this.setOwnerStepAndPhase(id, st.step + 1, 'idle');
          this.state.addQuestReward(reward);
          this.sound.playCashRegister();
          this.syncSitesAndBadges();
          return 'rewarded';
        }
      }
    }

    if (id === 'chef') {
      if (q.chefStep >= CHEF_ORDERS.length) {
        return 'open_map';
      }
      const slotIdx = this.findMatchingChefFishSlot();
      if (slotIdx !== -1) {
        const reward = CHEF_ORDERS[q.chefStep].reward;
        this.state.inventory[slotIdx] = null;
        q.chefStep += 1;
        this.state.addQuestReward(reward);
        this.sound.playCashRegister();
        this.syncSitesAndBadges();
        if (q.chefStep >= CHEF_ORDERS.length) {
          this.onToast?.(
            en
              ? '👑 Chef Auguste marked the Golden Leviathan on your Sea Chart [M]!'
              : "👑 Le Chef Auguste a marqué l'emplacement secret du Léviathan d'Or sur votre Carte [M] !",
            'gold'
          );
        }
        return 'rewarded';
      }
    }

    return 'none';
  }

  /**
   * Renders the Parchment Nautical Sea Chart onto a 660x660 HTML Canvas
   * covering the ENTIRE real playable ocean (-540m .. +540m in both X and Z) at 1:1 true scale!
   */
  public renderSeaChartCanvas(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d')!;
    const w = canvas.width;
    const h = canvas.height;
    const en = this.state.lang === 'en';

    // Full playable world bounds: boat clamps at ±520m, swimmer clamps at ±540m -> chart spans [-550m, +550m] (1100m x 1100m)!
    const worldSpan = 1100; // -550 .. +550
    const pad = 38;
    const plotW = w - pad * 2;
    const plotH = h - pad * 2;
    const pxPerMeter = Math.min(plotW, plotH) / worldSpan;
    const toMapX = (wx: number) => w * 0.5 + wx * pxPerMeter;
    const toMapY = (wz: number) => h * 0.5 + wz * pxPerMeter;

    // Aged Nautical Parchment & Sea Tint
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.7);
    grad.addColorStop(0, '#eadec4');
    grad.addColorStop(1, '#c8b184');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 100m Nautical Coordinate Grid across the entire 1100m x 1100m ocean
    ctx.strokeStyle = 'rgba(71, 55, 33, 0.16)';
    ctx.lineWidth = 1;
    for (let m = -500; m <= 500; m += 100) {
      const gx = toMapX(m);
      const gy = toMapY(m);
      ctx.beginPath();
      ctx.moveTo(gx, pad * 0.5);
      ctx.lineTo(gx, h - pad * 0.5);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pad * 0.5, gy);
      ctx.lineTo(w - pad * 0.5, gy);
      ctx.stroke();
    }

    // Navigable Ocean Boundary Frame (±520m exact boat world limit)
    const minNavX = toMapX(-520);
    const minNavY = toMapY(-520);
    const navSpanPx = 1040 * pxPerMeter;
    ctx.strokeStyle = 'rgba(92, 58, 33, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.strokeRect(minNavX, minNavY, navSpanPx, navSpanPx);
    ctx.setLineDash([]);

    // Ornate Outer Map Border
    ctx.strokeStyle = '#5c3a21';
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    // 200m Nautical Scale Bar (bottom-left)
    const scaleBarPx = 200 * pxPerMeter;
    const sbX = minNavX + 14;
    const sbY = h - 22;
    ctx.strokeStyle = '#452719';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sbX, sbY - 4);
    ctx.lineTo(sbX, sbY);
    ctx.lineTo(sbX + scaleBarPx, sbY);
    ctx.lineTo(sbX + scaleBarPx, sbY - 4);
    ctx.stroke();
    ctx.fillStyle = '#452719';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('200 m', sbX + scaleBarPx * 0.5, sbY - 6);

    // Cardinal Labels matching HUD Compass (Top = N = -Z, Bottom = S = +Z, Right = E = +X, Left = O/W = -X)
    ctx.fillStyle = '#452719';
    ctx.font = 'bold 14px Outfit, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N (000°)', w * 0.5, 23);
    ctx.fillText('S (180°)', w * 0.5, h - 14);
    ctx.save();
    ctx.translate(w - 19, h * 0.5);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('E (090°)', 0, 0);
    ctx.restore();
    ctx.save();
    ctx.translate(19, h * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(en ? 'W (270°)' : 'O (270°)', 0, 0);
    ctx.restore();

    // Subtle Fishing Shoals / Bird Hotspots across the sea
    for (const hs of this.ocean.hotspots) {
      const hx = toMapX(hs.position.x);
      const hy = toMapY(hs.position.z);
      ctx.strokeStyle = 'rgba(14, 116, 144, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(hx, hy, Math.max(8, hs.radius * pxPerMeter), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw Main Island of Sainte-Marie (center: 0, -168, true radius ~112m)
    const islX = toMapX(this.island.center.x);
    const islY = toMapY(this.island.center.y);
    const islRadiusPx = 112 * pxPerMeter;

    // Sandy beach ring
    ctx.fillStyle = '#d6be8c';
    ctx.beginPath();
    ctx.arc(islX, islY, islRadiusPx + 4, 0, Math.PI * 2);
    ctx.fill();

    // Lush green island interior
    ctx.fillStyle = '#7c9a5e';
    ctx.strokeStyle = '#4a3520';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(islX, islY, islRadiusPx - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#291d14';
    ctx.font = 'bold 12px Inter, sans-serif';
    ctx.fillText(en ? 'Saint-Mary Island' : 'Île de Sainte-Marie', islX, islY - 10);

    // Pier & NPC pins on Island (exact world Z: -98m to -44m)
    const pierX = toMapX(0);
    const pierStartY = toMapY(-98);
    const pierEndY = toMapY(-44);
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(pierX - 2.5, pierStartY, 5, Math.max(10, pierEndY - pierStartY));
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? '⚓ Port (Barnaby • Chef • Victor)' : '⚓ Port (Barnabé • Chef • Victor)', pierX, pierEndY + 13);

    // Lighthouse / Héloïse, Archibald & Camille pins on Sainte-Marie Island
    const lhX = toMapX(-62);
    const lhY = toMapY(-148);
    ctx.fillText(en ? '🔦 Heloise' : '🔦 Héloïse', lhX - 4, lhY + 4);
    ctx.font = '10px Inter, sans-serif';
    ctx.fillText('🌿 Archibald', toMapX(-25), toMapY(-122));
    ctx.fillText('⚙️ Camille', toMapX(26), toMapY(-124));

    // 2. Draw Île d'Émeraude / Emerald Atoll (345, -305, radius 76m)
    const emX = toMapX(this.island.emeraldCenter.x);
    const emY = toMapY(this.island.emeraldCenter.y);
    const emR = 76 * pxPerMeter;
    ctx.fillStyle = '#e6d09c';
    ctx.beginPath();
    ctx.arc(emX, emY, emR + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5fa368';
    ctx.strokeStyle = '#3b4d2b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(emX, emY, emR - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? '🌴 Emerald Atoll' : "🌴 Île d'Émeraude", emX, emY - 3);
    ctx.fillStyle = '#0c4a6e';
    ctx.font = 'bold 10.5px Inter, sans-serif';
    ctx.fillText(en ? '🔧 The Garage' : '🔧 Le Garage', emX, emY + 12);

    // 3. Draw Île des Roches Noires / Blackrock Isle (-345, 325, radius 82m)
    const brX = toMapX(this.island.blackrockCenter.x);
    const brY = toMapY(this.island.blackrockCenter.y);
    const brR = 82 * pxPerMeter;
    ctx.fillStyle = '#9e9585';
    ctx.beginPath();
    ctx.arc(brX, brY, brR + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#576654';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(brX, brY, brR - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? '🏰 Blackrock Isle' : '🏰 Île des Roches Noires', brX, brY - 3);
    ctx.fillStyle = '#7c2d12';
    ctx.font = 'bold 10.5px Inter, sans-serif';
    ctx.fillText(en ? '🛡️ Sea Guild' : '🛡️ Guilde de la Mer', brX, brY + 12);

    // 4. Offshore Oil Rig "Goliath" (380, 95)
    const rigX = toMapX(380);
    const rigY = toMapY(95);
    ctx.fillStyle = '#b45309';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.fillRect(rigX - 9, rigY - 9, 18, 18);
    ctx.strokeRect(rigX - 9, rigY - 9, 18, 18);
    ctx.fillStyle = '#451a03';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? '🛢️ Oil Rig' : '🛢️ Plateforme Pétrolière', rigX, rigY + 23);

    // 5. Shipwreck Graveyard (-355, -245)
    const gyX = toMapX(-355);
    const gyY = toMapY(-245);
    ctx.strokeStyle = 'rgba(87, 83, 78, 0.7)';
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(gyX, gyY, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#44403c';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? '⚓ Shipwreck Graveyard' : '⚓ Cimetière de Bateaux', gyX, gyY + 4);

    // 6. Offshore Marine Wind Farm (6 Wind Turbines in SSE Sea)
    const turbines = [
      { x: 95, z: 385 },
      { x: 185, z: 365 },
      { x: 275, z: 385 },
      { x: 135, z: 455 },
      { x: 225, z: 445 },
      { x: 320, z: 455 }
    ];
    ctx.fillStyle = '#0369a1';
    for (const wt of turbines) {
      const wx = toMapX(wt.x);
      const wy = toMapY(wt.z);
      ctx.beginPath();
      ctx.arc(wx, wy, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? '🌬️ Offshore Wind Farm' : '🌬️ Éoliennes Maritimes', toMapX(205), toMapY(418));

    // 7. Floating Shipping Container Wrecks (5 Drift Zones)
    const containerZones = [
      { x: -265, z: -85 },
      { x: 275, z: -55 },
      { x: -95, z: 355 },
      { x: 135, z: 115 },
      { x: -255, z: 205 }
    ];
    ctx.font = '10.5px Inter, sans-serif';
    for (const cz of containerZones) {
      const cx = toMapX(cz.x);
      const cy = toMapY(cz.z);
      ctx.fillStyle = '#9a3412';
      ctx.fillRect(cx - 4, cy - 2.5, 8, 5);
      ctx.fillText('📦', cx, cy - 8);
    }

    // Golden Leviathan Secret Location — ONLY revealed on Map [M] after completing Chef Auguste's 4th quest!
    if (this.state.isGoldenLeviathanUnlocked()) {
      const sancX = toMapX(this.ocean.goldenSanctuaryPos.x);
      const sancY = toMapY(this.ocean.goldenSanctuaryPos.z);
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(sancX, sancY, Math.max(13, 22 * pxPerMeter), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#92400e';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText(en ? '👑 Golden Leviathan' : "👑 Léviathan d'Or", sancX, sancY + 26);
    }

    // Active Barnabé Treasure X Marker!
    const q = this.state.npcQuests;
    if (q.barnabeStep < BARNABE_HUNTS.length && q.barnabePhase === 'active') {
      const pos = BARNABE_HUNTS[q.barnabeStep].pos;
      const tx = toMapX(pos.x);
      const ty = toMapY(pos.z);
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(tx - 9, ty - 9);
      ctx.lineTo(tx + 9, ty + 9);
      ctx.moveTo(tx + 9, ty - 9);
      ctx.lineTo(tx - 9, ty + 9);
      ctx.stroke();
      ctx.fillStyle = '#991b1b';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText(en ? 'Treasure (Barnaby)' : 'Trésor (Barnabé)', tx, ty - 14);
    }

    // Active Héloïse Investigation Circle!
    if (q.heloiseStep < HELOISE_MYSTERIES.length && q.heloisePhase === 'active') {
      const pos = HELOISE_MYSTERIES[q.heloiseStep].pos;
      const mx = toMapX(pos.x);
      const my = toMapY(pos.z);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(mx, my, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#0369a1';
      ctx.font = 'bold 13px Inter, sans-serif';
      ctx.fillText('?', mx, my + 4);
      ctx.font = 'bold 11.5px Inter, sans-serif';
      ctx.fillText(en ? 'Investigate' : 'Enquête (Héloïse)', mx, my - 16);
    }

    // Active Camille Offshore Engineering Marker (Orange ⚙️)!
    const camStep = q.camilleStep ?? 0;
    if (camStep < CAMILLE_MISSIONS.length && q.camillePhase === 'active') {
      const pos = CAMILLE_MISSIONS[camStep].pos;
      const cx = toMapX(pos.x);
      const cy = toMapY(pos.z);
      ctx.strokeStyle = '#ea580c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#9a3412';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText('⚙️', cx, cy + 4);
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.fillText(en ? 'Offshore (Camille)' : 'Mission (Camille)', cx, cy - 16);
    }

    // Active Archibald Island Expedition Marker (Emerald Green 🌴)!
    const arcStep = q.archibaldStep ?? 0;
    if (arcStep < ARCHIBALD_EXPEDITIONS.length && q.archibaldPhase === 'active') {
      const pos = ARCHIBALD_EXPEDITIONS[arcStep].pos;
      const ax = toMapX(pos.x);
      const ay = toMapY(pos.z);
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(ax, ay, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#065f46';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText('🌴', ax, ay + 4);
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.fillText(en ? 'Expedition (Archibald)' : 'Expédition (Archibald)', ax, ay - 16);
    }

    // Active Victor Shipwreck Salvage Marker (Purple ⚓)!
    const vicStep = q.victorStep ?? 0;
    if (vicStep < VICTOR_SALVAGES.length && q.victorPhase === 'active') {
      const pos = VICTOR_SALVAGES[vicStep].pos;
      const vx = toMapX(pos.x);
      const vy = toMapY(pos.z);
      ctx.strokeStyle = '#7c3aed';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(vx, vy, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#5b21b6';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText('⚓', vx, vy + 4);
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.fillText(en ? 'Salvage (Victor)' : 'Épave (Victor)', vx, vy - 16);
    }

    // Player Boat Live Position & Heading Triangle!
    const bx = toMapX(this.boat.position.x);
    const by = toMapY(this.boat.position.z);
    // Boat forward in world is (sin(heading), cos(heading)), which maps directly to (dx, dy) on canvas!
    const angleOnCanvas = Math.atan2(Math.cos(this.boat.heading), Math.sin(this.boat.heading));

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(angleOnCanvas);
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-8, -6.5);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-8, 6.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 11px Inter, sans-serif';
    ctx.fillText(en ? 'You' : 'Vous', bx, by + 19);
  }

  public update(dt: number, time: number): void {
    this.syncSitesAndBadges();

    for (const actor of this.npcs) {
      actor.model.updateFishmongerIdle(dt);
      actor.badgeSprite.position.y = 2.32 + Math.sin(time * 2.8 + actor.pos.x) * 0.08;
    }

    // Bob offshore sites gently on the Gerstner waves & emit red distress flare smoke on h1!
    for (const site of this.seaSites) {
      if (!site.group.visible) continue;
      const w = this.ocean.getWaveSample(site.pos.x, site.pos.z, time);
      if (site.id === 'h1' || site.id === 'h3' || site.floatsOnWaves) {
        site.group.position.y = w.height;
      }

      if (site.id === 'h1') {
        this.flareSpawnTimer -= dt;
        if (this.flareSpawnTimer <= 0) {
          this.flareSpawnTimer = 0.22;
          const puff = new THREE.Mesh(
            new THREE.SphereGeometry(0.35, 7, 7),
            new THREE.MeshBasicMaterial({ color: 0xf87171, transparent: true, opacity: 0.55, depthWrite: false })
          );
          puff.position.set(site.pos.x - 0.4, w.height + 0.8, site.pos.z + 0.5);
          this.scene.add(puff);
          this.flareParticles.push({
            mesh: puff,
            vel: new THREE.Vector3((Math.random() - 0.5) * 0.6, 3.2 + Math.random(), (Math.random() - 0.5) * 0.6),
            age: 0
          });
        }
      }
    }

    for (let i = this.flareParticles.length - 1; i >= 0; i--) {
      const fp = this.flareParticles[i];
      fp.age += dt;
      if (fp.age > 3.2) {
        this.scene.remove(fp.mesh);
        fp.mesh.geometry.dispose();
        (fp.mesh.material as THREE.Material).dispose();
        this.flareParticles.splice(i, 1);
        continue;
      }
      fp.mesh.position.addScaledVector(fp.vel, dt);
      const t = fp.age / 3.2;
      fp.mesh.scale.setScalar(1 + t * 4.2);
      (fp.mesh.material as THREE.MeshBasicMaterial).opacity = 0.52 * (1 - t);
    }
  }
}
