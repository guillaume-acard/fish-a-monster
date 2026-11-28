// Clavier et souris. On utilise les codes physiques des touches :
// 'KeyW' est la touche Z d'un clavier AZERTY, 'KeyA' la touche Q.

export class Entrees {
  private enfoncees = new Set<string>();
  private appuyees = new Set<string>();
  sourisDX = 0;
  sourisDY = 0;
  sourisBas = false;
  /** Le bouton droit est-il maintenu ? */
  sourisDroiteBas = false;
  /** Vrai pendant une image quand le bouton gauche vient d'être enfoncé. */
  clic = false;
  clicDroit = false;
  verrouillee = false;
  /** Le jeu veut-il capturer la souris en ce moment ? */
  veutVerrou: () => boolean = () => false;
  surVerrouPerdu: () => void = () => {};

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.enfoncees.add(e.code);
      this.appuyees.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.enfoncees.delete(e.code));
    window.addEventListener('blur', () => this.relacher());

    canvas.addEventListener('mousedown', (e) => {
      if (!this.verrouillee) {
        // Ce clic sert seulement à reprendre la souris.
        if (this.veutVerrou()) this.verrouiller();
        return;
      }
      if (e.button === 0) {
        this.sourisBas = true;
        this.clic = true;
      } else if (e.button === 2) {
        this.sourisDroiteBas = true;
        this.clicDroit = true;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.sourisBas = false;
      else if (e.button === 2) this.sourisDroiteBas = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (!this.verrouillee) return;
      this.sourisDX += e.movementX;
      this.sourisDY += e.movementY;
    });
    document.addEventListener('pointerlockchange', () => {
      const avant = this.verrouillee;
      this.verrouillee = document.pointerLockElement === canvas;
      if (avant && !this.verrouillee) {
        this.relacher();
        this.surVerrouPerdu();
      }
    });
  }

  verrouiller(): void {
    if (this.verrouillee) return;
    try {
      // Le navigateur peut refuser juste après un appui sur Échap : un clic réessaiera.
      const promesse = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      promesse?.catch?.(() => {});
    } catch {
      /* refusé : un clic réessaiera */
    }
  }

  liberer(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** La touche est-elle maintenue ? */
  bas(...codes: string[]): boolean {
    return codes.some((c) => this.enfoncees.has(c));
  }

  /** La touche vient-elle d'être enfoncée (pendant cette image) ? */
  appuye(...codes: string[]): boolean {
    return codes.some((c) => this.appuyees.has(c));
  }

  relacher(): void {
    this.enfoncees.clear();
    this.sourisBas = false;
    this.sourisDroiteBas = false;
  }

  finImage(): void {
    this.appuyees.clear();
    this.sourisDX = 0;
    this.sourisDY = 0;
    this.clic = false;
    this.clicDroit = false;
  }
}
