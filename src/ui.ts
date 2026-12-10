import * as THREE from 'three';
import { SoundEngine } from './audio';
import { FishingBoat } from './boat';
import { FishingController } from './fishing';
import { t } from './i18n';
import { IslandWorld } from './island';
import { OceanEnvironment } from './ocean';
import { PirateManager } from './pirates';
import { PlayerController } from './player';
import { NpcId, WorldQuestManager } from './quests';
import { RifleController } from './rifle';
import { SabreController } from './sabre';
import { GameStateManager } from './state';
import {
  CaughtFish,
  FISH_CATALOG,
  getFishName,
  getFishRarityLabel,
  UPGRADE_SPECS,
  UpgradeLevels
} from './types';

export class GameUI {
  private readonly hpPillEl = document.getElementById('hud-hp-pill')!;
  private readonly hpFillEl = document.getElementById('hud-hp-fill')!;
  private readonly hpTextEl = document.getElementById('hud-hp-text')!;
  private readonly moneyEl = document.getElementById('hud-money')!;
  private readonly necklacesEl = document.getElementById('hud-necklaces')!;
  private readonly holdCountEl = document.getElementById('hud-hold-count')!;
  private readonly crewPillEl = document.getElementById('hud-crew-pill')!;
  private readonly crewCountEl = document.getElementById('hud-crew-count')!;
  private readonly compassStripEl = document.getElementById('compass-strip')!;
  private readonly compassSubEl = document.getElementById('compass-sub')!;
  private readonly swimOverlayEl = document.getElementById('swim-overlay')!;
  private readonly damageOverlayEl = document.getElementById('damage-overlay')!;
  private damageFlashTimer = 0;

  private readonly reticleEl = document.getElementById('center-reticle')!;
  private readonly hitmarkerEl = document.getElementById('hitmarker')!;
  private hitmarkerTimer = 0;

  private readonly promptEl = document.getElementById('interaction-prompt')!;
  private readonly promptKeyEl = document.getElementById('interaction-key')!;
  private readonly promptTextEl = document.getElementById('interaction-text')!;
  private readonly toastContainer = document.getElementById('toast-container')!;

  private readonly catchCardEl = document.getElementById('catch-card')!;
  private catchCardTimer = 0;

  // Rifle HUD
  private readonly rifleHudEl = document.getElementById('rifle-hud')!;
  private readonly rifleStatusTextEl = document.getElementById('rifle-status-text')!;
  private readonly rifleReloadTrackEl = document.getElementById('rifle-reload-track')!;
  private readonly rifleReloadFillEl = document.getElementById('rifle-reload-fill')!;

  // Fishing HUD
  private readonly fishingHudEl = document.getElementById('fishing-hud')!;
  private readonly castBoxEl = document.getElementById('cast-power-box')!;
  private readonly castFillEl = document.getElementById('cast-bar-fill')!;
  private readonly biteBoxEl = document.getElementById('bite-alert-box')!;
  private readonly biteTextEl = document.getElementById('bite-status-text')!;
  private readonly reelBoxEl = document.getElementById('reel-combat-box')!;
  private readonly reelStateEl = document.getElementById('reel-fish-state')!;
  private readonly reelDistEl = document.getElementById('reel-distance')!;
  private readonly reelDirCueEl = document.getElementById('reel-dir-cue')!;
  private readonly tensionFillEl = document.getElementById('tension-fill')!;
  private readonly staminaFillEl = document.getElementById('stamina-fill')!;

  // Boat HUD (Clean Speed + Throttle, Sonar removed!)
  private readonly boatHudEl = document.getElementById('boat-hud')!;
  private readonly knotsEl = document.getElementById('hud-knots')!;
  private readonly kmhEl = document.getElementById('hud-kmh')!;
  private readonly throttleBarEl = document.getElementById('throttle-bar')!;
  private readonly throttleTextEl = document.getElementById('hud-throttle-text')!;
  private readonly questBadgeEl = document.getElementById('hud-quest-badge')!;
  private readonly questBtnEl = document.getElementById('btn-open-quest')!;

  // Inventory, Sabre & Controls HUD
  private readonly invHudEl = document.getElementById('inventory-hud')!;
  private readonly invSlotsEl = document.getElementById('inv-slots')!;
  private readonly sabreHudSlotEl = document.getElementById('sabre-hud-slot')!;
  private readonly controlsHudEl = document.getElementById('controls-hud')!;

  // Modals
  private readonly holdModalEl = document.getElementById('hold-modal')!;
  private readonly marketModalEl = document.getElementById('market-modal')!;
  private readonly escapeModalEl = document.getElementById('escape-modal')!;
  private readonly garageModalEl = document.getElementById('garage-modal')!;
  private readonly guildModalEl = document.getElementById('guild-modal')!;
  private readonly npcModalEl = document.getElementById('npc-modal')!;
  private readonly mapModalEl = document.getElementById('map-modal')!;
  private readonly seaChartCanvas = document.getElementById('sea-chart-canvas') as HTMLCanvasElement;
  private activeNpcId: NpcId | null = null;

  private lastModeRendered = '';
  public onModalClosedResumeLock: (() => void) | null = null;
  public onUpgradesChanged: (() => void) | null = null;
  public onLanguageToggled: (() => void) | null = null;
  public onBuildManorRequested: (() => void) | null = null;

  constructor(
    private readonly state: GameStateManager,
    private readonly boat: FishingBoat,
    private readonly player: PlayerController,
    private readonly fishing: FishingController,
    private readonly rifle: RifleController,
    private readonly sabre: SabreController,
    private readonly pirates: PirateManager,
    private readonly island: IslandWorld,
    private readonly ocean: OceanEnvironment,
    private readonly quests: WorldQuestManager,
    private readonly sound: SoundEngine
  ) {
    this.bindModalEvents();
    this.applyLanguage();
  }

  private initCompassStrip(): void {
    const dirs = t(this.state.lang).compassDirs;
    const full = [...dirs, ...dirs, ...dirs];
    this.compassStripEl.innerHTML = full
      .map((d) => `<span style="display:inline-block;width:36px;text-align:center;">${d}</span>`)
      .join('');
  }

  public applyLanguage(): void {
    const s = t(this.state.lang);
    document.documentElement.lang = this.state.lang;

    document.getElementById('btn-toggle-lang')!.textContent = s.langBtn;
    document.getElementById('lbl-esc-key')!.textContent = s.escKey;

    document.getElementById('lbl-knots-unit')!.textContent = s.knotsUnit;
    document.getElementById('lbl-throttle')!.textContent = s.throttleLabel;

    document.getElementById('lbl-catch-header')!.textContent = s.catchHeader;
    document.getElementById('lbl-catch-weight')!.textContent = s.catchWeight;
    document.getElementById('lbl-catch-value')!.textContent = s.catchValue;

    document.getElementById('lbl-cast-power')!.textContent = s.castLabel;
    document.getElementById('lbl-stamina')!.textContent = s.staminaLabel;

    // Hold Modal
    document.getElementById('lbl-hold-modal-title')!.textContent = s.holdModalTitle;
    document.getElementById('lbl-hold-modal-sub')!.textContent = s.holdModalSub;
    document.getElementById('lbl-hold-pockets')!.textContent = s.holdPocketsTitle;
    document.getElementById('btn-deposit-all')!.textContent = s.holdDepositAll;
    document.getElementById('lbl-hold-boat')!.textContent = s.holdBoatTitle;
    document.getElementById('lbl-hold-est')!.textContent = s.holdEstVal;

    // Market Modal
    document.getElementById('lbl-market-title')!.textContent = s.marketModalTitle;
    document.getElementById('lbl-market-pocket-sum')!.textContent = s.marketPocketSum;
    document.getElementById('lbl-market-hold-sum')!.textContent = s.marketHoldSum;
    document.getElementById('btn-sell-pockets')!.textContent = s.marketSellPockets;
    document.getElementById('btn-sell-all')!.textContent = s.marketSellAll;

    // Escape Modal
    document.getElementById('lbl-esc-title')!.textContent = s.escTitle;
    document.getElementById('lbl-esc-sub')!.textContent = s.escSub;
    document.getElementById('lbl-esc-balance')!.textContent = s.escBalance;
    document.getElementById('btn-close-escape')!.textContent = s.escResume;
    document.getElementById('lbl-tab-quest')!.textContent = s.tabQuest;
    document.getElementById('lbl-tab-codex')!.textContent = s.tabCodex;
    document.getElementById('lbl-tab-help')!.textContent = s.tabHelp;
    document.getElementById('lbl-sens-label')!.textContent = s.sensLabel;
    document.getElementById('lbl-reset-note')!.textContent = s.resetNote;
    document.getElementById('btn-reset-save')!.textContent = s.resetBtn;

    // Garage & Guild Modals
    document.getElementById('lbl-garage-title')!.textContent = s.garageTitle;
    document.getElementById('lbl-garage-sub')!.textContent = s.garageSub;
    document.getElementById('lbl-garage-balance')!.textContent = s.escBalance;
    document.getElementById('lbl-garage-crew-heading')!.textContent = s.garageCrewHeading;
    document.getElementById('lbl-guild-title')!.textContent = s.guildTitle;
    document.getElementById('lbl-guild-sub')!.textContent = s.guildSub;
    document.getElementById('lbl-guild-owned')!.textContent = s.guildOwned;
    document.getElementById('lbl-guild-rate')!.textContent = s.guildRate;
    document.getElementById('btn-guild-trade-pair')!.textContent = s.guildTradePair;

    document.getElementById('lbl-map-title')!.textContent = s.mapTitle;
    document.getElementById('lbl-map-legend')!.textContent = s.mapLegend;
    document.getElementById('btn-npc-leave')!.textContent = s.npcCloseBtn;
    document.getElementById('lbl-slot-sabre')!.textContent = s.slotSabre;

    this.renderHelpColumns();
    this.initCompassStrip();
    this.lastModeRendered = '';
    this.refreshInventoryAndHeader();

    if (!this.holdModalEl.classList.contains('hidden')) this.renderHoldModal();
    if (!this.marketModalEl.classList.contains('hidden')) this.renderMarketModal();
    if (!this.escapeModalEl.classList.contains('hidden')) this.renderEscapeModal();
    if (!this.garageModalEl.classList.contains('hidden')) this.renderGarageModal();
    if (!this.guildModalEl.classList.contains('hidden')) this.renderGuildModal();
    if (!this.npcModalEl.classList.contains('hidden') && this.activeNpcId) this.renderNpcModal(this.activeNpcId);
    if (!this.mapModalEl.classList.contains('hidden')) this.quests.renderSeaChartCanvas(this.seaChartCanvas);
  }

  private renderHelpColumns(): void {
    const helpEl = document.getElementById('help-columns-content')!;
    if (this.state.lang === 'en') {
      helpEl.innerHTML = `
        <div class="help-card">
          <h3>⛵ Boat Navigation (3rd person)</h3>
          <ul>
            <li><kbd>W</kbd> / <kbd>S</kbd> : Throttle & Reverse</li>
            <li><kbd>A</kbd> / <kbd>D</kbd> : Rudder Port / Starboard</li>
            <li><kbd>Mouse</kbd> / <kbd>Wheel</kbd> : 360° Camera & Zoom</li>
            <li><kbd>M</kbd> : Archipelago Sea Chart (Treasures & Quests)</li>
            <li><kbd>F</kbd> : Leave Wheel (Play Character)</li>
          </ul>
        </div>
        <div class="help-card">
          <h3>🎣 Character, Fishing & Combat (1st person)</h3>
          <ul>
            <li><kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> + <kbd>Shift</kbd> : Move & Sprint • <kbd>Space</kbd> : Jump</li>
            <li><kbd>1</kbd>–<kbd>4</kbd> : Inventory Slots • <kbd>V</kbd> : Draw Sabre (1-Hit Kill)</li>
            <li><kbd>Left Click</kbd> : Fish (Rod) / Shoot (Carbine) / Slash (Sabre)</li>
            <li><kbd>Right Click</kbd> : Cancel Line / Aim Sights (Carbine)</li>
            <li><kbd>R</kbd> : Reload Carbine • <kbd>E</kbd> : Interact</li>
            <li>❤️ <strong>10 HP</strong> : Regenerates 20s after avoiding pirate sword hits</li>
          </ul>
        </div>
      `;
    } else {
      helpEl.innerHTML = `
        <div class="help-card">
          <h3>⛵ Navigation du Bateau (3e personne)</h3>
          <ul>
            <li><kbd>Z</kbd> / <kbd>S</kbd> : Gaz & Marche arrière</li>
            <li><kbd>Q</kbd> / <kbd>D</kbd> : Gouvernail gauche / droite</li>
            <li><kbd>Souris</kbd> / <kbd>Molette</kbd> : Caméra 360° & Zoom</li>
            <li><kbd>M</kbd> : Carte Maritime (Trésors & Enquêtes)</li>
            <li><kbd>F</kbd> : Quitter la barre (Jouer le personnage)</li>
          </ul>
        </div>
        <div class="help-card">
          <h3>🎣 Personnage, Pêche & Combat (1re personne)</h3>
          <ul>
            <li><kbd>Z</kbd> <kbd>Q</kbd> <kbd>S</kbd> <kbd>D</kbd> + <kbd>Maj</kbd> : Marcher & Sprinter • <kbd>Espace</kbd> : Sauter</li>
            <li><kbd>1</kbd>–<kbd>4</kbd> : Cases d'inventaire • <kbd>V</kbd> : Sabre (Tue en 1 coup)</li>
            <li><kbd>Clic Gauche</kbd> : Pêcher (Canne) / Tirer (Carabine) / Attaquer (Sabre)</li>
            <li><kbd>Clic Droit</kbd> : Ramener ligne / Viser (Carabine)</li>
            <li><kbd>R</kbd> : Recharger la Carabine • <kbd>E</kbd> : Interagir</li>
            <li>❤️ <strong>10 PV</strong> : Régénération auto après 20s sans coup de sabre</li>
          </ul>
        </div>
      `;
    }
  }

  private bindModalEvents(): void {
    document.getElementById('btn-toggle-lang')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.state.toggleLanguage();
      this.applyLanguage();
      this.showToast(t(this.state.lang).toastLangSwitched, 'gold');
      this.onLanguageToggled?.();
    });

    document.getElementById('btn-open-menu')!.addEventListener('click', () => {
      this.openEscapeModal();
    });

    document.getElementById('btn-open-quest')!.addEventListener('click', () => {
      this.openEscapeModal('quest');
    });

    document.getElementById('btn-open-map')!.addEventListener('click', () => {
      this.openMapModal();
    });

    this.sabreHudSlotEl.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      this.toggleSabre();
    });

    document.getElementById('btn-close-hold')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-close-market')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-close-escape')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-close-npc')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-npc-leave')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-close-map')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-close-garage')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });
    document.getElementById('btn-close-guild')!.addEventListener('mousedown', (e) => {
      e.preventDefault();
      this.closeAllModals(true);
    });

    document.getElementById('btn-guild-trade-pair')!.addEventListener('click', () => {
      if (this.state.exchangeNecklacePair()) {
        this.sound.playCashRegister();
        this.showToast(
          this.state.lang === 'en' ? '📿 -2 Necklaces → +50 €!' : '📿 -2 Colliers → +50 € !',
          'gold'
        );
        this.renderGuildModal();
      }
    });

    document.getElementById('btn-guild-trade-all')!.addEventListener('click', () => {
      const res = this.state.exchangeAllNecklacePairs();
      if (res.tradedNecklaces > 0) {
        this.sound.playCashRegister();
        this.showToast(`📿 -${res.tradedNecklaces} → +${res.earnedEuros} € !`, 'gold');
        this.renderGuildModal();
      }
    });

    document.getElementById('btn-npc-action')!.addEventListener('click', () => {
      if (!this.activeNpcId) return;
      const res = this.quests.advanceNpcDialogueAction(this.activeNpcId);
      if (res === 'open_map') {
        this.openMapModal();
      } else if (res === 'accepted' || res === 'rewarded') {
        this.renderNpcModal(this.activeNpcId);
      }
    });

    for (const modal of [
      this.holdModalEl,
      this.marketModalEl,
      this.escapeModalEl,
      this.garageModalEl,
      this.guildModalEl,
      this.npcModalEl,
      this.mapModalEl
    ]) {
      modal.addEventListener('mousedown', (e) => {
        if (e.target === modal) {
          e.preventDefault();
          this.closeAllModals(true);
        }
      });
    }

    document.getElementById('btn-deposit-all')!.addEventListener('click', () => {
      const res = this.state.depositAllToHold();
      const en = this.state.lang === 'en';
      if (res.moved > 0) {
        this.sound.playSplash(0.35);
        this.showToast(en ? `+${res.moved} fish stored` : `+${res.moved} poisson(s) en cale`, 'normal');
      }
      if (res.full) {
        this.showToast(en ? 'Hold full!' : 'Cale pleine !', 'warn');
      }
      this.renderHoldModal();
    });

    document.getElementById('btn-sell-pockets')!.addEventListener('click', () => {
      const res = this.state.sellAllPockets();
      if (res.count > 0) {
        this.sound.playCashRegister();
        this.showToast(`+${res.earned} €`, 'gold');
        this.renderMarketModal();
      }
    });

    document.getElementById('btn-sell-all')!.addEventListener('click', () => {
      const docked = this.island.isNearPierForBoatSale(this.boat.position);
      const res = this.state.sellPocketsAndBoatHold(docked);
      if (res.count > 0) {
        this.sound.playCashRegister();
        this.showToast(`+${res.earned} €`, 'gold');
        this.renderMarketModal();
      } else if (!docked && this.state.boatHold.length > 0) {
        this.showToast(
          this.state.lang === 'en' ? 'Dock closer to pier!' : 'Approchez le bateau du quai !',
          'warn'
        );
      }
    });

    const tabBtns = document.querySelectorAll<HTMLButtonElement>('.tab-btn');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        tabBtns.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const target = btn.dataset.tab!;
        document.querySelectorAll('.tab-pane').forEach((p) => p.classList.add('hidden'));
        document.getElementById(`tab-${target}`)!.classList.remove('hidden');
        this.renderEscapeModal();
      });
    });

    document.getElementById('btn-reset-save')!.addEventListener('click', () => {
      this.state.resetSave();
      this.onUpgradesChanged?.();
      this.renderEscapeModal();
      this.showToast(this.state.lang === 'en' ? 'Save reset!' : 'Partie réinitialisée !', 'normal');
    });

    // Camera Sensitivity Slider
    const sensSlider = document.getElementById('slider-sensitivity') as HTMLInputElement;
    const sensValEl = document.getElementById('val-sensitivity')!;
    sensSlider.value = String(this.state.mouseSensitivity);
    sensValEl.textContent = `${Math.round(this.state.mouseSensitivity * 100)}%`;
    this.player.sensitivityMultiplier = this.state.mouseSensitivity;

    sensSlider.addEventListener('input', () => {
      const val = parseFloat(sensSlider.value);
      this.state.setMouseSensitivity(val);
      this.player.sensitivityMultiplier = this.state.mouseSensitivity;
      sensValEl.textContent = `${Math.round(this.state.mouseSensitivity * 100)}%`;
    });
  }

  public flashHitmarker(isHeadshot = false): void {
    this.hitmarkerEl.style.color = isHeadshot ? '#ef4444' : '#fbbf24';
    this.hitmarkerEl.style.transform = isHeadshot ? 'translate(-50%, -50%) scale(1.35)' : 'translate(-50%, -50%) scale(1)';
    this.hitmarkerEl.classList.remove('hidden');
    this.hitmarkerTimer = isHeadshot ? 0.32 : 0.2;
  }

  public flashDamageOverlay(): void {
    this.damageOverlayEl.classList.remove('hidden');
    this.damageFlashTimer = 0.38;
  }

  public isQuickCloseModalOpen(): boolean {
    return (
      !this.holdModalEl.classList.contains('hidden') ||
      !this.marketModalEl.classList.contains('hidden') ||
      !this.garageModalEl.classList.contains('hidden') ||
      !this.guildModalEl.classList.contains('hidden') ||
      !this.npcModalEl.classList.contains('hidden')
    );
  }

  public isMapOpen(): boolean {
    return !this.mapModalEl.classList.contains('hidden');
  }

  public isAnyModalOpen(): boolean {
    return (
      !this.holdModalEl.classList.contains('hidden') ||
      !this.marketModalEl.classList.contains('hidden') ||
      !this.escapeModalEl.classList.contains('hidden') ||
      !this.garageModalEl.classList.contains('hidden') ||
      !this.guildModalEl.classList.contains('hidden') ||
      !this.npcModalEl.classList.contains('hidden') ||
      !this.mapModalEl.classList.contains('hidden')
    );
  }

  public closeAllModals(resumePointerLock = false): void {
    this.holdModalEl.classList.add('hidden');
    this.marketModalEl.classList.add('hidden');
    this.escapeModalEl.classList.add('hidden');
    this.garageModalEl.classList.add('hidden');
    this.guildModalEl.classList.add('hidden');
    this.npcModalEl.classList.add('hidden');
    this.mapModalEl.classList.add('hidden');
    this.activeNpcId = null;
    if (resumePointerLock && this.onModalClosedResumeLock) {
      this.onModalClosedResumeLock();
    }
  }

  public openGarageModal(): void {
    this.closeAllModals(false);
    this.renderGarageModal();
    this.garageModalEl.classList.remove('hidden');
  }

  public openGuildModal(): void {
    this.closeAllModals(false);
    this.renderGuildModal();
    this.guildModalEl.classList.remove('hidden');
  }

  public openNpcModal(id: NpcId): void {
    this.closeAllModals(false);
    this.activeNpcId = id;
    this.renderNpcModal(id);
    this.npcModalEl.classList.remove('hidden');
  }

  private renderNpcModal(id: NpcId): void {
    const view = this.quests.getDialogueView(id);
    document.getElementById('npc-modal-name')!.textContent = view.npcName;
    document.getElementById('npc-modal-role')!.textContent = view.npcRole;
    document.getElementById('npc-quest-title')!.textContent = view.questTitle;
    document.getElementById('npc-dialogue-text')!.textContent = view.dialogueText;

    const actBtn = document.getElementById('btn-npc-action') as HTMLButtonElement;
    if (view.primaryBtnLabel) {
      actBtn.classList.remove('hidden');
      actBtn.textContent = view.primaryBtnLabel;
      actBtn.disabled = !view.canClickPrimary;
    } else {
      actBtn.classList.add('hidden');
    }
  }

  public openMapModal(): void {
    this.closeAllModals(false);
    this.quests.renderSeaChartCanvas(this.seaChartCanvas);
    this.mapModalEl.classList.remove('hidden');
  }

  public refreshOpenMapCanvas(): void {
    if (!this.mapModalEl.classList.contains('hidden')) {
      this.quests.renderSeaChartCanvas(this.seaChartCanvas);
    }
  }

  public openHoldModal(): void {
    this.closeAllModals(false);
    this.renderHoldModal();
    this.holdModalEl.classList.remove('hidden');
  }

  public openMarketModal(): void {
    this.closeAllModals(false);
    this.renderMarketModal();
    this.marketModalEl.classList.remove('hidden');
  }

  public openEscapeModal(tab?: string): void {
    this.closeAllModals(false);
    if (tab) {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.toggle('active', (b as HTMLElement).dataset.tab === tab);
      });
      document.querySelectorAll('.tab-pane').forEach((p) => p.classList.add('hidden'));
      document.getElementById(`tab-${tab}`)?.classList.remove('hidden');
    }
    this.renderEscapeModal();
    this.escapeModalEl.classList.remove('hidden');
  }

  public toggleEscapeModal(): void {
    if (!this.escapeModalEl.classList.contains('hidden')) {
      this.closeAllModals(true);
    } else if (this.isAnyModalOpen()) {
      this.closeAllModals(true);
    } else {
      this.openEscapeModal();
    }
  }

  public showToast(text: string, style: 'normal' | 'gold' | 'warn' = 'normal'): void {
    // Keep max 3 compact toasts so HUD stays clean
    while (this.toastContainer.children.length >= 3) {
      this.toastContainer.firstElementChild?.remove();
    }
    const div = document.createElement('div');
    div.className = `toast-msg ${style === 'normal' ? '' : style}`;
    div.textContent = text;
    this.toastContainer.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity 0.25s ease';
      setTimeout(() => div.remove(), 260);
    }, 2600);
  }

  public showCatchCard(fish: CaughtFish): void {
    const fishName = getFishName(fish.speciesId, this.state.lang, fish.name);
    const rarLabel = getFishRarityLabel(fish.speciesId, this.state.lang, fish.rarity);

    document.getElementById('catch-species')!.textContent = `${fish.icon} ${fishName}`;
    const rarEl = document.getElementById('catch-rarity')!;
    rarEl.textContent = rarLabel;
    rarEl.style.color = fish.rarityColor;
    document.getElementById('catch-weight')!.textContent = `${fish.weight} kg`;
    document.getElementById('catch-value')!.textContent = `${fish.value} €`;

    this.catchCardEl.classList.remove('hidden');
    this.catchCardTimer = 2.6;
  }

  public refreshInventoryAndHeader(): void {
    const s = t(this.state.lang);
    const cap = this.state.getBoatHoldCapacity();
    this.moneyEl.textContent = `${this.state.money} €`;
    this.necklacesEl.textContent = `${this.state.pirateNecklaces}`;
    this.holdCountEl.textContent = `${this.state.boatHold.length}/${cap}`;

    if (this.state.questStage > 8) {
      this.questBadgeEl.textContent = '👑';
      this.questBtnEl.classList.add('legend');
    } else {
      this.questBadgeEl.textContent = `${this.state.questStage}/8`;
      this.questBtnEl.classList.remove('legend');
    }

    if (this.state.upgrades.crew > 0) {
      this.crewPillEl.classList.remove('hidden');
      this.crewCountEl.textContent = `${this.state.upgrades.crew}`;
    } else {
      this.crewPillEl.classList.add('hidden');
    }

    this.sabreHudSlotEl.classList.toggle('active', this.state.sabreEquipped);

    this.invSlotsEl.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const slot = this.state.inventory[i];
      const div = document.createElement('div');
      const isActiveSlot = !this.state.sabreEquipped && this.state.selectedSlot === i;
      div.className = `inv-slot ${isActiveSlot ? 'active' : ''}`;

      if (!slot) {
        div.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-icon" style="opacity:0.2">·</span>`;
      } else if (slot.kind === 'rod') {
        div.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-icon">🎣</span><span class="slot-name">${s.slotRod}${this.state.upgrades.rod}</span>`;
      } else if (slot.kind === 'rifle') {
        const sub = this.rifle.ammoInChamber > 0 ? `${this.rifle.ammoInChamber} / ∞` : s.slotRifleSubEmpty;
        div.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-icon">🔫</span><span class="slot-name">${s.slotRifle}</span><span class="slot-sub">${sub}</span>`;
      } else {
        const fName = getFishName(slot.fish.speciesId, this.state.lang, slot.fish.name);
        div.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-icon">${slot.fish.icon}</span><span class="slot-name">${fName}</span><span class="slot-sub">${slot.fish.value} €</span>`;
      }

      div.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        this.selectInventorySlot(i);
      });
      this.invSlotsEl.appendChild(div);
    }

    this.syncHeldViewModel();
  }

  public syncHeldViewModel(): void {
    if (this.state.sabreEquipped) {
      this.player.viewModel.showSabre();
      return;
    }

    const active = this.state.inventory[this.state.selectedSlot];
    if (!active) {
      this.player.viewModel.showHeldFish(null);
    } else if (active.kind === 'rod') {
      // Hide rod while swimming (cannot fish while swimming), whereas Rifle & Sabre stay usable while swimming!
      if (this.player.isSwimming) {
        this.player.viewModel.showHeldFish(null);
      } else {
        this.player.viewModel.showRod();
      }
    } else if (active.kind === 'rifle') {
      this.player.viewModel.showRifle();
    } else {
      if (this.player.isSwimming) {
        this.player.viewModel.showHeldFish(null);
      } else {
        const sp = FISH_CATALOG.find((spItem) => spItem.id === active.fish.speciesId) ?? FISH_CATALOG[0];
        this.player.viewModel.showHeldFish(sp);
      }
    }
  }

  public toggleSabre(): void {
    this.state.sabreEquipped = !this.state.sabreEquipped;
    if (this.state.sabreEquipped) {
      this.sabre.triggerDraw();
    }
    this.refreshInventoryAndHeader();
  }

  public selectInventorySlot(idx: number): void {
    this.state.sabreEquipped = false;
    this.state.selectedSlot = THREE.MathUtils.clamp(idx, 0, 3);
    this.refreshInventoryAndHeader();
  }

  private renderHoldModal(): void {
    const s = t(this.state.lang);
    const cap = this.state.getBoatHoldCapacity();
    const pocketCount = this.state.getPlayerFishCount();
    document.getElementById('hold-inv-count')!.textContent = `${pocketCount}/3`;
    document.getElementById('hold-boat-count')!.textContent = `${this.state.boatHold.length}/${cap}`;

    const totalHoldVal = this.state.boatHold.reduce((acc, f) => acc + f.value, 0);
    document.getElementById('hold-total-value')!.textContent = `${totalHoldVal} €`;

    const pList = document.getElementById('hold-player-list')!;
    pList.innerHTML = '';
    let anyPocket = false;
    this.state.inventory.forEach((slot, idx) => {
      if (slot && slot.kind === 'fish') {
        anyPocket = true;
        const fName = getFishName(slot.fish.speciesId, this.state.lang, slot.fish.name);
        const row = document.createElement('div');
        row.className = 'fish-row';
        row.innerHTML = `
          <div class="fish-row-info">
            <span class="fish-row-title" style="color:${slot.fish.rarityColor}">${slot.fish.icon} ${fName}</span>
            <span class="fish-row-meta">${slot.fish.weight} kg • ${slot.fish.value} €</span>
          </div>
          <button class="action-btn primary-btn">${s.holdDepositOne}</button>
        `;
        row.querySelector('button')!.addEventListener('click', () => {
          if (!this.state.depositSlotToHold(idx)) {
            this.showToast(this.state.lang === 'en' ? 'Hold full!' : 'Cale pleine !', 'warn');
          } else {
            this.renderHoldModal();
          }
        });
        pList.appendChild(row);
      }
    });
    if (!anyPocket) pList.innerHTML = `<div class="empty-state">${s.holdEmptyPockets}</div>`;

    const bList = document.getElementById('hold-boat-list')!;
    bList.innerHTML = '';
    if (this.state.boatHold.length === 0) {
      bList.innerHTML = `<div class="empty-state">${s.holdEmptyBoat}</div>`;
    } else {
      this.state.boatHold.forEach((fish) => {
        const fName = getFishName(fish.speciesId, this.state.lang, fish.name);
        const row = document.createElement('div');
        row.className = 'fish-row';
        row.innerHTML = `
          <div class="fish-row-info">
            <span class="fish-row-title" style="color:${fish.rarityColor}">${fish.icon} ${fName}</span>
            <span class="fish-row-meta">${fish.weight} kg • ${fish.value} €</span>
          </div>
          <button class="action-btn subtle-btn">${s.holdTakeOne}</button>
        `;
        row.querySelector('button')!.addEventListener('click', () => {
          if (!this.state.withdrawHoldFishToInventory(fish.uid)) {
            this.showToast(s.toastInvFull, 'warn');
          } else {
            this.renderHoldModal();
          }
        });
        bList.appendChild(row);
      });
    }
  }

  private renderMarketModal(): void {
    const s = t(this.state.lang);
    const docked = this.island.isNearPierForBoatSale(this.boat.position);
    document.getElementById('market-dock-status')!.textContent = docked ? s.marketDockedOk : s.marketDockedFar;

    let pocketVal = 0;
    let pocketCount = 0;
    this.state.inventory.forEach((sl) => {
      if (sl?.kind === 'fish') {
        pocketCount++;
        pocketVal += sl.fish.value;
      }
    });
    const holdVal = this.state.boatHold.reduce((acc, f) => acc + f.value, 0);

    document.getElementById('market-inv-summary')!.textContent = `${pocketCount} (${pocketVal} €)`;
    document.getElementById('market-hold-summary')!.textContent = `${this.state.boatHold.length} (${holdVal} €)`;

    (document.getElementById('btn-sell-pockets') as HTMLButtonElement).disabled = pocketCount === 0;
    (document.getElementById('btn-sell-all') as HTMLButtonElement).disabled =
      pocketCount + (docked ? this.state.boatHold.length : 0) === 0;

    const listEl = document.getElementById('market-items-list')!;
    listEl.innerHTML = '';

    this.state.inventory.forEach((slot, idx) => {
      if (slot && slot.kind === 'fish') {
        const fName = getFishName(slot.fish.speciesId, this.state.lang, slot.fish.name);
        const card = document.createElement('div');
        card.className = 'fish-row';
        card.innerHTML = `
          <div class="fish-row-info">
            <span class="fish-row-title" style="color:${slot.fish.rarityColor}">${slot.fish.icon} ${fName}</span>
            <span class="fish-row-meta">${s.marketPocketTag} • ${slot.fish.weight} kg</span>
          </div>
          <button class="action-btn gold-btn">+${slot.fish.value} €</button>
        `;
        card.querySelector('button')!.addEventListener('click', () => {
          if (this.state.sellSingleInventorySlot(idx) > 0) {
            this.sound.playCashRegister();
            this.renderMarketModal();
          }
        });
        listEl.appendChild(card);
      }
    });

    if (docked) {
      this.state.boatHold.forEach((fish) => {
        const fName = getFishName(fish.speciesId, this.state.lang, fish.name);
        const card = document.createElement('div');
        card.className = 'fish-row';
        card.innerHTML = `
          <div class="fish-row-info">
            <span class="fish-row-title" style="color:${fish.rarityColor}">${fish.icon} ${fName}</span>
            <span class="fish-row-meta">${s.marketHoldTag} • ${fish.weight} kg</span>
          </div>
          <button class="action-btn gold-btn">+${fish.value} €</button>
        `;
        card.querySelector('button')!.addEventListener('click', () => {
          if (this.state.sellSingleHoldFish(fish.uid) > 0) {
            this.sound.playCashRegister();
            this.renderMarketModal();
          }
        });
        listEl.appendChild(card);
      });
    }

    if (listEl.children.length === 0) {
      listEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1">${s.marketEmpty}</div>`;
    }
  }

  private renderEscapeModal(): void {
    const s = t(this.state.lang);
    const en = this.state.lang === 'en';
    document.getElementById('menu-money')!.textContent = `${this.state.money} €`;

    this.renderQuestPanel();

    const codexGrid = document.getElementById('codex-grid')!;
    codexGrid.innerHTML = FISH_CATALOG.map((sp) => {
      const disc = this.state.discoveredSpecies[sp.id];
      const spName = en ? sp.nameEn : sp.name;
      const spRar = en ? sp.rarityEn : sp.rarity;
      const isSecretLocked = sp.id === 'leviathan_or' && !this.state.isGoldenLeviathanUnlocked() && !disc;
      return `
        <div class="codex-card">
          <h4 style="color:${disc ? sp.rarityColor : '#64748b'}">${sp.icon} ${disc ? spName : s.codexUnknown}</h4>
          <div class="codex-meta">
            <div>${s.codexRarity} <strong style="color:${sp.rarityColor}">${spRar}</strong> • ${s.codexDepth} <strong>${sp.minDepth}m+</strong></div>
            <div>${s.codexPrice} <strong>${sp.pricePerKg} €/kg</strong></div>
            ${
              disc
                ? `<div style="margin-top:4px;color:#e2e8f0">${s.codexCaught} <strong>${disc.count}</strong> • ${s.codexRecord} <strong>${disc.maxWeight} kg</strong></div>`
                : isSecretLocked
                  ? `<div style="margin-top:4px;font-style:italic">${en ? 'Secret known to Chef Auguste' : 'Secret détenu par le Chef Auguste'}</div>`
                  : `<div style="margin-top:4px;font-style:italic">${s.codexHint.replace('{d}', String(sp.minDepth))}</div>`
            }
          </div>
        </div>
      `;
    }).join('');
  }

  private renderGarageModal(): void {
    const s = t(this.state.lang);
    const en = this.state.lang === 'en';
    document.getElementById('garage-money')!.textContent = `${this.state.money} €`;

    const upgGrid = document.getElementById('garage-upgrades-grid')!;
    upgGrid.innerHTML = '';

    for (const spec of UPGRADE_SPECS) {
      if (spec.key === 'crew') continue;
      const lvl = this.state.upgrades[spec.key];
      const nextCost = this.state.getUpgradeNextCost(spec.key);
      const isMax = nextCost === null;
      const canAfford = nextCost !== null && this.state.money >= nextCost;

      const totalSteps = spec.maxLevel - spec.minLevel;
      const filledSteps = lvl - spec.minLevel;
      let pipsHtml = '';
      for (let p = 0; p < totalSteps; p++) {
        pipsHtml += `<div class="upg-pip ${p < filledSteps ? 'filled' : ''}"></div>`;
      }

      const title = en ? spec.titleEn : spec.title;
      const desc = en ? spec.descriptionEn : spec.description;

      const card = document.createElement('div');
      card.className = 'upgrade-card';
      card.innerHTML = `
        <div>
          <div class="upg-top">
            <div class="upg-title">${spec.icon} ${title}</div>
            <span class="upg-lvl">${en ? 'Lv.' : 'Niv.'} ${lvl}/${spec.maxLevel}</span>
          </div>
          <div class="upg-desc">${desc}</div>
          <div class="upg-stat">${spec.statFormatter(lvl, this.state.lang)}</div>
          <div class="upg-pips">${pipsHtml}</div>
        </div>
        <button class="action-btn ${isMax ? 'subtle-btn' : 'gold-btn'}" ${isMax || !canAfford ? 'disabled' : ''}>
          ${isMax ? s.upgMax : `${s.upgBuy} (${nextCost} €)`}
        </button>
      `;

      if (!isMax) {
        card.querySelector('button')!.addEventListener('click', () => {
          this.handleBuyUpgrade(spec.key, title);
        });
      }
      upgGrid.appendChild(card);
    }

    // 2 Deckhand Fishermen (Maître d'Équipage removed as requested!)
    const crewPanel = document.getElementById('garage-crew-panel')!;
    const crewCount = this.state.upgrades.crew;
    const crewCost = this.state.getUpgradeNextCost('crew');
    const sailors = en
      ? [
          {
            name: 'Yannick Le Goff',
            role: 'Portside Deckhand',
            bonus: 'Fishes automatically (~1 catch / 36s) when boat slows or anchors.'
          },
          {
            name: 'Loïc Kermadec',
            role: 'Starboard Deckhand',
            bonus: 'Doubles passive crew catches (~1 catch / 18s) into the hold.'
          }
        ]
      : [
          {
            name: 'Yannick Le Goff',
            role: 'Matelot Bâbord',
            bonus: 'Pêche automatiquement (~1 prise / 36s) à faible allure ou à l’arrêt.'
          },
          {
            name: 'Loïc Kermadec',
            role: 'Matelot Tribord',
            bonus: 'Double la cadence des prises en cale (~1 prise / 18s).'
          }
        ];

    crewPanel.innerHTML = `
      <div class="upgrades-grid">
        ${sailors
          .map((sailor, idx) => {
            const hired = idx < crewCount;
            const isNext = idx === crewCount;
            return `
              <div class="upgrade-card">
                <div>
                  <div class="upg-top">
                    <div class="upg-title">👷 ${sailor.name}</div>
                    <span class="upg-lvl">${hired ? s.crewAboard : s.crewAvail}</span>
                  </div>
                  <div class="upg-stat">${sailor.role}</div>
                  <div class="upg-desc">${sailor.bonus}</div>
                </div>
                ${
                  hired
                    ? `<button class="action-btn subtle-btn" disabled>${s.crewOnDuty}</button>`
                    : isNext && crewCost !== null
                      ? `<button class="action-btn gold-btn" id="btn-hire-next" ${this.state.money < crewCost ? 'disabled' : ''}>${s.crewHire} (${crewCost} €)</button>`
                      : `<button class="action-btn subtle-btn" disabled>${s.crewPrevFirst}</button>`
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    const hireBtn = document.getElementById('btn-hire-next');
    if (hireBtn) {
      hireBtn.addEventListener('click', () =>
        this.handleBuyUpgrade('crew', en ? 'Deckhand' : 'Marin-Pêcheur')
      );
    }
  }

  private renderGuildModal(): void {
    const s = t(this.state.lang);
    const n = this.state.pirateNecklaces;
    const pairs = Math.floor(n / 2);
    const totalEuros = pairs * 50;

    document.getElementById('guild-necklace-count')!.textContent = `${n} 📿`;
    const pairBtn = document.getElementById('btn-guild-trade-pair') as HTMLButtonElement;
    const allBtn = document.getElementById('btn-guild-trade-all') as HTMLButtonElement;

    pairBtn.disabled = pairs < 1;
    allBtn.disabled = pairs < 1;
    allBtn.textContent = pairs > 0 ? `${s.guildTradeAll} (+${totalEuros} €)` : s.guildTradeAll;
  }

  private renderQuestPanel(): void {
    const en = this.state.lang === 'en';
    const qPanel = document.getElementById('quest-panel')!;
    const caughtCount = this.state.getTotalFishCaughtCount();
    const upgCount = this.state.getTotalUpgradesBought();
    const speciesCount = Object.keys(this.state.discoveredSpecies).length;
    const hasCarbine = !this.state.rifleOnDeck || this.state.hasRifleInInventory();
    const hasCrewOrNets = this.state.upgrades.nets >= 1 || this.state.upgrades.crew >= 1;
    const hasPelagic = this.state.hasCaughtDeepSeaPelagic();
    const hasLeviathan = this.state.hasCaughtGoldenLeviathan();
    const npcDone = this.state.getCompletedNpcQuestsCount();
    const seaExpDone = this.state.getCompletedSeaExpeditionsCount();

    const stages = [
      {
        num: 1,
        title: en ? '1. First Scales' : '1. Premières Écailles',
        reward: '+75 €',
        checks: [
          { label: en ? `Catch 3 fish (${Math.min(3, caughtCount)}/3)` : `Pêcher 3 poissons (${Math.min(3, caughtCount)}/3)`, ok: caughtCount >= 3 },
          { label: en ? `Earn 40 € (${Math.min(40, this.state.totalEarned)}/40 €)` : `Gagner 40 € (${Math.min(40, this.state.totalEarned)}/40 €)`, ok: this.state.totalEarned >= 40 }
        ]
      },
      {
        num: 2,
        title: en ? '2. Armed for the Deep' : '2. Armé pour le Large',
        reward: '+160 €',
        checks: [
          { label: en ? 'Take Carbine from boat rack' : 'Prendre la Carabine sur le pont', ok: hasCarbine },
          {
            label: en
              ? `Buy 2 upgrades at The Garage — Emerald Atoll (${Math.min(2, upgCount)}/2)`
              : `Acheter 2 améliorations au Garage — Île d'Émeraude (${Math.min(2, upgCount)}/2)`,
            ok: upgCount >= 2
          }
        ]
      },
      {
        num: 3,
        title: en ? '3. Island Folk & Missions' : '3. Habitants de Sainte-Marie',
        reward: '+240 €',
        checks: [
          {
            label: en
              ? `Complete 1 island NPC quest — Barnaby, Heloise or Chef (${Math.min(1, npcDone)}/1)`
              : `Accomplir 1 quête de PNJ sur l'île — Barnabé, Héloïse ou Chef (${Math.min(1, npcDone)}/1)`,
            ok: npcDone >= 1
          }
        ]
      },
      {
        num: 4,
        title: en ? '4. Scourge of Pirates' : '4. Chasseur de Pirates',
        reward: '+320 €',
        checks: [
          { label: en ? `Defeat 3 pirates (${Math.min(3, this.state.piratesDefeated)}/3)` : `Éliminer 3 pirates (${Math.min(3, this.state.piratesDefeated)}/3)`, ok: this.state.piratesDefeated >= 3 },
          { label: en ? `Discover 4 fish species (${Math.min(4, speciesCount)}/4)` : `Découvrir 4 espèces (${Math.min(4, speciesCount)}/4)`, ok: speciesCount >= 4 }
        ]
      },
      {
        num: 5,
        title: en ? '5. Explorer of the Archipelago' : '5. Explorateur des Mers',
        reward: '+480 €',
        checks: [
          {
            label: en
              ? `Complete 2 Sea Map [M] expeditions — Treasures or Mysteries (${Math.min(2, seaExpDone)}/2)`
              : `Mener 2 expéditions via la Carte [M] — Trésors ou Enquêtes (${Math.min(2, seaExpDone)}/2)`,
            ok: seaExpDone >= 2
          }
        ]
      },
      {
        num: 6,
        title: en ? '6. High-Seas Captain' : '6. Capitaine Hauturier',
        reward: '+650 €',
        checks: [
          { label: en ? 'Install Nets or Hire a Deckhand' : 'Installer des Filets ou recruter 1 Marin', ok: hasCrewOrNets },
          { label: en ? 'Catch a Deep-Sea Fish (Cod, Angler, Tuna, Swordfish)' : 'Pêcher un gros poisson du large (Cabillaud, Lotte, Thon, Espadon)', ok: hasPelagic }
        ]
      },
      {
        num: 7,
        title: en ? '7. Hero of the Harbor' : '7. Héros de l’Archipel',
        reward: '+950 €',
        checks: [
          { label: en ? `Complete 5 NPC quests (${Math.min(5, npcDone)}/5)` : `Accomplir 5 quêtes de PNJ (${Math.min(5, npcDone)}/5)`, ok: npcDone >= 5 },
          { label: en ? `Defeat 6 pirates (${Math.min(6, this.state.piratesDefeated)}/6)` : `Éliminer 6 pirates (${Math.min(6, this.state.piratesDefeated)}/6)`, ok: this.state.piratesDefeated >= 6 }
        ]
      },
      {
        num: 8,
        title: en ? '8. Legend of Saint-Mary (Final Goal)' : '8. Légende de Sainte-Marie (But Final)',
        reward: '+2000 € 👑',
        checks: [
          {
            label: this.state.isGoldenLeviathanUnlocked()
              ? en
                ? '👑 Catch the Golden Leviathan (Secret coordinates marked on Map [M])'
                : "👑 Pêcher le Léviathan d'Or (Position secrète marquée sur votre Carte [M])"
              : en
                ? '👑 Catch the Golden Leviathan (Complete all 4 of Chef Auguste’s orders to reveal its secret spot)'
                : "👑 Pêcher le Léviathan d'Or (Terminez les 4 commandes du Chef Auguste pour révéler sa position)",
            ok: hasLeviathan
          },
          {
            label: en ? '🏰 Build the Captain’s Seaside Manor (2000 €)' : '🏰 Construire le Manoir du Capitaine sur l’île (2000 €)',
            ok: this.state.manorBuilt
          }
        ]
      }
    ];

    const canBuyManor = !this.state.manorBuilt && this.state.money >= GameStateManager.MANOR_COST;

    qPanel.innerHTML = `
      <div class="quest-list">
        ${stages
          .map((st) => {
            const isDone = this.state.questStage > st.num;
            const isCurr = this.state.questStage === st.num;
            return `
              <div class="quest-step-card ${isDone ? 'completed' : isCurr ? 'current' : ''}">
                <div>
                  <div class="upg-title">${isDone ? '✅ ' : isCurr ? '🎯 ' : '🔒 '}${st.title}</div>
                  <div class="quest-checks">
                    ${st.checks
                      .map((c) => `<span class="q-check ${c.ok || isDone ? 'done' : ''}">${c.ok || isDone ? '✓' : '○'} ${c.label}</span>`)
                      .join('')}
                  </div>
                </div>
                <div style="display:flex;align-items:center;gap:10px;">
                  ${
                    st.num === 8 && !this.state.manorBuilt
                      ? `<button class="action-btn gold-btn" id="btn-menu-build-manor" ${canBuyManor ? '' : 'disabled'}>${en ? '🏰 Build Manor (2000 €)' : '🏰 Bâtir Manoir (2000 €)'}</button>`
                      : ''
                  }
                  <span class="upg-lvl">${isDone ? (en ? 'Completed' : 'Accompli') : st.reward}</span>
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    const manorBtn = document.getElementById('btn-menu-build-manor');
    if (manorBtn) {
      manorBtn.addEventListener('click', () => {
        this.onBuildManorRequested?.();
        this.renderEscapeModal();
      });
    }
  }

  private handleBuyUpgrade(key: keyof UpgradeLevels, label: string): void {
    if (this.state.buyUpgrade(key)) {
      if (key === 'rifle') {
        this.rifle.syncAmmoCapacityOnUpgrade();
      }
      this.sound.playCashRegister();
      this.onUpgradesChanged?.();
      if (!this.garageModalEl.classList.contains('hidden')) {
        this.renderGarageModal();
      }
      if (!this.escapeModalEl.classList.contains('hidden')) {
        this.renderEscapeModal();
      }
      this.showToast(`✓ ${label}`, 'gold');
    }
  }

  public updateFrame(dt: number, camera: THREE.PerspectiveCamera): void {
    const s = t(this.state.lang);

    // 10 HP Player Bar & 20s Regen Indicator
    const hpPct = (this.state.playerHp / this.state.maxHp) * 100;
    this.hpFillEl.style.width = `${hpPct.toFixed(1)}%`;
    this.hpTextEl.textContent = `${Math.ceil(this.state.playerHp)}/${this.state.maxHp}`;
    const isRegenerating = this.state.playerHp < this.state.maxHp && this.state.timeSinceLastHit >= 20.0;
    this.hpPillEl.classList.toggle('regen', isRegenerating);

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer -= dt;
      if (this.damageFlashTimer <= 0) this.damageOverlayEl.classList.add('hidden');
    }

    if (this.catchCardTimer > 0) {
      this.catchCardTimer -= dt;
      if (this.catchCardTimer <= 0) this.catchCardEl.classList.add('hidden');
    }

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarkerEl.classList.add('hidden');
    }

    this.swimOverlayEl.classList.toggle('hidden', !(this.player.mode === 'CHARACTER' && this.player.isSwimming));

    // Compass & Port / Pirate indicator
    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const bearingRad = Math.atan2(camDir.x, -camDir.z);
    const bearingDeg = ((THREE.MathUtils.radToDeg(bearingRad) % 360) + 360) % 360;

    const pxOffset = -(bearingDeg / 360) * 432 - 432 + 152;
    this.compassStripEl.style.transform = `translateX(${pxOffset.toFixed(1)}px)`;

    const refPos = this.player.mode === 'BOAT' ? this.boat.position : this.player.worldPos;
    const distPort = Math.round(Math.hypot(refPos.x - 0, refPos.z - -65));
    const cardLabel = s.cardinals[Math.round(bearingDeg / 45) % 8];
    const pirateCount = this.pirates.getActivePirateThreatCount();
    const pirateSuffix = pirateCount > 0 ? ` • ${s.pirateDanger} (${pirateCount})` : '';
    this.compassSubEl.textContent = `${String(Math.round(bearingDeg)).padStart(3, '0')}° ${cardLabel} • ${s.compassPort} ${distPort}m${pirateSuffix}`;

    const modeKey = `${this.state.lang}-${this.player.mode}-${this.player.isSwimming}`;
    if (modeKey !== this.lastModeRendered) {
      this.lastModeRendered = modeKey;
      this.updateControlsAndModeDisplay();
      this.syncHeldViewModel();
    }

    if (this.player.mode === 'BOAT') {
      const knots = this.boat.getKnots();
      this.knotsEl.textContent = knots.toFixed(1);
      this.kmhEl.textContent = `${Math.round(knots * 1.852)} km/h`;

      const th = this.boat.throttle;
      if (th >= 0.02) {
        this.throttleBarEl.style.bottom = '24%';
        this.throttleBarEl.style.height = `${(th * 74).toFixed(0)}%`;
        this.throttleBarEl.style.background = '#34d399';
        this.throttleTextEl.textContent = `${s.throttleFwd} ${Math.round(th * 100)}%`;
      } else if (th <= -0.02) {
        const revH = (Math.abs(th) / 0.45) * 22;
        this.throttleBarEl.style.bottom = `${(24 - revH).toFixed(0)}%`;
        this.throttleBarEl.style.height = `${revH.toFixed(0)}%`;
        this.throttleBarEl.style.background = '#fb7185';
        this.throttleTextEl.textContent = s.throttleRev;
      } else {
        this.throttleBarEl.style.height = '0%';
        this.throttleTextEl.textContent = s.throttleStop;
      }
    }

    this.updateInteractionPrompt();
    this.updateFishingHud();
    this.updateRifleHud();
  }

  private updateControlsAndModeDisplay(): void {
    const s = t(this.state.lang);
    if (this.player.mode === 'BOAT') {
      this.boatHudEl.classList.remove('hidden');
      this.invHudEl.classList.add('hidden');
      this.reticleEl.classList.add('hidden');
      this.controlsHudEl.innerHTML = s.quickHintBoat;
    } else if (this.player.mode === 'TRANSITION') {
      this.promptEl.classList.add('hidden');
    } else {
      this.boatHudEl.classList.add('hidden');
      this.invHudEl.classList.remove('hidden');
      this.reticleEl.classList.remove('hidden');
      this.controlsHudEl.innerHTML = s.quickHintChar;
    }
  }

  private updateInteractionPrompt(): void {
    if (
      this.player.mode === 'TRANSITION' ||
      this.isAnyModalOpen() ||
      this.fishing.isBusyFishing() ||
      this.rifle.adsAmount > 0.45
    ) {
      this.promptEl.classList.add('hidden');
      return;
    }

    // Offshore Treasure Chest / Mystery Site prompt works in BOTH Boat and Character modes!
    const seaPrompt = this.quests.getNearbySeaSitePrompt(this.state.lang);
    if (seaPrompt) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = seaPrompt;
      this.promptEl.classList.remove('hidden');
      return;
    }

    if (this.player.mode !== 'CHARACTER') {
      this.promptEl.classList.add('hidden');
      return;
    }
    const s = t(this.state.lang);
    const nearbyNpc = this.quests.getNearbyIslandNpc();

    if (nearbyNpc) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = this.quests.getNpcPromptLabel(nearbyNpc, this.state.lang);
      this.promptEl.classList.remove('hidden');
    } else if (this.player.isNearFishMarket()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = s.promptMarket;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.isNearGarage()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = s.promptGarage;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.isNearSeaGuild()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = s.promptGuild;
      this.promptEl.classList.remove('hidden');
    } else if (!this.state.manorBuilt && this.player.isNearManorSite()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = s.promptBuildManor;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.isNearRifleRack()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = this.state.rifleOnDeck ? s.promptTakeRifle : s.promptStoreRifle;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.isNearBoatHold()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = `${s.promptHold} (${this.state.boatHold.length}/${this.state.getBoatHoldCapacity()})`;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.canDisembarkOntoPier()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = s.promptDisembark;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.isNearHelm()) {
      this.promptKeyEl.textContent = 'F';
      this.promptTextEl.textContent = s.promptHelm;
      this.promptEl.classList.remove('hidden');
    } else if (this.player.canBoardBoatFromOutside()) {
      this.promptKeyEl.textContent = 'E';
      this.promptTextEl.textContent = s.promptBoard;
      this.promptEl.classList.remove('hidden');
    } else {
      this.promptEl.classList.add('hidden');
    }
  }

  private updateRifleHud(): void {
    if (!this.rifle.isRifleEquipped() || this.isAnyModalOpen()) {
      this.rifleHudEl.classList.add('hidden');
      return;
    }
    const s = t(this.state.lang);
    this.rifleHudEl.classList.remove('hidden');

    const params = this.rifle.getAnimParams();
    if (params.reloadProgress >= 0) {
      this.rifleStatusTextEl.textContent = s.rifleHudReloading;
      this.rifleStatusTextEl.style.color = '#38bdf8';
      this.rifleReloadTrackEl.classList.remove('hidden');
      this.rifleReloadFillEl.style.width = `${(params.reloadProgress * 100).toFixed(0)}%`;
    } else if (this.rifle.ammoInChamber > 0) {
      const canTopUp = this.rifle.ammoInChamber < this.rifle.getMaxAmmo();
      this.rifleStatusTextEl.textContent = canTopUp
        ? `${this.rifle.ammoInChamber} / ∞ • [R]`
        : `${this.rifle.ammoInChamber} / ∞`;
      this.rifleStatusTextEl.style.color = '#34d399';
      this.rifleReloadTrackEl.classList.add('hidden');
    } else {
      this.rifleStatusTextEl.textContent = s.rifleHudEmpty;
      this.rifleStatusTextEl.style.color = '#fbbf24';
      this.rifleReloadTrackEl.classList.add('hidden');
    }
  }

  private updateFishingHud(): void {
    const ph = this.fishing.phase;
    if (ph === 'IDLE' || this.player.mode !== 'CHARACTER') {
      this.fishingHudEl.classList.add('hidden');
      return;
    }
    const s = t(this.state.lang);

    this.fishingHudEl.classList.remove('hidden');
    this.castBoxEl.classList.toggle('hidden', ph !== 'CHARGING');
    this.biteBoxEl.classList.toggle('hidden', ph !== 'FLYING' && ph !== 'WAITING' && ph !== 'BITE');
    this.reelBoxEl.classList.toggle('hidden', ph !== 'FIGHTING');

    if (ph === 'CHARGING') {
      this.castFillEl.style.width = `${(this.fishing.castPower * 100).toFixed(0)}%`;
    } else if (ph === 'FLYING' || ph === 'WAITING') {
      this.biteBoxEl.classList.remove('bite-now');
      this.biteTextEl.textContent = ph === 'FLYING' ? s.biteFlying : s.biteWaiting;
    } else if (ph === 'BITE') {
      this.biteBoxEl.classList.add('bite-now');
      this.biteTextEl.textContent = s.biteAlert;
    } else if (ph === 'FIGHTING') {
      this.reelDistEl.textContent = `${this.fishing.fishDistance.toFixed(1)} m`;
      this.reelStateEl.textContent = this.fishing.isFishSurging ? s.reelSurge : s.reelFight;

      if (this.fishing.fishPullDir === -1) {
        this.reelDirCueEl.innerHTML = s.reelPullLeft;
      } else if (this.fishing.fishPullDir === 1) {
        this.reelDirCueEl.innerHTML = s.reelPullRight;
      } else {
        this.reelDirCueEl.innerHTML = s.reelCalm;
      }
      this.reelDirCueEl.classList.toggle('danger', this.fishing.uncounteredDanger > 0.12);

      const pct = Math.min(100, Math.max(2, this.fishing.lineTension * 100));
      this.tensionFillEl.style.width = `${pct.toFixed(0)}%`;
      this.staminaFillEl.style.width = `${(this.fishing.fishStamina * 100).toFixed(0)}%`;
    }
  }
}
