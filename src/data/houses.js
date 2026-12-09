// Une pièce par partie de la présentation.
const roomStyles = [
  { room: 'La salle de lecture', wall: '#e1ddce', floor: '#856448', accent: '#b88142', furniture: '#555f47', decor: 'lecture' },
  { room: 'La petite galerie', wall: '#eee2d0', floor: '#a37953', accent: '#cf9162', furniture: '#5b6060', decor: 'galerie' },
  { room: 'Le petit atelier photo', wall: '#e4ded2', floor: '#745d4c', accent: '#ad8d65', furniture: '#4a6674', decor: 'photo' },
  { room: 'Le cabinet de curiosités', wall: '#e9dbc0', floor: '#76563f', accent: '#b87939', furniture: '#465853', decor: 'curiosites' },
  { room: 'La maison des tissus', wall: '#ecd9d0', floor: '#8b6551', accent: '#bd7277', furniture: '#665977', decor: 'tissus' },
  { room: 'L’atelier d’écriture', wall: '#dce4d8', floor: '#74573e', accent: '#82996d', furniture: '#4b5c50', decor: 'ecriture' },
  { room: 'L’atelier de dessin', wall: '#e1dfd5', floor: '#91694f', accent: '#d19a4e', furniture: '#426d79', decor: 'dessin' },
  { room: 'La véranda fleurie', wall: '#e1e7cf', floor: '#a57b53', accent: '#79975b', furniture: '#4e7160', decor: 'veranda' },
  { room: 'L’atelier de céramique', wall: '#ead7bb', floor: '#956346', accent: '#c66a42', furniture: '#376d66', decor: 'atelier' },
  { room: 'La cuisine bleue', wall: '#d8e6de', floor: '#a27152', accent: '#5c9a9b', furniture: '#355e68', decor: 'cuisine' },
  { room: 'La maison des plantes', wall: '#dce4cf', floor: '#936a49', accent: '#739253', furniture: '#4d6846', decor: 'plantes' },
  { room: 'La petite bibliothèque', wall: '#dce0ca', floor: '#75563f', accent: '#c18b3f', furniture: '#4c5d4c', decor: 'bibliotheque' },
]

const facades = [
  { wallColor: '#d8c7a8', trimColor: '#f3eee4', doorColor: '#3f6670', roofColor: '#6a4a3c', roof: 'flat', floors: 1, shape: 'awning' },
  { wallColor: '#a9b5ae', trimColor: '#f1ece2', doorColor: '#9a5a2c', roofColor: '#3f4a4f', roof: 'gable', floors: 2, shape: 'bay' },
  { wallColor: '#e8e1d3', trimColor: '#f6f2ea', doorColor: '#4a5a3c', roofColor: '#4e7884', roof: 'hip', floors: 1, shape: 'porch' },
  { wallColor: '#c7b49b', trimColor: '#f1ece2', doorColor: '#3f6670', roofColor: '#56705f', roof: 'flat', floors: 2, shape: 'balcony' },
  { wallColor: '#9fb0b3', trimColor: '#f1ece2', doorColor: '#8a4a2a', roofColor: '#5d4a40', roof: 'gable', floors: 1, shape: 'awning' },
  { wallColor: '#c9c3a2', trimColor: '#f3eee4', doorColor: '#7c3326', roofColor: '#4a5d66', roof: 'gable', floors: 2, shape: 'bay' },
  { wallColor: '#e4dac6', trimColor: '#f6f2ea', doorColor: '#4a5a3c', roofColor: '#6a4a3c', roof: 'hip', floors: 1, shape: 'porch' },
  { wallColor: '#b9c4bf', trimColor: '#f1ece2', doorColor: '#9a5a2c', roofColor: '#3f4a4f', roof: 'gable', floors: 2, shape: 'balcony' },
  { wallColor: '#d8c7a8', trimColor: '#f1ece2', doorColor: '#3f6670', roofColor: '#4e7884', roof: 'flat', floors: 1, shape: 'awning' },
  { wallColor: '#a9b5ae', trimColor: '#f3eee4', doorColor: '#8a4a2a', roofColor: '#5d6b73', roof: 'gable', floors: 2, shape: 'bay' },
  { wallColor: '#e8e1d3', trimColor: '#f1ece2', doorColor: '#7c3326', roofColor: '#56705f', roof: 'hip', floors: 1, shape: 'porch' },
  { wallColor: '#c7b49b', trimColor: '#f6f2ea', doorColor: '#3f6670', roofColor: '#4a5d66', roof: 'gable', floors: 2, shape: 'balcony' },
  { wallColor: '#9fb0b3', trimColor: '#f1ece2', doorColor: '#9a5a2c', roofColor: '#6a4a3c', roof: 'flat', floors: 1, shape: 'awning' },
  { wallColor: '#c9c3a2', trimColor: '#f1ece2', doorColor: '#4a5a3c', roofColor: '#4e7884', roof: 'gable', floors: 2, shape: 'bay' },
]

// Contenus des maisons : l'essentiel de chaque partie du dossier, pour une présentation orale.
// Chaque bloc : text (avec **gras**), heading, list (items), question (title + text) ou image.
// Quand l'œuvre a un site à visiter, un clic sur l'image l'ouvre ; sinon le clic agrandit l'image.
const imageLinks = {
  tintin: 'https://www.tintin.com',
  webtoon: 'https://www.webtoons.com/fr/',
  phallaina: 'https://www.francetelevisions.fr/groupe/le-lab/en/programs/phallaina-a-new-kind-of-graphic-novel-37467',
  'the-boat': 'https://www.sbs.com.au/theboat',
  homestuck: 'https://www.homestuck.com',
  monolith: 'https://monolith.nyc',
  'bitmoji-creation': 'https://www.bitmoji.com',
  'sims-creation': 'https://www.ea.com/fr/games/the-sims',
  'inzoi-avatar': 'https://playinzoi.com',
  'inzoi-creation': 'https://playinzoi.com',
  '16personalities': 'https://www.16personalities.com/fr',
  interacty: 'https://interacty.me',
  bdnf: 'https://bdnf.bnf.fr',
  openart: 'https://openart.ai',
}

// Fiche de chaque œuvre, affichée dans le pop-up (clic sur l'image ou sur le chevalet dans la pièce).
// Elle suit ma grille d'analyse : c'est quoi, ce que je remarque, ce que ça m'apporte, les limites.
const workDetails = {
  'art-invisible': {
    book: { ratio: 649 / 1000, color: '#2b2b2b' },
    title: 'L’Art invisible',
    meta: 'Scott McCloud · 1993 · Understanding Comics en version originale',
    about: 'Scott McCloud explique comment marche la BD… en BD. Il se dessine en narrateur, du coup c’est très facile à lire.',
    notice: 'Ce qui m’a marquée, c’est que le lecteur imagine lui-même ce qui se passe entre deux cases. Le blanc entre les cases, c’est là que tout se joue.',
    brings: 'Il dit aussi que plus un visage est simple, plus on s’y reconnaît. Ça m’a beaucoup aidée pour penser les avatars de mon projet.',
    limits: 'Le livre date de 1993, il parle surtout de BD papier.',
  },
  transitions: {
    title: 'Les transitions entre les cases',
    meta: 'Scott McCloud · L’Art invisible',
    about: 'McCloud classe les façons de passer d’une case à l’autre : d’un moment à l’autre, d’une action à l’autre, d’une scène à une autre…',
    notice: 'Plus le saut entre deux cases est grand, plus le lecteur doit imaginer.',
    brings: 'Ça me sert à réfléchir au rythme : ce que je montre, et ce que je laisse deviner.',
  },
  'art-sequentiel': {
    book: { ratio: 670 / 1000, color: '#3b2a1c' },
    title: 'La Bande dessinée, art séquentiel',
    meta: 'Will Eisner · 1985 · Comics and Sequential Art en version originale',
    about: 'Will Eisner, le créateur de The Spirit, appelle la BD un « art séquentiel » : raconter avec une suite d’images.',
    notice: 'Il montre que la taille d’une case change le temps de lecture. Une grande case ralentit, plein de petites cases accélèrent.',
    brings: 'J’ai compris que la mise en page raconte, elle aussi.',
    limits: 'Ses exemples sont pensés pour la page imprimée.',
  },
  'systeme-bd': {
    book: { ratio: 670 / 1000, color: '#a99c84' },
    title: 'Système de la bande dessinée',
    meta: 'Thierry Groensteen · PUF · 1999',
    about: 'Thierry Groensteen étudie comment les cases sont reliées entre elles sur une page.',
    notice: 'Pour lui, des cases éloignées peuvent se répondre, avec une couleur ou un objet qui revient. Il appelle ça le « tressage ».',
    brings: 'Dans une BD perso, un objet ou un lieu pourrait revenir pour relier les souvenirs entre eux.',
    limits: 'Sur un téléphone, quand on lit case par case, on perd cette vue d’ensemble.',
  },
  topffer: {
    title: 'Les histoires en estampes',
    meta: 'Rodolphe Töpffer · XIXe siècle',
    about: 'Rodolphe Töpffer, un Suisse, dessine ses « histoires en estampes » dans les années 1830 : des dessins qui se suivent, avec le texte en dessous. On le considère souvent comme l’inventeur de la BD.',
    notice: 'Son trait est rapide, presque griffonné. Ce qui compte pour lui, c’est que l’histoire avance.',
    brings: 'Pas besoin d’un dessin parfait pour raconter une bonne histoire.',
    book: {
      ratio: 1000 / 677,
      color: '#7a4e2a',
      coverTitle: 'Les Amours de Mr Vieux Bois',
      coverAuthor: 'R. Töpffer',
      coverNote: 'Genève · 1839',
      fit: 'cover',
      credit: 'Les Amours de Mr Vieux Bois, 2e édition, Genève, 1839 · BnF / Gallica, domaine public',
    },
  },
  tintin: {
    book: { ratio: 643 / 1000, color: '#e2762a' },
    title: 'Les Aventures de Tintin',
    meta: 'Hergé · à partir de 1929',
    about: 'Hergé crée Tintin en 1929. Son style, la « ligne claire », ce sont des contours nets et des couleurs en aplat.',
    notice: 'Tout se comprend en un coup d’œil.',
    brings: 'Ça me rappelle que la lisibilité compte, surtout sur un petit écran.',
    limits: 'C’est très propre, parfois un peu froid.',
  },
  maus: {
    book: { ratio: 658 / 1000, color: '#1c1c1c' },
    title: 'Maus',
    meta: 'Art Spiegelman · 1980–1991 · prix Pulitzer spécial 1992',
    about: 'Art Spiegelman raconte l’histoire de son père pendant la Shoah. Les Juifs sont dessinés en souris, les nazis en chats.',
    notice: 'Maus a reçu un prix Pulitzer en 1992, ce qui a beaucoup aidé la BD à être prise au sérieux.',
    brings: 'Ça prouve qu’une BD peut raconter une histoire vraie et très personnelle. C’est ce qui me touche le plus.',
  },
  webtoon: {
    title: 'Le webtoon',
    meta: 'Corée du Sud · début des années 2000',
    about: 'Le webtoon vient de Corée du Sud. Il se lit sur téléphone, en faisant défiler vers le bas, sans pages.',
    notice: 'Les blancs entre les cases deviennent des pauses, et l’auteur s’en sert pour créer du suspense.',
    brings: 'Presque tous les jeunes connaissent ce format, c’est une piste évidente pour mon projet.',
    limits: 'On ne voit plus la page en entier.',
  },
  phallaina: {
    title: 'Phallaina',
    meta: 'Marietta Ren · Small Bang / France Télévisions Nouvelles Écritures · 2016',
    about: 'Phallaina, de Marietta Ren (2016), est une « bande défilée » : on la lit sur téléphone en faisant défiler de gauche à droite, comme un long rouleau.',
    notice: 'On suit Audrey, qui a des visions de cachalots. Il y a du son, et des plans qui bougent à des vitesses différentes.',
    brings: 'Je ne pensais pas que le sens de lecture lui-même pouvait changer.',
    limits: 'On la découvre, mais on ne peut pas la personnaliser.',
  },
  'the-boat': {
    title: 'The Boat',
    meta: 'Matt Huynh d’après Nam Le · SBS · 2015',
    about: 'The Boat (SBS, 2015) raconte la fuite de Mai, une adolescente qui quitte le Vietnam en bateau. C’est adapté d’une nouvelle de Nam Le, avec plus de 200 illustrations peintes à la main par Matt Huynh.',
    notice: 'Avec le bruit des vagues et les images qui bougent, on a vraiment l’impression d’être sur le bateau.',
    brings: 'Le son et l’animation renforcent l’émotion, sans faire oublier le dessin.',
    limits: 'L’histoire est la même pour tout le monde.',
  },
  homestuck: {
    title: 'Homestuck',
    meta: 'Andrew Hussie · 2009–2016',
    about: 'Homestuck (2009–2016) mélange BD, texte, animations, musique et petits passages de jeu.',
    notice: 'Les lecteurs suivaient chaque mise à jour et participaient énormément.',
    brings: 'Ça montre la place que peut prendre une communauté de lecteurs.',
    limits: 'C’est immense, difficile d’y entrer quand on arrive.',
  },
  'building-stories': {
    book: { ratio: 872 / 1000, color: '#2f5d7c', coverTitle: 'Building Stories', coverAuthor: 'Chris Ware' },
    title: 'Building Stories',
    meta: 'Chris Ware · Pantheon Books · 2012',
    about: 'Building Stories, de Chris Ware, c’est une boîte avec 14 livrets, journaux et petits livres sur les habitants d’un immeuble.',
    notice: 'On les lit dans l’ordre qu’on veut.',
    brings: 'Même sur papier, la forme change la façon de lire. Et ça raconte des vies ordinaires par morceaux, un peu comme des souvenirs.',
    limits: 'Ce n’est pas du numérique.',
  },
  bandersnatch: {
    title: 'Black Mirror : Bandersnatch',
    meta: 'Charlie Brooker (scénario), David Slade (réalisation) · Netflix · 2018',
    about: 'Un film interactif de Netflix (2018). Le spectateur fait des choix pour Stefan, un jeune programmeur.',
    notice: 'Au début on choisit ses céréales, puis les choix deviennent de plus en plus lourds. Il y a plusieurs fins.',
    brings: 'Ça m’a rappelé les livres dont vous êtes le héros : l’envie de participer à une histoire ne date pas d’hier.',
    limits: 'Trop de choix, et on finit par se perdre.',
  },
  monolith: {
    title: 'Monolith, sur Awwwards',
    meta: 'Studio CUSP · Site of the Day Awwwards, 11 décembre 2024',
    // Le site lui-même, à parcourir directement dans la fiche.
    embed: 'https://monolith.nyc',
    about: 'Monolith est un site repéré sur Awwwards, une plateforme qui récompense des sites web pour leur design.',
    notice: 'J’ai surtout regardé la navigation, les transitions et les animations.',
    brings: 'Une interface peut guider le regard et donner du rythme sans compliquer la lecture.',
    limits: 'C’est une référence d’interface, pas de récit.',
  },
  'bitmoji-creation': {
    title: 'Bitmoji',
    meta: 'Bitstrips, puis Snap (Snapchat)',
    about: 'Bitmoji permet de créer un petit avatar dessiné à son image, en quelques minutes.',
    notice: 'Ensuite, l’avatar apparaît dans des centaines de stickers : il dort, il fait la fête, il râle… On le crée une fois, et il vit plein de petites scènes, un peu comme dans une BD.',
    brings: 'C’est simple, rapide, et les gens adorent se voir dessinés.',
    limits: 'Les scènes sont les mêmes pour tout le monde.',
  },
  'sims-creation': {
    title: 'Les Sims',
    meta: 'Will Wright · Maxis / Electronic Arts · depuis 2000',
    about: 'Dans Les Sims, on crée des personnages (physique, caractère, envies) puis on les fait vivre.',
    notice: 'Beaucoup de joueurs racontent de vraies histoires avec des captures d’écran, presque comme des planches de BD.',
    brings: 'Créer un personnage donne envie de lui inventer une vie.',
    limits: 'Ça prend du temps, et c’est au joueur de tout raconter.',
  },
  'inzoi-creation': {
    title: 'inZOI',
    meta: 'KRAFTON · accès anticipé 2025',
    about: 'inZOI (KRAFTON, 2025) a un créateur de personnages très réaliste, avec plus de 250 options.',
    notice: 'C’est la personnalisation la plus poussée que j’ai testée.',
    brings: 'En comparant Bitmoji, Les Sims et inZOI, j’ai compris qu’il faut un juste milieu : assez de choix pour se reconnaître, pas trop pour que ça reste simple.',
    limits: 'C’est long, et on s’identifie moins à un visage très réaliste.',
  },
  '16personalities': {
    title: '16Personalities',
    meta: 'NERIS Analytics · questionnaire de personnalité en ligne',
    about: 'Un test de personnalité en ligne très connu. On répond à des affirmations et on obtient un profil, avec un personnage illustré.',
    notice: 'Les questions sont courtes, on voit où on en est, et à la fin on se sent vraiment décrit.',
    brings: 'Ce qui m’intéresse, ce n’est pas le côté scientifique, mais la façon dont des réponses deviennent un résultat où l’on se reconnaît.',
    limits: 'Ça range les gens dans des cases. Moi, je veux que les réponses servent à raconter.',
  },
  interacty: {
    title: 'Interacty',
    meta: 'Plateforme de contenus interactifs',
    about: 'Interacty permet de créer ses propres quiz et questionnaires à partir de modèles.',
    notice: 'Avec des images et des animations, le questionnaire devient presque un jeu.',
    brings: 'Répondre à des questions peut être un moment agréable.',
    limits: 'Quand on demande des infos personnelles, il faut dire à quoi elles servent, et laisser le droit de ne pas répondre.',
  },
  bdnf: {
    title: 'BDnF, la fabrique à BD',
    meta: 'Bibliothèque nationale de France · 2020',
    // Vidéo de présentation officielle de la BnF (YouTube), jouée en fond dans la fiche.
    video: 'c4bne92pqbs',
    about: 'BDnF est une appli gratuite de la BnF, sortie en 2020. On y fabrique sa BD avec des personnages, des décors et des bulles.',
    notice: 'On peut même utiliser de vieilles gravures tirées des collections de la BnF.',
    brings: 'Elle est beaucoup utilisée à l’école : tout le monde peut faire une BD si l’outil est simple.',
    limits: 'Il faut tout inventer soi-même, l’appli ne part pas de notre vie.',
  },
  openart: {
    title: 'OpenArt et LlamaGen',
    meta: 'Création d’images par intelligence artificielle',
    about: 'OpenArt et LlamaGen créent des images avec l’IA à partir d’une phrase. LlamaGen peut même faire des planches entières.',
    notice: 'C’est très rapide, mais garder le même personnage d’une case à l’autre reste compliqué.',
    brings: 'L’IA peut aider, mais je veux que la création humaine reste au centre.',
    limits: 'Ces IA ont appris sur des images d’artistes qui n’ont pas toujours dit oui. Et ça peut dévaloriser le travail des illustrateurs.',
  },
}

// Pages intérieures des ouvrages : il suffit de déposer les images (01.jpg, 02.jpg…)
// dans src/assets/livres/<nom-de-l-œuvre>/ pour qu'elles apparaissent dans le livre feuilletable.
const pageFiles = import.meta.glob('../assets/livres/*/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', { eager: true, import: 'default' })
const bookPages = {}
for (const path of Object.keys(pageFiles).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }))) {
  const work = path.split('/').at(-2)
  ;(bookPages[work] ||= []).push(pageFiles[path])
}

const img = (house, file, caption, credit) => {
  const details = workDetails[file] || {}
  const pages = bookPages[file] || []
  // Un ouvrage devient un livre à feuilleter seulement s'il a de vraies pages intérieures.
  const book = details.book && pages.length ? { ...details.book, pages } : undefined
  return { type: 'image', src: `${import.meta.env.BASE_URL}maisons/maison-${house}/${file}.jpg`, alt: caption, caption, credit, link: imageLinks[file], ...details, book }
}

const houseContents = {
  1: {
    short: 'Le langage BD',
    chapter: 'Partie 1',
    title: 'Comment fonctionne une BD',
    blocks: [
      { type: 'text', text: 'Avant de parler de numérique, j’ai voulu comprendre les bases. Une BD, ce n’est pas juste des dessins et du texte : il y a les cases, les cadrages, les bulles, le rythme, et les blancs entre les images.' },
      { type: 'definition', term: 'Gouttière', text: 'Le blanc entre deux cases. Rien n’y est dessiné, mais c’est là que le lecteur imagine la suite.' },
      { type: 'text', text: '**McCloud** : le lecteur complète ce qui se passe entre deux cases. **Eisner** : la taille d’une case change le temps de lecture. **Groensteen** : des cases éloignées peuvent se répondre.' },
      { type: 'text', text: 'En 2000, McCloud imaginait déjà une « toile infinie », une BD sans limite de page. C’est un peu le webtoon, avant l’heure.' },
      { type: 'question', title: 'Ce que je retiens', text: 'La BD a son propre langage, et le lecteur y est déjà actif. Une BD numérique doit garder ce langage, ou le réinventer exprès.' },
      img('04', 'art-invisible', 'L’Art invisible, Scott McCloud', 'Delcourt'),
      img('04', 'transitions', 'Les types de transitions selon McCloud'),
      img('05', 'art-sequentiel', 'La Bande dessinée, art séquentiel, Will Eisner', 'Delcourt'),
      img('05', 'systeme-bd', 'Système de la bande dessinée, Thierry Groensteen', 'PUF'),
    ],
  },
  2: {
    short: 'L’histoire de la BD',
    chapter: 'Partie 2',
    title: 'Histoire de la BD et auteurs étudiés',
    blocks: [
      { type: 'heading', text: 'Depuis quand la BD existe-t-elle ?' },
      { type: 'text', text: 'Raconter avec une suite d’images, c’est très ancien : les fresques égyptiennes, puis la tapisserie de Bayeux au XIe siècle, presque 70 mètres d’histoire, scène après scène.' },
      { type: 'text', text: 'La BD moderne naît vers 1830 à Genève, avec **Rodolphe Töpffer**. Puis les journaux la font connaître : The Yellow Kid aux États-Unis (1895), La Famille Fenouillard (1889) puis Zig et Puce (1925) en France.' },
      { type: 'text', text: 'Au XXe siècle, trois grandes écoles : la BD franco-belge, les comics américains et le manga.' },
      { type: 'definition', term: 'Le neuvième art', text: 'Le surnom de la BD, proposé par Claude Beylie en 1964, en clin d’œil au cinéma, le septième art.' },
      { type: 'heading', text: 'Les auteurs que j’ai étudiés' },
      { type: 'text', text: 'Töpffer, Hergé, Tezuka (Astro Boy), Moebius et Art Spiegelman. Chacun a fait avancer la façon de raconter en images, avec les outils de son époque.' },
      { type: 'question', title: 'Mon constat', text: 'Le numérique, c’est simplement l’étape d’après.' },
      img('06', 'topffer', 'Planche de Rodolphe Töpffer'),
      img('06', 'tintin', 'Les Aventures de Tintin, Hergé'),
      img('06', 'maus', 'Maus, Art Spiegelman'),
    ],
  },
  3: {
    short: 'La BD sur écran',
    chapter: 'Partie 3',
    title: 'Les nouvelles formes de lecture',
    blocks: [
      { type: 'text', text: 'Sur papier, on tourne les pages. Sur écran, on fait défiler, on touche, on écoute. Et ces gestes changent la façon de découvrir une histoire.' },
      { type: 'definition', term: 'BD numérique', text: 'Une BD pensée dès le départ pour l’écran. À ne pas confondre avec une BD numérisée, qui est juste une BD papier scannée.' },
      { type: 'definition', term: 'Webtoon', text: 'Une BD venue de Corée du Sud, qu’on lit sur téléphone en faisant défiler vers le bas.' },
      { type: 'text', text: 'J’ai regardé le webtoon, Phallaina, The Boat, Homestuck, Building Stories, et l’exposition Machines à Bulles de l’Institut français.' },
      { type: 'question', title: 'Ce que j’en retiens', text: 'Le support n’est jamais neutre. Le format choisi fera partie de l’histoire.' },
      img('07', 'webtoon', 'Planches de webtoon'),
      img('07', 'phallaina', 'Phallaina, Marietta Ren', 'Small Bang / France Télévisions'),
      img('08', 'the-boat', 'The Boat, Matt Huynh', 'SBS'),
      img('08', 'homestuck', 'Homestuck, Andrew Hussie'),
      img('08', 'building-stories', 'Building Stories, Chris Ware', 'Pantheon Books'),
    ],
  },
  4: {
    short: 'L’interactivité',
    chapter: 'Partie 4',
    title: 'L’interactivité et la place du lecteur',
    blocks: [
      { type: 'text', text: 'À quel moment on arrête de simplement lire, et on commence à participer ?' },
      { type: 'definition', term: 'BD interactive', text: 'Une BD où le lecteur agit : il clique, il choisit, il explore. Une BD numérique, elle, peut juste se lire sur écran.' },
      { type: 'text', text: 'Bandersnatch m’a rappelé les livres dont vous êtes le héros, déjà là dans les années 80. Et le site Monolith, repéré sur Awwwards, m’a montré comment une interface peut guider sans gêner.' },
      { type: 'question', title: 'Ce que j’en retiens', text: 'L’interaction doit servir l’histoire. Sinon, elle complique la lecture pour rien.' },
      img('09', 'bandersnatch', 'Black Mirror : Bandersnatch, Charlie Brooker', 'Netflix'),
      img('09', 'monolith', 'Le site Monolith, repéré sur Awwwards'),
    ],
  },
  5: {
    short: 'Les avatars',
    chapter: 'Partie 5',
    title: 'La personnalisation : les avatars',
    blocks: [
      { type: 'text', text: 'Premier moyen de personnaliser : l’apparence. J’ai comparé trois outils, du plus simple au plus poussé.' },
      { type: 'definition', term: 'Avatar', text: 'Un personnage qui nous représente dans un jeu ou une appli.' },
      { type: 'text', text: '**Bitmoji** : rapide et dessiné. **Les Sims** : l’apparence et le caractère, au service d’une histoire. **inZOI** : très réaliste, mais long.' },
      { type: 'question', title: 'Ce que j’en retiens', text: 'Il faut un juste milieu : assez de choix pour se reconnaître, pas trop pour que ça reste simple.' },
      img('10', 'bitmoji-creation', 'Création d’un Bitmoji', 'bitmoji.com'),
      img('10', 'sims-creation', 'Création d’un Sim', 'Les Sims 4'),
      img('11', 'inzoi-creation', 'Création d’un avatar dans inZOI', 'playinzoi.com'),
    ],
  },
  6: {
    short: 'Les questionnaires',
    chapter: 'Partie 6',
    title: 'La personnalisation : les questionnaires',
    blocks: [
      { type: 'text', text: 'L’avatar montre l’apparence. Le questionnaire, lui, récolte ce qu’on ne voit pas : les goûts, les souvenirs, la façon de réagir.' },
      { type: 'heading', text: 'Un peu d’histoire' },
      { type: 'text', text: 'En 1873, **Francis Galton** envoie un questionnaire à près de 190 scientifiques, dont Darwin. En 1917, **Robert Woodworth** crée le premier test de personnalité, pour les soldats. Et en 1932, **Rensis Likert** invente l’échelle « pas du tout d’accord / tout à fait d’accord », qu’on retrouve encore partout.' },
      { type: 'definition', term: 'Le questionnaire de Proust', text: 'Vers 1886, Marcel Proust, ado, remplit l’album de confidences d’une amie : sa couleur préférée, son rêve de bonheur… Ici, les questions ne servent pas à classer, mais à faire un portrait. C’est ce que je voudrais faire en BD.' },
      { type: 'text', text: 'Sur **16Personalities**, **TestLibrary** et **Interacty**, j’ai retenu des questions courtes, une progression visible, et un résultat où l’on se reconnaît. Par contre, faire payer pour voir son résultat, c’est frustrant : à éviter.' },
      { type: 'question', title: 'Dans mon projet', text: 'Les réponses serviraient à nourrir l’histoire (un lieu, un souvenir, un ton), pas à classer les gens. Je dois dire à quoi elles servent, et chacun reste libre de ne pas répondre.' },
      img('12', '16personalities', 'Questionnaire 16Personalities', '16personalities.com'),
      img('12', 'interacty', 'Le site Interacty', 'interacty.me'),
    ],
  },
  7: {
    short: 'Outils et IA',
    chapter: 'Partie 7',
    title: 'Les outils de création et l’IA',
    blocks: [
      { type: 'text', text: 'Aujourd’hui, on peut faire une BD sans savoir dessiner. Il y a deux familles : les outils où l’on assemble des éléments déjà prêts, comme **BDnF**, et ceux qui génèrent des images avec l’IA, comme **OpenArt** ou **LlamaGen**.' },
      { type: 'heading', text: 'D’où vient l’IA ?' },
      { type: 'text', text: 'L’idée date de 1950, avec **Alan Turing** qui se demande si une machine peut penser. Le mot « intelligence artificielle » naît en 1956, à Dartmouth. Mais c’est depuis 2021-2022, avec DALL-E, Midjourney ou Stable Diffusion, que tout le monde peut créer une image en tapant une phrase.' },
      { type: 'definition', term: 'Prompt', text: 'La phrase qu’on écrit pour demander une image à une IA. L’IA ne comprend pas vraiment : elle fabrique une image qui ressemble à ce qu’elle a déjà vu (5,85 milliards d’images pour LAION-5B).' },
      { type: 'heading', text: 'Ce que l’IA ne fait pas sans l’humain' },
      { type: 'text', text: 'Il faut des artistes pour les images d’entraînement, quelqu’un pour avoir l’idée et choisir, puis quelqu’un pour corriger et donner du sens. Pour **Zarya of the Dawn**, une BD faite avec Midjourney, les États-Unis n’ont protégé en 2023 que le texte et la mise en page : pas les images de l’IA.' },
      { type: 'text', text: 'Et il reste les questions des droits des artistes, de leur place, et du personnage qui change d’une case à l’autre.' },
      { type: 'question', title: 'Ma position', text: 'L’IA peut être un outil, pas un remplaçant. C’est l’humain qui apporte l’idée, l’histoire et l’émotion.' },
      img('13', 'bdnf', 'Interface de BDnF', 'bdnf.bnf.fr'),
      img('13', 'openart', 'Une interface BD créée avec OpenArt', 'openart.ai'),
    ],
  },
  8: {
    short: 'Une deuxième idée',
    chapter: 'Partie 8',
    title: 'Une deuxième idée : faire appel à des dessinateurs',
    blocks: [
      { type: 'text', text: 'Au départ, je voulais que l’IA dessine les BD à partir des réponses de l’utilisateur.' },
      { type: 'heading', text: 'Pourquoi j’ai changé d’angle' },
      { type: 'text', text: 'Les images d’IA se ressemblent, le style change d’une case à l’autre, et le personnage ne reste pas le même. Il y a aussi la question des droits. Et en lisant Eisner, McCloud ou Spiegelman, j’ai compris que la force d’une BD, c’est la main de la personne qui dessine.' },
      { type: 'heading', text: 'Ma deuxième idée' },
      { type: 'text', text: 'La personne raconte son histoire et crée son avatar, puis c’est un vrai dessinateur qui met tout ça en images. Ça fait travailler des artistes au lieu de les remplacer.' },
      { type: 'question', title: 'En résumé', text: 'Idée 1 : l’IA dessine la BD. Idée 2 : un dessinateur la dessine, et l’IA aide seulement (brouillon, aperçu). Les deux pistes restent ouvertes.' },
    ],
  },
  9: {
    short: 'Les dessinateurs',
    chapter: 'Partie 9',
    title: 'Trouver des dessinateurs',
    blocks: [
      { type: 'text', text: 'Je ne suis pas dessinatrice. Alors j’ai cherché avec qui je pourrais travailler, et combien ça coûte.' },
      { type: 'list', items: [
        '**Les plateformes** : sur Graphiste.com, une planche sur mesure coûte souvent entre 300 et 1 000 €. Sur Malt, un dessinateur BD demande autour de 350 € la journée.',
        '**Les écoles** : des étudiants de Pivaut, d’Émile Cohl ou de l’EESI à Angoulême cherchent des projets pour leur portfolio.',
        '**Les réseaux** : l’adaBD, la Cité de la BD d’Angoulême, les festivals, et Instagram ou ArtStation pour voir les styles.',
      ] },
      { type: 'question', title: 'Ce que j’en retiens', text: 'Faire dessiner chaque BD à la main coûterait trop cher. Mais un dessinateur pourrait créer le style, les personnages de base et quelques planches modèles.' },
    ],
  },
  10: {
    short: 'La cible',
    chapter: 'Partie 10',
    title: 'À qui s’adresse le projet',
    blocks: [
      { type: 'text', text: 'Je vise surtout les 18–30 ans, qui ont grandi avec le numérique. Beaucoup lisent des mangas ou des webtoons, jouent aux jeux vidéo, ou se sont déjà créé un avatar.' },
      { type: 'text', text: 'Mais plus que l’âge, je pense à des gens curieux, qui aiment raconter : garder un voyage en BD, ou en offrir une à un proche, sans savoir dessiner.' },
      { type: 'heading', text: 'Ce que je vais leur demander' },
      { type: 'list', items: [
        'Lisez-vous des BD, des mangas ou des webtoons ?',
        'Aimeriez-vous transformer un souvenir en récit illustré ?',
        'Qu’est-ce qui pourrait vous freiner : le temps, le prix, l’IA ?',
      ] },
      { type: 'question', title: 'À vérifier', text: 'C’est encore une hypothèse. Je vais la tester avec un questionnaire et des entretiens.' },
    ],
  },
  11: {
    short: 'Conclusion',
    chapter: 'Partie 11',
    title: 'Conclusion et problématique',
    blocks: [
      { type: 'text', text: 'Le numérique peut changer la lecture (webtoon, Phallaina, The Boat), donner plus de place au lecteur (Bandersnatch) et rendre la création plus accessible (avatars, questionnaires, BDnF, et l’IA avec prudence).' },
      { type: 'text', text: 'Mais le lecteur de BD est déjà actif : le numérique ne crée pas la participation, il la prolonge. Et aucun outil que j’ai trouvé ne part vraiment de la personne pour construire son histoire.' },
      { type: 'question', title: 'Ma problématique', text: 'Comment le numérique permet-il de créer des bandes dessinées personnalisées ?' },
      { type: 'text', text: 'La suite : interroger ma cible, faire mes premiers essais graphiques, et choisir entre mes deux idées.' },
      { type: 'text', text: '**Merci de votre attention !**' },
    ],
  },
  12: {
    short: 'Sources',
    chapter: 'Annexe',
    title: 'Sources',
    blocks: [
      { type: 'heading', text: 'Ouvrages' },
      { type: 'list', items: [
        'McCloud, **L’Art invisible** (1993) et **Réinventer la bande dessinée** (2000), Delcourt.',
        'Eisner, **La Bande dessinée, art séquentiel** (1985), Delcourt.',
        'Groensteen, **Système de la bande dessinée**, PUF, 1999.',
        'Ware, **Building Stories**, Pantheon Books, 2012.',
        'Spiegelman, **Maus**, Flammarion (1980–1991).',
      ] },
      { type: 'heading', text: 'Œuvres numériques' },
      { type: 'list', items: [
        '**Phallaina**, Marietta Ren, Small Bang / France Télévisions, 2016.',
        '**The Boat**, Matt Huynh et Nam Le, SBS, 2015.',
        '**Homestuck**, Andrew Hussie, 2009–2016.',
        '**Black Mirror : Bandersnatch**, Netflix, 2018.',
        '**Machines à Bulles**, Institut français (2020–2022).',
      ] },
      { type: 'heading', text: 'Outils et plateformes' },
      { type: 'list', items: [
        '**BDnF** (BnF), **OpenArt**, **LlamaGen**.',
        '**Bitmoji**, **Les Sims 4**, **inZOI**.',
        '**16Personalities**, **TestLibrary**, **Interacty**, **Awwwards**.',
      ] },
      { type: 'heading', text: 'Trouver des dessinateurs' },
      { type: 'list', items: [
        '**Graphiste.com** et **Malt**, plateformes de freelances.',
        '**adaBD** et Pavillon Jeunes Talents.',
        '**Cité internationale de la bande dessinée et de l’image**, Angoulême.',
      ] },
      { type: 'heading', text: 'Histoire du questionnaire' },
      { type: 'list', items: [
        'Galton, **English Men of Science**, Macmillan, 1874.',
        'Woodworth, **Personal Data Sheet**, 1917 (Smithsonian).',
        'Likert, « A Technique for the Measurement of Attitudes », 1932.',
        '**Questionnaire de Proust** : album « Confessions » d’Antoinette Faure, vers 1886.',
        '« Why Do You Love Personality Quizzes? », University of Michigan, 2014.',
      ] },
      { type: 'heading', text: 'Intelligence artificielle' },
      { type: 'list', items: [
        'Turing, « Computing Machinery and Intelligence », **Mind**, 1950.',
        'Dartmouth College, « Artificial Intelligence Coined at Dartmouth » (été 1956).',
        'Schuhmann et al., « LAION-5B », NeurIPS, 2022.',
        'U.S. Copyright Office, lettre sur **Zarya of the Dawn**, 21 février 2023.',
      ] },
      { type: 'text', text: 'Sites consultés en 2026 ; leurs fonctionnalités peuvent évoluer.' },
    ],
  },
}

export const houses = roomStyles.map((room, index) => {
  const facade = facades[index]
  return {
    id: `maison-${String(index + 1).padStart(2, '0')}`,
    number: index + 1,
    title: `Maison ${String(index + 1).padStart(2, '0')}`,
    // Nom affiché pour la maison : le titre de son contenu, sinon le nom de la pièce.
    name: houseContents[index + 1]?.title || room.room,
    // Nom court, pour les panneaux et les bulles de la rue.
    shortName: houseContents[index + 1]?.short || houseContents[index + 1]?.title || room.room,
    room,
    facade,
    side: index % 2 === 0 ? -1 : 1,
    row: Math.floor(index / 2),
    content: houseContents[index + 1] || { title: '', blocks: [] },
  }
})
