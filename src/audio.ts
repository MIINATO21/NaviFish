// Hybrid Audio Engine: Real decoded WAV/MP3 studio samples for combat (rifle shot, reload, body hit, headshot,
// pirate pain screams, death cries, sword slashes, player hurt) + procedural Web Audio ocean surf & diesel engine.

const SOUND_FILES = {
  rifle_shot: '/sounds/rifle_shot.wav',
  rifle_reload: '/sounds/rifle_reload.wav',
  hit_body: '/sounds/hit_body.wav',
  hit_headshot: '/sounds/hit_headshot.mp3',
  pirate_hurt1: '/sounds/pirate_hurt1.wav',
  pirate_hurt2: '/sounds/pirate_hurt2.wav',
  pirate_hurt3: '/sounds/pirate_hurt3.wav',
  pirate_death1: '/sounds/pirate_death1.wav',
  pirate_death2: '/sounds/pirate_death2.wav',
  sword_swing: '/sounds/sword_swing.wav',
  sword_hit: '/sounds/sword_hit.mp3',
  player_hurt: '/sounds/player_hurt.wav'
} as const;

type SoundKey = keyof typeof SOUND_FILES;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private waveGain: GainNode | null = null;
  private initialized = false;
  private lastReelClick = 0;
  private proximityPulseTimer = 0;

  private readonly rawArrays = new Map<SoundKey, ArrayBuffer>();
  private readonly buffers = new Map<SoundKey, AudioBuffer>();
  private decodingStarted = false;

  constructor() {
    // Prefetch raw audio bytes immediately so they decode the instant AudioContext unlocks!
    void this.prefetchSoundBytes();
  }

  private async prefetchSoundBytes(): Promise<void> {
    const entries = Object.entries(SOUND_FILES) as Array<[SoundKey, string]>;
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (res.ok) {
            const arr = await res.arrayBuffer();
            this.rawArrays.set(key, arr);
            if (this.ctx) {
              await this.decodeOne(key, arr);
            }
          }
        } catch {
          // Ignore network errors
        }
      })
    );
  }

  private async decodeOne(key: SoundKey, raw: ArrayBuffer): Promise<void> {
    if (!this.ctx || this.buffers.has(key)) return;
    try {
      const copy = raw.slice(0);
      const audioBuf = await this.ctx.decodeAudioData(copy);
      this.buffers.set(key, audioBuf);
    } catch {
      // Ignore decode failure
    }
  }

  private decodeAllFetched(): void {
    if (this.decodingStarted || !this.ctx) return;
    this.decodingStarted = true;
    this.rawArrays.forEach((arr, key) => {
      void this.decodeOne(key, arr);
    });
  }

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.decodeAllFetched();
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.setupAmbience();
      this.setupEngine();
      this.initialized = true;
      this.decodeAllFetched();
    } catch {
      // Ignore if blocked
    }
  }

  private playSample(key: SoundKey, volume = 0.5, pitchMin = 0.96, pitchMax = 1.04, delaySec = 0): boolean {
    if (!this.ctx) return false;
    const buf = this.buffers.get(key);
    if (!buf) return false;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = pitchMin + Math.random() * (pitchMax - pitchMin);

    const gain = this.ctx.createGain();
    gain.gain.value = volume;

    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(this.ctx.currentTime + delaySec);
    return true;
  }

  private setupAmbience(): void {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;

    this.waveGain = this.ctx.createGain();
    this.waveGain.gain.value = 0.05;

    noise.connect(filter);
    filter.connect(this.waveGain);
    this.waveGain.connect(this.ctx.destination);
    noise.start();
  }

  private setupEngine(): void {
    if (!this.ctx) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 34;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 17;

    const lowpass = this.ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 130;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc.connect(lowpass);
    this.engineSubOsc.connect(lowpass);
    lowpass.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);

    this.engineOsc.start();
    this.engineSubOsc.start();
  }

  public updateEngine(throttleAbs: number, isBoatActive: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc) return;
    const targetGain = isBoatActive ? 0.02 + throttleAbs * 0.045 : throttleAbs > 0.02 ? 0.012 : 0.004;
    const freq = 28 + throttleAbs * 44;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.12);
    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.1);
    this.engineSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.1);
  }

  public playSplash(intensity = 1.0): void {
    if (!this.ctx) return;
    const dur = 0.28 + intensity * 0.22;
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const bandpass = this.ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(900, this.ctx.currentTime);
    bandpass.frequency.exponentialRampToValueAtTime(280, this.ctx.currentTime + dur);
    bandpass.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(0.26, 0.11 * intensity);

    src.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public playCastWhoosh(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(580, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.26);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  public playBiteAlert(): void {
    if (!this.ctx) return;
    this.playSplash(1.4);
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(740, now + 0.09);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  public playReelTick(tension: number): void {
    if (!this.ctx) return;
    const nowMs = performance.now();
    const interval = Math.max(42, 95 - tension * 45);
    if (nowMs - this.lastReelClick < interval) return;
    this.lastReelClick = nowMs;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(900 + tension * 500, now);
    gain.gain.setValueAtTime(0.024, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  public playCatchFanfare(): void {
    if (!this.ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + idx * 0.075;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.09, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  public playCashRegister(): void {
    if (!this.ctx) return;
    const notes = [880, 1174.66, 1567.98];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.11, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(start);
      osc.stop(start + 0.26);
    });
  }

  // === REAL COMBAT & WEAPON SOUND EFFECTS ===

  public playRifleShot(): void {
    if (this.playSample('rifle_shot', 0.58, 0.96, 1.04)) return;
    // Fallback if buffer not yet decoded
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    const sGain = this.ctx.createGain();
    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(160, now);
    sub.frequency.exponentialRampToValueAtTime(35, now + 0.2);
    sGain.gain.setValueAtTime(0.35, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    sub.connect(sGain);
    sGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.23);
  }

  public playRifleReloadSample(): void {
    this.playSample('rifle_reload', 0.52, 0.98, 1.03);
  }

  public playBoltOpen(): void {
    // Play full mechanical reload sample right at bolt open!
    if (this.playSample('rifle_reload', 0.5, 0.98, 1.03)) return;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.linearRampToValueAtTime(1180, now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playCartridgeInsert(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1350, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.045);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playBoltClose(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(720, now);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /**
   * Real bullet impact into pirate torso + real pirate pain scream!
   */
  public playBulletBodyHitAndScream(died: boolean): void {
    this.playSample('hit_body', 0.72, 0.94, 1.06);
    if (died) {
      const deathKeys: SoundKey[] = ['pirate_death1', 'pirate_death2'];
      const pick = deathKeys[Math.floor(Math.random() * deathKeys.length)];
      this.playSample(pick, 0.68, 0.92, 1.06, 0.04);
    } else {
      const hurtKeys: SoundKey[] = ['pirate_hurt1', 'pirate_hurt2', 'pirate_hurt3'];
      const pick = hurtKeys[Math.floor(Math.random() * hurtKeys.length)];
      this.playSample(pick, 0.72, 0.9, 1.08, 0.03);
    }
  }

  /**
   * Distinct crispy HEADSHOT impact sound + dramatic pirate death scream!
   */
  public playBulletHeadshotAndScream(): void {
    // Layer meaty crunch + unmistakable sharp headshot kill sound + pirate death cry!
    this.playSample('hit_body', 0.55, 1.18, 1.25);
    this.playSample('hit_headshot', 0.78, 0.98, 1.04);
    const deathKeys: SoundKey[] = ['pirate_death1', 'pirate_death2'];
    const pick = deathKeys[Math.floor(Math.random() * deathKeys.length)];
    this.playSample(pick, 0.72, 0.88, 1.02, 0.05);
  }

  /**
   * Pirate sword attack & player hurt feedback!
   */
  public playPirateSwordSlashHit(): void {
    this.playSample('sword_swing', 0.55, 0.95, 1.08);
    this.playSample('sword_hit', 0.65, 0.95, 1.06, 0.06);
    this.playSample('player_hurt', 0.62, 0.95, 1.05, 0.08);
  }

  public playPirateBoardingYell(): void {
    const hurtKeys: SoundKey[] = ['pirate_hurt1', 'pirate_hurt3'];
    const pick = hurtKeys[Math.floor(Math.random() * hurtKeys.length)];
    this.playSample(pick, 0.45, 0.82, 0.9, 0);
  }

  /**
   * Deep, menacing naval war-horn / foghorn + distant cannon rumble when a Pirate Ship spawns!
   */
  public playPirateSpawnHorn(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const dur = 2.15;

    // Ominous minor-second / tritone brass horn chord (D1 + A1 + F2 subtle dissonance)
    const freqs = [55.0, 55.4, 82.41, 110.0];
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(110, now);
    filter.frequency.exponentialRampToValueAtTime(430, now + 0.55);
    filter.frequency.exponentialRampToValueAtTime(95, now + dur);
    filter.Q.value = 2.2;

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.22, now + 0.35);
    masterGain.gain.setValueAtTime(0.2, now + 1.15);
    masterGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    filter.connect(masterGain);
    masterGain.connect(this.ctx.destination);

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f * 0.97, now);
      osc.frequency.linearRampToValueAtTime(f, now + 0.25);
      osc.frequency.linearRampToValueAtTime(f * 0.95, now + dur);
      osc.connect(filter);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    // Distant low cannon boom accent
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now + 0.12);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.85);
    subGain.gain.setValueAtTime(0.28, now + 0.12);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    sub.connect(subGain);
    subGain.connect(this.ctx.destination);
    sub.start(now + 0.12);
    sub.stop(now + 0.92);
  }

  /**
   * Subtle tense war-drum / proximity pulse when pirates are within 52m of the player!
   */
  public updatePirateProximity(dt: number, closestDistMeters: number): void {
    if (!this.ctx || closestDistMeters > 52) {
      this.proximityPulseTimer = Math.min(this.proximityPulseTimer, 0.25);
      return;
    }

    this.proximityPulseTimer -= dt;
    if (this.proximityPulseTimer > 0) return;

    // Proximity factor: 0 at 52m -> 1 at <= 8m
    const prox = Math.min(1, Math.max(0, (52 - closestDistMeters) / 44));
    this.proximityPulseTimer = 2.1 - prox * 1.32; // 2.1s far -> 0.78s very close!

    const now = this.ctx.currentTime;
    const vol = 0.045 + prox * 0.13;

    // Double low war-drum / heartbeat thump (lub-dub)
    const offsets = [0, 0.19];
    offsets.forEach((off, idx) => {
      if (!this.ctx) return;
      const t0 = now + off;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 68 : 54, t0);
      osc.frequency.exponentialRampToValueAtTime(28, t0 + 0.16);
      gain.gain.setValueAtTime(vol * (idx === 0 ? 1.0 : 0.75), t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    });

    // Subtle metallic creak/bell overtone when very close (< 24m)
    if (prox > 0.55) {
      const bell = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bell.type = 'triangle';
      bell.frequency.setValueAtTime(311.13, now); // D#4 tense minor tone
      bGain.gain.setValueAtTime((prox - 0.55) * 0.05, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      bell.connect(bGain);
      bGain.connect(this.ctx.destination);
      bell.start(now);
      bell.stop(now + 0.34);
    }
  }

  /**
   * Crisp metallic steel unsheathe "shing!" when drawing the Sabre [V]!
   */
  public playSabreDraw(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [1950, 2940, 4280];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * 0.84, now);
      osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.16);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.055 / (idx + 1), now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    });
  }

  /**
   * Player Sabre slash: whoosh sample layered with a sharp metallic steel ring!
   */
  public playSabreAttack(): void {
    this.playSample('sword_swing', 0.62, 0.96, 1.08);
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Metallic blade-cut steel ring (inharmonic steel partials + high air slice)
    const partials = [1680, 2540, 3790, 5120];
    partials.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq * 1.08, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, now + 0.19);

      const peak = (0.068 / (i * 0.75 + 1)) * (0.92 + Math.random() * 0.16);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.21);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    });
  }

  /**
   * Lethal 1-hit Sabre strike into a pirate: steel clang + meaty slash + pirate death scream!
   */
  public playSabreKillAndScream(): void {
    this.playSample('sword_hit', 0.78, 0.96, 1.06);
    this.playSample('hit_body', 0.55, 1.02, 1.12, 0.02);
    const deathKeys: SoundKey[] = ['pirate_death1', 'pirate_death2'];
    const pick = deathKeys[Math.floor(Math.random() * deathKeys.length)];
    this.playSample(pick, 0.74, 0.9, 1.04, 0.04);
  }

  public playTargetHit(isBullseye: boolean): void {
    if (isBullseye) {
      this.playSample('hit_headshot', 0.6, 1.05, 1.1);
    } else {
      this.playSample('hit_body', 0.5, 1.1, 1.2);
    }
  }
}
