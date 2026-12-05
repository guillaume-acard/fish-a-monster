// Multijoueur : les autres pêcheurs, tels qu'on les voit dans le monde. Leur personnage (à pied, en bateau,
// en train de pêcher, dans le hamac), leurs bateaux, leur ligne et leur bouchon, et leur nom au-dessus de la tête.
// On ne reçoit leur position qu'une douzaine de fois par seconde : entre deux, on glisse vers la dernière connue.
import * as THREE from 'three';
import { Bateau, MODELES } from './boats';
import { Joueur, type StyleChapeau } from './player';
import type { EtatJoueur, JoueurDistant } from './reseau';
import { HAMAC, hauteurTerrain } from './world';

/** Les couleurs de chemise des autres pêcheurs (la rouge à carreaux reste celle du joueur). */
const COULEURS = [0x2a9d8f, 0x3a86ff, 0xf4a261, 0x9b5de5, 0xff70a6, 0x4caf50, 0xffd166, 0x577590];

export function couleurJoueur(n: number): string {
  return `#${COULEURS[n % COULEURS.length].toString(16).padStart(6, '0')}`;
}

const tour = (ecart: number) => Math.atan2(Math.sin(ecart), Math.cos(ecart));
const _pointe = new THREE.Vector3();

/** L'étiquette avec le nom du pêcheur, toujours tournée vers la caméra. */
function etiquette(nom: string, couleur: string): THREE.Sprite {
  const toile = document.createElement('canvas');
  toile.width = 512;
  toile.height = 128;
  const c = toile.getContext('2d')!;
  c.font = 'bold 64px "Trebuchet MS", sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const largeur = Math.min(492, c.measureText(nom).width + 56);
  c.fillStyle = 'rgba(11, 33, 61, 0.72)';
  c.beginPath();
  c.roundRect(256 - largeur / 2, 16, largeur, 96, 48);
  c.fill();
  c.lineWidth = 6;
  c.strokeStyle = couleur;
  c.stroke();
  c.fillStyle = '#ffffff';
  c.fillText(nom, 256, 68, 440);
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }));
  sprite.scale.set(2.2, 0.55, 1);
  sprite.renderOrder = 5;
  return sprite;
}

/** Un autre pêcheur : son personnage, ses bateaux, sa ligne. */
class Autre {
  perso: Joueur;
  /** Sa position et son cap tels qu'on les montre (ils glissent vers ceux qu'on a reçus). */
  x = 0;
  y = 0;
  z = 0;
  angle = 0;
  private place = false;
  private phase = 0;
  private elan = 0;
  private course = 0;
  private combat = 0;
  private nom: THREE.Sprite;
  private bateaux = new Map<string, { bateau: Bateau; amarreX: number; amarreZ: number; place: boolean }>();
  private ligne: THREE.Line;
  private bouchon: THREE.Mesh;
  private allure = '';

  constructor(
    private scene: THREE.Scene,
    public joueur: JoueurDistant,
  ) {
    this.perso = new Joueur(scene, { haut: COULEURS[joueur.n % COULEURS.length], motif: undefined });
    this.perso.perso.groupe.visible = false;
    this.nom = etiquette(joueur.nom, couleurJoueur(joueur.n));
    this.nom.visible = false;
    scene.add(this.nom);
    this.ligne = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0xf4f4f4, transparent: true, opacity: 0.75 }),
    );
    this.ligne.frustumCulled = false;
    this.ligne.visible = false;
    this.bouchon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe63946 }));
    this.bouchon.visible = false;
    scene.add(this.ligne, this.bouchon);
  }

  private majBateaux(e: EtatJoueur, dt: number, temps: number): void {
    const vus = new Set<string>();
    for (const [id, x, z, angle, vitesse, phaseRame, braquage] of e.bateaux) {
      vus.add(id);
      let fiche = this.bateaux.get(id);
      if (!fiche) {
        const modele = MODELES.find((m) => m.id === id);
        if (!modele) continue;
        const bateau = new Bateau(modele);
        // (Un bateau tout neuf est à sa place au ponton : on la retient.)
        fiche = { bateau, amarreX: bateau.x, amarreZ: bateau.z, place: false };
        this.bateaux.set(id, fiche);
        this.scene.add(bateau.groupe);
      }
      const b = fiche.bateau;
      const k = fiche.place ? Math.min(1, dt * 10) : 1;
      fiche.place = true;
      b.x += (x - b.x) * k;
      b.z += (z - b.z) * k;
      b.angle += tour(angle - b.angle) * k;
      b.vitesse = vitesse;
      b.phaseRame += (phaseRame - b.phaseRame) * k;
      b.braquage += (braquage - b.braquage) * k;
      // Au ponton, les bateaux de tout le monde sont amarrés au même endroit : on ne montre que les siens,
      // sauf celui dans lequel ce pêcheur se trouve.
      const amarre = Math.hypot(x - fiche.amarreX, z - fiche.amarreZ) < 0.6;
      b.groupe.visible = !amarre || e.bord === id;
      b.maj(temps);
    }
    for (const [id, fiche] of this.bateaux) {
      if (vus.has(id)) continue;
      this.scene.remove(fiche.bateau.groupe);
      this.bateaux.delete(id);
    }
  }

  maj(dt: number, temps: number): void {
    const e = this.joueur.etat;
    const corps = this.perso.perso.groupe;
    if (!e) {
      corps.visible = this.nom.visible = this.ligne.visible = this.bouchon.visible = false;
      return;
    }
    // Son allure : chapeau, canne et lunettes.
    const allure = e.allure.join('|');
    if (allure !== this.allure) {
      this.allure = allure;
      this.perso.definirChapeau(e.allure[0] as StyleChapeau);
      this.perso.definirCanne(e.allure[1], e.allure[2]);
      this.perso.definirLunettes(e.allure[3] === 'pro' ? 'pro' : e.allure[3] === 'simples' ? 'simples' : 'aucune');
      this.perso.definirSac(e.allure[4] ?? 'seau');
    }
    this.majBateaux(e, dt, temps);

    // On glisse vers sa dernière position connue (d'un bond s'il est trop loin : il vient d'arriver, ou de se réveiller).
    const avantX = this.x;
    const avantZ = this.z;
    const loin = !this.place || Math.hypot(e.x - this.x, e.z - this.z) > 12;
    const k = loin ? 1 : Math.min(1, dt * 10);
    this.place = true;
    this.x += (e.x - this.x) * k;
    this.y += (e.y - this.y) * k;
    this.z += (e.z - this.z) * k;
    this.angle += tour(e.a - this.angle) * k;
    const vitesse = loin || dt <= 0 ? 0 : Math.hypot(this.x - avantX, this.z - avantZ) / dt;
    this.combat += ((e.combat ? 1 : 0) - this.combat) * Math.min(1, dt * 5);
    corps.visible = true;

    const bord = e.bord ? this.bateaux.get(e.bord)?.bateau : null;
    let ligne = false;
    if (e.m === 'sieste') {
      this.perso.allonger(HAMAC.x, hauteurTerrain(HAMAC.x, HAMAC.z) + 0.92, HAMAC.z, HAMAC.cap, temps);
    } else if (e.m === 'bateau' && bord) {
      // À son poste dans son bateau : il rame, pagaie ou tient la barre.
      const siege = bord.placePecheur();
      this.perso.sortirCanne(false, true);
      this.perso.poserAuPoste(
        siege.x,
        bord.pontY + bord.groupe.position.y,
        siege.z,
        bord.angle + (bord.poste.type === 'rame' ? Math.PI : 0),
        bord.poste.type,
        bord.phaseRame,
        bord.braquage,
        bord.poignees(),
      );
      this.x = siege.x;
      this.z = siege.z;
    } else if (e.m === 'peche') {
      this.perso.sortirCanne(true, true);
      // Dans un bateau, il est debout à sa place et monte et descend avec lui.
      const siege = bord?.placePecheur();
      if (siege) {
        this.x = siege.x;
        this.z = siege.z;
      }
      this.perso.montrerEnPeche(this.x, bord ? bord.pontY + bord.groupe.position.y : this.y, this.z, this.angle, this.combat, temps);
      if (e.appat) {
        // Sa ligne, de la pointe de la canne jusqu'au bouchon qui danse sur l'eau.
        ligne = true;
        const pointe = this.perso.pointeCanne(_pointe);
        const flotte = 0.03 + 0.03 * Math.sin(temps * 2.3 + this.joueur.n);
        const points = this.ligne.geometry.attributes.position as THREE.BufferAttribute;
        points.setXYZ(0, pointe.x, pointe.y, pointe.z);
        points.setXYZ(1, e.appat[0], flotte, e.appat[1]);
        points.needsUpdate = true;
        this.bouchon.position.set(e.appat[0], flotte, e.appat[1]);
      }
    } else {
      // À pied : ses pas suivent sa vitesse.
      this.perso.sortirCanne(e.canne, true);
      this.elan += ((vitesse > 0.4 ? 1 : 0) - this.elan) * Math.min(1, dt * 10);
      this.course += ((vitesse > 9 ? 1 : 0) - this.course) * Math.min(1, dt * 6);
      this.phase += dt * vitesse * 1.4;
      this.perso.montrerAPied(this.x, this.y, this.z, this.angle, this.phase, this.elan, this.course, temps);
    }
    this.ligne.visible = this.bouchon.visible = ligne;
    this.nom.visible = true;
    this.nom.position.set(corps.position.x, corps.position.y + (e.m === 'sieste' ? 1.3 : 2.45), corps.position.z);
  }

  retirer(): void {
    this.scene.remove(this.perso.perso.groupe, this.nom, this.ligne, this.bouchon);
    for (const fiche of this.bateaux.values()) this.scene.remove(fiche.bateau.groupe);
    this.bateaux.clear();
    this.nom.material.map?.dispose();
    this.nom.material.dispose();
    this.ligne.geometry.dispose();
  }
}

/** Tous les autres pêcheurs de la partie. */
export class Autres {
  private liste = new Map<number, Autre>();

  constructor(private scene: THREE.Scene) {}

  /** `joueurs` : ceux que le serveur connaît en ce moment (ceux qui sont partis disparaissent, les nouveaux arrivent). */
  maj(dt: number, temps: number, joueurs: Map<number, JoueurDistant>): void {
    for (const [n, autre] of this.liste) {
      if (joueurs.get(n) === autre.joueur) continue;
      autre.retirer();
      this.liste.delete(n);
    }
    for (const [n, joueur] of joueurs) {
      let autre = this.liste.get(n);
      if (!autre) {
        autre = new Autre(this.scene, joueur);
        this.liste.set(n, autre);
      }
      autre.maj(dt, temps);
    }
  }

  /** Où sont les autres, pour les cartes. */
  reperes(): { x: number; z: number; nom: string; couleur: string }[] {
    return [...this.liste.values()].filter((a) => a.joueur.etat).map((a) => ({ x: a.x, z: a.z, nom: a.joueur.nom, couleur: couleurJoueur(a.joueur.n) }));
  }

  vider(): void {
    for (const autre of this.liste.values()) autre.retirer();
    this.liste.clear();
  }
}
