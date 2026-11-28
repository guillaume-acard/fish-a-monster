// Serveur multijoueur (réseau local) : il tourne dans l'application de celui qui héberge la partie,
// ou tout seul sur une machine :  node electron/serveur.cjs [--dossier chemin] [--nom "Mon île"] [--port 47800]
//
// Ce qu'il tient : l'heure et le jour du monde, la sauvegarde de chaque pêcheur, les échanges entre joueurs,
// les concours de pêche. Il relaie le reste (positions, bancs de poissons) d'un joueur aux autres.
// Les bancs de poissons sont calculés par un des joueurs, « l'arbitre », que le serveur désigne (et remplace
// s'il part ou ne répond plus) : les autres reçoivent ce qu'il calcule.
const { WebSocketServer } = require('ws');
const dgram = require('node:dgram');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT_JEU = 47800;
const PORT_ANNONCE = 47801;
/** Ce qu'un jeu crie sur le réseau pour trouver les parties ouvertes. */
const APPEL = 'FISHER-MONSTER?';
/** À augmenter quand les messages changent : deux versions différentes ne se comprennent pas. */
const PROTOCOLE = 1;

const ID_VALIDE = /^[a-z0-9-]{8,48}$/;
const HEURES_DE_SIESTE = 6;
/** Tout le monde doit s'être couché dans ce délai pour que la nuit passe. */
const DELAI_SIESTE = 30_000;
const DUREE_OFFRE = 60_000;
const DUREE_INSCRIPTIONS = 45_000;
/** Sans nouvelles des bancs pendant ce temps, on change d'arbitre. */
const SILENCE_ARBITRE = 4000;

/** Les règles de concours : comment on compte, et si le plus petit score gagne. */
const REGLES = {
  gros: { nom: 'Le plus gros poisson', inverse: false },
  petit: { nom: 'Le plus petit poisson', inverse: true },
  kilos: { nom: 'Le plus de kilos', inverse: false },
  nombre: { nom: 'Le plus de poissons', inverse: false },
  especes: { nom: 'Le plus d’espèces différentes', inverse: false },
  valeur: { nom: 'La pêche la plus précieuse', inverse: false },
};
const DUREES = [3, 5, 10];
const MISES = [0, 50, 200, 1000];

const entier = (v, max) => (Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0);

/** Les adresses de cette machine sur le réseau local. */
function adressesLocales() {
  const liste = [];
  for (const cartes of Object.values(os.networkInterfaces())) {
    for (const carte of cartes ?? []) if (carte.family === 'IPv4' && !carte.internal) liste.push(carte.address);
  }
  return liste;
}

/**
 * Démarre le serveur. `dossier` : où ranger le monde et les pêcheurs ; `nom` : le nom affiché aux autres.
 * Renvoie le port, les adresses à donner aux amis, et de quoi l'arrêter.
 */
async function demarrer({ dossier, nom = 'Île de pêche', port = PORT_JEU, version = '0' }) {
  const dossierJoueurs = path.join(dossier, 'joueurs');
  await fs.mkdir(dossierJoueurs, { recursive: true });

  // ---------- Ce qui est gardé sur le disque ----------

  /** Écritures à la file, par fichier, et sans jamais laisser un fichier à moitié écrit. */
  const files = new Map();
  function ecrire(fichier, donnees) {
    const texte = JSON.stringify(donnees);
    const suite = (files.get(fichier) ?? Promise.resolve())
      .then(async () => {
        await fs.writeFile(`${fichier}.tmp`, texte, 'utf8');
        await fs.rename(`${fichier}.tmp`, fichier);
      })
      .catch((err) => console.error('[serveur] écriture impossible', fichier, err));
    files.set(fichier, suite);
    return suite;
  }
  async function lire(fichier) {
    try {
      return JSON.parse(await fs.readFile(fichier, 'utf8'));
    } catch {
      return null;
    }
  }

  const fichierMonde = path.join(dossier, 'monde.json');
  const monde = { heure: 8, jour: 1, vent: { angle: 0.8, force: 0.22 }, ...((await lire(fichierMonde)) ?? {}) };
  if (!Number.isFinite(monde.heure) || monde.heure < 0 || monde.heure >= 24) monde.heure = 8;
  if (!Number.isFinite(monde.jour) || monde.jour < 1) monde.jour = 1;

  /** Tous les pêcheurs connus de ce monde (connectés ou non) : identifiant secret -> fiche. */
  const fiches = new Map();
  for (const fichier of await fs.readdir(dossierJoueurs)) {
    if (!fichier.endsWith('.json')) continue;
    const fiche = await lire(path.join(dossierJoueurs, fichier));
    if (fiche && typeof fiche.id === 'string' && ID_VALIDE.test(fiche.id)) fiches.set(fiche.id, fiche);
  }
  const enregistrer = (fiche) => ecrire(path.join(dossierJoueurs, `${fiche.id}.json`), fiche);

  // ---------- Les joueurs connectés ----------

  /** numéro de session -> { n, ws, fiche, etat, dort } */
  const clients = new Map();
  let prochainNumero = 1;
  let arbitre = 0;
  let dernierBancs = Date.now();

  const envoyer = (client, message) => {
    if (client.ws.readyState === 1) client.ws.send(JSON.stringify(message));
  };
  const diffuser = (message, sauf = null) => {
    const texte = JSON.stringify(message);
    for (const c of clients.values()) if (c !== sauf && c.ws.readyState === 1) c.ws.send(texte);
  };
  const clientDe = (id) => [...clients.values()].find((c) => c.fiche.id === id) ?? null;

  /** Ce que tout le monde peut voir d'un pêcheur (pour comparer les statistiques). */
  const profils = () => [...fiches.values()].map((f) => ({ cle: f.cle, nom: f.nom, profil: f.profil ?? null, enLigne: !!clientDe(f.id) }));

  /**
   * Donne (ou reprend) de l'argent et des poissons à un pêcheur. S'il est connecté, c'est son jeu qui
   * l'applique et le sauvegarde ; sinon on l'inscrit directement dans sa sauvegarde.
   */
  function donner(id, gain) {
    const client = clientDe(id);
    if (client) {
      envoyer(client, { t: 'gain', ...gain });
      return;
    }
    const fiche = fiches.get(id);
    if (!fiche?.partie) return;
    fiche.partie.argent = Math.max(0, (fiche.partie.argent ?? 0) + (gain.argent ?? 0));
    if (Array.isArray(fiche.partie.inventaire)) fiche.partie.inventaire.push(...(gain.poissons ?? []));
    void enregistrer(fiche);
  }

  function choisirArbitre() {
    const numeros = [...clients.keys()].sort((a, b) => a - b);
    // Le suivant dans l'ordre d'arrivée (et l'on revient au premier).
    arbitre = numeros.find((n) => n > arbitre) ?? numeros[0] ?? 0;
    dernierBancs = Date.now();
    diffuser({ t: 'arbitre', n: arbitre });
  }

  // ---------- Les échanges ----------

  /** id de l'offre -> { id, de, vers, argent, poissons, demande, fin } (`de` et `vers` : identifiants secrets). */
  const offres = new Map();

  /** L'offre n'aboutit pas : ce qui avait été mis de côté revient à celui qui l'avait proposé. */
  function rendre(offre, raison) {
    if (!offres.delete(offre.id)) return;
    donner(offre.de, { argent: offre.argent, poissons: offre.poissons, motif: 'rendu', texte: raison });
    for (const id of [offre.de, offre.vers]) {
      const client = clientDe(id);
      if (client) envoyer(client, { t: 'offre-fin', id: offre.id });
    }
  }

  // ---------- Les concours ----------

  /** Le concours annoncé ou en cours (un seul à la fois). */
  let concours = null;

  function classement() {
    if (!concours) return [];
    const inverse = REGLES[concours.regle].inverse;
    return [...concours.inscrits.values()]
      .map((i) => ({ cle: i.cle, nom: i.nom, score: i.score, prises: i.prises }))
      .sort((a, b) => {
        // Ceux qui n'ont rien pris sont derniers ; à égalité, le premier arrivé à ce score est devant.
        if (!a.prises !== !b.prises) return a.prises ? -1 : 1;
        if (a.score !== b.score) return inverse ? a.score - b.score : b.score - a.score;
        return concours.inscrits.get(a.cle).quand - concours.inscrits.get(b.cle).quand;
      });
  }

  function etatConcours() {
    if (!concours) return null;
    return {
      regle: concours.regle,
      nomRegle: REGLES[concours.regle].nom,
      duree: concours.duree,
      mise: concours.mise,
      etat: concours.etat,
      createur: concours.createur,
      reste: Math.max(0, concours.fin - Date.now()),
      classement: classement(),
      gagnants: concours.gagnants ?? [],
      pot: concours.mise * concours.inscrits.size,
    };
  }
  const annoncerConcours = () => diffuser({ t: 'concours', concours: etatConcours() });

  function rembourserConcours(raison) {
    if (!concours) return;
    if (concours.mise > 0 && concours.etat !== 'fini') {
      for (const inscrit of concours.inscrits.values()) donner(inscrit.id, { argent: concours.mise, motif: 'rendu', texte: raison });
    }
    concours = null;
  }

  function lancerConcours() {
    concours.etat = 'en-cours';
    concours.fin = Date.now() + concours.duree * 60_000;
    annoncerConcours();
  }

  function finirConcours() {
    const rang = classement();
    const premiers = rang.filter((r) => r.prises && r.score === rang[0].score);
    concours.etat = 'fini';
    concours.gagnants = premiers.map((r) => r.cle);
    const pot = concours.mise * concours.inscrits.size;
    if (!premiers.length) {
      // Personne n'a rien pris : chacun reprend sa mise.
      for (const inscrit of concours.inscrits.values()) {
        if (concours.mise > 0) donner(inscrit.id, { argent: concours.mise, motif: 'rendu', texte: 'Personne n’a rien pris au concours : tu récupères ta mise.' });
      }
    } else {
      const part = Math.floor(pot / premiers.length);
      for (const r of premiers) {
        const inscrit = concours.inscrits.get(r.cle);
        donner(inscrit.id, {
          argent: part,
          motif: 'concours',
          texte: part > 0 ? `Tu as gagné le concours « ${REGLES[concours.regle].nom} » : tu remportes la cagnotte !` : `Tu as gagné le concours « ${REGLES[concours.regle].nom} » !`,
        });
      }
    }
    concours.fin = Date.now() + 30_000; // le podium reste affiché un moment
    annoncerConcours();
  }

  function compterPrise(client, prise) {
    if (!concours || concours.etat !== 'en-cours') return;
    const inscrit = concours.inscrits.get(client.fiche.cle);
    if (!inscrit) return;
    const poids = Number(prise.poids);
    const prix = Number(prise.prix);
    if (!Number.isFinite(poids) || poids <= 0 || typeof prise.id !== 'string') return;
    const avant = inscrit.score;
    inscrit.especes.add(prise.id);
    switch (concours.regle) {
      case 'gros':
        inscrit.score = Math.max(inscrit.score, poids);
        break;
      case 'petit':
        inscrit.score = inscrit.prises ? Math.min(inscrit.score, poids) : poids;
        break;
      case 'kilos':
        inscrit.score += poids;
        break;
      case 'nombre':
        inscrit.score += 1;
        break;
      case 'especes':
        inscrit.score = inscrit.especes.size;
        break;
      case 'valeur':
        inscrit.score += Number.isFinite(prix) ? Math.max(0, prix) : 0;
        break;
    }
    inscrit.prises++;
    if (inscrit.score !== avant || inscrit.prises === 1) inscrit.quand = Date.now();
    annoncerConcours();
  }

  // ---------- Les messages ----------

  function recevoir(client, m) {
    switch (m.t) {
      case 'etat':
        // Où il est et ce qu'il fait : on le garde (pour ceux qui arriveront) et on le montre aux autres.
        client.etat = m.e;
        diffuser({ t: 'etat', n: client.n, e: m.e }, client);
        break;

      case 'partie': {
        if (!m.partie || typeof m.partie !== 'object' || typeof m.partie.argent !== 'number') break;
        client.fiche.partie = m.partie;
        if (m.profil && typeof m.profil === 'object') client.fiche.profil = m.profil;
        if (typeof m.partie.nom === 'string' && m.partie.nom.trim()) client.fiche.nom = m.partie.nom.trim().slice(0, 20);
        void enregistrer(client.fiche);
        diffuser({ t: 'profils', profils: profils() });
        break;
      }

      case 'bancs':
        // Seul l'arbitre fait foi ; son vent est aussi celui du monde.
        if (client.n !== arbitre) break;
        dernierBancs = Date.now();
        if (m.vent && Number.isFinite(m.vent.angle) && Number.isFinite(m.vent.force)) monde.vent = { angle: m.vent.angle, force: m.vent.force };
        diffuser(m, client);
        break;

      case 'banc-evt':
        diffuser({ t: 'banc-evt', n: client.n, e: m.e }, client);
        break;

      case 'prise':
        diffuser({ t: 'prise', n: client.n, id: m.id, poids: m.poids, nouveau: !!m.nouveau, record: !!m.record }, client);
        compterPrise(client, m);
        break;

      case 'sieste': {
        client.dort = Date.now();
        const tous = [...clients.values()];
        if (tous.every((c) => Date.now() - c.dort < DELAI_SIESTE)) {
          monde.heure += HEURES_DE_SIESTE;
          if (monde.heure >= 24) {
            monde.heure -= 24;
            monde.jour++;
          }
          for (const c of tous) c.dort = 0;
          diffuser({ t: 'monde', heure: monde.heure, jour: monde.jour, saut: true });
          if (tous.length > 1) diffuser({ t: 'info', texte: `Tout le monde a fait la sieste : ${HEURES_DE_SIESTE} heures ont passé.`, icone: '💤' });
        } else {
          envoyer(client, { t: 'info', texte: 'Les autres pêcheurs ne dorment pas : le temps ne passe pas. Il faut que tout le monde fasse la sieste en même temps.', icone: '💤' });
          diffuser({ t: 'info', texte: `${client.fiche.nom} fait la sieste dans le hamac. Si tout le monde dort dans les 30 secondes, ${HEURES_DE_SIESTE} heures passeront.`, icone: '💤' }, client);
        }
        break;
      }

      case 'offre': {
        const cible = clients.get(m.vers);
        const argent = entier(m.argent, 1e9);
        const demande = entier(m.demande, 1e9);
        const poissons = (Array.isArray(m.poissons) ? m.poissons : [])
          .slice(0, 60)
          .filter((p) => p && typeof p.id === 'string' && Number.isFinite(p.poids) && Number.isFinite(p.prix))
          .map((p) => ({ id: p.id, poids: p.poids, prix: p.prix }));
        const rendreToutDeSuite = (raison) => envoyer(client, { t: 'gain', argent, poissons, motif: 'rendu', texte: raison });
        if (!cible || cible === client) return rendreToutDeSuite('Ce pêcheur n’est plus là : tu récupères ce que tu proposais.');
        if (!argent && !poissons.length) break;
        if ([...offres.values()].some((o) => o.de === client.fiche.id)) return rendreToutDeSuite('Tu as déjà une proposition en attente.');
        const offre = { id: crypto.randomUUID(), de: client.fiche.id, vers: cible.fiche.id, argent, poissons, demande, fin: Date.now() + DUREE_OFFRE };
        offres.set(offre.id, offre);
        envoyer(cible, { t: 'offre', id: offre.id, de: client.n, nom: client.fiche.nom, argent, poissons, demande, reste: DUREE_OFFRE });
        envoyer(client, { t: 'offre-envoyee', id: offre.id, vers: cible.n, nom: cible.fiche.nom, argent, poissons, demande, reste: DUREE_OFFRE });
        break;
      }

      case 'offre-reponse': {
        const offre = offres.get(m.id);
        if (!offre || offre.vers !== client.fiche.id) break;
        if (!m.accepte) {
          rendre(offre, `${client.fiche.nom} a refusé ta proposition : tu récupères ce que tu proposais.`);
          break;
        }
        offres.delete(offre.id);
        const donneur = fiches.get(offre.de);
        envoyer(client, { t: 'gain', argent: offre.argent - offre.demande, poissons: offre.poissons, motif: 'echange', texte: `Échange conclu avec ${donneur?.nom ?? 'un pêcheur'} !` });
        donner(offre.de, { argent: offre.demande, poissons: [], motif: 'echange', texte: `${client.fiche.nom} a accepté ta proposition !` });
        const auteur = clientDe(offre.de);
        if (auteur) envoyer(auteur, { t: 'offre-fin', id: offre.id });
        break;
      }

      case 'offre-annuler': {
        const offre = offres.get(m.id);
        if (offre && offre.de === client.fiche.id) rendre(offre, 'Proposition annulée : tu récupères ce que tu proposais.');
        break;
      }

      case 'concours-creer': {
        if (concours) {
          envoyer(client, { t: 'info', texte: 'Un concours est déjà annoncé ou en cours.', type: 'erreur', icone: '🏆' });
          break;
        }
        if (!REGLES[m.regle] || !DUREES.includes(m.duree) || !MISES.includes(m.mise)) break;
        concours = { regle: m.regle, duree: m.duree, mise: m.mise, etat: 'inscriptions', createur: client.fiche.cle, fin: Date.now() + DUREE_INSCRIPTIONS, inscrits: new Map() };
        inscrire(client);
        diffuser(
          {
            t: 'info',
            texte: `${client.fiche.nom} organise un concours : « ${REGLES[m.regle].nom} », ${m.duree} minutes${m.mise ? `, mise de ${m.mise} pièces` : ''}. Inscris-toi (touche J, onglet Concours) !`,
            icone: '🏆',
          },
          client,
        );
        break;
      }

      case 'concours-inscrire':
        if (concours && concours.etat === 'inscriptions' && !concours.inscrits.has(client.fiche.cle)) inscrire(client);
        break;

      case 'concours-lancer':
        if (concours && concours.etat === 'inscriptions' && concours.createur === client.fiche.cle) lancerConcours();
        break;

      case 'concours-annuler':
        if (concours && concours.etat === 'inscriptions' && concours.createur === client.fiche.cle) {
          rembourserConcours('Le concours est annulé : tu récupères ta mise.');
          diffuser({ t: 'info', texte: 'Le concours est annulé.', icone: '🏆' });
          annoncerConcours();
        }
        break;
    }
  }

  function inscrire(client) {
    concours.inscrits.set(client.fiche.cle, { id: client.fiche.id, cle: client.fiche.cle, nom: client.fiche.nom, score: 0, prises: 0, quand: Date.now(), especes: new Set() });
    // La mise est payée tout de suite ; elle est rendue si le concours n'a pas lieu.
    if (concours.mise > 0) envoyer(client, { t: 'gain', argent: -concours.mise, poissons: [], motif: 'mise', texte: `Tu es inscrit au concours : tu mises ${concours.mise} pièces.` });
    annoncerConcours();
  }

  function accueillir(ws, m) {
    if (m.protocole !== PROTOCOLE || m.version !== version) {
      ws.send(JSON.stringify({ t: 'refus', raison: `Ce serveur utilise la version ${version} du jeu, et toi la version ${m.version}. Il faut la même des deux côtés.` }));
      return null;
    }
    if (typeof m.id !== 'string' || !ID_VALIDE.test(m.id)) {
      ws.send(JSON.stringify({ t: 'refus', raison: 'Identifiant de joueur invalide.' }));
      return null;
    }
    if (clientDe(m.id)) {
      ws.send(JSON.stringify({ t: 'refus', raison: 'Ce pêcheur est déjà connecté à cette partie.' }));
      return null;
    }
    let fiche = fiches.get(m.id);
    if (!fiche) {
      const nomJoueur = (typeof m.nom === 'string' ? m.nom.trim().slice(0, 20) : '') || 'Pêcheur';
      fiche = { id: m.id, cle: crypto.randomBytes(6).toString('hex'), nom: nomJoueur, partie: null, profil: null };
      fiches.set(fiche.id, fiche);
    }
    const client = { n: prochainNumero++, ws, fiche, etat: null, dort: 0 };
    clients.set(client.n, client);
    if (!arbitre || !clients.has(arbitre)) {
      arbitre = client.n;
      dernierBancs = Date.now();
    }
    envoyer(client, {
      t: 'bienvenue',
      moi: client.n,
      cle: fiche.cle,
      serveur: nom,
      nom: fiche.nom,
      partie: fiche.partie,
      monde: { heure: monde.heure, jour: monde.jour, vent: monde.vent },
      arbitre,
      joueurs: [...clients.values()].filter((c) => c !== client).map((c) => ({ n: c.n, cle: c.fiche.cle, nom: c.fiche.nom, etat: c.etat })),
      profils: profils(),
      concours: etatConcours(),
    });
    diffuser({ t: 'arrive', n: client.n, cle: fiche.cle, nom: fiche.nom }, client);
    diffuser({ t: 'profils', profils: profils() }, client);
    return client;
  }

  function partir(client) {
    if (!clients.delete(client.n)) return;
    // Ses propositions lui reviennent ; celles qu'on lui faisait retournent à leur auteur.
    for (const offre of [...offres.values()]) {
      if (offre.de === client.fiche.id) rendre(offre, '');
      else if (offre.vers === client.fiche.id) rendre(offre, `${client.fiche.nom} est parti : tu récupères ce que tu proposais.`);
    }
    diffuser({ t: 'parti', n: client.n });
    diffuser({ t: 'profils', profils: profils() });
    if (client.n === arbitre) choisirArbitre();
  }

  // ---------- Le réseau ----------

  const serveur = new WebSocketServer({ port, maxPayload: 4 * 1024 * 1024 });
  await new Promise((resolve, reject) => {
    serveur.once('listening', resolve);
    serveur.once('error', reject);
  });
  serveur.on('error', (err) => console.error('[serveur]', err));

  serveur.on('connection', (ws) => {
    let client = null;
    ws.vivant = true;
    ws.on('pong', () => (ws.vivant = true));
    ws.on('message', (donnees) => {
      let m;
      try {
        m = JSON.parse(donnees.toString());
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      try {
        if (!client) {
          if (m.t === 'bonjour') client = accueillir(ws, m);
          return;
        }
        recevoir(client, m);
      } catch (err) {
        console.error('[serveur] message', m.t, err);
      }
    });
    ws.on('close', () => client && partir(client));
    ws.on('error', () => {});
  });

  // Pour être trouvé sans taper d'adresse : on répond à ceux qui appellent sur le réseau.
  let annonce = null;
  try {
    annonce = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    annonce.on('error', () => {});
    annonce.on('message', (message, de) => {
      if (message.toString() !== APPEL) return;
      const reponse = JSON.stringify({ jeu: 'fisher-monster', nom, port, joueurs: clients.size, version });
      annonce.send(reponse, de.port, de.address, () => {});
    });
    annonce.bind(PORT_ANNONCE);
  } catch {
    annonce = null;
  }

  // L'horloge du monde, les délais (offres, concours), et la surveillance de l'arbitre et des connexions.
  let dernierTic = Date.now();
  let chronoMonde = 0;
  let chronoSauvegarde = 0;
  let chronoPing = 0;
  const horloge = setInterval(() => {
    const maintenant = Date.now();
    const dt = Math.min(1, (maintenant - dernierTic) / 1000);
    dernierTic = maintenant;
    // Le temps ne passe que s'il y a quelqu'un. Une heure dure 40 secondes le jour, 15 la nuit.
    if (clients.size) {
      const nuit = monde.heure >= 20 || monde.heure < 6;
      monde.heure += dt / (nuit ? 15 : 40);
      if (monde.heure >= 24) {
        monde.heure -= 24;
        monde.jour++;
      }
    }
    chronoMonde += dt;
    if (chronoMonde >= 2) {
      chronoMonde = 0;
      diffuser({ t: 'monde', heure: monde.heure, jour: monde.jour });
    }
    chronoSauvegarde += dt;
    if (chronoSauvegarde >= 15) {
      chronoSauvegarde = 0;
      void ecrire(fichierMonde, monde);
    }
    for (const offre of [...offres.values()]) {
      if (maintenant > offre.fin) rendre(offre, 'Ta proposition est restée sans réponse : tu récupères ce que tu proposais.');
    }
    if (concours && maintenant > concours.fin) {
      if (concours.etat === 'inscriptions') lancerConcours();
      else if (concours.etat === 'en-cours') finirConcours();
      else {
        concours = null;
        annoncerConcours();
      }
    }
    if (clients.size > 1 && maintenant - dernierBancs > SILENCE_ARBITRE) choisirArbitre();
    chronoPing += dt;
    if (chronoPing >= 5) {
      chronoPing = 0;
      for (const ws of serveur.clients) {
        if (!ws.vivant) ws.terminate();
        else {
          ws.vivant = false;
          ws.ping();
        }
      }
    }
  }, 250);

  return {
    port,
    nom,
    adresses: adressesLocales(),
    /** Arrête tout proprement : mises et propositions sont rendues, le monde est enregistré. */
    async arreter() {
      clearInterval(horloge);
      // Celui qui héberge vient souvent de quitter la partie à l'instant : on attend que son départ soit arrivé,
      // pour que ce qui lui revient soit inscrit dans sa sauvegarde et non envoyé à un jeu qui n'écoute plus.
      await new Promise((resolve) => setTimeout(resolve, 250));
      for (const offre of [...offres.values()]) rendre(offre, 'Le serveur s’arrête : tu récupères ce que tu proposais.');
      rembourserConcours('Le serveur s’arrête : tu récupères ta mise.');
      // On laisse aux jeux le temps d'enregistrer ce qu'on vient de leur rendre.
      await new Promise((resolve) => setTimeout(resolve, 300));
      annonce?.close();
      for (const ws of serveur.clients) ws.close(1001, 'arret');
      await new Promise((resolve) => serveur.close(() => resolve()));
      for (const ws of serveur.clients) ws.terminate();
      await ecrire(fichierMonde, monde);
      await Promise.all(files.values());
    },
  };
}

/**
 * Cherche les parties ouvertes sur le réseau local : on appelle, et on écoute les réponses un court instant.
 * Renvoie une liste de { nom, adresse, port, joueurs, version }.
 */
function chercher(duree = 900) {
  return new Promise((resolve) => {
    const trouves = new Map();
    let prise;
    try {
      prise = dgram.createSocket('udp4');
    } catch {
      resolve([]);
      return;
    }
    const finir = () => {
      try {
        prise.close();
      } catch {
        // déjà fermée
      }
      resolve([...trouves.values()]);
    };
    prise.on('error', finir);
    prise.on('message', (message, de) => {
      try {
        const r = JSON.parse(message.toString());
        if (r?.jeu !== 'fisher-monster') return;
        trouves.set(`${de.address}:${r.port}`, { nom: String(r.nom ?? '').slice(0, 40), adresse: de.address, port: Number(r.port), joueurs: Number(r.joueurs) || 0, version: String(r.version ?? '') });
      } catch {
        // pas pour nous
      }
    });
    prise.bind(() => {
      prise.setBroadcast(true);
      const appel = Buffer.from(APPEL);
      // À tout le réseau, à chaque sous-réseau de cette machine, et à cette machine elle-même.
      const cibles = new Set(['255.255.255.255', '127.0.0.1']);
      for (const adresse of adressesLocales()) cibles.add(adresse.replace(/\.\d+$/, '.255'));
      for (const cible of cibles) prise.send(appel, PORT_ANNONCE, cible, () => {});
      setTimeout(finir, duree);
    });
  });
}

module.exports = { demarrer, chercher, adressesLocales, PORT_JEU, PROTOCOLE };

// Lancé tout seul, sans le jeu : un serveur qui reste ouvert tant qu'on ne l'arrête pas (Ctrl+C).
if (require.main === module) {
  const option = (nom, defaut) => {
    const i = process.argv.indexOf(`--${nom}`);
    return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : defaut;
  };
  const { version } = require('../package.json');
  demarrer({
    dossier: path.resolve(option('dossier', 'monde-multijoueur')),
    nom: option('nom', `Île de ${os.hostname()}`),
    port: Number(option('port', PORT_JEU)),
    version,
  })
    .then((s) => {
      console.log(`Fish a Monster ${version} — serveur « ${s.nom} » ouvert.`);
      for (const adresse of s.adresses) console.log(`  Adresse à donner aux joueurs : ${adresse}${s.port === PORT_JEU ? '' : `:${s.port}`}`);
      console.log('Ctrl+C pour arrêter.');
      process.on('SIGINT', () => void s.arreter().then(() => process.exit(0)));
    })
    .catch((err) => {
      console.error(err.code === 'EADDRINUSE' ? 'Ce port est déjà utilisé : un serveur tourne déjà sur cette machine.' : err);
      process.exit(1);
    });
}
