// Clavier et souris, quel que soit le clavier (AZERTY, QWERTY…).
// - Les déplacements suivent la position des touches (codes physiques) : 'KeyW', 'KeyA', 'KeyS', 'KeyD'
//   sont ZQSD sur un clavier AZERTY et WASD sur un clavier QWERTY. On les lit avec `bas`.
// - Les touches d'action suivent la lettre écrite dessus : `appuye('KeyM')` répond à la touche marquée M,
//   où qu'elle soit sur le clavier.
// - Quelques touches d'action suivent leur position, pour ne jamais tomber sur une touche de déplacement :
//   `appuyePosition('KeyQ')` est la touche à gauche de Z/W (Q en QWERTY, A en AZERTY). `lettreTouche` dit ce qu'elle tape.

/** La lettre (« 'KeyQ' ») que tape une touche, ou son code physique si elle ne tape pas une lettre latine. */
function lettreDe(e: KeyboardEvent): string {
  return e.key.length === 1 && /^[a-z]$/i.test(e.key) ? `Key${e.key.toUpperCase()}` : e.code;
}

/** Ce que tapent les touches lues par leur position : connu dès le départ si le navigateur sait lire le clavier. */
const marche: Record<string, string> = /^fr/i.test(navigator.language)
  ? { KeyW: 'Z', KeyA: 'Q', KeyS: 'S', KeyD: 'D', KeyQ: 'A' }
  : { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D', KeyQ: 'Q' };
type CarteClavier = { get(code: string): string | undefined };
(navigator as unknown as { keyboard?: { getLayoutMap?: () => Promise<CarteClavier> } }).keyboard
  ?.getLayoutMap?.()
  .then((carte) => {
    for (const code of Object.keys(marche)) {
      const lettre = carte.get(code);
      if (lettre && /^[a-z]$/i.test(lettre)) marche[code] = lettre.toUpperCase();
    }
    surClavier();
  })
  .catch(() => {});

let surClavier: () => void = () => {};
/** Appelé quand on apprend quelles lettres tapent les touches lues par leur position. */
export function quandClavierConnu(f: () => void): void {
  surClavier = f;
}

/** Les touches de déplacement telles qu'elles sont écrites sur ce clavier : « ZQSD », « WASD »… */
export function touchesMarche(): string {
  return marche.KeyW + marche.KeyA + marche.KeyS + marche.KeyD;
}

/** La lettre écrite sur une touche lue par sa position (« 'KeyQ' » : Q en QWERTY, A en AZERTY). */
export function lettreTouche(code: string): string {
  return marche[code] ?? code.replace(/^Key/, '');
}

export class Entrees {
  private enfoncees = new Set<string>();
  private appuyees = new Set<string>();
  private appuyeesPosition = new Set<string>();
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
      // (On apprend au passage ce que tapent les touches lues par leur position.)
      const lettre = lettreDe(e);
      if (e.code in marche && lettre !== e.code && lettre.slice(3) !== marche[e.code]) {
        marche[e.code] = lettre.slice(3);
        surClavier();
      }
      if (e.repeat) return;
      this.appuyeesPosition.add(e.code);
      this.enfoncees.add(e.code);
      this.appuyees.add(lettre);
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

  /** La touche est-elle maintenue ? (Par sa position : 'KeyW' est Z en AZERTY, W en QWERTY.) */
  bas(...codes: string[]): boolean {
    return codes.some((c) => this.enfoncees.has(c));
  }

  /** La touche vient-elle d'être enfoncée (pendant cette image) ? (Par sa lettre : 'KeyM' est la touche marquée M.) */
  appuye(...codes: string[]): boolean {
    return codes.some((c) => this.appuyees.has(c));
  }

  /** La touche vient-elle d'être enfoncée ? (Par sa position : 'KeyQ' est Q en QWERTY, A en AZERTY.) */
  appuyePosition(...codes: string[]): boolean {
    return codes.some((c) => this.appuyeesPosition.has(c));
  }

  relacher(): void {
    this.enfoncees.clear();
    this.sourisBas = false;
    this.sourisDroiteBas = false;
  }

  finImage(): void {
    this.appuyees.clear();
    this.appuyeesPosition.clear();
    this.sourisDX = 0;
    this.sourisDY = 0;
    this.clic = false;
    this.clicDroit = false;
  }
}
