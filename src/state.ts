import {
  CaughtFish,
  FISH_CATALOG,
  FishSpecies,
  getHoldCapacity,
  InventorySlot,
  Language,
  NpcQuestSaveState,
  SaveData,
  UPGRADE_SPECS,
  UpgradeLevels
} from './types';

const SAVE_KEY = 'navifish_save_v1';

export class GameStateManager {
  public lang: Language = 'fr';
  public mouseSensitivity = 1.0; // 0.2 .. 2.5
  public money = 0;
  public pirateNecklaces = 0;
  public totalEarned = 0;
  public upgrades: UpgradeLevels = {
    engine: 1,
    hold: 1,
    luck: 1,
    rod: 1,
    nets: 0,
    crew: 0,
    rifle: 0
  };
  // 4-slot character inventory: starts ONLY with the fishing rod in slot 0
  public inventory: InventorySlot[] = [{ kind: 'rod' }, null, null, null];
  public rifleOnDeck = true; // The Carabine starts resting on the boat deck rack!
  public selectedSlot = 0;
  public sabreEquipped = false; // Owned by default outside inventory, toggled with [V]!

  // Player Health: 10 HP (= 10 sword hits), regenerates gradually after 20s without taking damage!
  public readonly maxHp = 10;
  public playerHp = 10;
  public timeSinceLastHit = 99;
  public onPlayerDamaged: (() => void) | null = null;
  public onPlayerDefeated: (() => void) | null = null;
  public onQuestStageCompleted: ((completedStage: number, reward: number) => void) | null = null;
  public boatHold: CaughtFish[] = [];
  public discoveredSpecies: Record<string, { count: number; maxWeight: number }> = {};
  public piratesDefeated = 0;
  public manorBuilt = false;
  public questStage = 1; // 1..8, 9 = Legend Completed!
  public npcQuests: NpcQuestSaveState = {
    barnabeStep: 0,
    barnabePhase: 'idle',
    heloiseStep: 0,
    heloisePhase: 'idle',
    chefStep: 0,
    camilleStep: 0,
    camillePhase: 'idle',
    archibaldStep: 0,
    archibaldPhase: 'idle',
    victorStep: 0,
    victorPhase: 'idle'
  };
  public static readonly MANOR_COST = 2000;

  private netTimer = 0;
  private crewTimer = 0;
  public onStateChange: (() => void) | null = null;
  public onPassiveCatch: ((fish: CaughtFish, source: 'filets' | 'équipage') => void) | null = null;

  constructor() {
    this.load();
  }

  public save(): void {
    try {
      const payload: SaveData = {
        lang: this.lang,
        mouseSensitivity: this.mouseSensitivity,
        money: this.money,
        pirateNecklaces: this.pirateNecklaces,
        upgrades: this.upgrades,
        inventory: this.inventory,
        rifleOnDeck: this.rifleOnDeck,
        boatHold: this.boatHold,
        discoveredSpecies: this.discoveredSpecies,
        totalEarned: this.totalEarned,
        piratesDefeated: this.piratesDefeated,
        manorBuilt: this.manorBuilt,
        questStage: this.questStage,
        npcQuests: this.npcQuests
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }

  public load(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      if (parsed.lang === 'fr' || parsed.lang === 'en') this.lang = parsed.lang;
      if (typeof parsed.mouseSensitivity === 'number') {
        this.mouseSensitivity = Math.min(2.5, Math.max(0.2, parsed.mouseSensitivity));
      }
      if (typeof parsed.money === 'number') this.money = parsed.money;
      if (typeof parsed.pirateNecklaces === 'number') this.pirateNecklaces = Math.max(0, Math.floor(parsed.pirateNecklaces));
      if (typeof parsed.totalEarned === 'number') this.totalEarned = parsed.totalEarned;
      if (parsed.upgrades) {
        const rawUpg = parsed.upgrades as Partial<UpgradeLevels> & {
          rifleReload?: number;
          rifleZoom?: number;
          rifleAmmo?: number;
        };
        const migratedRifle =
          typeof rawUpg.rifle === 'number'
            ? rawUpg.rifle
            : Math.min(3, (rawUpg.rifleReload ?? 0) + (rawUpg.rifleZoom ?? 0) + (rawUpg.rifleAmmo ?? 0));
        this.upgrades = {
          engine: rawUpg.engine ?? 1,
          hold: rawUpg.hold ?? 1,
          luck: rawUpg.luck ?? 1,
          rod: rawUpg.rod ?? 1,
          nets: rawUpg.nets ?? 0,
          crew: Math.min(2, rawUpg.crew ?? 0),
          rifle: migratedRifle
        };
      }
      if (Array.isArray(parsed.inventory) && parsed.inventory.length === 4) {
        this.inventory = parsed.inventory;
        if (!this.inventory.some((s) => s?.kind === 'rod')) {
          this.inventory[0] = { kind: 'rod' };
        }
      }
      const hasRifleInInv = this.inventory.some((s) => s?.kind === 'rifle');
      this.rifleOnDeck = hasRifleInInv ? false : (parsed.rifleOnDeck ?? true);
      if (Array.isArray(parsed.boatHold)) {
        this.boatHold = parsed.boatHold;
      }
      if (parsed.discoveredSpecies) {
        this.discoveredSpecies = parsed.discoveredSpecies;
      }
      if (typeof parsed.piratesDefeated === 'number') this.piratesDefeated = parsed.piratesDefeated;
      if (typeof parsed.manorBuilt === 'boolean') this.manorBuilt = parsed.manorBuilt;
      if (typeof parsed.questStage === 'number') this.questStage = parsed.questStage;
      if (parsed.npcQuests) {
        this.npcQuests = { ...this.npcQuests, ...parsed.npcQuests };
      }
    } catch {
      // Fallback to clean state
    }
  }

  public resetSave(): void {
    const keepLang = this.lang;
    localStorage.removeItem(SAVE_KEY);
    this.lang = keepLang;
    this.money = 0;
    this.pirateNecklaces = 0;
    this.totalEarned = 0;
    this.upgrades = {
      engine: 1,
      hold: 1,
      luck: 1,
      rod: 1,
      nets: 0,
      crew: 0,
      rifle: 0
    };
    this.inventory = [{ kind: 'rod' }, null, null, null];
    this.rifleOnDeck = true;
    this.selectedSlot = 0;
    this.sabreEquipped = false;
    this.boatHold = [];
    this.discoveredSpecies = {};
    this.piratesDefeated = 0;
    this.manorBuilt = false;
    this.questStage = 1;
    this.npcQuests = {
      barnabeStep: 0,
      barnabePhase: 'idle',
      heloiseStep: 0,
      heloisePhase: 'idle',
      chefStep: 0,
      camilleStep: 0,
      camillePhase: 'idle',
      archibaldStep: 0,
      archibaldPhase: 'idle',
      victorStep: 0,
      victorPhase: 'idle'
    };
    this.notify();
  }

  public setMouseSensitivity(val: number): void {
    this.mouseSensitivity = Math.min(2.5, Math.max(0.2, val));
    this.save();
  }

  public toggleLanguage(): Language {
    this.lang = this.lang === 'fr' ? 'en' : 'fr';
    this.notify();
    return this.lang;
  }

  public hasRifleInInventory(): boolean {
    return this.inventory.some((s) => s?.kind === 'rifle');
  }

  public pickupRifleFromDeck(): number {
    if (!this.rifleOnDeck) return -1;
    const freeIdx = this.getFreeInventorySlotIndex();
    if (freeIdx === -1) return -1;
    this.inventory[freeIdx] = { kind: 'rifle' };
    this.rifleOnDeck = false;
    this.selectedSlot = freeIdx;
    this.sabreEquipped = false;
    this.notify();
    return freeIdx;
  }

  public storeRifleOnDeck(): boolean {
    const idx = this.inventory.findIndex((s) => s?.kind === 'rifle');
    if (idx === -1) return false;
    this.inventory[idx] = null;
    this.rifleOnDeck = true;
    if (this.selectedSlot === idx) {
      this.selectedSlot = 0;
    }
    this.notify();
    return true;
  }

  public notify(): void {
    this.checkQuestProgression();
    this.save();
    if (this.onStateChange) this.onStateChange();
  }

  public getTotalFishCaughtCount(): number {
    return Object.values(this.discoveredSpecies).reduce((sum, d) => sum + d.count, 0);
  }

  public getTotalUpgradesBought(): number {
    return (
      (this.upgrades.engine - 1) +
      (this.upgrades.hold - 1) +
      (this.upgrades.rod - 1) +
      (this.upgrades.luck - 1) +
      this.upgrades.nets +
      this.upgrades.crew +
      this.upgrades.rifle
    );
  }

  public hasCaughtDeepSeaPelagic(): boolean {
    return Boolean(
      this.discoveredSpecies['cabillaud'] ||
        this.discoveredSpecies['lotte'] ||
        this.discoveredSpecies['thon'] ||
        this.discoveredSpecies['espadon'] ||
        this.discoveredSpecies['leviathan_or']
    );
  }

  public hasCaughtGoldenLeviathan(): boolean {
    return Boolean(this.discoveredSpecies['leviathan_or']);
  }

  public isGoldenLeviathanUnlocked(): boolean {
    return this.npcQuests.chefStep >= 4;
  }

  public recordPirateDefeated(): void {
    this.piratesDefeated += 1;
    this.notify();
  }

  public buildCaptainsManor(): boolean {
    if (this.manorBuilt || this.money < GameStateManager.MANOR_COST) return false;
    this.money -= GameStateManager.MANOR_COST;
    this.manorBuilt = true;
    this.notify();
    return true;
  }

  public getCompletedNpcQuestsCount(): number {
    return (
      this.npcQuests.barnabeStep +
      this.npcQuests.heloiseStep +
      this.npcQuests.chefStep +
      (this.npcQuests.camilleStep ?? 0) +
      (this.npcQuests.archibaldStep ?? 0) +
      (this.npcQuests.victorStep ?? 0)
    );
  }

  public getCompletedSeaExpeditionsCount(): number {
    return (
      this.npcQuests.barnabeStep +
      this.npcQuests.heloiseStep +
      (this.npcQuests.camilleStep ?? 0) +
      (this.npcQuests.archibaldStep ?? 0) +
      (this.npcQuests.victorStep ?? 0)
    );
  }

  public addQuestReward(euros: number): void {
    this.money += euros;
    this.totalEarned += euros;
    this.notify();
  }

  private checkQuestProgression(): void {
    let advanced = false;
    while (this.questStage <= 8) {
      let done = false;
      let reward = 0;
      if (this.questStage === 1) {
        done = this.getTotalFishCaughtCount() >= 3 && this.totalEarned >= 40;
        reward = 75;
      } else if (this.questStage === 2) {
        done = (!this.rifleOnDeck || this.hasRifleInInventory()) && this.getTotalUpgradesBought() >= 2;
        reward = 160;
      } else if (this.questStage === 3) {
        done = this.getCompletedNpcQuestsCount() >= 1;
        reward = 240;
      } else if (this.questStage === 4) {
        done = this.piratesDefeated >= 3 && Object.keys(this.discoveredSpecies).length >= 4;
        reward = 320;
      } else if (this.questStage === 5) {
        done = this.getCompletedSeaExpeditionsCount() >= 2;
        reward = 480;
      } else if (this.questStage === 6) {
        done = (this.upgrades.nets >= 1 || this.upgrades.crew >= 1) && this.hasCaughtDeepSeaPelagic();
        reward = 650;
      } else if (this.questStage === 7) {
        done = this.getCompletedNpcQuestsCount() >= 5 && this.piratesDefeated >= 6;
        reward = 950;
      } else if (this.questStage === 8) {
        done = this.manorBuilt && this.hasCaughtGoldenLeviathan();
        reward = 2000;
      }

      if (done) {
        const completed = this.questStage;
        this.questStage += 1;
        this.money += reward;
        this.totalEarned += reward;
        advanced = true;
        this.onQuestStageCompleted?.(completed, reward);
      } else {
        break;
      }
    }
    if (advanced) this.save();
  }

  public getBoatHoldCapacity(): number {
    return getHoldCapacity(this.upgrades.hold);
  }

  public getFreeInventorySlotIndex(): number {
    return this.inventory.findIndex((s) => s === null);
  }

  public getPlayerFishCount(): number {
    return this.inventory.filter((s) => s?.kind === 'fish').length;
  }

  public rollSpeciesForLocation(
    depthMeters: number,
    hotspotBonus: number,
    inGoldenSanctuary = false
  ): FishSpecies {
    // Golden Leviathan ONLY spawns inside its secret zone AFTER completing Chef Auguste's 4th quest!
    if (inGoldenSanctuary && this.isGoldenLeviathanUnlocked()) {
      const leviathan = FISH_CATALOG.find((s) => s.id === 'leviathan_or');
      const bossChance = 0.45 + (this.upgrades.luck - 1) * 0.08;
      if (leviathan && Math.random() < bossChance) {
        return leviathan;
      }
    }

    const luckFactor = (this.upgrades.luck - 1) * 0.24 + hotspotBonus * 0.45;
    const regularPool = FISH_CATALOG.filter((sp) => sp.id !== 'leviathan_or');

    const weights = regularPool.map((sp) => {
      if (depthMeters < sp.minDepth * 0.65) return 0;
      const depthFit = depthMeters >= sp.minDepth ? 1.0 : 0.35;

      let rarityWeight = 100;
      if (sp.rarity === 'Commun') rarityWeight = 52;
      else if (sp.rarity === 'Peu commun') rarityWeight = 26 * (1 + luckFactor * 0.8);
      else if (sp.rarity === 'Rare') rarityWeight = 12 * (1 + luckFactor * 1.45);
      else if (sp.rarity === 'Épique') rarityWeight = 4.5 * (1 + luckFactor * 2.1);
      else if (sp.rarity === 'Légendaire') rarityWeight = 1.6 * (1 + luckFactor * 2.8);

      return rarityWeight * depthFit;
    });

    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return regularPool[0];

    let r = Math.random() * total;
    for (let i = 0; i < regularPool.length; i++) {
      r -= weights[i];
      if (r <= 0) return regularPool[i];
    }
    return regularPool[0];
  }

  public createCaughtFish(species: FishSpecies): CaughtFish {
    const luckBonus = (this.upgrades.luck - 1) * 0.04;
    const t = Math.min(1, Math.pow(Math.random(), Math.max(0.55, 1.15 - luckBonus)));
    const weight = Number((species.minWeight + t * (species.maxWeight - species.minWeight)).toFixed(2));
    const value = Math.max(2, Math.round(weight * species.pricePerKg));
    return {
      uid: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      speciesId: species.id,
      name: species.name,
      rarity: species.rarity,
      rarityColor: species.rarityColor,
      icon: species.icon,
      weight,
      value
    };
  }

  public recordDiscovery(fish: CaughtFish): void {
    const prev = this.discoveredSpecies[fish.speciesId];
    if (!prev) {
      this.discoveredSpecies[fish.speciesId] = { count: 1, maxWeight: fish.weight };
    } else {
      prev.count += 1;
      if (fish.weight > prev.maxWeight) prev.maxWeight = fish.weight;
    }
  }

  public addCaughtFishToInventory(fish: CaughtFish): boolean {
    const idx = this.getFreeInventorySlotIndex();
    if (idx === -1) return false;
    this.inventory[idx] = { kind: 'fish', fish };
    this.recordDiscovery(fish);
    this.notify();
    return true;
  }

  public depositSlotToHold(slotIndex: number): boolean {
    const slot = this.inventory[slotIndex];
    if (!slot || slot.kind !== 'fish') return false;
    if (this.boatHold.length >= this.getBoatHoldCapacity()) return false;

    this.boatHold.push(slot.fish);
    this.inventory[slotIndex] = null;
    this.notify();
    return true;
  }

  public depositAllToHold(): { moved: number; full: boolean } {
    let moved = 0;
    const cap = this.getBoatHoldCapacity();
    for (let i = 0; i < this.inventory.length; i++) {
      const slot = this.inventory[i];
      if (slot && slot.kind === 'fish') {
        if (this.boatHold.length < cap) {
          this.boatHold.push(slot.fish);
          this.inventory[i] = null;
          moved++;
        } else {
          this.notify();
          return { moved, full: true };
        }
      }
    }
    if (moved > 0) this.notify();
    return { moved, full: false };
  }

  public withdrawHoldFishToInventory(uid: string): boolean {
    const freeIdx = this.getFreeInventorySlotIndex();
    if (freeIdx === -1) return false;
    const holdIdx = this.boatHold.findIndex((f) => f.uid === uid);
    if (holdIdx === -1) return false;

    const [fish] = this.boatHold.splice(holdIdx, 1);
    this.inventory[freeIdx] = { kind: 'fish', fish };
    this.notify();
    return true;
  }

  public sellSingleInventorySlot(slotIdx: number): number {
    const slot = this.inventory[slotIdx];
    if (!slot || slot.kind !== 'fish') return 0;
    const earned = slot.fish.value;
    this.money += earned;
    this.totalEarned += earned;
    this.inventory[slotIdx] = null;
    this.notify();
    return earned;
  }

  public sellSingleHoldFish(uid: string): number {
    const idx = this.boatHold.findIndex((f) => f.uid === uid);
    if (idx === -1) return 0;
    const [fish] = this.boatHold.splice(idx, 1);
    this.money += fish.value;
    this.totalEarned += fish.value;
    this.notify();
    return fish.value;
  }

  public sellAllPockets(): { count: number; earned: number } {
    let count = 0;
    let earned = 0;
    for (let i = 0; i < this.inventory.length; i++) {
      const slot = this.inventory[i];
      if (slot && slot.kind === 'fish') {
        earned += slot.fish.value;
        count++;
        this.inventory[i] = null;
      }
    }
    if (count > 0) {
      this.money += earned;
      this.totalEarned += earned;
      this.notify();
    }
    return { count, earned };
  }

  public sellPocketsAndBoatHold(includeBoatHold: boolean): { count: number; earned: number } {
    let count = 0;
    let earned = 0;
    for (let i = 0; i < this.inventory.length; i++) {
      const slot = this.inventory[i];
      if (slot && slot.kind === 'fish') {
        earned += slot.fish.value;
        count++;
        this.inventory[i] = null;
      }
    }
    if (includeBoatHold && this.boatHold.length > 0) {
      for (const f of this.boatHold) {
        earned += f.value;
        count++;
      }
      this.boatHold = [];
    }
    if (count > 0) {
      this.money += earned;
      this.totalEarned += earned;
      this.notify();
    }
    return { count, earned };
  }

  public getUpgradeNextCost(key: keyof UpgradeLevels): number | null {
    const spec = UPGRADE_SPECS.find((s) => s.key === key);
    if (!spec) return null;
    const current = this.upgrades[key];
    if (current >= spec.maxLevel) return null;
    const costIdx = current - spec.minLevel;
    return spec.costs[costIdx] ?? null;
  }

  public buyUpgrade(key: keyof UpgradeLevels): boolean {
    const cost = this.getUpgradeNextCost(key);
    if (cost === null || this.money < cost) return false;
    this.money -= cost;
    this.upgrades[key] += 1;
    this.notify();
    return true;
  }

  public damagePlayer(amount = 1): void {
    this.playerHp = Math.max(0, this.playerHp - amount);
    this.timeSinceLastHit = 0;
    this.onPlayerDamaged?.();
    if (this.playerHp <= 0) {
      this.playerHp = this.maxHp;
      this.timeSinceLastHit = 99;
      this.onPlayerDefeated?.();
    }
  }

  public updateHealthRegen(dt: number): void {
    if (this.playerHp >= this.maxHp) return;
    this.timeSinceLastHit += dt;
    // Regenerate slowly once 20 seconds have elapsed without taking damage!
    if (this.timeSinceLastHit >= 20.0) {
      this.playerHp = Math.min(this.maxHp, this.playerHp + dt * 0.85);
    }
  }

  public addPirateNecklaces(count: number): void {
    this.pirateNecklaces += count;
    this.notify();
  }

  public exchangeNecklacePair(): boolean {
    if (this.pirateNecklaces < 2) return false;
    this.pirateNecklaces -= 2;
    this.money += 50;
    this.totalEarned += 50;
    this.notify();
    return true;
  }

  public exchangeAllNecklacePairs(): { tradedNecklaces: number; earnedEuros: number } {
    const pairs = Math.floor(this.pirateNecklaces / 2);
    if (pairs <= 0) return { tradedNecklaces: 0, earnedEuros: 0 };
    const tradedNecklaces = pairs * 2;
    const earnedEuros = pairs * 50;
    this.pirateNecklaces -= tradedNecklaces;
    this.money += earnedEuros;
    this.totalEarned += earnedEuros;
    this.notify();
    return { tradedNecklaces, earnedEuros };
  }

  public updatePassiveSystems(
    dt: number,
    boatSpeedAbs: number,
    waterDepth: number,
    hotspotBonus: number
  ): void {
    const holdCap = this.getBoatHoldCapacity();
    if (this.boatHold.length >= holdCap || waterDepth < 3.0) return;

    // 1. Passive Trawling Nets (active while cruising in sea!)
    if (this.upgrades.nets > 0 && boatSpeedAbs > 1.1) {
      const interval = Math.max(9, 26 - this.upgrades.nets * 3.5);
      this.netTimer += dt;
      if (this.netTimer >= interval) {
        this.netTimer = 0;
        const sp = this.rollSpeciesForLocation(waterDepth, hotspotBonus);
        const caught = this.createCaughtFish(sp);
        this.boatHold.push(caught);
        this.recordDiscovery(caught);
        this.notify();
        if (this.onPassiveCatch) this.onPassiveCatch(caught, 'filets');
      }
    }

    // 2. Hired Crew Fishermen on deck (cadence reduced by 33%: 36s for 1 fisherman, 18s for 2 fishermen!)
    if (this.upgrades.crew > 0 && boatSpeedAbs < 3.5 && this.boatHold.length < holdCap) {
      const crewInterval = 36 / this.upgrades.crew;
      this.crewTimer += dt;
      if (this.crewTimer >= crewInterval) {
        this.crewTimer = 0;
        const sp = this.rollSpeciesForLocation(waterDepth, hotspotBonus);
        const caught = this.createCaughtFish(sp);
        this.boatHold.push(caught);
        this.recordDiscovery(caught);
        this.notify();
        if (this.onPassiveCatch) this.onPassiveCatch(caught, 'équipage');
      }
    }
  }
}
