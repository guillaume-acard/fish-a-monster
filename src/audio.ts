// Bruitages fabriqués avec Web Audio, et une musique de fond lue depuis un fichier.

/** Durées des fondus de la musique, en secondes. */
const FONDU = {
  /** Le fond s'efface vite quand un poisson est ferré, et la musique de combat arrive aussitôt. */
  debutCombat: 0.5,
  /** Après la prise ou la perte, la musique de combat continue encore ce temps-là… */
  resteApresCombat: 4,
  /** …puis elle s'efface pendant que le fond revient. */
  finCombat: 2.5,
  /** Passage du jour à la nuit (et l'inverse). */
  jourNuit: 3,
  /** Quand une musique de jour arrive à sa fin, elle s'efface sur ce temps-là pendant que la suivante arrive. */
  enchainement: 4,
};

/** Les musiques de jour : on commence par l'une d'elles au hasard, puis elles s'enchaînent. */
const MUSIQUES_JOUR = ['island-peace.mp3', 'island-peace-02.mp3', 'island-peace-03.mp3'];

/** Les bruitages enregistrés (dossier public/sounds), et leur niveau par rapport au volume des bruitages. */
const ENREGISTREMENTS = {
  mer: { fichier: 'ocean-waves.mp3', niveau: 0.45 },
  marcheEau: { fichier: 'walking-in-water.mp3', niveau: 0.85 },
  sautPoisson: { fichier: 'fish-jumping.mp3', niveau: 0.9 },
};

interface Piste {
  audio: HTMLAudioElement;
  /** Niveau actuel du fondu, de 0 (muette, en pause) à 1. */
  niveau: number;
  /** Niveau vers lequel on glisse. */
  cible: number;
  /** Vrai tant qu'une demande de lecture est en cours ou a été refusée par le navigateur. */
  bloquee: boolean;
}

export class Sons {
  private ctx: AudioContext | null = null;
  private general: GainNode | null = null;
  /** Volume des bruitages et du bruit de la mer. */
  private volume = 0.6;
  /** Volume de la musique, réglé à part dans les options. */
  private volumeMusique = 0.3;
  private ambiance = false;

  // Musique : les fonds de jour, celui de nuit et une piste de combat. Une piste muette est mise en pause,
  // elle reprend donc plus tard là où elle s'était arrêtée.
  private pistes: { jours: Piste[]; nuit: Piste; combat: Piste } | null = null;
  /** Laquelle des musiques de jour est en cours. */
  private jourActif = 0;
  private fond: 'jour' | 'nuit' = 'jour';
  private combat = false;
  /** Temps restant avant que la musique de combat ne s'efface (0 = pas de fin prévue). */
  private resteCombat = 0;
  private dureeFondu = FONDU.jourNuit;
  private dernierTic = 0;

  // Bruitages enregistrés : la mer en boucle, les pas dans l'eau (une longue prise qu'on ne fait entendre que
  // pendant qu'on marche dans l'eau) et le poisson qui saute.
  private mer: HTMLAudioElement | null = null;
  private marcheEau: HTMLAudioElement | null = null;
  private sautPoissonSon: HTMLAudioElement | null = null;
  /** Niveau actuel du son des pas dans l'eau (0 = en pause). */
  private niveauMarcheEau = 0;
  /** Jusqu'à quand (ms) on considère que le joueur marche encore dans l'eau. */
  private finMarcheEau = 0;
  private forceMarcheEau = 1;

  constructor() {
    // On charge les musiques dès le démarrage et on tente de jouer le fond tout de suite.
    // Si le navigateur refuse (pas encore de clic), reveiller() le relancera.
    try {
      const base = `${import.meta.env.BASE_URL}musique/`;
      const piste = (fichier: string, niveau: number, boucle: boolean): Piste => {
        const audio = new Audio(base + fichier);
        audio.loop = boucle;
        audio.preload = 'auto';
        audio.volume = 0;
        return { audio, niveau, cible: niveau, bloquee: false };
      };
      this.jourActif = Math.floor(Math.random() * MUSIQUES_JOUR.length);
      this.pistes = {
        // Les musiques de jour ne bouclent pas : à la fin de l'une, on passe à une autre.
        jours: MUSIQUES_JOUR.map((fichier, i) => piste(fichier, i === this.jourActif ? 1 : 0, false)),
        nuit: piste('island-peace-night-time.mp3', 0, true),
        combat: piste('island-peace-catch-fish.mp3', 0, true),
      };
      const sons = `${import.meta.env.BASE_URL}sounds/`;
      const enregistrement = (fichier: string, boucle: boolean): HTMLAudioElement => {
        const audio = new Audio(sons + fichier);
        audio.loop = boucle;
        audio.preload = 'auto';
        audio.volume = 0;
        return audio;
      };
      this.mer = enregistrement(ENREGISTREMENTS.mer.fichier, true);
      this.marcheEau = enregistrement(ENREGISTREMENTS.marcheEau.fichier, true);
      this.sautPoissonSon = enregistrement(ENREGISTREMENTS.sautPoisson.fichier, false);
      this.dernierTic = performance.now();
      setInterval(() => this.majMusique(), 50);
      this.majMusique();
    } catch {
      this.pistes = null;
    }
  }

  /** La nuit a sa propre musique de fond : on passe de l'une à l'autre en fondu. */
  definirNuit(nuit: boolean): void {
    const fond = nuit ? 'nuit' : 'jour';
    if (fond === this.fond) return;
    this.fond = fond;
    if (!this.combat) this.dureeFondu = FONDU.jourNuit;
    this.viserPistes();
  }

  /**
   * Musique de combat : elle démarre quand un poisson est ferré. Quand le combat se termine (`false`),
   * elle reste quelques secondes puis s'efface, et le fond reprend là où il s'était arrêté.
   * `toutDeSuite` saute l'attente (retour au menu, par exemple).
   */
  musiqueCombat(actif: boolean, toutDeSuite = false): void {
    if (!this.pistes) return;
    if (actif) {
      this.resteCombat = 0;
      if (this.combat) return;
      this.combat = true;
      this.dureeFondu = FONDU.debutCombat;
      const p = this.pistes.combat;
      // Nouveau combat : la piste repart du début, sauf si elle était encore en train de s'effacer.
      if (p.niveau === 0) p.audio.currentTime = 0;
      this.viserPistes();
    } else if (this.combat) {
      if (toutDeSuite) this.finirCombat();
      else if (this.resteCombat === 0) this.resteCombat = FONDU.resteApresCombat;
    }
  }

  private finirCombat(): void {
    this.combat = false;
    this.resteCombat = 0;
    this.dureeFondu = FONDU.finCombat;
    this.viserPistes();
  }

  private viserPistes(): void {
    if (!this.pistes) return;
    this.pistes.combat.cible = this.combat ? 1 : 0;
    const jour = !this.combat && this.fond === 'jour';
    this.pistes.jours.forEach((p, i) => (p.cible = jour && i === this.jourActif ? 1 : 0));
    this.pistes.nuit.cible = !this.combat && this.fond === 'nuit' ? 1 : 0;
  }

  /** Quand la musique de jour en cours touche à sa fin, une autre prend le relais en fondu, depuis son début. */
  private enchainerJour(): void {
    if (!this.pistes || this.combat || this.fond !== 'jour') return;
    const jours = this.pistes.jours;
    if (jours.length < 2) {
      jours[0].audio.loop = true;
      return;
    }
    const a = jours[this.jourActif].audio;
    const reste = a.duration - a.currentTime; // NaN tant que le fichier n'est pas chargé
    if (!a.ended && !(reste <= FONDU.enchainement)) return;
    // Une autre au hasard (avec deux musiques, c'est forcément l'autre).
    const saut = 1 + Math.floor(Math.random() * (jours.length - 1));
    this.jourActif = (this.jourActif + saut) % jours.length;
    jours[this.jourActif].audio.currentTime = 0;
    this.dureeFondu = FONDU.enchainement;
    this.viserPistes();
  }

  /** Fait avancer les fondus ; appelée toute seule, plusieurs fois par seconde. */
  private majMusique(): void {
    if (!this.pistes) return;
    const maintenant = performance.now();
    const dt = Math.min(0.25, (maintenant - this.dernierTic) / 1000);
    this.dernierTic = maintenant;
    this.majEnregistrements(dt, maintenant);
    if (this.resteCombat > 0) {
      this.resteCombat -= dt;
      if (this.resteCombat <= 0) this.finirCombat();
    }
    this.enchainerJour();
    const pas = dt / this.dureeFondu;
    for (const p of this.toutesLesPistes()) {
      if (p.niveau < p.cible) p.niveau = Math.min(p.cible, p.niveau + pas);
      else if (p.niveau > p.cible) p.niveau = Math.max(p.cible, p.niveau - pas);
      p.audio.volume = Math.min(1, Math.max(0, p.niveau * this.volumeMusique));
      if (p.cible > 0 && p.audio.paused && !p.bloquee) {
        p.bloquee = true;
        p.audio.play().then(
          () => (p.bloquee = false),
          () => {}, // refusé avant le premier clic : reveiller() débloquera
        );
      } else if (p.cible === 0 && p.niveau === 0 && !p.audio.paused) {
        p.audio.pause();
      }
    }
  }

  /** La mer suit le volume des bruitages ; les pas dans l'eau montent et s'effacent en fondu rapide. */
  private majEnregistrements(dt: number, maintenant: number): void {
    if (this.mer) this.mer.volume = Math.min(1, this.volume * ENREGISTREMENTS.mer.niveau);
    const a = this.marcheEau;
    if (!a) return;
    const cible = this.ambiance && maintenant < this.finMarcheEau ? 1 : 0;
    if (this.niveauMarcheEau < cible) this.niveauMarcheEau = Math.min(1, this.niveauMarcheEau + dt / 0.12);
    else if (this.niveauMarcheEau > cible) this.niveauMarcheEau = Math.max(0, this.niveauMarcheEau - dt / 0.4);
    a.volume = Math.min(1, this.niveauMarcheEau * this.forceMarcheEau * this.volume * ENREGISTREMENTS.marcheEau.niveau);
    if (cible > 0 && a.paused) {
      // On reprend à un autre endroit de la prise à chaque fois, pour ne pas toujours entendre le même début.
      if (Number.isFinite(a.duration) && a.duration > 10) a.currentTime = Math.random() * (a.duration - 8);
      void a.play().catch(() => {});
    } else if (cible === 0 && this.niveauMarcheEau === 0 && !a.paused) {
      a.pause();
    }
  }

  private toutesLesPistes(): Piste[] {
    return this.pistes ? [...this.pistes.jours, this.pistes.nuit, this.pistes.combat] : [];
  }

  /** À appeler après un clic ou une touche : les navigateurs interdisent le son avant. */
  reveiller(): void {
    for (const p of this.toutesLesPistes()) if (p.audio.paused) p.bloquee = false;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
        this.general = this.ctx.createGain();
        this.general.gain.value = this.volume;
        this.general.connect(this.ctx.destination);
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.ambiance) this.lancerAmbiance();
  }

  definirVolume(v: number): void {
    this.volume = v;
    if (this.general) this.general.gain.value = v;
  }

  definirVolumeMusique(v: number): void {
    this.volumeMusique = v;
    this.majMusique();
  }

  private note(freq: number, duree: number, type: OscillatorType, vol: number, versFreq?: number, retard = 0): void {
    if (!this.ctx || !this.general) return;
    const t = this.ctx.currentTime + retard;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (versFreq) osc.frequency.exponentialRampToValueAtTime(versFreq, t + duree);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duree);
    osc.connect(gain).connect(this.general);
    osc.start(t);
    osc.stop(t + duree + 0.02);
  }

  private tamponBruit(duree: number): AudioBuffer {
    const ctx = this.ctx!;
    const tampon = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duree), ctx.sampleRate);
    const data = tampon.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return tampon;
  }

  private bruit(duree: number, freq: number, vol: number, versFreq?: number, retard = 0, q = 1): void {
    if (!this.ctx || !this.general) return;
    const t = this.ctx.currentTime + retard;
    const source = this.ctx.createBufferSource();
    source.buffer = this.tamponBruit(duree);
    const filtre = this.ctx.createBiquadFilter();
    filtre.type = 'bandpass';
    filtre.Q.value = q;
    filtre.frequency.setValueAtTime(freq, t);
    if (versFreq) filtre.frequency.exponentialRampToValueAtTime(versFreq, t + duree);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duree);
    source.connect(filtre).connect(gain).connect(this.general);
    source.start(t);
  }

  /** Le bruit de la mer, en boucle. */
  private lancerAmbiance(): void {
    if (!this.mer) return;
    this.mer.volume = Math.min(1, this.volume * ENREGISTREMENTS.mer.niveau);
    this.mer.play().then(
      () => (this.ambiance = true),
      () => {}, // refusé avant le premier clic : reveiller() réessaiera
    );
  }

  lancer(): void {
    this.bruit(0.35, 600, 0.25, 2500);
  }
  plouf(): void {
    this.bruit(0.4, 900, 0.35, 200);
    this.note(300, 0.15, 'sine', 0.15, 90);
  }
  touche(): void {
    this.note(880, 0.1, 'square', 0.12);
    this.note(1175, 0.16, 'square', 0.12, undefined, 0.11);
  }
  /** Un tour de manivelle : le cliquet du moulinet égrène quelques crans serrés, sur un petit ronron de bobine. */
  moulinet(): void {
    const crans = 5;
    const pas = 0.026 + Math.random() * 0.004;
    for (let i = 0; i < crans; i++) {
      const retard = i * pas + Math.random() * 0.004;
      // Le cran : un claquement sec et métallique, jamais deux fois tout à fait le même.
      this.bruit(0.018, 3200 + Math.random() * 900, 0.16, undefined, retard, 6);
      this.note(2100 + Math.random() * 500, 0.012, 'square', 0.022, undefined, retard);
    }
    this.bruit(crans * pas + 0.04, 520, 0.035, 700, 0, 2);
  }
  /**
   * Un pas dans l'eau : tant que les pas se suivent, on fait entendre l'enregistrement de marche dans l'eau
   * (plus fort en courant et quand l'eau est profonde) ; il s'efface dès qu'on s'arrête ou qu'on en sort.
   */
  pasDansEau(court: boolean, fond: number): void {
    this.finMarcheEau = performance.now() + (court ? 480 : 700);
    this.forceMarcheEau = Math.min(1, (court ? 0.8 : 0.55) + fond * 0.25);
  }
  /** Un poisson saute hors de l'eau (ou on l'en sort) : l'enregistrement, plus grave pour un gros poisson. */
  sautPoisson(taille = 1): void {
    if (!this.sautPoissonSon || !this.ambiance) return;
    const son = this.sautPoissonSon.cloneNode() as HTMLAudioElement;
    son.volume = Math.min(1, this.volume * ENREGISTREMENTS.sautPoisson.niveau);
    son.playbackRate = Math.min(1.25, Math.max(0.75, 1.15 - taille * 0.12));
    void son.play().catch(() => {});
  }
  /** On rentre dans quelqu'un : un choc mou, et un petit « ouf ». */
  bousculade(): void {
    this.bruit(0.11, 180, 0.3, 90, 0, 1.2);
    this.note(120, 0.12, 'sine', 0.22, 60);
    this.note(330 + Math.random() * 40, 0.13, 'triangle', 0.07, 210, 0.05);
  }
  /** La canne quitte le dos : elle fend l'air, puis claque dans la main. */
  sortirCanne(): void {
    this.bruit(0.24, 700, 0.14, 2600, 0.08, 1.5);
    this.bruit(0.03, 2400, 0.14, undefined, 0.36, 4);
    this.note(900, 0.04, 'triangle', 0.05, 600, 0.36);
  }
  /** La canne retourne dans le dos : le même souffle à l'envers, et elle se cale d'un coup sourd. */
  rangerCanne(): void {
    this.bruit(0.24, 2400, 0.12, 600, 0.05, 1.5);
    this.bruit(0.05, 500, 0.16, 250, 0.34, 2);
    this.note(260, 0.06, 'sine', 0.07, 150, 0.34);
  }
  tire(): void {
    this.note(180, 0.3, 'sawtooth', 0.12, 110);
  }
  casse(): void {
    this.bruit(0.2, 3000, 0.4, 500);
    this.note(500, 0.3, 'sawtooth', 0.15, 80);
  }
  echappe(): void {
    this.note(400, 0.35, 'triangle', 0.15, 150);
  }
  prise(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.note(f, 0.22, 'triangle', 0.18, undefined, i * 0.1));
  }
  /** Un nouveau badge : une petite fanfare qui monte, et un accord tenu. */
  badge(): void {
    [523, 659, 784].forEach((f, i) => this.note(f, 0.16, 'square', 0.09, undefined, i * 0.11));
    [1047, 1319, 1568].forEach((f) => this.note(f, 0.7, 'triangle', 0.1, undefined, 0.36));
    this.note(2093, 0.5, 'sine', 0.06, undefined, 0.5);
  }
  piece(): void {
    this.note(1319, 0.08, 'square', 0.1);
    this.note(1760, 0.2, 'square', 0.1, undefined, 0.07);
  }
  saut(): void {
    this.note(300, 0.16, 'sine', 0.12, 620);
  }
  atterrissage(): void {
    this.bruit(0.09, 260, 0.18, 120);
  }
  rebond(): void {
    this.note(190, 0.14, 'sine', 0.2, 95);
    this.bruit(0.05, 900, 0.08);
  }
  /** Cri de mouette : deux notes aiguës qui descendent. */
  mouette(): void {
    this.note(1500, 0.18, 'sawtooth', 0.09, 900);
    this.note(1700, 0.22, 'sawtooth', 0.09, 950, 0.2);
  }
  /** Petit écho du sonar quand il repère un banc. */
  echo(): void {
    this.note(1250, 0.12, 'sine', 0.035, 1500);
  }
  bouton(): void {
    this.note(660, 0.06, 'triangle', 0.12);
  }
  refus(): void {
    this.note(160, 0.18, 'square', 0.1);
  }
}
