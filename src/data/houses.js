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
  { room: 'La cuisine bleue', wall: '#d8e6de', floor: '#a27152', accent: '#5c9a9b', furniture: '#355e68', decor: 'cuisine' },
  { room: 'La maison des plantes', wall: '#dce4cf', floor: '#936a49', accent: '#739253', furniture: '#4d6846', decor: 'plantes' },
  { room: 'La petite bibliothèque', wall: '#dce0ca', floor: '#75563f', accent: '#c18b3f', furniture: '#4c5d4c', decor: 'bibliotheque' },
]

// Toutes les maisons ont le même bardage (même texture, des couleurs douces),
// mais chacune a sa propre architecture, sans en faire trop : toit, étages, aile, garage…
// La maison des Sources n'est pas une maison : c'est un local (kind: 'local').
const facades = [
  // 1 · Le langage BD : maison basse, toit à deux pans, garage.
  { wallColor: '#d8c7a8', trimColor: '#f3eee4', doorColor: '#3f6670', roofColor: '#6a4a3c', roof: 'gable', storeys: 1, shape: 'awning' },
  // 2 · L'histoire de la BD : grande maison à étage, toit pentu, fenêtre en avancée.
  { wallColor: '#a9b5ae', trimColor: '#f1ece2', doorColor: '#9a5a2c', roofColor: '#3f4a4f', roof: 'steep', storeys: 2, shape: 'bay' },
  // 3 · La BD sur écran : cube moderne à étage, toit plat.
  { wallColor: '#e8e1d3', trimColor: '#f6f2ea', doorColor: '#4a5a3c', roofColor: '#4e5258', roof: 'flat', storeys: 2, shape: 'porch' },
  // 4 · L'interactivité : plain-pied avec grenier (lucarne), garage.
  { wallColor: '#c7b49b', trimColor: '#f1ece2', doorColor: '#3f6670', roofColor: '#56705f', roof: 'gable', floors: 2, storeys: 1, shape: 'balcony' },
  // 5 · Les avatars : maison avec grenier (lucarne) et une aile en L.
  { wallColor: '#9fb0b3', trimColor: '#f1ece2', doorColor: '#8a4a2a', roofColor: '#5d4a40', roof: 'gable', floors: 2, storeys: 1, shape: 'bay', wing: true },
  // 6 · Les questionnaires : maison à étage, toit à deux pans, avec une aile.
  { wallColor: '#c9c3a2', trimColor: '#f3eee4', doorColor: '#7c3326', roofColor: '#4a5d66', roof: 'gable', storeys: 2, shape: 'porch', wing: true },
  // 7 · Outils et IA : plain-pied moderne, toit plat, garage.
  { wallColor: '#e4dac6', trimColor: '#f6f2ea', doorColor: '#4a5a3c', roofColor: '#4e5258', roof: 'flat', storeys: 1, shape: 'awning' },
  // 8 · Une deuxième idée et les dessinateurs : maison simple avec grenier (lucarne) et une aile.
  { wallColor: '#b9c4bf', trimColor: '#f1ece2', doorColor: '#9a5a2c', roofColor: '#3f4a4f', roof: 'gable', floors: 2, storeys: 1, shape: 'porch', wing: true },
  // 9 · La cible : plain-pied, toit à deux pans, fenêtre en avancée, petite clôture.
  { wallColor: '#a9b5ae', trimColor: '#f3eee4', doorColor: '#8a4a2a', roofColor: '#5d6b73', roof: 'gable', storeys: 1, shape: 'bay', fence: true },
  // 10 · La conclusion : maison à étage, toit à deux pans, garage.
  { wallColor: '#e8e1d3', trimColor: '#f1ece2', doorColor: '#7c3326', roofColor: '#56705f', roof: 'gable', storeys: 2, shape: 'balcony' },
  // 11 · Sources : un simple local technique.
  { kind: 'local', wallColor: '#b8b3a9', trimColor: '#3b3d41', doorColor: '#5f6b73', roofColor: '#34363a' },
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
  bayeux: 'https://www.bayeuxmuseum.com',
  openart: 'https://openart.ai',
  llamagen: 'https://llamagen.ai',
  graphiste: 'https://www.graphiste.com',
  malt: 'https://www.malt.fr',
  artstation: 'https://www.artstation.com',
  'emile-cohl': 'https://www.cohl.fr',
  pivaut: 'https://www.ecole-pivaut.fr',
  eesi: 'https://www.eesi.eu',
}

// Fiche de chaque œuvre, affichée dans le pop-up (clic sur l'image ou sur le chevalet dans la pièce).
// Un petit texte (about), puis un texte plus complet (more) affiché avec le bouton « En savoir plus ».
const workDetails = {  'art-invisible': {
    book: { ratio: 649 / 1000, color: '#2b2b2b' },
    title: 'L’Art invisible',
    meta: 'Scott McCloud · 1993 · Understanding Comics en version originale',
    about: 'Scott McCloud explique comment marche la BD… en BD. Il se dessine en narrateur, ce qui rend le livre très facile à lire. Feuillette-le : la page intérieure montre ses types de transitions entre les cases.',
    points: [
      { term: 'La clôture', text: 'Le lecteur complète lui-même ce qui se passe entre deux cases.' },
      { term: 'La gouttière', text: 'Le blanc entre deux cases : c’est là que le lecteur imagine.' },
      { term: '6 transitions', text: 'De moment à moment, d’action à action, de sujet à sujet, de scène à scène, d’aspect à aspect, et sans lien logique.' },
    ],
    more: [
      'Scott McCloud est un auteur et théoricien américain. Dans L’Art invisible (Understanding Comics en version originale), il fait un choix original : il explique la bande dessinée en bande dessinée. Le livre montre en même temps ce que la BD est capable de faire.',
      'L’idée qui m’a le plus marquée, c’est la « clôture ». Si une case montre quelqu’un qui lève une hache et la suivante un cri dans la nuit, c’est nous qui imaginons le geste. Plus le saut entre deux cases est grand, plus le lecteur doit imaginer : une BD joue toujours entre ce qu’elle montre et ce qu’elle laisse deviner.',
      'McCloud explique aussi que plus un visage est dessiné simplement, plus on peut s’y reconnaître. Un visage très réaliste représente quelqu’un d’autre ; un visage simple peut représenter tout le monde. Ça m’a beaucoup aidée pour penser les avatars de mon projet, et ça explique pourquoi les Bitmoji marchent si bien.',
      'Sa limite : le livre date de 1993 et parle surtout de BD papier. Mais dans son livre suivant, Réinventer la bande dessinée (2000), il imagine déjà une « toile infinie », une BD sans limite de page, un peu comme le webtoon d’aujourd’hui.',
    ],
  },
  'art-sequentiel': {
    book: { ratio: 670 / 1000, color: '#3b2a1c' },
    title: 'La Bande dessinée, art séquentiel',
    meta: 'Will Eisner · 1985 · Comics and Sequential Art en version originale',
    about: 'Will Eisner appelle la BD un « art séquentiel » : raconter avec une suite d’images.',
    more: [
      'Will Eisner est un auteur américain majeur, créateur de The Spirit et l’un des pionniers du roman graphique. Ce livre vient de ses cours, et c’est lui qui a rendu célèbre l’expression « art séquentiel ».',
      'Il s’intéresse surtout à la pratique : comment cadrer une scène, dessiner les expressions et les postures, gérer le rythme d’une page, faire dialoguer le texte et l’image.',
      'Il montre par exemple que la taille d’une case change la perception du temps : une case large et vide ralentit la lecture, une suite de petites cases l’accélère. J’ai compris que la mise en page n’est jamais neutre : elle raconte, elle aussi.',
      'Sa limite : ses exemples sont pensés pour la page imprimée. Sur écran, il faut les adapter.',
    ],
  },  'systeme-bd': {
    book: { ratio: 670 / 1000, color: '#a99c84' },
    title: 'Système de la bande dessinée',
    meta: 'Thierry Groensteen · PUF · 1999',
    about: 'Thierry Groensteen est un théoricien français de la BD. Il ne regarde pas les cases une par une, mais comme un réseau : où elles sont placées sur la page, et comment elles sont reliées entre elles, même de loin.',
    points: [
      { term: 'La spatio-topie', text: 'La place, la taille et la forme de chaque case sur la planche.' },
      { term: 'L’arthrologie', text: 'Les liens entre les cases : d’abord la suite qu’on lit, case après case…' },
      { term: 'Le tressage', text: '… mais aussi les échos à distance : une couleur, un objet ou un cadrage qui revient plusieurs pages plus loin.' },
    ],
    more: [
      'Pour Groensteen, la BD est un « système » : chaque case a une place sur la page, et cette place compte. Une page se lit d’abord comme un tout, avant d’être lue case par case. Il parle de la planche comme d’un « multicadre », un grand cadre qui contient tous les autres.',
      'Il distingue deux sortes de liens. Les liens « restreints », ce sont ceux de la lecture normale : une case, puis la suivante. Les liens « généraux », ce sont les échos entre des cases éloignées. Il appelle ce réseau le « tressage », comme des fils tissés à travers tout l’album.',
      'C’est le livre qui m’a fait comprendre la page de BD comme un ensemble. Pour une BD personnalisée, c’est une vraie piste : un objet ou un lieu important pour la personne pourrait revenir plusieurs fois et relier ses souvenirs entre eux.',
      'Sa limite sur écran : quand on lit case par case sur un téléphone, on perd la vue d’ensemble de la planche. Certaines œuvres numériques inventent d’autres façons de créer ces échos.',
    ],
  },
  topffer: {
    title: 'Les histoires en estampes',
    meta: 'Rodolphe Töpffer · XIXe siècle',
    about: 'Rodolphe Töpffer est souvent considéré comme l’inventeur de la BD moderne, vers 1830.',
    more: [
      'Rodolphe Töpffer est un auteur suisse du XIXe siècle. Dans ses « histoires en estampes », comme Les Amours de Mr Vieux Bois, il associe des dessins qui se suivent à un texte placé sous les images, pour raconter des aventures pleines d’humour.',
      'Il avait déjà compris que l’enchaînement des images pouvait créer un récit à part entière. Son trait est rapide, presque griffonné : ce qui compte pour lui, c’est que l’histoire avance.',
      'Ce que j’en retiens : pas besoin d’un dessin parfait pour raconter une bonne histoire. C’est rassurant pour une BD personnalisée, où l’important est le récit de la personne.',
    ],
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
    about: 'Hergé, un auteur belge, crée Tintin en 1929. C’est une des BD les plus connues au monde : 24 albums, traduits dans plus d’une centaine de langues. Son style très lisible a un nom : la « ligne claire ».',
    points: [
      { term: 'La ligne claire', text: 'Des contours nets, des couleurs en aplat, sans ombres : tout se comprend en un coup d’œil.' },
      { term: 'Pour mon projet', text: 'Une BD lue sur un petit écran doit rester aussi lisible.' },
    ],
    more: [
      'Hergé est un auteur belge. La ligne claire, ce sont des contours nets, des couleurs posées en aplat, des décors précis et une grande lisibilité.',
      'Cette clarté rend ses albums accessibles à tous les âges : tout se comprend en un coup d’œil.',
      'Pour ma recherche, Hergé me rappelle que la lisibilité est essentielle, surtout pour une BD lue sur un petit écran. Sa limite : un style très propre peut paraître un peu froid.',
    ],
  },
  maus: {
    book: { ratio: 658 / 1000, color: '#1c1c1c' },
    title: 'Maus',
    meta: 'Art Spiegelman · 1980–1991 · prix Pulitzer spécial 1992',
    about: 'Art Spiegelman raconte l’histoire vraie de son père, survivant d’Auschwitz, pendant la Shoah. Les Juifs sont dessinés en souris, les nazis en chats. Il y parle aussi de sa relation difficile avec son père.',
    points: [
      { term: '1992', text: 'Un prix Pulitzer spécial, une première pour une BD : elle est enfin prise au sérieux.' },
      { term: 'Pour mon projet', text: 'Une BD peut raconter une histoire vraie et personnelle. C’est ce qui me touche le plus.' },
    ],
    more: [
      'Art Spiegelman est un auteur américain. Dans Maus, les Juifs sont dessinés en souris et les nazis en chats. L’œuvre raconte l’histoire de sa famille, et surtout de son père.',
      'Maus a reçu un prix Pulitzer spécial en 1992. Ça a beaucoup aidé à faire reconnaître la BD comme un moyen de traiter des sujets historiques et autobiographiques complexes.',
      'C’est l’exemple qui me touche le plus : il montre que la BD peut raconter une histoire vraie, personnelle et intime. C’est exactement ce qui m’intéresse : la BD qui porte le vécu d’une personne.',
    ],
  },
  webtoon: {
    title: 'Le webtoon',
    meta: 'Corée du Sud · début des années 2000',
    about: 'Le webtoon est une BD venue de Corée du Sud, qu’on lit sur téléphone en faisant défiler vers le bas, sans pages. Il s’est développé au début des années 2000 sur les grands portails coréens, Daum (2003) puis Naver (2004).',
    points: [
      { term: 'Le défilement vertical', text: 'Une longue bande continue qu’on fait glisser avec le pouce.' },
      { term: 'Les blancs', text: 'Les espaces entre les cases deviennent des pauses pour créer du suspense.' },
      { term: 'Par épisodes', text: 'Souvent en couleurs et publié chaque semaine, comme une série.' },
    ],
    more: [
      'Il s’est popularisé au début des années 2000. Il n’y a plus de pages, mais une longue bande continue qu’on fait défiler avec le pouce.',
      'Ce format change la narration. Les blancs entre les cases deviennent des pauses que l’auteur allonge ou raccourcit pour créer du suspense. Une image peut se révéler petit à petit pendant le défilement, ce qui crée des surprises.',
      'Le webtoon est souvent en couleurs et publié par épisodes, comme une série. La plupart des jeunes le connaissent déjà : c’est une référence importante pour mon projet.',
      'Sa limite : on ne voit plus jamais la page en entier.',
    ],
  },
  phallaina: {
    title: 'Phallaina',
    // Vidéo de Phallaina (YouTube), jouée à la place de l'image dans la fiche.
    video: 'GIqQIpmhJGQ',
    meta: 'Marietta Ren · Small Bang / France Télévisions Nouvelles Écritures · 2016',
    about: 'Phallaina, de Marietta Ren (2016), est une « bande défilée » : on la lit sur téléphone en faisant défiler de gauche à droite, comme un long rouleau. On y suit Audrey, une jeune femme qui a des visions de cachalots.',
    points: [
      { term: 'Bande défilée', text: 'Le nom inventé pour ce format : une seule image horizontale, sans pages ni cases.' },
      { term: 'La parallaxe', text: 'Des plans qui bougent à des vitesses différentes et donnent de la profondeur.' },
      { term: 'Le son', text: 'Une création sonore accompagne la lecture.' },
    ],
    more: [
      'Elle a été créée par Marietta Ren en 2016, avec le studio Small Bang et France Télévisions Nouvelles Écritures, pour smartphone et tablette. Il n’y a ni pages ni cases classiques.',
      'On suit Audrey, une jeune femme qui a des visions de cachalots. L’œuvre mélange le dessin, le défilement, des plans qui bougent à des vitesses différentes (la parallaxe) et une création sonore.',
      'En la découvrant, j’ai compris que le numérique peut changer non seulement le support, mais le sens même de la lecture.',
      'Sa limite pour mon sujet : on la découvre, mais on ne peut pas la personnaliser.',
    ],
  },
  'the-boat': {
    // Le site lui-même, à parcourir directement dans la fiche.
    embed: 'https://www.sbs.com.au/theboat/',
    title: 'The Boat',
    meta: 'Matt Huynh d’après Nam Le · SBS · 2015',
    about: 'The Boat (SBS, 2015) raconte la fuite de Mai, une adolescente qui quitte le Vietnam en bateau. C’est adapté d’une nouvelle de Nam Le, avec plus de 200 illustrations peintes à la main par Matt Huynh, lui-même fils de réfugiés vietnamiens.',
    points: [
      { term: 'Un récit à faire défiler', text: 'Les images s’animent, avec le bruit des vagues, de la tempête et des archives.' },
      { term: '2015', text: 'Publié pour les 40 ans de la chute de Saïgon (1975).' },
      { term: 'Ce que j’en retiens', text: 'Le son et l’animation renforcent l’émotion, sans faire oublier le dessin.' },
    ],
    more: [
      'C’est un récit graphique interactif publié en 2015 par la chaîne australienne SBS, pour les quarante ans de la chute de Saïgon. Il adapte une nouvelle de l’écrivain Nam Le.',
      'L’illustrateur Matt Huynh, lui-même fils de réfugiés vietnamiens, a peint à la main plus de deux cents illustrations. En faisant défiler, on découvre des images animées, du son, des mouvements de caméra et des archives.',
      'La tempête, le bruit des vagues, le manque de place sur le bateau deviennent presque physiques. Le son et l’animation renforcent l’émotion, sans faire oublier que c’est un récit dessiné.',
      'Sa limite : l’histoire est la même pour tout le monde.',
    ],
  },
  homestuck: {
    // Le site lui-même, à parcourir directement dans la fiche.
    embed: 'https://www.homestuck.com',
    title: 'Homestuck',
    meta: 'Andrew Hussie · 2009–2016',
    about: 'Homestuck est une œuvre en ligne qui mélange BD, texte, animations, musique et petits passages de jeu.',
    more: [
      'Elle a été publiée par Andrew Hussie entre 2009 et 2016. Elle dépasse complètement le format classique de la BD.',
      'Elle s’est construite avec une très forte participation des lecteurs, qui suivaient chaque mise à jour au fur et à mesure. Ça montre la place que peut prendre une communauté dans une histoire.',
      'Sa limite : l’œuvre est immense, et c’est difficile d’y entrer quand on arrive.',
    ],
  },
  'building-stories': {
    book: { ratio: 872 / 1000, color: '#2f5d7c', coverTitle: 'Building Stories', coverAuthor: 'Chris Ware' },
    title: 'Building Stories',
    meta: 'Chris Ware · Pantheon Books · 2012',
    about: 'Building Stories est une boîte de 14 livrets, journaux et petits livres, qu’on lit dans l’ordre qu’on veut.',
    more: [
      'Chris Ware y raconte, par morceaux, la vie de plusieurs habitants d’un même immeuble : leur quotidien, leur mémoire.',
      'Ce n’est pas du numérique, mais ça m’a beaucoup intéressée : même sur papier, la forme de l’objet et l’ordre de lecture changent l’expérience.',
      'Et la façon de raconter des vies ordinaires par fragments ressemble à la façon dont on se souvient. C’est proche de ce que pourrait être une BD faite de souvenirs personnels.',
    ],
  },
  bandersnatch: {
    title: 'Black Mirror : Bandersnatch',
    meta: 'Charlie Brooker (scénario), David Slade (réalisation) · Netflix · 2018',
    about: 'Un film interactif de Netflix (2018), écrit par Charlie Brooker. On suit Stefan, un jeune programmeur des années 1980 qui adapte un livre dont vous êtes le héros en jeu vidéo. À certains moments, c’est le spectateur qui choisit ce qu’il fait.',
    points: [
      { term: 'Des choix de plus en plus lourds', text: 'On commence par choisir ses céréales… puis les décisions changent toute la suite.' },
      { term: 'Plusieurs fins', text: 'Chaque choix mène à une branche différente de l’histoire.' },
      { term: 'Ce que j’en retiens', text: 'L’interactivité doit servir l’histoire : trop de choix, et on se perd.' },
    ],
    more: [
      'Black Mirror : Bandersnatch (2018) est écrit par Charlie Brooker. On suit Stefan, un jeune programmeur des années 1980 qui adapte un livre dont vous êtes le héros en jeu vidéo.',
      'Les premiers choix sont anodins, comme choisir ses céréales, puis ils deviennent de plus en plus lourds. Ils mènent à différentes branches et à plusieurs fins. Le film joue même avec l’idée que Stefan se rend compte qu’il est contrôlé.',
      'Ça m’a rappelé les livres dont vous êtes le héros des années 80 : l’envie de participer à une histoire ne date pas d’hier. Le numérique la rend juste plus fluide, avec l’image, le son et le mouvement.',
      'Sa limite : plus il y a de choix, plus c’est complexe à écrire, et plus on risque de se perdre. L’interactivité doit rester au service de l’histoire.',
    ],
  },
  monolith: {
    title: 'Monolith, sur Awwwards',
    meta: 'Studio CUSP · Site of the Day Awwwards, 11 décembre 2024',
    // Le site lui-même, à parcourir directement dans la fiche.
    embed: 'https://monolith.nyc',
    about: 'Un site repéré sur Awwwards, que j’ai étudié pour sa navigation et ses animations.',
    more: [
      'Awwwards est une plateforme qui récompense des sites web pour leur design, leur expérience utilisateur et leur développement. C’est une galerie de références : animations au défilement, transitions, effets au survol.',
      'Sur Monolith, j’ai regardé la direction artistique, la navigation, les transitions et les animations.',
      'Ça m’aide à imaginer comment une interface peut accompagner la lecture d’un récit sans la compliquer, en guidant le regard et en donnant du rythme.',
      'Sa limite : c’est une référence d’interface, pas de récit.',
    ],
  },
  'bitmoji-creation': {
    title: 'Bitmoji',
    meta: 'Bitstrips, puis Snap (Snapchat)',
    about: 'Bitmoji permet de créer un petit avatar dessiné à son image, en quelques minutes. Ensuite, il apparaît dans des centaines de stickers, comme le héros de petites scènes de BD.',
    points: [
      { term: '2007', text: 'À Toronto, la société Bitstrips crée une appli pour faire des BD avec son propre personnage.' },
      { term: '2014', text: 'Bitstrips lance Bitmoji : le même avatar, mais en stickers pour les messages.' },
      { term: '2016', text: 'Snap, l’entreprise de Snapchat, rachète Bitstrips (environ 100 millions de dollars) et arrête l’appli de BD pour garder seulement Bitmoji.' },
    ],
    more: [
      'L’appli a été créée par Bitstrips, puis rachetée par Snap, l’entreprise de Snapchat. On choisit la forme du visage, la coiffure, la couleur des yeux et de la peau, les vêtements et les accessoires.',
      'Ce qui m’intéresse surtout, c’est ce qu’on fait de l’avatar ensuite. Il apparaît dans des centaines de stickers : il fait la fête, il dort, il râle, il fête un anniversaire. On le crée une fois, et il devient le héros de plein de petites scènes, un peu comme dans une BD.',
      'Son style simple et expressif rejoint l’idée de McCloud : un visage simplifié, on s’y reconnaît plus facilement. Ça montre que les gens ont envie de se voir dessinés.',
      'Sa limite : les scènes sont les mêmes pour tout le monde.',
    ],
  },
  'sims-creation': {
    title: 'Les Sims',
    meta: 'Will Wright · Maxis / Electronic Arts · depuis 2000',
    about: 'Dans Les Sims, on crée des personnages (physique, caractère, envies) puis on les fait vivre. Le jeu n’impose aucune histoire : ce sont les personnages créés par le joueur qui la font naître.',
    points: [
      { term: '2000', text: 'Will Wright et le studio Maxis sortent le premier jeu, édité par Electronic Arts.' },
      { term: '2004, 2009, 2014', text: 'Les Sims 2, 3 puis 4 : la création de personnages devient de plus en plus détaillée.' },
      { term: 'Aujourd’hui', text: 'Près de 200 millions de jeux vendus. Depuis 2022, Les Sims 4 est gratuit.' },
    ],
    more: [
      'Les Sims est une série de jeux créée par Will Wright, développée par Maxis et éditée par Electronic Arts depuis 2000. On choisit l’apparence des Sims, mais aussi leurs traits de caractère et leurs envies. Ils travaillent, tombent amoureux, vieillissent.',
      'Ce qui m’a frappée, c’est le côté narratif. Beaucoup de joueurs racontent de vraies histoires avec des captures d’écran légendées, presque comme des planches de BD. Le jeu n’impose pas d’histoire : ce sont les personnages créés qui la font naître.',
      'C’est très proche de mon sujet : créer un personnage donne envie de lui inventer une vie.',
      'Sa limite : ça prend du temps, et c’est au joueur de tout raconter.',
    ],
  },
  'inzoi-creation': {
    title: 'inZOI',
    meta: 'KRAFTON · accès anticipé 2025',
    about: 'inZOI a le créateur de personnages le plus réaliste que j’ai testé, avec plus de 250 options.',
    more: [
      'inZOI est un jeu de simulation de vie du studio coréen KRAFTON, sorti en accès anticipé en 2025. Avant sa sortie, le studio a même proposé gratuitement son créateur de personnages, le Character Studio.',
      'On peut tout modifier : la morphologie, le visage dans ses moindres détails, les cheveux, les vêtements, avec un rendu très réaliste.',
      'Mais cette richesse a un revers : c’est long, et ça peut décourager quelqu’un qui veut juste raconter une histoire. Et on s’identifie moins à un visage très réaliste.',
      'En comparant Bitmoji, Les Sims et inZOI, j’ai compris qu’il faut un juste milieu : assez de choix pour se reconnaître, pas trop pour que ça reste simple.',
    ],
  },
  '16personalities': {
    title: '16Personalities',
    meta: 'NERIS Analytics · questionnaire de personnalité en ligne',
    about: 'Un test de personnalité en ligne très connu : on répond à des affirmations et on obtient un profil illustré.',
    more: [
      'On indique si on est plus ou moins d’accord avec chaque affirmation, sur une échelle. À la fin, on obtient l’un des seize profils du site, avec un nom, un personnage illustré et une longue description.',
      'Ce qui m’intéresse, ce n’est pas la valeur scientifique du test (ce n’est pas un diagnostic), mais la façon dont l’expérience est construite : des questions courtes, une progression visible, et un résultat où l’on se sent vraiment décrit.',
      'C’est une très bonne référence pour la restitution : comment transformer des réponses en un contenu dans lequel la personne se reconnaît.',
      'Sa limite : ça range les gens dans des cases. Moi, je veux que les réponses servent à raconter.',
    ],
  },
  interacty: {
    title: 'Interacty',
    meta: 'Plateforme de contenus interactifs',
    about: 'Interacty permet de créer ses propres quiz et questionnaires à partir de modèles visuels.',
    more: [
      'On peut y fabriquer des quiz, des questionnaires et des tests de personnalité, avec des images, des boutons et des animations.',
      'Ça rend l’expérience beaucoup plus ludique qu’un simple formulaire : le questionnaire devient presque un jeu.',
      'Pour mon projet, une limite importante : quand on demande des informations personnelles, il faut expliquer à quoi elles servent, ne demander que le nécessaire, et laisser le droit de ne pas répondre.',
    ],
  },
  bdnf: {
    title: 'BDnF, la fabrique à BD',
    meta: 'Bibliothèque nationale de France · 2020',
    // Vidéo de présentation officielle de la BnF (YouTube), jouée en fond dans la fiche.
    video: 'c4bne92pqbs',
    about: 'BDnF est une appli gratuite de la Bibliothèque nationale de France pour fabriquer sa propre BD : on assemble des personnages, des décors, des bulles et du texte, sans savoir dessiner. Elle marche sur ordinateur, tablette et téléphone.',
    points: [
      { term: '30 janvier 2020', text: 'Lancée pour le festival d’Angoulême, dans le cadre de « 2020, l’année de la BD » du ministère de la Culture.' },
      { term: 'Pourquoi ?', text: 'Faire découvrir les codes de la BD à tous, surtout à l’école : elle a été créée avec l’Éducation nationale.' },
      { term: 'Gallica', text: 'On peut utiliser de vieilles images des collections de la BnF, ou ses propres dessins.' },
    ],
    more: [
      'Elle a été lancée en 2020 au festival d’Angoulême, pour l’Année de la BD. Elle marche sur ordinateur, tablette et téléphone.',
      'On assemble des personnages, des décors, du texte, des bulles et différentes mises en page. On peut même utiliser de vieilles gravures des collections de la BnF, grâce à Gallica. Elle propose aussi d’autres formats, comme le roman graphique ou des formats pour les réseaux sociaux.',
      'Elle est très utilisée à l’école, avec des fiches qui expliquent les codes de la BD. C’est une référence essentielle : elle prouve que tout le monde peut faire une BD, si l’outil est simple et les éléments sont prêts à l’emploi.',
      'Sa limite : il faut tout inventer soi-même, l’appli ne part pas de notre vie.',
    ],
  },
  openart: {
    title: 'OpenArt',
    meta: 'Création d’images par intelligence artificielle',
    about: 'OpenArt est une plateforme de création d’images par intelligence artificielle. On écrit une phrase (le « prompt ») et l’outil crée l’image. Il a même un générateur pensé pour les cases de BD.',
    points: [
      { term: '2022', text: 'Créé en Californie par Coco Mao et John Qiao, deux anciens de Google.' },
      { term: 'Pourquoi ?', text: 'Au départ, c’était un site pour partager des images d’IA avec les phrases qui les avaient créées, pour apprendre à écrire de bons prompts.' },
      { term: 'Aujourd’hui', text: 'Il rassemble plus de 50 modèles d’IA et crée aussi des vidéos.' },
    ],
    more: [
      'OpenArt est une plateforme de création d’images par IA. On décrit ce qu’on veut voir (c’est le « prompt ») et l’outil génère l’image.',
      'On peut explorer plein de styles graphiques, et il y a même un générateur pensé pour les cases de BD. Ça montre à quel point on peut produire des visuels très vite aujourd’hui.',
      'Mais ces IA ont appris à partir d’images d’artistes qui n’ont pas toujours donné leur accord, et elles risquent de dévaloriser le travail des illustrateurs. Pour moi, l’IA peut aider, mais la création humaine doit rester au centre.',
    ],
  },
  llamagen: {
    // Le site lui-même, à parcourir directement dans la fiche.
    embed: 'https://llamagen.ai',
    title: 'LlamaGen AI',
    meta: 'Création de BD par intelligence artificielle',
    about: 'LlamaGen crée des BD entières avec l’IA, à partir d’une simple idée ou d’un scénario.',
    more: [
      'C’est un outil en ligne pensé pour la bande dessinée. On peut générer des personnages, des cases et des planches complètes, puis retravailler le résultat. Il propose plusieurs formats, comme le manga ou le webtoon.',
      'Il met en avant la cohérence des personnages d’une case à l’autre, qui est l’une des grandes difficultés de la génération d’images.',
      'Sa limite : le résultat reste à retravailler, et il manque souvent de sens et d’émotion. C’est justement ce que l’humain apporte.',
    ],
  },
  graphiste: {
    title: 'Graphiste.com',
    meta: 'Plateforme française de graphistes et d’illustrateurs freelances',
    about: 'On dépose gratuitement son projet (une BD, une illustration…) avec un budget et une date, et des graphistes freelances envoient leurs devis. On compare leurs portfolios, puis on choisit.',
    points: [
      { term: '2014', text: 'L’année de création de la plateforme, selon les comparatifs.' },
      { term: '15 000+', text: 'Graphistes et illustrateurs inscrits, dans plus de 30 catégories.' },
      { term: 'Le prix', text: 'Une planche de BD sur mesure coûte souvent entre 300 et 1 000 €.' },
    ],
  },
  malt: {
    title: 'Malt',
    meta: 'Plateforme de freelances · Paris',
    about: 'Malt met en relation des entreprises et des freelances, dont des illustrateurs et des dessinateurs BD. On cherche un profil, on regarde son travail et ses avis, puis on le contacte directement, sans appel d’offres.',
    points: [
      { term: '2013', text: 'Créé à Paris sous le nom de Hopwork, par Vincent Huguet, Jean-Baptiste Lemée et Hugo Lassiège.' },
      { term: '2017', text: 'Hopwork devient Malt et se lance dans d’autres pays d’Europe.' },
      { term: 'Le prix', text: 'Un dessinateur BD demande autour de 350 € la journée.' },
    ],
  },
  artstation: {
    title: 'ArtStation',
    meta: 'Portfolios d’artistes du monde entier',
    about: 'ArtStation est un grand site où les artistes (BD, illustration, jeu vidéo, animation) montrent leur travail. C’est idéal pour découvrir des styles et trouver la personne dont le dessin correspond au projet.',
    points: [
      { term: '2014', text: 'Créé par Leonard Teo, qui avait déjà fondé CGSociety, un site pour les artistes du numérique.' },
      { term: '2021', text: 'Racheté par Epic Games (Fortnite), qui baisse la commission sur les ventes des artistes à 12 %.' },
      { term: 'Avec Instagram', text: 'Les deux endroits où l’on repère le plus de styles de dessinateurs.' },
    ],
  },
  'emile-cohl': {
    title: 'École Émile Cohl',
    meta: 'École privée de dessin · Lyon et Angoulême',
    about: 'Une école de dessin réputée, qui forme des auteurs de BD, des illustrateurs et des animateurs. Elle porte le nom d’Émile Cohl, un pionnier du dessin animé au début du XXe siècle.',
    points: [
      { term: '1984', text: 'Création de l’école à Lyon. Elle a été l’une des premières à former des auteurs-illustrateurs de BD.' },
      { term: 'Aujourd’hui', text: 'Plus de 850 étudiants, sur deux sites : Lyon et Angoulême.' },
      { term: 'Pour mon projet', text: 'Des étudiants qui cherchent des projets concrets pour leur portfolio.' },
    ],
  },
  pivaut: {
    title: 'École Pivaut',
    meta: 'École d’art privée · Nantes',
    about: 'Une école d’art tournée vers les métiers : illustration, animation, concept art, et une spécialité bande dessinée, uniquement à Nantes.',
    points: [
      { term: '1985', text: 'Création à Nantes : la première école d’art privée de la ville tournée vers les métiers.' },
      { term: 'La formation BD', text: '3 ans après le bac, pour devenir dessinateur-illustrateur (diplôme bac + 3).' },
      { term: 'Pour mon projet', text: 'Des étudiants qui ont besoin de projets réels pour se faire connaître.' },
    ],
  },
  eesi: {
    title: 'L’EESI',
    meta: 'École européenne supérieure de l’image · Angoulême et Poitiers',
    about: 'Une école d’art publique, sous la tutelle du ministère de la Culture. La spécialité bande dessinée se trouve à Angoulême, la capitale de la BD, à côté du festival et de la Cité de la BD.',
    points: [
      { term: '2008', text: 'Ouverture d’un master BD, avec l’université de Poitiers.' },
      { term: 'Jusqu’au doctorat', text: 'On peut y aller jusqu’à un doctorat de création en bande dessinée.' },
      { term: 'Pour mon projet', text: 'Un lien direct avec le monde de la BD à Angoulême.' },
    ],
  },
  bayeux: {
    title: 'La tapisserie de Bayeux',
    meta: 'XIe siècle · Bayeux, Normandie',
    about: 'Une longue bande brodée qui raconte, scène après scène, la conquête de l’Angleterre par Guillaume le Conquérant en 1066. Ce n’est pas encore une BD, mais le principe est déjà là : une suite d’images qu’on lit dans l’ordre.',
    points: [
      { term: 'Près de 70 mètres', text: 'Pour à peine 50 cm de haut : on la lit en marchant, comme on fait défiler un webtoon.' },
      { term: 'Une broderie', text: 'Malgré son nom, ce n’est pas une tapisserie tissée : les images sont brodées à la laine sur une toile de lin.' },
      { term: 'Du texte avec l’image', text: 'De courtes phrases en latin, brodées au-dessus des scènes, disent qui fait quoi.' },
    ],
  },
  'yellow-kid': {
    title: 'The Yellow Kid',
    meta: 'Richard F. Outcault · New York World · 1895',
    about: 'Un petit garçon des rues de New York, habillé d’une grande chemise jaune, publié dans les journaux du dimanche. C’est l’un des premiers personnages de BD à avoir un vrai succès.',
    points: [
      { term: '1895', text: 'Il paraît dans la presse américaine, en couleur, pour attirer les lecteurs.' },
      { term: 'Les bulles', text: 'Il fait partie des séries qui popularisent les bulles ; au début, ses paroles étaient même écrites sur sa chemise.' },
      { term: 'Pour mon sujet', text: 'Grâce aux journaux, la BD devient un divertissement pour tout le monde.' },
    ],
  },
  fenouillard: {
    title: 'La Famille Fenouillard',
    meta: 'Christophe · Le Petit Français illustré · 1889',
    about: 'Une famille de Français moyens qui part faire le tour du monde, avec plein de gaffes. Christophe, de son vrai nom Georges Colomb, est l’un des pionniers de la BD en France.',
    points: [
      { term: '1889', text: 'L’histoire paraît en épisodes dans un journal pour la jeunesse.' },
      { term: 'Le texte sous l’image', text: 'Comme chez Töpffer, il n’y a pas encore de bulles : le récit est écrit sous chaque dessin.' },
      { term: 'Ensuite', text: 'En 1925, Alain Saint-Ogan impose les bulles en France avec Zig et Puce.' },
    ],
  },
  testlibrary: {
    title: 'TestLibrary',
    meta: 'Plateforme de tests et de questionnaires en ligne',
    about: 'Une plateforme qui rassemble beaucoup de tests et de questionnaires : personnalité, connaissances, préférences… On y voit une grande variété de questions et de façons de présenter un résultat.',
    points: [
      { term: 'Ce qui marche', text: 'Des formats de questions variés : choix multiples, échelles, questions ouvertes.' },
      { term: 'Ce qui frustre', text: 'Certains tests font payer pour voir le résultat complet : c’est à éviter dans mon projet.' },
    ],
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
      { type: 'text', text: 'Raconter une histoire avec une suite d’images, c’est bien plus ancien qu’on ne le pense : les **fresques de l’Égypte antique**, puis la **tapisserie de Bayeux** au XIe siècle, près de 70 mètres d’images à lire dans l’ordre.' },
      { type: 'text', text: 'La BD moderne naît vers 1830 à Genève, avec **Rodolphe Töpffer** : une suite de dessins et un texte en dessous, qu’on lit déjà case après case.' },
      { type: 'text', text: 'Puis les journaux la font connaître : **The Yellow Kid** d’Outcault (1895) popularise les bulles aux États-Unis. En France, **La Famille Fenouillard** de Christophe (1889) garde le texte sous l’image, puis Alain Saint-Ogan impose les bulles avec **Zig et Puce** (1925).' },
      { type: 'text', text: 'Au XXe siècle, trois grandes écoles, chacune avec ses codes : la **BD franco-belge** (Hergé), les **comics** américains et le **manga** japonais (Tezuka).' },
      { type: 'definition', term: 'Le neuvième art', text: 'Le surnom de la BD, proposé par le critique Claude Beylie en 1964, en référence au cinéma, le septième art.' },
      { type: 'heading', text: 'Les auteurs que j’ai étudiés' },
      { type: 'text', text: 'Töpffer, Hergé, Tezuka (Astro Boy), Moebius et Art Spiegelman. Chacun a fait avancer la façon de raconter en images, avec les outils de son époque.' },
      { type: 'question', title: 'Mon constat', text: 'Le numérique, c’est simplement l’étape d’après.' },
      img('06', 'bayeux', 'La tapisserie de Bayeux', 'XIe siècle'),
      img('06', 'topffer', 'Planche de Rodolphe Töpffer'),
      img('06', 'yellow-kid', 'The Yellow Kid, Richard F. Outcault', '1895'),
      img('06', 'fenouillard', 'La Famille Fenouillard, Christophe', '1889'),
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
      { type: 'text', text: 'Le questionnaire devient un outil de recherche à la fin du XIXe siècle : en 1873, **Francis Galton** en envoie un à près de 190 scientifiques, dont Darwin. En 1932, **Rensis Likert** invente l’échelle « pas du tout d’accord / tout à fait d’accord », qu’on retrouve encore partout.' },
      { type: 'definition', term: 'Le questionnaire de Proust', text: 'Vers 1886, Marcel Proust, adolescent, remplit l’album de confidences d’une amie : sa couleur préférée, son rêve de bonheur… Ici, les questions ne servent pas à classer, mais à faire un portrait. C’est ce que je voudrais faire en BD.' },
      { type: 'text', text: '**16Personalities** : des questions courtes, une progression visible, et un profil illustré où l’on se reconnaît. **TestLibrary** rassemble beaucoup de tests, mais certains font payer pour voir le résultat : à éviter. **Interacty** permet de créer ses propres quiz : avec des images et des animations, le questionnaire devient presque un jeu.' },
      { type: 'question', title: 'Ce que ça peut apporter à une BD', text: 'Les réponses serviraient à nourrir l’histoire (un lieu, un souvenir, un ton), pas à classer les gens. Il faut dire à quoi elles servent, et chacun reste libre de ne pas répondre.' },
      img('12', '16personalities', 'Questionnaire 16Personalities', '16personalities.com'),
      img('12', 'testlibrary', 'Questionnaire TestLibrary'),
      img('12', 'interacty', 'Le site Interacty', 'interacty.me'),
    ],
  },
  7: {
    short: 'Outils et IA',
    chapter: 'Partie 7',
    title: 'Les outils de création et l’IA',
    blocks: [
      { type: 'text', text: 'Aujourd’hui, on peut faire une BD sans savoir dessiner. J’ai trouvé deux familles d’outils : ceux où l’on assemble des éléments déjà prêts, comme **BDnF**, et ceux qui génèrent des images avec l’IA, comme **OpenArt** ou **LlamaGen**.' },
      { type: 'heading', text: 'D’où vient l’IA ?' },
      { type: 'text', text: 'L’idée date de 1950, avec **Alan Turing** qui se demande si une machine peut penser. Le mot « intelligence artificielle » naît en 1956, à Dartmouth. Mais c’est depuis 2021-2022, avec DALL-E, Midjourney ou Stable Diffusion, que tout le monde peut créer une image en tapant une phrase.' },
      { type: 'definition', term: 'Prompt', text: 'La phrase qu’on écrit pour demander une image à une IA. L’IA ne comprend pas vraiment : elle fabrique une image qui ressemble à ce qu’elle a déjà vu, à partir de milliards d’images faites par des humains.' },
      { type: 'heading', text: 'Ce que l’IA ne fait pas sans l’humain' },
      { type: 'text', text: 'Il faut des artistes pour les images d’entraînement, quelqu’un pour avoir l’idée et choisir, puis quelqu’un pour corriger et donner du sens. Pour **Zarya of the Dawn**, une BD faite avec Midjourney, les États-Unis n’ont protégé en 2023 que le texte et la mise en page : pas les images de l’IA.' },
      { type: 'text', text: 'Et il reste les questions des droits des artistes, de leur place, et du personnage qui change d’une case à l’autre.' },
      { type: 'question', title: 'Ma position', text: 'Il ne faut pas présenter l’IA comme un remplacement des illustrateurs, mais comme un outil éventuel, à utiliser avec réflexion et transparence. Dans mon projet, la création humaine doit rester au centre.' },
      img('13', 'bdnf', 'Interface de BDnF', 'bdnf.bnf.fr'),
      img('13', 'openart', 'Une interface BD créée avec OpenArt', 'openart.ai'),
      img('13', 'llamagen', 'LlamaGen AI', 'llamagen.ai'),
    ],
  },
  8: {
    short: 'Une deuxième idée',
    chapter: 'Partie 8',
    title: 'Une deuxième idée : faire appel à des dessinateurs',
    blocks: [
      { type: 'text', text: 'Au fil de mes recherches sur l’IA et la génération d’images, je me suis dit qu’il valait peut-être mieux faire appel à quelqu’un pour dessiner les BD.' },
      { type: 'heading', text: 'Pourquoi j’ai changé d’angle' },
      { type: 'text', text: 'Les images faites par IA se ressemblent souvent, le style change d’une case à l’autre, et c’est compliqué de garder le même personnage sur toute une histoire. Il y a aussi la question des droits, puisque ces outils sont entraînés sur le travail de vrais artistes. Et en étudiant Eisner, McCloud ou Spiegelman, j’ai compris que la force d’une BD, c’est la main et le regard de la personne qui dessine.' },
      { type: 'heading', text: 'Faire appel à des dessinateurs' },
      { type: 'text', text: 'La personne raconte son histoire, répond aux questions et crée son avatar, puis c’est un vrai dessinateur qui met tout ça en images. Le récit reste personnalisé, mais avec une vraie touche humaine. Et ça fait travailler des artistes au lieu de les remplacer, notamment des jeunes auteurs qui cherchent des projets pour se lancer.' },
      { type: 'question', title: 'En résumé', text: 'Première idée : l’IA dessine la BD à partir des réponses. Deuxième idée : un vrai dessinateur réalise la BD, et l’IA sert seulement d’aide (brouillon, aperçu du rendu).' },
      { type: 'heading', text: 'Trouver des dessinateurs' },
      { type: 'text', text: 'Je ne suis pas dessinatrice, alors j’ai cherché avec qui travailler. En BD, c’est d’ailleurs courant que l’un raconte et qu’un autre dessine : Astérix, c’est **Goscinny** au scénario et **Uderzo** au dessin.' },
      { type: 'list', items: [
        '**Les plateformes de freelances** : sur Graphiste.com, on dépose une annonce gratuitement et les dessinateurs répondent ; une planche sur mesure coûte souvent entre 300 et 1 000 €. Sur Malt, un dessinateur BD demande autour de 350 € la journée.',
        '**Les écoles et les réseaux** : des étudiants d’écoles de BD (Pivaut, Émile Cohl, EESI) cherchent des projets pour leur portfolio. On peut aussi repérer des auteurs via l’adaBD, les festivals comme Angoulême, ou Instagram.',
      ] },
      { type: 'question', title: 'Ce que j’en retiens', text: 'Faire dessiner chaque BD à la main coûterait trop cher. Mais un dessinateur pourrait créer le style, les personnages de base et quelques planches modèles.' },
      img('14', 'graphiste', 'Graphiste.com', 'graphiste.com'),
      img('14', 'malt', 'Malt', 'malt.fr'),
      img('14', 'artstation', 'ArtStation', 'artstation.com'),
      img('14', 'emile-cohl', 'École Émile Cohl', 'cohl.fr'),
      img('14', 'pivaut', 'École Pivaut', 'ecole-pivaut.fr'),
      img('14', 'eesi', 'L’EESI, Angoulême', 'eesi.eu'),
    ],
  },
  9: {
    short: 'La cible',
    chapter: 'Partie 9',
    title: 'À qui s’adresse le projet',
    blocks: [
      { type: 'text', text: 'Je vise des personnes qui aiment la **BD**, le **webtoon**, la **personnalisation** et le **numérique** : celles qui lisent sur leur téléphone, jouent aux jeux vidéo ou se sont déjà créé un avatar.' },
      { type: 'text', text: 'Plutôt des jeunes adultes, autour de **18–30 ans**. Mais plus que l’âge, ce sont ces envies qui comptent : garder un souvenir en BD, ou en offrir une à un proche, sans savoir dessiner.' },
      { type: 'heading', text: 'Ce que je vais leur demander' },
      { type: 'list', items: [
        'Lisez-vous des BD, des mangas ou des webtoons ?',
        'Aimeriez-vous transformer un souvenir en récit illustré ?',
        'Qu’est-ce qui pourrait vous freiner : le temps, le prix, l’IA ?',
      ] },
      { type: 'question', title: 'À vérifier', text: 'C’est encore une hypothèse. Je vais la tester avec un questionnaire et des entretiens.' },
    ],
  },
  10: {
    short: 'Conclusion',
    chapter: 'Partie 10',
    title: 'Conclusion et problématique',
    blocks: [
      { type: 'text', text: 'Ces recherches m’ont appris à **comprendre comment marche une BD** : la gouttière, les cases qui se répondent, le lecteur qui imagine ce qui se passe entre deux images.' },
      { type: 'text', text: 'Elles m’ont fait découvrir des formats que je ne connaissais pas. **The Boat** est celui qui m’a le plus plu : le dessin, le son et le défilement racontent ensemble. Le webtoon, je le connaissais déjà, mais je le regarde maintenant autrement.' },
      { type: 'text', text: 'Les avatars m’ont appris quelque chose de logique, mais important : **plus un visage est simple, plus on s’y reconnaît**. C’est une vraie piste pour une BD personnalisée.' },
      { type: 'text', text: 'Et faire ce travail sous forme de **web-documentaire**, ça m’a permis d’être vraiment dans le sujet : on se promène, on entre, on découvre. C’est plus vivant qu’un dossier, et on y met une vraie touche de soi.' },
      { type: 'question', title: 'Ma problématique', text: 'Comment le numérique permet-il de créer des bandes dessinées personnalisées ?' },
      { type: 'text', text: 'La suite : interroger ma cible, faire mes premiers essais graphiques, et choisir entre mes deux idées.' },
      { type: 'text', text: '**Merci de votre attention !**' },
    ],
  },
  11: {
    short: 'Sources',
    chapter: 'Annexe',
    title: 'Sources',
    blocks: [
      { type: 'definition', term: 'À propos de ce web-documentaire', text: 'Ce site a été réalisé avec l’aide de l’IA : pour le décor (la rue, les maisons, les pièces en 3D) et pour retravailler mes textes, c’est-à-dire les reformuler, les raccourcir et les adapter à l’oral. Les recherches, le contenu et les choix restent les miens.' },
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

// Le quartier : un rond-point, et une rue par grand thème. Les maisons d'une même rue parlent du même sujet.
export const streets = [
  { id: 'bulles', name: 'Rue des Bulles', theme: 'Comprendre la BD', from: 1, to: 4 },
  { id: 'avatars', name: 'Allée des Avatars', theme: 'La personnalisation', from: 5, to: 7 },
  { id: 'projet', name: 'Avenue du Projet', theme: 'Mon projet', from: 8, to: 11 },
]

export const houses = roomStyles.map((room, index) => {
  const facade = facades[index]
  const street = streets.findIndex((candidate) => index + 1 >= candidate.from && index + 1 <= candidate.to)
  // Place dans sa rue : 1re maison à gauche, 2e en face, puis on avance.
  const slot = index + 1 - streets[street].from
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
    street,
    side: slot % 2 === 0 ? -1 : 1,
    row: Math.floor(slot / 2),
    content: houseContents[index + 1] || { title: '', blocks: [] },
  }
})
