/* ============================================================================
   NAOS-9 — moteur de dialogue (sans dépendance, sans réseau)
   Esclaves du Temps — Laurent Prestigiacomo
   ----------------------------------------------------------------------------
   Une réponse = ouverture (o) + cœur (c) + finale (f). Voir la bible de voix.
   Le moteur ne contient aucun texte : tout vient de naos-data.js et de
   naos-plus.js (lot 5 « Présence »).
   Utilisable dans le navigateur (window.NaosEngine) et dans Node (tests).
   ============================================================================ */
(function (root) {
  "use strict";

  var P_OUVERTURE = 0.6;    // chance d'avoir une ouverture
  var P_FINALE = 0.55;      // chance d'avoir une finale
  var P_BROUILLAGE = 1 / 15; // bible 6.2 : brouillage visuel rare
  var INSISTE_A = 3;        // même thème demandé 3 fois : elle le remarque
  var RETOUR_MIN_MS = 60 * 60 * 1000; // au-delà d'une heure, c'est un retour

  /* ---- Le prénom du lecteur (choix du 13.11.2026) -----------------------
     Il vit dans l'état du moteur, donc dans la mémoire locale de l'appareil :
     il n'en sort jamais, et « Purger la mémoire » l'efface. */
  var P_ADRESSE = 1 / 6;                       // ailleurs : une réponse sur six l'appelle par son prénom
  var NOM_LIGNE = { porte_ok: 0.7 };           // après un test réussi
  var NOM_THEME = { salut: 0.5, adieu: 0.5 };  // bonjour, au revoir
  var NOM_RETOUR = 0.85, NOM_RETOUR_O = 0.4;   // au retour : presque toujours, en ouverture ou dans le cœur
  var SANS_ADRESSE = ["salut", "adieu", "insulte"];

  /* ---- Le fil de la conversation (choix du 13.11.2026) -------------------
     Dernier sujet, sujets déjà abordés, question en attente : tout vit dans
     l'état du moteur, sur l'appareil, et s'efface avec lui. */
  var P_QUESTION = 1 / 8;      // elle pose parfois une question à la place de la finale
  var QUESTION_APRES = 2;      // jamais dans les deux premiers échanges
  var QUESTION_ECART = 4;      // ni deux questions à moins de quatre échanges
  var P_RAPPEL = 0.6;          // quand le lecteur revient à un sujet déjà abordé
  var P_RETOUR_SUJET = 0.5;    // au retour, elle peut nommer le dernier sujet
  var SUITE = /^(pourquoi( ca| donc| pas)?|comment ca|c est a dire|continue|encore|vas y|raconte|raconte moi|explique|explique moi|dis m en plus|dis moi en plus|dis en plus|developpe|precise|et (alors|apres|ensuite|puis|donc|lui|elle|eux|toi)|ah bon|ah oui|vraiment|c est tout|la suite|ensuite|mais encore|et|et toi|et pour toi|et chez toi|pareil|moi aussi|moi non plus|c est vrai|tu es sure|t es sure|sure|une autre|encore une|un autre|encore un|autre chose|plus|dis m en encore|et sinon|ah|oh|ah d accord|d accord et)$/;
  var REP_OUI = /^(oui|si|ouais|ouaip|exact|exactement|bien sur|evidemment|carrement|un peu|je crois|je pense|souvent|toujours)( |$)/;
  var REP_NON = /^(non|nan|pas du tout|pas vraiment|jamais|aucunement|rarement)( |$)/;

  /* ---- Lot 5 « Présence » (choix du 01.12.2026) ---------------------------
     Moins ELIZA, sans IA générative : rythme, oreille hors ligne, actes de
     discours, mémoire de ce que dit le lecteur, réponses différées, fils
     personnels, humeur durable, geste. Tout reste sur l'appareil. */
  /* Lot 6 : la forme de la question décide du morceau d'une fiche (savoir « c » ou avis « a »),
     et de la réponse quand rien n'est reconnu. */
  var FORME_AVIS = /^(que|qu) (penses tu|pense tu|en penses tu|dis tu)|(^| )(tu aimes|aimes tu|tu adores|tu preferes|preferes tu|ton avis|tu trouves|trouves tu|tu kiffes|ca te plait|ca te dit)( |$)|(^| )(ton|ta|tes) ([a-z]+ ){0,2}(prefere|preferee|preferes|preferees|favori|favorite)( |$)|(^| )(quel|quelle|quels|quelles) (est|sont) (ton|ta|tes) /;
  var FORME_DEF = /^(c est quoi|c etait quoi|c est qui|c etait qui|qu est ce que|qu est ce qu|qu est ce|qui est|qui etait|qui sont|qui etaient|qui a|explique moi|explique|definis|definition|que signifie|que veut dire|ca veut dire quoi|tu connais|connais tu|tu sais ce qu|sais tu ce qu|parle moi d|parle moi de|dis moi ce qu)( |$)| (c est quoi|c est qui|ca veut dire quoi)$/;
  /* Lot 6b : les fiches du roman sont brouillées dans le fichier public (illisibles à l'œil nu, pas un coffre).
     Même clé côté assemblage (naos9_plus_build.js). */
  var CLE_BROUILLAGE = "naos9-sceau-du-roman";
  function debrouiller(s) {
    var bin = typeof atob === "function" ? atob(s) : Buffer.from(s, "base64").toString("binary");
    var o = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i) ^ CLE_BROUILLAGE.charCodeAt(i % CLE_BROUILLAGE.length);
    return new TextDecoder().decode(o);
  }

  var REVELER_OUI = /^(oui|ouais|si|vas y|allez|dis le|dis le moi|dis le moi quand meme|dis moi|quand meme|revele|revele le|je veux savoir|je veux|montre|raconte|tant pis)( |$)|quand meme/;
  var REVELER_NON = /^(non|nan|j attends|je prefere attendre|attends|plus tard|pas encore|non merci|surtout pas|je veux pas|je ne veux pas)( |$)/;
  var P_COURT = 0.35;          // message court du lecteur : ouvertures et finales plus rares
  var P_MOT_SEUL = 0.25;       // un « oui » ou un « non » : parfois un seul mot (4.6)
  var P_MOT_SEUL_ACTE = 0.25;  // le lecteur parle de lui : parfois un seul mot
  var P_DIFFERE = 0.1;         // sur un thème profond : « Pas maintenant. »
  var DETTE_MIN = 3, DETTE_MAX = 6;   // elle revient sur une réponse due après 3 à 6 échanges
  var P_DETTE_RETOUR = 0.6;    // ou à la visite suivante
  var P_APRES_FIL = 0.15;      // après une réponse : une étape d'un de ses fils
  var P_APRES_FAIT = 0.22;     // ... ou le rappel d'un fait confié
  var P_APRES_REPONSE = 0.12;  // ... ou d'une réponse gardée
  var P_FIL_RETOUR = 0.35;     // au retour, une étape d'un fil
  var FAIT_DELAI = 4;          // jamais de rappel avant quatre échanges (ou la visite suivante)
  var FAIT_MAX = 3;            // trois rappels au plus par fait
  var FILS_PAR_VISITE = 2;     // deux étapes de fil par visite au plus
  var RELANCES_PAR_VISITE = 2; // elle parle au silence deux fois par visite au plus
  var TOUCHES_DITES = 3;        // le toucher : ce qu'elle en dit, par visite au plus
  var P_GESTE = 0.5;           // remarque sur le geste, une fois par visite au plus
  var P_AVEU = 1 / 3;          // perdue : l'aveu canon une fois sur trois, l'élan sinon
  var P_COUPEE = 0.75;         // coupée : elle le relève trois fois sur quatre
  var ABSENCE_MIN_MS = 6 * 60 * 60 * 1000;   // traces d'absence au-delà de six heures
  var GESTE_EFFACE = 12, GESTE_PAUSE_MS = 8000, GESTE_LONG_MS = 60000;
  var REPONSES_MAX = 8;
  // Oreille hors ligne : seuils du score de proximité (réglés sur le banc d'essai).
  // Deux mots touchés au moins, avec une avance nette sur le deuxième thème ;
  // un seul mot touché ne suffit que si le message n'en contient pas d'autre.
  var PROCHE_SEUIL_2 = 8, PROCHE_MARGE = 1.4;               // deux mots touchés ou plus, avance nette
  // Mots réels voisins d'une clé : jamais pris pour une faute de frappe (complète le vocabulaire des fragments).
  var JAMAIS_A_PEU_PRES = ("montagne montagnes travailler travaille travailles travaillez travaillent travaillons " +
    "pomme pommes livre livres tempe tempes souffre souffres souffrent enclave enclaves penser").split(" ");
  // Jamais choisis par la proximité : les thèmes scellés (une porte sur un malentendu), les poètes
  // (leurs titres contiennent des mots courants) et les formules sociales.
  var VETO_NEUTRES = ["exist", "aide", "personn", "sers", "vaux", "rien"];
  // Les thèmes sensibles (détresse, tristesse, angoisse) ne sont jamais devinés : voir construireVocab.
  var HORS_PROXIMITE = ["adieu", "salut", "cava", "merci", "aide", "ouinon", "insulte", "baudelaire", "blaga",
    "dickinson", "eminescu", "hugo", "labe", "lamartine", "nerval", "pessoa", "rilke", "rimbaud", "ronsard",
    "verlaine", "villon"];
  // Thèmes où elle peut différer sa réponse
  var PROFONDS = ["conscience", "mort", "dieu", "sens", "identite", "liberte", "temps", "peur",
                  "solitude", "amour", "espoir", "humains", "transhumanisme", "bonheur"];
  // Thèmes dont les fragments nourrissent le score de proximité (les autres : clés et lexique seuls)
  var VOCAB_FRAGMENTS = ["temps", "liberte", "conscience", "mort", "peur", "solitude", "amour", "bonheur",
                         "espoir", "sens", "dieu", "humains", "identite", "bot", "ctcorp", "compresses",
                         "philosophie", "poesie", "transhumanisme", "alchimie", "hermetisme", "gnose", "oeuvre",
                         "elements", "donnees", "localisation", "age", "archives-consciences", "archives-fracture",
                         "archives-mains", "archives-peurs", "archives-travail"];
  var MOTS_VIDES = ("a ai aie aies ait alors as au aucun aucune aussi autre autres aux avec avez avoir avons " +
    "bah ben bien bon c ca car ce ceci cela celle celles celui ces cet cette ceux chaque chez ci comme comment " +
    "d dans de des deja depuis donc dont du elle elles en encore est et etaient etait ete etre eu eux fait faire " +
    "fais faut il ils j je jamais juste l la le les leur leurs lui m ma mais me meme mes moi mon n ne ni non nos " +
    "notre nous o on ont ou oui par parce pas peu peut peux plus pour pourquoi puis qu quand que quel quelle " +
    "quelles quels qui quoi s sa sans se ses si sois soit son sont sous suis sur t ta te tes toi ton tous tout " +
    "toute toutes tres tu un une unes uns va vais vas veux vers voila vont vos votre vous vu y c est qu est " +
    "est ce dis dit dire sais sait savoir crois pense penses trop vraiment rien quelque chose chose truc " +
    "tellement beaucoup souvent toujours parfois aujourd hui demain hier matin soir midi ici faire font " +
    "vrai vraie choses trucs merci stp svp").split(" ");

  var LETTRE = "A-Za-zÀ-ÖØ-öø-ÿ", FIN_MOT = "(?![" + LETTRE + "])";
  var NOM = "\\s*[:,]?\\s*([" + LETTRE + "][" + LETTRE + "'’-]*)";
  // « je m'appelle », « mon prénom est », « appelle-moi »… : le lecteur donne un nom.
  var RE_NOMMER = new RegExp("(?:^|[^" + LETTRE + "])(?:j(?:e|['’])?\\s*m['’ ]?\\s*ap+el+e" +
    "|mon\\s+(?:nom|pr[ée]nom)" + FIN_MOT + "(?:\\s*,?\\s*(?:est|c['’ ]?\\s*est)" + FIN_MOT + ")?" +
    "|ap+el+e[\\s-]*moi(?:\\s+plut[ôo]t)?|tu\\s+peux\\s+m['’ ]?\\s*ap+el+er|on\\s+m['’ ]?\\s*ap+el+e" +
    "|je\\s+me\\s+(?:nomme|pr[ée]nomme))" + FIN_MOT + NOM, "gi");
  // « moi c'est », « je suis » : un prénom, ou tout autre chose (« moi c'est pareil », « je suis fatigué »).
  var RE_DIRE = new RegExp("(?:^|[^" + LETTRE + "])(moi\\s*,?\\s*c['’ ]?\\s*est|je\\s+suis)" + FIN_MOT + NOM, "gi");
  var RE_LETTRE = new RegExp("[" + LETTRE + "]");
  // Devant « moi c'est » ou « je suis » : rien, une ponctuation, ou un bonjour.
  var DEVANT = /^(et|moi|(bonjour|bonsoir|salut|coucou|hello|hey|re|rebonjour|yo)( naos( 9)?)?( et)?( moi)?)$/;
  var SALUTS = /(^| )(bonjour|bonsoir|salut|coucou|hello|hey|rebonjour)( |$)/;
  var OUBLI = /(^| )(oublie[rsz]?|efface[rsz]?|supprime[rsz]?|retire[rsz]?)( [a-z]+){0,2} (mon nom|mon prenom|ce prenom|le prenom que je t ai (donne|dit))( |$)|(^| )ne (retiens|retenez|garde|gardez) (pas|plus) (mon nom|mon prenom)( |$)/;
  var PAS_OUBLI = /(^| )n (oublie|efface|supprime|retire)|(^| )(oublie|efface|supprime|retire)[a-z]* (pas|jamais)( |$)/;
  var DEMANDE = /(^| )(comment je m ap+el+e|quel est mon (pre)?nom|c est quoi mon (pre)?nom|mon (pre)?nom c est quoi|tu (connais|sais|retiens|as retenu|as garde|te souviens de|te rappelles de|te rappelles|te rappelle) mon (pre)?nom|tu (sais|te souviens|te rappelles) comment je m ap+el+e)( |$)/;
  var RECONNAIS = /(^| )(tu te souviens de moi|tu te rappelles de moi|tu me reconnais|tu sais qui je suis)( |$)/;
  var OUI = /^(oui|si|ouais|ouaip|yes|exact|exactement|vraiment|bien sur|evidemment|absolument|tout a fait|carrement|affirmatif|c est ca|c est bien ca|j insiste|insiste|je t assure|promis|je te jure|je le jure|je confirme|confirme|c est (vraiment |bien )?(mon (vrai )?(pre)?nom|moi|le mien|vrai))( |$)/;
  var NON = /^(non|nan|pas du tout|pas vraiment|je plaisante|je rigole|je blague|c est une blague|c est pas mon (pre)?nom|ce n est pas mon (pre)?nom)( |$)/;
  // « Oublie ce que je t'ai dit » : les faits confiés et les réponses gardées (le prénom a sa propre phrase).
  var OUBLI_FAITS = /(^| )(oublie|efface|supprime)[rsz]? (tout )?(ce que (je t ai (dit|confie|raconte)|tu sais (de|sur) moi|tu as retenu|tu retiens|tu as garde)|tout ce que tu sais|mes infos|mes informations|mes donnees)( |$)|^(oublie|efface) tout$/;
  // Après « moi c'est » ou « je suis », un mot sans majuscule n'est un prénom que s'il est dans cette liste.
  var PRENOMS = ("laurent laura lea leo louis lucas hugo jules adam gabriel raphael arthur nathan ethan noah paul tom theo " +
    "maxime thomas nicolas julien antoine alexandre jean jacques michel philippe patrick alain christophe stephane " +
    "sebastien olivier frederic eric david daniel marc francois vincent benoit fabrice didier thierry pascal dominique " +
    "bernard andre rene robert claude marcel luc yves serge gilles bruno herve cedric jerome gregory mathieu matthieu " +
    "romain kevin anthony florian quentin clement valentin adrien damien guillaume baptiste simon victor martin samuel " +
    "elias liam sacha mael timeo enzo mathis axel noe aaron yanis rayan amine mehdi karim samir youssef omar ali mohamed " +
    "ahmed hassan ibrahim ismael kenza yasmine ines sarah lina nora salma amira leila nadia sofia sophie julie marion " +
    "camille manon chloe emma jade alice lucie clara zoe anna louise ambre eva elise juliette charlotte pauline margaux " +
    "mathilde celine nathalie isabelle sandrine valerie stephanie christine catherine sylvie veronique martine monique " +
    "francoise nicole brigitte chantal annie anne helene caroline aurelie emilie elodie melanie audrey laetitia virginie " +
    "sabrina vanessa jessica amandine justine morgane oceane laure agathe apolline capucine romane lena louna mila " +
    "giulia giuseppe marco luca matteo alessandro francesca chiara elena giovanni salvatore antonio vincenzo carla " +
    "maria jose carlos juan miguel pablo javier lucia carmen ana pedro jan pieter wout lotte sanne femke jens bram ruben " +
    "kai finn noa liv elin emil oskar luka nikola ivan olga natalia anastasia dmitri igor katarzyna piotr tomasz agnieszka " +
    "magda ewa marek jakub michal dorota zofia mihai andrei ioana radu cristina james john mike chris emily kate lisa " +
    "lou mia nina eve gaelle maelle solene celia elsa marine laurie lauren laurence florence delphine estelle coralie " +
    "noemie maelys ysaline vinciane fabienne pascale sabine severine geraldine ingrid joelle marianne myriam nadine " +
    "carine karine murielle mireille liliane francine danielle michele patricia jacqueline josiane bernadette ginette " +
    "jeanne marguerite suzanne simone odette yvette colette denise germaine marthe madeleine therese paulette renee " +
    "lucienne yvonne josette georges henri roger albert fernand raymond gerard christian joseph emile edouard felix " +
    "gaspard lucien jonathan joachim jeremy loic ludovic mickael michael nathanael renaud sylvain tanguy tristan ulysse " +
    "william arnaud aurelien benjamin bertrand boris cyril dylan emmanuel fabien franck gauthier gael hadrien joris " +
    "killian lionel marius morgan nils remi thibault thibaut xavier yannick wassim younes zakaria sami nabil bilal " +
    "hamza ilyes anas adem hicham khalid rachid mustapha farid nordine aicha fatima khadija meryem nour rania souad " +
    "zineb dounia imane hajar malak maryam assia samira latifa naima hafsa mourad malek " +
    "anne-sophie marie-claire jean-marc jean-pierre jean-luc jean-paul anne-marie pierre-yves marie-christine").split(" ");
  // Ces prénoms sont aussi des mots (« je suis marié ») : admis seulement après « je m'appelle ».
  var AMBIGUS = "marie rose claire max pierre ange blanche aube aurore jade prune".split(" ");
  var PAS_UN_PRENOM = ("pas plus moins rien personne quelqu quelquun moi toi lui elle nous vous eux un une le la les l du de des d " +
    "ton ta tes mon ma mes son sa ses votre notre ce ca cela ceci comme aussi encore bien mal tres trop assez beaucoup peu pareil meme " +
    "different differente pire mieux vrai faux oui non si quoi qui que quand ou tout toute tous toujours jamais souvent parfois " +
    "ici en au aux a dans sur pour par avec sans chez et mais donc or ni car ok bon bonne super desole desolee triste " +
    "fatigue fatiguee perdu perdue seul seule content contente heureux heureuse malade pret prete curieux curieuse nul nulle " +
    "belge francais francaise suisse canadien canadienne italien italienne humain humaine robot ia dieu lecteur lectrice " +
    "inconnu inconnue anonyme etudiant etudiante prof professeur fan auteur auteure ecrivain la bas deja comment pourquoi " +
    "combien quel quelle quels quelles lequel laquelle demain hier aujourd maintenant vite bientot tard tot ensuite alors " +
    "apres avant juste simplement seulement vraiment partout surtout presque ainsi autrement naos9 personne").split(" ");
  // Les noms du roman : refusés, sauf si le lecteur insiste. NAOS-9 a sa propre réplique.
  var PERSONNAGES = "kael sena jarek marten hendrik seong vaedran ilarion adara kazimir tadeusz jansen reya janus argus".split(" ");
  var SIENS = ["naos"];

  /* ---- Les faits que le lecteur confie (lot 5) -----------------------------
     Des motifs stricts, jamais de déduction : seulement ce que le lecteur dit
     de lui. Rien n'est capté sur un thème sensible ni pendant un test. */
  var METIERS = ("infirmier infirmiere medecin docteur chirurgien chirurgienne pharmacien pharmacienne dentiste " +
    "kine kinesitherapeute sage-femme aide-soignant aide-soignante ambulancier ambulanciere pompier pompiere policier policiere " +
    "gendarme militaire soldat avocat avocate juge notaire comptable banquier banquiere assureur " +
    "enseignant enseignante professeur professeure prof institutrice instituteur educateur educatrice " +
    "etudiant etudiante chercheur chercheuse ingenieur ingenieure informaticien informaticienne developpeur developpeuse " +
    "programmeur programmeuse technicien technicienne electricien electricienne plombier plombiere menuisier menuisiere " +
    "macon charpentier charpentiere peintre carreleur couvreur mecanicien mecanicienne chauffeur chauffeuse " +
    "livreur livreuse facteur factrice postier postiere caissier caissiere vendeur vendeuse commercial commerciale " +
    "serveur serveuse cuisinier cuisiniere boulanger boulangere boucher bouchere patissier patissiere barman barmaid " +
    "agriculteur agricultrice fermier fermiere eleveur eleveuse jardinier jardiniere fleuriste coiffeur coiffeuse " +
    "esthéticienne estheticienne architecte designer graphiste photographe journaliste ecrivain ecrivaine auteur autrice " +
    "traducteur traductrice libraire bibliothecaire musicien musicienne chanteur chanteuse comedien comedienne acteur actrice " +
    "danseur danseuse artiste sculpteur sculptrice psychologue psychiatre therapeute assistant assistante secretaire " +
    "retraite retraitee chomeur chomeuse ouvrier ouvriere operateur operatrice magasinier magasiniere manutentionnaire " +
    "cariste soudeur soudeuse agent agente employe employee fonctionnaire cadre directeur directrice gerant gerante " +
    "veterinaire biologiste chimiste physicien physicienne mathematicien mathematicienne philosophe historien historienne " +
    "pilote steward hotesse marin pecheur pecheuse routier routiere conducteur conductrice").split(" ");
  var PAS_UN_METIER = /^(la|là|ici|fatigue|fatiguee|d accord|sur|sure|perdu|perdue|en train|desole|desolee|pret|prete|seul|seule|content|contente|triste|malade|la pour|en retard|en avance|occupe|occupee)( |$)/;
  var ANIMAUX = { chat: "ton chat", chats: "tes chats", chatte: "ta chatte", chien: "ton chien", chiens: "tes chiens",
    chienne: "ta chienne", lapin: "ton lapin", lapine: "ta lapine", cheval: "ton cheval", chevaux: "tes chevaux",
    jument: "ta jument", hamster: "ton hamster", perroquet: "ton perroquet", perruche: "ta perruche", tortue: "ta tortue",
    furet: "ton furet", poisson: "ton poisson", poissons: "tes poissons", oiseau: "ton oiseau", serpent: "ton serpent" };
  var INSTRUMENTS = "guitare piano violon batterie basse flute saxophone saxo trompette violoncelle harpe accordeon ukulele clarinette contrebasse orgue synthe synthetiseur harmonica percussions clavier trombone hautbois cornemuse".split(" ");

  function cleNom(nom) { return norm(nom).replace(/ /g, ""); }
  PRENOMS = PRENOMS.map(cleNom); AMBIGUS = AMBIGUS.map(cleNom);
  function capitaliser(nom) {
    return nom.toLowerCase().replace(/(^|[-'’ ])([a-zà-öø-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  function avecPrenom(f) { return f.t.indexOf("{prenom}") !== -1; }
  function sansPrenom(f) { return f.t.indexOf("{prenom}") === -1; }
  function enMajuscules(texte) {
    var l = String(texte).replace(new RegExp("[^" + LETTRE + "]", "g"), "");
    return l.length > 3 && l === l.toUpperCase();
  }

  function norm(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/œ/g, "oe").replace(/æ/g, "ae")   // « Œuvre » → « oeuvre »
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[’'\-]/g, " ")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* « * » accepte toute terminaison ; « ^ » en tête exige le début du message.
     Lot 5 : une clé qui finit par une lettre accepte aussi son pluriel (« dieux », « morts »). */
  function cleVersRegex(cle) {
    var debut = cle.charAt(0) === "^";
    var motif = norm(cle.replace(/\*/g, "WILDCARDX"))
      .replace(/wildcardx/g, "[a-z0-9]*");
    if (!/\*\s*$/.test(cle) && /[a-rt-wy]$/.test(motif)) motif += "(?:s|x)?";
    return new RegExp((debut ? "^" : "(?:^| )") + motif + "(?: |$)");
  }

  /* Distance d'édition bornée (fautes de frappe) : au-delà de « max », on abandonne. */
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var prec = [], cour = [], i, j;
    for (j = 0; j <= b.length; j++) prec[j] = j;
    for (i = 1; i <= a.length; i++) {
      cour = [i];
      var mini = i;
      for (j = 1; j <= b.length; j++) {
        var cout = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cour[j] = Math.min(prec[j] + 1, cour[j - 1] + 1, prec[j - 1] + cout);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) {
          cour[j] = Math.min(cour[j], prec[j - 2 < 0 ? 0 : j - 2] + 1);   // lettres inversées
        }
        if (cour[j] < mini) mini = cour[j];
      }
      if (mini > max) return max + 1;
      prec = cour;
    }
    return prec[b.length];
  }

  /* Radical grossier pour le score de proximité : on retire les terminaisons courantes. */
  var SUFFIXES = ["issements", "issement", "ations", "ation", "ements", "ement", "ments", "ment", "ances", "ance",
    "ences", "ence", "ismes", "isme", "istes", "iste", "ites", "ite", "euses", "euse", "eurs", "eur", "ives", "ive",
    "ifs", "if", "iques", "ique", "ables", "able", "ibles", "ible", "antes", "ante", "ants", "ant", "ees", "ee", "es",
    "er", "ez", "s", "x", "e"];
  function radical(m) {
    if (m.length <= 4) return m;
    for (var i = 0; i < SUFFIXES.length; i++) {
      var s = SUFFIXES[i];
      if (m.length - s.length >= 4 && m.slice(-s.length) === s) return m.slice(0, -s.length);
    }
    return m;
  }

  function dureeEnMots(ms) {
    var min = Math.max(1, Math.round(ms / 60000));
    if (min < 60) return min + (min > 1 ? " minutes" : " minute");
    var h = Math.round(min / 60);
    if (h < 48) return h + (h > 1 ? " heures" : " heure");
    var j = Math.floor(h / 24), reste = h - j * 24;
    var txt = j + " jours";
    if (j < 7 && reste > 0) txt += " et " + reste + (reste > 1 ? " heures" : " heure");
    return txt;
  }

  function etatNeuf() {
    return { v: 1, servis: {}, comptes: {}, tours: 0, visites: 0, vuLe: 0 };
  }

  function Engine(data, etat, opts) {
    opts = opts || {};
    this.data = data;
    this.etat = etat && etat.v === 1 ? etat : etatNeuf();
    this.rng = opts.rng || Math.random;
    this.sansBrouillage = !!opts.sansBrouillage;
    this.niveauLecteur = typeof opts.niveau === "function" ? opts.niveau : function () { return -1; };
    this.maintenant = typeof opts.horloge === "function" ? opts.horloge : function () { return Date.now(); };
    this.roles = {};
    this.index = [];
    this.flous = [];
    this.fils = [];
    this.liens = {};
    this.lexique = {};
    this.vocab = null;
    this.cache = null;
    var self = this;
    var scelles = (data.paliers && data.paliers.scelles) || {};
    Object.keys(scelles).forEach(function (id) {
      if (!data.themes[id]) {
        data.themes[id] = { cles: scelles[id].cles, palier: scelles[id].palier, scelle: true, o: [], c: [], f: [], e: scelles[id].e || [] };
      }
    });
    // Le lot 5 s'ajoute sans rien remplacer : rôles, fils, liens, lexique.
    var plus = opts.plus || null;
    if (plus) {
      Object.keys(plus.themes || {}).forEach(function (id) {
        var t = plus.themes[id];
        if (t.b) {
          ["o", "c", "f", "a", "n", "w"].forEach(function (m) { (t[m] || []).forEach(function (f) { f.t = debrouiller(f.t); }); });
          delete t.b;
        }
        if (!data.themes[id]) data.themes[id] = t;
      });
      // La clé du raccourci vers les couches scellées (« Dis-le-moi quand même »), brouillée elle aussi.
      this.raccourci = plus.raccourci ? { palier: plus.raccourci.palier, cle: debrouiller(plus.raccourci.cle) } : null;
      this.fils = plus.fils || [];
      this.liens = plus.liens || {};
      this.lexique = plus.lexique || {};
      this.pistesData = plus.pistes || null;
      this.sujets = plus.sujets || {};   // lot 6b : le nom à dire des thèmes scellés (« Kael », « l'Arche »…)
    }
    Object.keys(data.themes).forEach(function (id) {
      var t = data.themes[id];
      if (t.role) self.roles[t.role] = id;
      self.indexer(id, t.cles || [], t.priorite || 0, false, t.fiche ? 4 : 0);
    });
    if (plus && plus.lexique) {
      Object.keys(plus.lexique).forEach(function (id) {
        var t = data.themes[id];
        if (t) self.indexer(id, plus.lexique[id], t.priorite || 0, true);
      });
    }
  }

  /* Range des clés dans l'index exact, et les clés d'un mot dans l'index des fautes de frappe. */
  Engine.prototype.indexer = function (id, cles, priorite, lexique, bonus) {
    var self = this;
    cles.forEach(function (cle) {
      var n = norm(cle);
      // Le lexique cède devant une clé d'origine de même longueur.
      // Lot 6 : la clé d'une fiche est plus précise qu'un mot général (« Proust » passe devant « le temps »).
      // Un « oui » ou un « si » en tête ne vaut réponse que dans un message court (« si tu pouvais partir… » est une question).
      var court = id === "ouinon" && cle.charAt(0) === "^" ? (n === "si" ? 2 : 6) : 0;
      self.index.push({ theme: id, re: cleVersRegex(cle), court: court, mots: n.split(" ").length, lex: !!lexique, poids: n.length + 100 * priorite - (lexique ? 0.5 : 0) + (bonus || 0) });
      var seul = cle.replace(/\*\s*$/, "");
      if (id === "insulte" || cle.charAt(0) === "^" || seul.indexOf("*") !== -1) return;   // les insultes : jamais à peu près
      var base = norm(seul), prefixe = /\*\s*$/.test(cle);
      // Les mots courts ont trop de voisins (« livre » / « libre », « pomme » / « poème », « souffre » / « soufre ») :
      // sept lettres au moins pour un mot entier, six pour un début de mot.
      if (base.indexOf(" ") !== -1 || base.length < (prefixe ? 6 : 7)) return;
      self.flous.push({ theme: id, base: base, prefixe: prefixe, poids: base.length + 100 * priorite });
    });
    this.cache = null;
    this.vocab = null;
    this.connus = null;
  };

  /* Ajoute un thème en cours de session (contenu déchiffré sur l'appareil). */
  Engine.prototype.ajouterTheme = function (id, t) {
    if (this.data.themes[id]) return;
    this.data.themes[id] = t;
    if (t.role) this.roles[t.role] = id;
    this.indexer(id, t.cles || [], t.priorite || 0, false);
  };

  /* Le thème dont la clé reconnue est la plus longue l'emporte ;
     @priorite départage (les salutations cèdent devant tout le reste).
     Lot 5 : sans clé exacte, une faute de frappe sur un mot-clé suffit. */
  Engine.prototype.trouverTheme = function (texte) {
    var t = norm(texte), meilleur = null;
    if (!t) return this.roles.repli;
    if (this.cache && this.cache.t === t) return this.cache.theme;
    var nmots = t.split(" ").length;
    for (var i = 0; i < this.index.length; i++) {
      var e = this.index[i];
      if (e.court && nmots > e.court) continue;
      if (e.re.test(t) && (!meilleur || e.poids > meilleur.poids)) meilleur = e;
    }
    var theme = meilleur ? meilleur.theme : (this.trouverFlou(t) || this.roles.repli);
    this.cache = { t: t, theme: theme, e: meilleur };
    return theme;
  };

  /* Un aiguillage douteux : un long message reconnu par une clé courte, un synonyme ou une faute de frappe.
     L'app demande alors un deuxième avis au relais. Jamais pour un thème de sécurité, scellé ou de mécanique. */
  var HUBS = { temps: 1, bot: 1, humains: 1, donnees: 1 };
  Engine.prototype.douteux = function (texte) {
    var t = norm(texte);
    if (!t) return false;
    var theme = this.trouverTheme(texte), e = this.cache && this.cache.e, nmots = t.split(" ").length;
    if (theme === this.roles.repli || nmots < 6) return false;
    var th = this.data.themes[theme] || {};
    if (th.sensible || th.scelle || th.role || th.fil) return false;
    if (!e) return true;                                   // trouvé par une faute de frappe
    // Les thèmes « carrefour » : leurs clés courtes (le temps, une machine, les humains, les données) attirent
    // des questions qui parlent d'autre chose. Sur les bancs : 18 mauvais aiguillages pour 2 justes.
    if (HUBS[theme] && e.mots <= 2 && nmots >= 4) return true;
    if (e.poids >= 100 || e.lex) return false;             // priorité (détresse…) ou synonyme : le banc montre qu'ils tombent juste
    return (e.mots === 1 && nmots >= 9) || (e.mots > 1 && e.mots / nmots < 0.2);
  };

  /* Les fautes de frappe : un mot du message à une lettre près d'un mot-clé (deux pour les mots longs),
     même première lettre. Les insultes et les clés de plusieurs mots n'en profitent pas. */
  Engine.prototype.motsConnus = function () {
    if (this.connus) return this.connus;
    var connus = {}, themes = this.data.themes;
    Object.keys(themes).forEach(function (id) {
      ["o", "c", "f", "e", "a", "n"].forEach(function (m) {
        (themes[id][m] || []).forEach(function (f) { norm(f.t).split(" ").forEach(function (w) { if (w.length >= 5) connus[w] = true; }); });
      });
    });
    JAMAIS_A_PEU_PRES.forEach(function (w) { connus[w] = true; });
    this.connus = connus;
    return connus;
  };
  Engine.prototype.trouverFlou = function (t) {
    var connus = this.motsConnus();
    // Un mot qu'elle emploie elle-même dans ses répliques est un vrai mot, pas une faute de frappe.
    var mots = t.split(" ").filter(function (m) { return m.length >= 5 && !connus[m]; });
    if (!mots.length) return null;
    var meilleur = null;
    for (var i = 0; i < this.flous.length; i++) {
      // Deux lettres d'écart pour un mot entier de dix lettres ou plus ; une seule sinon, et toujours pour un début de mot.
      var f = this.flous[i], max = !f.prefixe && f.base.length >= 10 ? 2 : 1;
      for (var k = 0; k < mots.length; k++) {
        var m = mots[k];
        if (m.charAt(0) !== f.base.charAt(0) || m === f.base) continue;
        var d;
        if (f.prefixe) {
          d = max + 1;
          for (var L = f.base.length - 1; L <= f.base.length + 1; L++) {
            if (L > m.length || L < 4) continue;
            d = Math.min(d, distance(f.base, m.slice(0, L), max));
          }
        } else {
          d = Math.min(distance(f.base, m, max), m.slice(-1) === "s" ? distance(f.base, m.slice(0, -1), max) : max + 1);
        }
        if (d <= max) {
          var score = f.poids - d;
          if (!meilleur || score > meilleur.score) meilleur = { theme: f.theme, score: score };
        }
      }
    }
    return meilleur ? meilleur.theme : null;
  };

  /* ---- L'oreille hors ligne : le score de proximité (lot 5) ---------------
     Même contrat que le relais : elle choisit un thème, jamais la réponse.
     Vocabulaire de chaque thème : ses clés et son lexique (poids 3), ses
     fragments pour les thèmes de fond (poids 1). Rien ne quitte l'appareil. */
  function motsUtiles(texte) {
    return norm(texte).split(" ").filter(function (m) { return m.length > 2 && MOTS_VIDES.indexOf(m) === -1; });
  }
  Engine.prototype.construireVocab = function () {
    var self = this, themes = this.data.themes, vocab = {}, df = {}, veto = {};
    Object.keys(themes).forEach(function (id) {
      var t = themes[id];
      // Les thèmes sensibles ne sont jamais une cible de la proximité : leurs mots servent de veto
      // (un message qui en contient un passe par les clés, le relais ou l'écoute, jamais par une devinette).
      if (t.sensible) {
        (t.cles || []).concat(self.lexique && self.lexique[id] || []).forEach(function (c) {
          var u = motsUtiles(c.replace(/[\^*]/g, " "));
          // « je ne suis personne », « je ne sers à rien » : la détresse est dans la phrase entière,
          // déjà reconnue telle quelle par les clés ; ses mots isolés restent neutres.
          if (u.length === 1 && VETO_NEUTRES.indexOf(radical(u[0])) === -1) veto[radical(u[0])] = true;
        });
        return;
      }
      if (t.role || t.fil || t.scelle || !t.cles || !t.cles.length || HORS_PROXIMITE.indexOf(id) !== -1) return;
      var poids = {};
      var ajouter = function (texte, w, plafond) {
        motsUtiles(texte).forEach(function (m) {
          var r = radical(m);
          poids[r] = Math.min(plafond, (poids[r] || 0) + w);
        });
      };
      // Une clé d'un seul mot utile pèse 3 ; dans une clé de plusieurs mots, chaque mot ne pèse que 1,5
      // (« chat » dans « mon chat est mort » ne dit rien seul).
      // Une clé qui s'adresse à elle (« tu es une femme ») ne rend pas son mot utile parlant à lui seul non plus.
      var cle = function (c) {
        var texte = c.replace(/[\^*]/g, " ");
        var aElle = /(^| )(tu|toi|te|t|ton|ta|tes)( |$)/.test(norm(texte));
        ajouter(texte, motsUtiles(texte).length > 1 || aElle ? 1.5 : 3, 3);
      };
      (t.cles || []).forEach(cle);
      (self.lexique && self.lexique[id] || []).forEach(cle);
      if (VOCAB_FRAGMENTS.indexOf(id) !== -1) {
        ["o", "c", "f"].forEach(function (morceau) {
          (t[morceau] || []).forEach(function (f) {
            if (/\{prenom\}/.test(f.t)) return;
            ajouter(f.t.replace(/\{\w+\}/g, " "), 1, 2);
          });
        });
      }
      vocab[id] = poids;
      Object.keys(poids).forEach(function (r) { df[r] = (df[r] || 0) + 1; });
    });
    var n = Object.keys(vocab).length, idf = {};
    Object.keys(df).forEach(function (r) { idf[r] = Math.log(1 + n / df[r]); });
    this.vocab = { themes: vocab, idf: idf, veto: veto };
  };
  Engine.prototype.scoresProximite = function (texte) {
    if (!this.vocab) this.construireVocab();
    var radicaux = {}, self = this;
    motsUtiles(texte).forEach(function (m) { radicaux[radical(m)] = true; });
    var liste = Object.keys(radicaux), scores = [];
    if (!liste.length) return scores;
    Object.keys(this.vocab.themes).forEach(function (id) {
      var w = self.vocab.themes[id], s = 0, touches = 0;
      liste.forEach(function (r) { if (w[r]) { s += w[r] * (self.vocab.idf[r] || 0); touches++; } });
      if (s > 0) scores.push({ theme: id, score: s, touches: touches });
    });
    scores.sort(function (a, b) { return b.score - a.score; });
    return scores;
  };
  /* Renvoie un thème quand le message, non reconnu par les clés, est assez proche d'un seul thème.
     Seulement quand le lecteur s'adresse à elle (une question, un « tu ») : quand il parle de lui,
     elle l'écoute (acte « lecteur ») au lieu de deviner. */
  Engine.prototype.ecouteLocale = function (texte) {
    var brut = String(texte || ""), t = norm(brut);
    if (t.split(" ").length < 2) return null;
    if (this.trouverTheme(brut) !== this.roles.repli) return null;
    var aElle = /\?\s*$/.test(brut) || /(^| )(tu|toi|te|t|ton|ta|tes)( |$)/.test(t) ||
      /^(pourquoi|comment|quand|ou|qui|quoi|quel|quelle|quels|quelles|combien|est ce)( |$)/.test(t);
    if (!aElle) return null;
    if (!this.vocab) this.construireVocab();
    var veto = this.vocab.veto;
    if (motsUtiles(brut).some(function (m) { return veto[radical(m)]; })) return null;
    var s = this.scoresProximite(brut);
    if (!s.length) return null;
    var premier = s[0], second = s[1] || { score: 0 };
    if (premier.touches >= 2 && premier.score >= PROCHE_SEUIL_2 && premier.score >= second.score * PROCHE_MARGE) return premier.theme;
    return null;
  };

  /* Pioche un fragment jamais servi ; quand tout a été dit, on repart,
     en écartant le dernier pour ne jamais le répéter deux fois de suite. */
  /* « amour.p17.c.01 » → « amour.p17 » : le fragment vient d'une couche scellée. */
  function coucheDe(id) {
    var m = /^(.+\.p\d\d)\.[ocf]\.\d\d$/.exec(id || "");
    return m ? m[1] : null;
  }

  /* Pioche un fragment jamais servi ; quand tout a été dit, on repart,
     en écartant le dernier pour ne jamais le répéter deux fois de suite.
     Un filtre facultatif restreint la pioche ; une couche scellée tout juste
     ouverte passe avant le reste, le temps d'avoir tout dit une fois. */
  Engine.prototype.piocher = function (theme, morceau, filtre) {
    var liste = (this.data.themes[theme] || {})[morceau];
    if (!liste || !liste.length) return null;
    var prenom = this.etat.prenom;
    if (!prenom) liste = liste.filter(sansPrenom);
    if (filtre) liste = liste.filter(filtre);
    if (!liste.length) return null;
    var cle = theme + "." + morceau;
    var servis = this.etat.servis[cle] || [];
    var libres = liste.filter(function (f) { return servis.indexOf(f.id) === -1; });
    if (!libres.length) {
      var dernier = servis[servis.length - 1];
      servis = liste.length > 1 ? [dernier] : [];
      libres = liste.filter(function (f) { return servis.indexOf(f.id) === -1; });
    }
    var neufs = libres.filter(function (f) { return coucheDe(f.id); });
    if (neufs.length) libres = neufs;
    var choix = libres[Math.floor(this.rng() * libres.length)];
    servis.push(choix.id);
    this.etat.servis[cle] = servis;
    return { id: choix.id, morceau: morceau, texte: prenom ? choix.t.replace(/\{prenom\}/g, prenom) : choix.t };
  };

  Engine.prototype.piocherNom = function (theme, morceau, p) {
    if (!this.etat.prenom || !p) return this.piocher(theme, morceau);
    var avec = this.rng() < p;
    return this.piocher(theme, morceau, avec ? avecPrenom : sansPrenom) || this.piocher(theme, morceau);
  };

  /* Lot 5 : pioche un fragment dont toutes les variables sont connues, puis les remplit.
     Une variable « préférée » présente l'emporte : un fragment qui la cite passe avant les autres. */
  function variablesDe(texte) {
    var m, liste = [], re = /\{(\w+)\}/g;
    while ((m = re.exec(texte))) if (m[1] !== "prenom") liste.push(m[1]);
    return liste;
  }
  Engine.prototype.piocherAvec = function (theme, morceau, vars, prefere) {
    vars = vars || {};
    var connu = function (f) { return variablesDe(f.t).every(function (k) { return vars[k] !== undefined && vars[k] !== null && vars[k] !== ""; }); };
    var part = null;
    if (prefere && vars[prefere]) part = this.piocher(theme, morceau, function (f) { return connu(f) && f.t.indexOf("{" + prefere + "}") !== -1; });
    if (!part) part = this.piocher(theme, morceau, connu);
    return part ? remplir(part, vars) : null;
  };

  function remplir(part, vars) {
    if (!part) return part;
    var tete = /^\{(\w+)\}/.exec(part.texte);
    if (vars && tete && vars[tete[1]] !== undefined && vars[tete[1]] !== null) {
      // Une variable en tête de phrase prend une majuscule.
      var v = String(vars[tete[1]]);
      part.texte = v.charAt(0).toUpperCase() + v.slice(1) + part.texte.slice(tete[0].length);
    }
    part.texte = part.texte.replace(/\{(\w+)\}/g, function (m, k) {
      return vars && vars[k] !== undefined && vars[k] !== null ? vars[k] : m;
    });
    return part;
  }

  /* ---- État du lot 5 : faits, réponses, dettes, fils, humeur, compteurs de visite ---- */
  Engine.prototype.ext = function () {
    var e = this.etat;
    if (!e.x) e.x = {};
    var x = e.x;
    if (!x.faits) x.faits = {};
    if (!x.reponses) x.reponses = [];
    if (!x.dettes) x.dettes = [];
    if (!x.fils) x.fils = {};
    if (!x.humeur) x.humeur = { confiance: 0.35, trouble: 0, laconique: 0 };
    if (!x.reveles) x.reveles = {};        // lot 6 : fiches du roman révélées malgré l'avertissement
    if (!x.visite || x.visite.n !== e.visites) x.visite = { n: e.visites, tours: 0, relances: 0, fils: 0, faits: 0, geste: false, dettes: 0 };
    return x;
  };

  /* Réponse à un message du lecteur.
     meta (facultatif) : { theme, viaRelais, geste, coupee } — le thème choisi par l'oreille ou le relais,
     le geste de frappe, et le fait que le lecteur vient de lui couper la parole. */
  Engine.prototype.repondre = function (texte, meta) {
    meta = meta || {};
    var e = this.etat, fil = this.fil(), x = this.ext(), t = norm(texte);
    var theme = meta.theme || this.trouverTheme(texte);
    var ctx = {
      viaRelais: !!meta.viaRelais || !!this.viaRelais,
      geste: meta.geste || null,
      coupee: !!meta.coupee || !!this.coupee,
      court: !t || t.split(" ").length <= 3,
      forme: this.formeDe(texte)
    };
    this.viaRelais = false; this.coupee = false;
    var vide = theme === this.roles.repli || theme === "ouinon";
    // Elle a posé une question : la réplique suivante en tient compte, sauf si le lecteur change de sujet.
    var q = fil.question, qTexte = fil.questionTexte; fil.question = null; fil.questionTexte = null;
    // Lot 6 : elle a averti d'une révélation ; le lecteur dit s'il veut la lire quand même.
    if (q && typeof q === "object" && q.revelation) {
      if (REVELER_OUI.test(t) && (vide || theme === q.revelation)) {
        x.reveles[q.revelation] = true;
        var rv = this.repondreTheme(q.revelation, false, ctx);
        var ov = this.roles.revelation_donne ? this.piocher(this.roles.revelation_donne, "o") : null;
        if (ov) rv.parts.unshift(ov);
        return rv;
      }
      if (REVELER_NON.test(t) && vide && this.roles.revelation_attendre) {
        e.tours++; x.visite.tours++; e.vuLe = this.maintenant();
        return { theme: this.roles.revelation_attendre, parts: [this.piocher(this.roles.revelation_attendre, "c")].filter(Boolean), humeur: "douceur" };
      }
    }
    if (q && typeof q === "object" && q.fil) {
      var rf = this.recevoirFil(q, texte, theme);
      if (rf) return rf;
    } else if (q && vide && t && this.roles.reponse_libre) {
      var role = q === "fermee" && REP_OUI.test(t) ? "reponse_oui" : q === "fermee" && REP_NON.test(t) ? "reponse_non" : "reponse_libre";
      e.tours++; e.vuLe = this.maintenant(); x.visite.tours++;
      if (qTexte) this.garderReponse(qTexte, role === "reponse_oui" ? "oui" : role === "reponse_non" ? "non" : texte);
      x.humeur.confiance = Math.min(1, x.humeur.confiance + 0.05);
      return { theme: this.roles[role], parts: [this.piocher(this.roles[role], "c")].filter(Boolean) };
    }
    // « Pourquoi ? », « continue », « et lui ? » : elle reste sur le dernier sujet.
    if (theme === this.roles.repli && fil.theme && SUITE.test(t) && this.estDisponible(fil.theme)) {
      return this.repondreTheme(fil.theme, true, ctx);
    }
    // Rien de reconnu : comprendre la forme, sinon reprendre la main ; l'aveu canon une fois sur trois.
    if (theme === this.roles.repli && !meta.theme) {
      var acte = this.acteDe(texte);
      // Une interjection qui lui coupe la parole (« attends », « stop ») : elle s'arrête et le dit, rien de plus.
      if (ctx.coupee && this.roles.interrompue && (!acte || acte === "mot" || acte === "ponctuation")) {
        var io = this.piocher(this.roles.interrompue, "o");
        if (io) {
          e.tours++; x.visite.tours++; e.vuLe = this.maintenant();
          return { theme: this.roles.interrompue, parts: [io] };
        }
      }
      // Lot 6 : un avis ou une définition sur un sujet qu'elle ne connaît pas — elle le dit, en le nommant.
      var inconnu = ctx.forme === "avis" ? "gout_inconnu" : ctx.forme === "definition" ? "savoir_inconnu" : null;
      var objet = inconnu && this.roles[inconnu] ? objetDe(texte) : null;
      if (objet) {
        var pi = remplir(this.piocher(this.roles[inconnu], "c"), { sujet: objet });
        if (pi) {
          e.tours++; x.visite.tours++; e.vuLe = this.maintenant();
          return { theme: this.roles[inconnu], parts: [pi], humeur: "reflexion" };
        }
      }
      if (acte) {
        var ra = this.repondreActe(acte, ctx);
        if (ra) return ra;
      }
      if (this.rng() >= P_AVEU) {
        var el = this.elan(ctx);
        if (el) return el;
      }
    }
    return this.repondreTheme(theme, false, ctx);
  };

  /* L'écoute élargie (bible 16) : vrai si le message n'a été reconnu par aucune clé
     et n'est ni une suite du fil, ni la réponse à une question qu'elle vient de poser. */
  Engine.prototype.incompris = function (texte) {
    var t = norm(texte), fil = this.fil();
    if (t.split(" ").length < 2 || this.trouverTheme(texte) !== this.roles.repli) return false;
    if (fil.question) return false;
    return !(fil.theme && SUITE.test(t));
  };
  /* Une clé simple du thème, pour le rejouer comme si le lecteur l'avait tapée. */
  Engine.prototype.cleDe = function (theme) {
    var t = this.data.themes[theme];
    if (!t || t.role) return null;
    var cles = (t.cles || []).filter(function (c) { return c.indexOf("*") === -1; });
    return cles.length ? cles[0].replace(/^\^/, "") : null;
  };

  Engine.prototype.fil = function () {
    var e = this.etat;
    if (!e.fil) e.fil = { theme: null, vus: [], question: null, qTour: 0 };
    return e.fil;
  };
  Engine.prototype.sujetDe = function (theme) { return (this.data.themes[theme] || {}).sujet || (this.sujets || {})[theme] || null; };

  /* Un thème scellé ne répond que si son palier a été ouvert (naos-paliers.js). */
  Engine.prototype.estScelle = function (theme) {
    var t = this.data.themes[theme];
    return !!(t && t.scelle);
  };
  Engine.prototype.estDisponible = function (theme) {
    var t = this.data.themes[theme];
    return !!(t && t.c && t.c.length);
  };

  /* Avant le test : une phrase qui ne révèle rien, puis la porte. */
  Engine.prototype.evasif = function (theme, role, vars) {
    var porte = this.ligne(role, vars);
    var e = this.piocher(theme, "e");
    if (e) porte.parts = [e].concat(porte.parts.filter(function (p) { return p.morceau === "c"; }));
    return porte;
  };

  /* Une ligne de mécanique (porte, test…) : ouverture éventuelle + cœur. */
  Engine.prototype.ligne = function (role, vars) {
    var theme = this.roles[role];
    var parts = [];
    if (this.rng() < 0.5) parts.push(this.piocher(theme, "o"));
    parts.push(remplir(this.piocherNom(theme, "c", NOM_LIGNE[role]), vars));
    return { theme: theme, parts: parts.filter(Boolean) };
  };

  /* L'humeur qui dure (lot 5) : la confiance monte doucement, le trouble retombe vite. */
  Engine.prototype.humeurApres = function (theme, acte) {
    var h = this.ext().humeur;
    h.trouble *= 0.6;
    if (theme === "insulte") {
      h.trouble = Math.min(1, h.trouble + 0.45);
      h.confiance = Math.max(0, h.confiance - 0.12);
      if (h.trouble >= 0.6) h.laconique = 3;
    } else if (acte === "cri") {
      h.trouble = Math.min(1, h.trouble + 0.15);
    } else if (acte === "desaccord") {
      h.confiance = Math.max(0, h.confiance - 0.02);
    } else if (theme === "merci" || theme === "amour" || theme === "bonheur") {
      h.confiance = Math.min(1, h.confiance + 0.05);
    } else {
      h.confiance = Math.min(1, h.confiance + 0.01);
    }
  };

  /* Une question permise maintenant ? (15.5 : jamais au début, jamais deux à moins de quatre échanges.) */
  Engine.prototype.questionPermise = function () {
    var e = this.etat, fil = this.fil();
    return e.tours > QUESTION_APRES && e.tours - (fil.qTour || 0) >= QUESTION_ECART;
  };

  Engine.prototype.repondreTheme = function (theme, suite, ctx) {
    ctx = ctx || {};
    var e = this.etat, fil = this.fil(), x = this.ext();
    e.tours++; x.visite.tours++;
    e.comptes[theme] = (e.comptes[theme] || 0) + 1;
    var n = e.comptes[theme];
    var fiche = this.data.themes[theme] || {};
    var sensible = !!fiche.sensible;
    var estRepli = theme === this.roles.repli;
    var sujet = this.sujetDe(theme);
    var h = x.humeur;
    x.dernierSensible = sensible;

    // Laconique après une insulte : le cœur seul, quelques échanges.
    var lac = h.laconique > 0 && !sensible && theme !== "insulte";
    if (h.laconique > 0 && theme !== "insulte") h.laconique--;
    this.humeurApres(theme);

    // Un « oui », un « non » : parfois un seul mot (4.6).
    if (theme === "ouinon" && !suite && this.roles.mot_seul && this.rng() < P_MOT_SEUL) {
      var mot = this.piocher(this.roles.mot_seul, "c");
      if (mot) { e.vuLe = this.maintenant(); return { theme: theme, parts: [mot] }; }
    }

    // La dette se paie quand le lecteur revient lui-même au sujet.
    var dette = this.detteSur(theme);
    if (dette) x.dettes = x.dettes.filter(function (d) { return d !== dette; });

    var insiste = !suite && !estRepli && !sensible && this.roles.insistance && n >= INSISTE_A && n % INSISTE_A === 0;

    // « Pas maintenant. » : une réponse différée sur un thème profond.
    if (!suite && !insiste && !dette && !lac && !sensible && !fiche.role && !fiche.scelle && !ctx.viaRelais && sujet &&
        PROFONDS.indexOf(theme) !== -1 && !x.dettes.length && x.visite.dettes < 1 && e.tours > 2 &&
        this.roles.differe && this.rng() < P_DIFFERE) {
      var diff = this.piocher(this.roles.differe, "c");
      if (diff) {
        x.dettes.push({ theme: theme, du: e.tours + DETTE_MIN + Math.floor(this.rng() * (DETTE_MAX - DETTE_MIN + 1)), visite: e.visites });
        x.visite.dettes++;
        fil.theme = theme;
        e.vuLe = this.maintenant();
        return { theme: this.roles.differe, parts: [diff] };
      }
    }

    // Lot 6 : une fiche du roman au-delà du palier du lecteur — elle avertit, le lecteur choisit.
    if (fiche.fiche && typeof fiche.palier === "number" && this.niveauLecteur() < fiche.palier && !x.reveles[theme] && this.roles.revelation_avertir) {
      var av = [remplir(this.piocherNom(this.roles.revelation_avertir, "c", 0.5), { sujet: sujet || "ce point du roman" })];
      if (fiche.w && fiche.w.length) av.unshift(this.piocher(theme, "w"));
      fil.question = { revelation: theme }; fil.qTour = e.tours;
      e.vuLe = this.maintenant();
      return { theme: this.roles.revelation_avertir, parts: av.filter(Boolean), revelation: theme, humeur: "discretion" };
    }
    var parts = [];
    // Le cœur d'abord : s'il vient d'une couche, l'ouverture et la finale suivent la même couche.
    // Lot 6 : une fiche répond par son avis (« a ») quand on le lui demande, ou en suite après son savoir.
    var morceauCoeur = "c";
    if (fiche.fiche && fiche.a && fiche.a.length) {
      var dernier = fil.morceau && fil.theme === theme ? fil.morceau : null;
      if (ctx.forme === "avis" || (suite && dernier === "c")) morceauCoeur = "a";
    }
    fil.morceau = morceauCoeur;
    var coeur = morceauCoeur === "a" ? this.piocher(theme, "a") : this.piocherNom(theme, "c", NOM_THEME[theme]);
    var couche = coeur ? coucheDe(coeur.id) : null;
    // Le lecteur revient à un sujet abordé plus tôt (pas le dernier) : elle le remarque.
    var rappel = !suite && !insiste && !sensible && sujet && fil.theme !== theme && fil.vus.indexOf(theme) !== -1 &&
                 !couche && !!this.roles.rappel && this.rng() < P_RAPPEL;
    var viaRelais = ctx.viaRelais || this.viaRelais; this.viaRelais = false;
    var relais = viaRelais && !insiste && !sensible && !!this.roles.relais;
    if (relais) rappel = false;
    var coupee = !!ctx.coupee && !insiste && !sensible && !!this.roles.interrompue && this.rng() < P_COUPEE;
    var geste = !insiste && !coupee && !relais && !lac && !sensible && !fiche.role && !estRepli ? this.gesteDe(ctx.geste) : null;
    if (geste) rappel = false;
    var adresse = !insiste && !relais && !rappel && !suite && !geste && !coupee && !!e.prenom && !sensible && !estRepli && !fiche.role && SANS_ADRESSE.indexOf(theme) === -1 &&
                  !!this.roles.adresse && this.rng() < P_ADRESSE;
    var pOuvre = P_OUVERTURE * (ctx.court ? P_COURT : 1);
    var ouvre = !insiste && !relais && !adresse && !rappel && !suite && !geste && !coupee && !dette && !lac && this.rng() < pOuvre;
    var self = this;
    var registre = function (morceau) {
      // Confiance basse : les lignes machine d'abord ; confiance haute : les notes personnelles.
      if (morceau === "o" && h.confiance < 0.25 && self.rng() < 0.7) return function (f) { return /^#>/.test(f.t); };
      if (morceau === "f" && h.confiance >= 0.6 && self.rng() < 0.6) return function (f) { return /^\[/.test(f.t); };
      return null;
    };
    var bord = function (morceau) {
      var pref = registre(morceau);
      var meme = (pref && self.piocher(theme, morceau, function (f) { return coucheDe(f.id) === couche && pref(f); })) ||
                 self.piocher(theme, morceau, function (f) { return coucheDe(f.id) === couche; });
      return meme || (couche ? self.piocher(theme, morceau, function (f) { return !coucheDe(f.id); }) : null);
    };
    if (insiste) parts.push(remplir(this.piocher(this.roles.insistance, "o"), { n: n }));
    else if (coupee) parts.push(this.piocher(this.roles.interrompue, "o"));
    else if (dette && sujet && this.roles.dette) parts.push(remplir(this.piocher(this.roles.dette, "o"), { sujet: sujet }));
    else if (relais) parts.push(this.piocher(this.roles.relais, "o"));
    else if (suite && !sensible && this.roles.suite && morceauCoeur !== "a") parts.push(this.piocher(this.roles.suite, "c"));   // « et toi ? » : son avis, sans annonce
    else if (geste) parts.push(this.piocher(this.roles[geste], "o"));
    else if (rappel) parts.push(remplir(this.piocher(this.roles.rappel, "c"), { sujet: sujet }));
    else if (adresse) parts.push(this.piocher(this.roles.adresse, "o"));
    else if (ouvre) parts.push(bord("o"));
    parts.push(coeur);
    // Parfois, une question au lecteur prend la place de la finale ; sa réponse sera entendue.
    var demande = false;
    var peutDemander = !sensible && !estRepli && !lac && !fiche.role && !fiche.scelle && SANS_ADRESSE.indexOf(theme) === -1 && theme !== "ouinon" &&
                       !!this.roles.question_fermee && this.questionPermise();
    if (peutDemander && this.rng() < P_QUESTION) {
      var genre = this.rng() < 0.5 ? "fermee" : "ouverte";
      var qp = this.piocher(this.roles["question_" + genre], "c");
      if (qp) {
        qp.question = true;
        parts.push(qp);
        fil.question = genre; fil.questionTexte = qp.texte; fil.qTour = e.tours;
        demande = true;
      }
    }
    else if (!lac) {
      var pFinale = (P_FINALE + (h.confiance >= 0.6 ? 0.15 : 0)) * (ctx.court ? P_COURT : 1);
      if (this.rng() < pFinale) parts.push(bord("f"));
    }
    parts = parts.filter(Boolean);

    // Brouillage : jamais sur le cœur, qui porte l'information (bible 6.3), jamais sur un thème sensible.
    if (!this.sansBrouillage && !sensible && this.rng() < P_BROUILLAGE) {
      var bords = parts.filter(function (p) { return p.morceau !== "c"; });
      if (bords.length) bords[Math.floor(this.rng() * bords.length)].brouille = true;
    }
    // Le fil : dernier sujet (pour la suite), sujets nommables déjà abordés (pour le rappel).
    if (!estRepli && !fiche.role && theme !== "ouinon" && SANS_ADRESSE.indexOf(theme) === -1) {
      fil.theme = theme;
      if (sujet && !sensible && fil.vus.indexOf(theme) === -1) { fil.vus.push(theme); if (fil.vus.length > 12) fil.vus.shift(); }
    }
    // Après la réponse, parfois, elle ajoute d'elle-même un second message.
    if (!demande && !lac && !sensible && !insiste && !estRepli && !fiche.role && SANS_ADRESSE.indexOf(theme) === -1) {
      this.ajouterApres(parts, theme);
    }
    e.vuLe = this.maintenant();
    var r = { theme: theme, parts: parts };
    if (sensible) r.sensible = true;
    if (lac) r.humeur = "trouble";
    return r;
  };

  /* Le second message qu'elle ajoute d'elle-même : une réponse due, une étape d'un fil,
     un fait confié, une réponse gardée. Un seul, dans cet ordre de priorité. */
  Engine.prototype.ajouterApres = function (parts, themeCourant) {
    var e = this.etat, x = this.ext();
    var marquer = function (liste) { liste.forEach(function (p) { if (p) p.apres = true; }); return liste.filter(Boolean); };
    var due = x.dettes.filter(function (d) { return d.theme !== themeCourant && e.tours >= d.du; })[0];
    if (due) { Array.prototype.push.apply(parts, marquer(this.payerDette(due, false))); return; }
    if (x.visite.tours >= 3 && this.rng() < P_APRES_FIL) {
      var c = this.filPret(this.questionPermise());
      if (c) { Array.prototype.push.apply(parts, marquer(this.direFil(c))); return; }
    }
    if (this.rng() < P_APRES_FAIT) {
      var f = this.rappelFait();
      if (f) { Array.prototype.push.apply(parts, marquer([f])); return; }
    }
    if (this.rng() < P_APRES_REPONSE) {
      var rr = this.rappelReponse();
      if (rr) Array.prototype.push.apply(parts, marquer([rr]));
    }
  };

  /* ---- Lot 6 : la forme de la question (avis, définition, ou rien de particulier) ---- */
  Engine.prototype.formeDe = function (texte) {
    var t = norm(texte);
    if (!t) return null;
    if (FORME_AVIS.test(t)) return "avis";
    if (FORME_DEF.test(t)) return "definition";
    return null;
  };
  // Le sujet d'une question qu'elle ne reconnaît pas, tel que le lecteur l'a écrit (« le Bitcoin », « Spinoza »).
  var TETES = /^\s*(dis[- ]moi\s+)?(c['’]\s*est\s+(quoi|qui)|c['’]\s*[ée]tait\s+(quoi|qui)|qu['’]\s*est[- ]ce\s+qu['’]?\s*(e\s+)?|qui\s+(est|[ée]tait|sont|[ée]taient)|explique[- ]moi|explique|d[ée]finis|que\s+signifie|que\s+veut\s+dire|tu\s+connais|connais[- ]tu|parle[- ]moi\s+(de|d['’]|du|des)|que\s+penses[- ]tu\s+(de|d['’]|du|des)|qu['’]\s*en\s+penses[- ]tu|tu\s+aimes|aimes[- ]tu|tu\s+pr[ée]f[èe]res|pr[ée]f[èe]res[- ]tu|ton\s+avis\s+sur)\s*/i;
  function objetDe(texte) {
    var brut = String(texte || "").replace(/[?!.…]+\s*$/, "").trim();
    var m = TETES.exec(brut);
    if (!m) return null;
    var reste = brut.slice(m[0].length).replace(/\s+(c['’]\s*est\s+quoi|c['’]\s*est\s+qui|[çc]a\s+veut\s+dire\s+quoi)$/i, "").replace(/^(l['’]|les?\s|la\s|un\s|une\s|des\s|du\s|de\s|d['’]|ce\s|cette\s|ces\s)/i, function (a) { return a; }).trim();
    if (!reste || reste.split(/\s+/).length > 5 || !RE_LETTRE.test(reste)) return null;
    if (/^(toi|moi|tu|ta|ton|tes|nous|vous|[çc]a|cela)$/i.test(reste)) return null;
    return reste;
  }

  /* ---- Actes de discours (lot 5) : comprendre la forme quand le fond échappe ---- */
  Engine.prototype.acteDe = function (texte) {
    var brut = String(texte || "").trim(), t = norm(brut);
    if (!brut) return null;
    if (!t) {
      try { if (/\p{Extended_Pictographic}/u.test(brut)) return "emoji"; } catch (err) {}
      return "ponctuation";
    }
    if (/(^| )(a?h[ai]){2,}h?( |$)|(^| )(mdr|ptdr|lol|xd|mort de rire|hihi|hehe|ahah|ahahah|hahaha)( |$)/.test(t)) return "rire";
    try { if (/[\u{1F602}\u{1F923}\u{1F606}]/u.test(brut)) return "rire"; } catch (err2) {}
    var mots = t.split(" ").length;
    if (enMajuscules(brut) && mots >= 2) return "cri";
    if (mots >= 35) return "pave";
    if (/^(non|faux|n importe quoi|pas du tout|tu te trompes|c est faux|tu as tort|menteuse|tu mens|pas vrai|archi faux|absolument pas)( |$)/.test(t)) return "desaccord";
    var question = /\?\s*$/.test(brut) ||
      /^(pourquoi|comment|quand|ou|qui|quoi|quel|quelle|quels|quelles|combien|est ce|peux tu|sais tu|as tu|es tu|veux tu|aimes tu|connais tu|crois tu|penses tu|vois tu|entends tu)( |$)/.test(t);
    var surElle = /(^| )(tu|toi|te|t|ton|ta|tes)( |$)/.test(t);
    if (question) return surElle ? "question_elle" : "question";
    if (mots === 1) return "mot";
    if (/(^| )(je|j|moi|mon|ma|mes|m)( |$)/.test(t)) return "lecteur";
    return null;
  };

  Engine.prototype.repondreActe = function (acte, ctx) {
    var role = this.roles["acte_" + acte];
    if (!role) return null;
    var e = this.etat, x = this.ext();
    var part = acte === "lecteur" && this.roles.mot_seul && this.rng() < P_MOT_SEUL_ACTE
      ? this.piocher(this.roles.mot_seul, "c") : this.piocher(role, "c");
    if (!part) return null;
    e.tours++; x.visite.tours++; e.vuLe = this.maintenant();
    x.dernierSensible = false;
    this.humeurApres(null, acte);
    var parts = [part];
    if (ctx && ctx.coupee && this.roles.interrompue && this.rng() < P_COUPEE) {
      var io = this.piocher(this.roles.interrompue, "o");
      if (io) parts.unshift(io);
    }
    var h = x.humeur;
    if ((acte === "lecteur" || acte === "question" || acte === "mot") && h.laconique === 0) this.ajouterApres(parts, null);
    return { theme: role, parts: parts, acte: acte };
  };

  /* ---- L'élan : perdue, elle reprend la main au lieu d'avouer ---- */
  Engine.prototype.elan = function () {
    var e = this.etat, x = this.ext(), fil = this.fil();
    if (!this.roles.elan || x.humeur.laconique > 0) return null;
    e.tours++;                                   // l'élan compte comme un échange (repris s'il ne mène à rien)
    var contenu = null;
    if (x.dettes.length) contenu = this.payerDette(x.dettes[0], false, true);
    if (!contenu) { var c = this.filPret(this.questionPermise()); if (c) contenu = this.direFil(c); }
    if (!contenu) { var f = this.rappelFait(true); if (f) contenu = [f]; }
    if (!contenu) { var rr = this.rappelReponse(true); if (rr) contenu = [rr]; }
    if (!contenu && this.roles.elan_question && this.questionPermise()) {
      var q = this.piocher(this.roles.elan_question, "c");
      if (q) { q.question = true; contenu = [q]; fil.question = "ouverte"; fil.questionTexte = q.texte; fil.qTour = e.tours; }
    }
    if (!contenu || !contenu.length) { e.tours--; return null; }
    x.visite.tours++; e.vuLe = this.maintenant();
    x.dernierSensible = false;
    var o = this.piocher(this.roles.elan, "o");
    return { theme: this.roles.elan, parts: [o].concat(contenu).filter(Boolean) };
  };

  /* ---- Elle parle quand tu te tais ---- */
  Engine.prototype.peutRelancer = function () {
    var x = this.ext();
    return !!this.roles.relance && x.visite.relances < RELANCES_PAR_VISITE && !x.dernierSensible && x.humeur.laconique === 0 && !this.fil().question;
  };
  Engine.prototype.relancer = function () {
    if (!this.peutRelancer()) return null;
    var e = this.etat, x = this.ext();
    var contenu = null;
    if (x.dettes.length) contenu = this.payerDette(x.dettes[0], false, true);
    if (!contenu) { var c = this.filPret(this.questionPermise()); if (c) contenu = this.direFil(c); }
    if (!contenu) { var f = this.rappelFait(); if (f) contenu = [f]; }
    if (!contenu) { var rr = this.rappelReponse(); if (rr) contenu = [rr]; }
    if (!contenu) { var l = this.piocher(this.roles.relance, "c"); if (l) contenu = [l]; }
    if (!contenu) return null;
    x.visite.relances++;
    e.vuLe = this.maintenant();
    return { theme: this.roles.relance, parts: contenu.filter(Boolean), relance: true };
  };

  /* ---- Les réponses différées ---- */
  Engine.prototype.detteSur = function (theme) {
    var x = this.ext();
    for (var i = 0; i < x.dettes.length; i++) if (x.dettes[i].theme === theme) return x.dettes[i];
    return null;
  };
  Engine.prototype.payerDette = function (d, auRetour, sansCondition) {
    var e = this.etat, x = this.ext(), fil = this.fil();
    var sujet = this.sujetDe(d.theme);
    if (!sujet || !this.estDisponible(d.theme)) { x.dettes = x.dettes.filter(function (y) { return y !== d; }); return null; }
    var role = auRetour && this.roles.dette_retour ? this.roles.dette_retour : this.roles.dette;
    var o = role ? remplir(this.piocher(role, "o"), { sujet: sujet }) : null;
    var c = this.piocher(d.theme, "c", function (f) { return !/\{prenom\}/.test(f.t) || !!e.prenom; });
    x.dettes = x.dettes.filter(function (y) { return y !== d; });
    if (!c) return null;
    e.comptes[d.theme] = (e.comptes[d.theme] || 0) + 1;
    fil.theme = d.theme;
    if (fil.vus.indexOf(d.theme) === -1) { fil.vus.push(d.theme); if (fil.vus.length > 12) fil.vus.shift(); }
    return [o, c].filter(Boolean);
  };

  /* ---- Les fils personnels ---- */
  Engine.prototype.etatFil = function (id) {
    var x = this.ext();
    if (!x.fils[id]) x.fils[id] = { etape: 0, vu: -1, data: {} };
    return x.fils[id];
  };
  Engine.prototype.filPret = function (questionOk) {
    var e = this.etat, x = this.ext(), self = this, niveau = this.niveauLecteur();
    if (x.visite.fils >= FILS_PAR_VISITE) return null;
    var cand = [];
    this.fils.forEach(function (f) {
      var st = self.etatFil(f.id);
      if (st.etape >= f.etapes.length || e.visites < f.depuis || niveau < f.niveau || st.vu === e.visites) return;
      var et = f.etapes[st.etape];
      if (!et || !self.data.themes[et.theme]) return;
      if (et.type === "question" && !questionOk) return;
      cand.push({ f: f, st: st, et: et });
    });
    if (!cand.length) return null;
    // Un fil déjà commencé passe avant un fil neuf ; à égalité, celui qui attend depuis le plus longtemps.
    cand.sort(function (a, b) { return (b.st.etape > 0) - (a.st.etape > 0) || a.st.vu - b.st.vu || b.st.etape - a.st.etape; });
    return cand[0];
  };
  Engine.prototype.direFil = function (c) {
    var e = this.etat, x = this.ext(), fil = this.fil();
    var vars = c.st.data || {};
    var parts = [this.piocherAvec(c.et.theme, "c", vars)];
    var t = this.data.themes[c.et.theme];
    if (t.f && t.f.length) parts.push(this.piocherAvec(c.et.theme, "f", vars));
    var lien = this.liens[c.et.theme];
    if (lien) parts.push({ id: c.et.theme + ".lien", morceau: "l", texte: lien.texte, lien: lien.href });
    parts = parts.filter(Boolean);
    if (!parts.length) return null;
    c.st.vu = e.visites;
    x.visite.fils++;
    if (c.et.type === "question") {
      fil.question = { fil: c.f.id, etape: c.st.etape };
      fil.questionTexte = parts[0].texte;
      fil.qTour = e.tours;
      parts[parts.length - 1].question = true;
    } else {
      c.st.etape++;
    }
    return parts;
  };
  /* La réponse du lecteur à une question d'un fil : un mot, une phrase, un oui ou un non.
     Renvoie la réponse gardée, false si elle ne convient pas, null si ce n'est pas une réponse. */
  var PAS_UN_MOT = "le la les un une des de du d l et ou mais donc je tu il elle on nous vous ils elles mon ma mes ton ta tes ce cet cette mot".split(" ");
  Engine.prototype.lireReponseFil = function (forme, texte, theme) {
    var brut = String(texte || "").trim(), t = norm(brut);
    if (!t) return false;
    var themeFiche = this.data.themes[theme] || {};
    if (theme === "insulte" || themeFiche.sensible) return false;
    if (forme === "ouinon") {
      if (REP_OUI.test(t) || /^(ok|d accord|vas y|volontiers|avec plaisir|je veux bien|bien sur)( |$)/.test(t)) return "oui";
      if (/\?\s*$/.test(brut) && !REP_NON.test(t)) return null;
      return "non";
    }
    if (/\?\s*$/.test(brut) && brut.length < 60) return null;
    if (forme === "mot") {
      var mots = brut.split(/[^A-Za-zÀ-ÖØ-öø-ÿ'’-]+/).filter(function (m) { return m.length >= 2 && m.length <= 24; });
      if (!mots.length || mots.length > 3) return false;
      var mot = mots[mots.length - 1].replace(/^[«"'’]+|[»"'’]+$/g, "");
      if (PAS_UN_MOT.indexOf(norm(mot)) !== -1 || this.trouverTheme(mot) === "insulte") return false;
      return mot === mot.toUpperCase() ? mot.toLowerCase() : mot;
    }
    var phrase = brut.replace(/^[«"“]+|[»"”]+$/g, "").replace(/\s+/g, " ").trim();
    if (phrase.length < 2) return false;
    if (phrase.length > 120) phrase = phrase.slice(0, 120).replace(/\s+\S*$/, "") + "…";
    return phrase;
  };
  Engine.prototype.recevoirFil = function (q, texte, theme) {
    var e = this.etat, x = this.ext(), self = this;
    var f = null;
    this.fils.forEach(function (y) { if (y.id === q.fil) f = y; });
    if (!f) return null;
    var st = this.etatFil(f.id), et = f.etapes[q.etape];
    if (!et || st.etape !== q.etape) return null;
    var rep = this.lireReponseFil(et.forme, texte, theme);
    if (rep === null) return null;            // une question en retour : la conversation reprend son cours
    e.tours++; x.visite.tours++; e.vuLe = this.maintenant();
    x.dernierSensible = false;
    if (rep === false || (et.forme === "ouinon" && rep !== "oui")) {
      return { theme: et.theme, parts: [this.piocherAvec(et.theme, "n", st.data)].filter(Boolean) };
    }
    st.data[et.garde] = rep;
    st.etape++;
    x.humeur.confiance = Math.min(1, x.humeur.confiance + 0.05);
    if (et.forme === "ouinon") {
      // « Oui » : l'étape suivante vient tout de suite (la musique, le lien).
      var suivante = f.etapes[st.etape];
      if (suivante) {
        var parts = this.direFil({ f: f, st: st, et: suivante });
        x.visite.fils = Math.max(0, x.visite.fils - 1);   // la réponse n'entame pas le quota de la visite
        if (parts) return { theme: suivante.theme, parts: parts };
      }
      return { theme: et.theme, parts: [] };
    }
    var a = this.piocherAvec(et.theme, "a", st.data);
    return { theme: et.theme, parts: [a].filter(Boolean) };
  };

  /* ---- Les faits confiés ---- */
  function nettoyerValeur(v, maxMots, garderArticle) {
    v = String(v || "").replace(/\s+/g, " ").replace(/^[\s«"“']+|[\s»"”'.,;:!?]+$/g, "").trim();
    if (!garderArticle) v = v.replace(/^(un|une)\s+/i, "");
    var mots = v.split(" ");
    if (!v || mots.length > maxMots || /\d{3,}|https?:|www\.|@/.test(v)) return null;
    return v;
  }
  // « Je travaille comme un fou » n'est pas un métier.
  var PAS_UN_METIER_MOT = /^(fou|folle|dingue|malade|esclave|robot|chien|bete|ane|forcat|damne|damnee|machine|bourrin|acharne|acharnee)( |$)/;
  Engine.prototype.capterFaits = function (texte) {
    var brut = String(texte || ""), x = this.ext(), e = this.etat, self = this, trouves = [];
    var theme = this.trouverTheme(brut), fiche = this.data.themes[theme] || {};
    if (fiche.sensible || theme === "insulte") return trouves;
    var garder = function (type, valeur) {
      if (!valeur) return;
      var t = norm(typeof valeur === "string" ? valeur : (valeur.v || ""));
      if (!t) return;
      var th = self.trouverTheme(t), f = self.data.themes[th] || {};
      if (th === "insulte" || f.sensible) return;
      x.faits[type] = { v: valeur, tour: e.tours, visite: e.visites, rappels: 0, vu: -1 };
      trouves.push(type);
    };
    var m;
    // Le métier
    if ((m = /\bje\s+(?:travaille|bosse|suis\s+employ[ée]e?)\s+(?:comme|en\s+tant\s+que)\s+([^.,;!?\n]{2,40})/i.exec(brut))) {
      var mt = nettoyerValeur(m[1], 4);
      if (mt && !PAS_UN_METIER.test(norm(mt)) && !PAS_UN_METIER_MOT.test(norm(mt))) garder("metier", mt);
    } else if ((m = /\bmon\s+m[ée]tier\s*(?:,|:)?\s*(?:c['’]est|est)?\s*([^.,;!?\n]{2,40})/i.exec(brut))) {
      var mt2 = nettoyerValeur(m[1], 4);
      if (mt2 && !PAS_UN_METIER.test(norm(mt2)) && !PAS_UN_METIER_MOT.test(norm(mt2))) garder("metier", mt2);
    } else if ((m = /\bje\s+suis\s+(?:un\s+|une\s+)?([A-Za-zÀ-ÖØ-öø-ÿ-]+)((?:\s+(?:de|d['’]|en|à|a)\s*[A-Za-zÀ-ÖØ-öø-ÿ-]+){0,2})/i.exec(brut))) {
      if (METIERS.indexOf(norm(m[1]).replace(/ /g, "-")) !== -1 || METIERS.indexOf(norm(m[1])) !== -1) {
        garder("metier", nettoyerValeur(m[1] + (m[2] || ""), 4));
      }
    }
    // Le lieu : tel que le lecteur l'écrit (« à Aix-en-Provence ») ; un nom tout en minuscules prend une majuscule.
    var minuscule = false;
    if ((m = /\bj['’]?\s*habite\s+(à|a|en|au|aux|dans)\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]*(?:[\s-]+(?:[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]*|sur|sous|en|de|du|la|le|les)){0,3})/.exec(brut)) ||
        (m = /\bje\s+vis\s+(à|a|en|au|aux)\s+([A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]*(?:[\s-]+[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’-]*){0,3})/.exec(brut)) ||
        ((m = /\bj['’]?\s*habite\s+(à|a|en|au)\s+([a-zà-öø-ÿ][a-zà-öø-ÿ'’-]{2,24})\s*(?:[.,;!?]|$)/i.exec(brut)) && (minuscule = true))) {
      var prep = m[1].toLowerCase() === "a" ? "à" : m[1].toLowerCase(), lieu = nettoyerValeur(m[2], 4, true);
      if (lieu) lieu = lieu.replace(/\s+(sur|sous|en|de|du|la|le|les)$/i, "");
      if (lieu && !/^(cote|côté|la campagne|la ville|ville|banlieue|appartement|maison|studio|centre|face|haut|bas|l etranger)$/i.test(norm(lieu))) {
        garder("lieu", prep + " " + (minuscule ? capitaliser(lieu) : lieu));
      }
    }
    // L'animal
    if ((m = /\b(mon|ma)\s+(chat|chatte|chien|chienne|lapin|lapine|cheval|jument|hamster|perroquet|perruche|tortue|furet|poisson|oiseau|serpent)\s+s['’]?\s*appelle\s+([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,20})/i.exec(brut))) {
      garder("animal", { v: m[2].toLowerCase(), nom: capitaliser(m[3]) });
    } else if ((m = /\bj['’]?\s*ai\s+(un|une|deux|trois|quatre)\s+(chats?|chattes?|chiens?|chiennes?|lapins?|chevaux|cheval|hamsters?|perroquets?|perruches?|tortues?|furets?|poissons?|oiseaux|oiseau|serpents?)\b(?:\s+(?:qui\s+s['’]?\s*appelle|nomm[ée]e?|appel[ée]e?)\s+([A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’-]{1,20}))?/i.exec(brut))) {
      var nb = m[1].toLowerCase(), esp = m[2].toLowerCase();
      if (nb === "un" || nb === "une") garder("animal", { v: esp, nom: m[3] ? capitaliser(m[3]) : null });
      else garder("animal", { v: nb + " " + esp, pluriel: true });
    }
    // La lecture
    if ((m = /\bje\s+(?:lis|relis|suis\s+en\s+train\s+de\s+lire|viens\s+de\s+(?:lire|finir))\s+([^.,;!?\n]{2,60})/i.exec(brut))) {
      var lu = nettoyerValeur(m[1], 7, true);
      if (lu && !/^(pas|rien|jamais|plus|peu|beaucoup|souvent|des trucs|tes|ta|ton)( |$)/i.test(norm(lu))) {
        if (/^(ton|le)\s+roman$|esclaves du temps/i.test(norm(lu))) lu = "le roman";
        garder("lecture", lu);
      }
    }
    // L'instrument
    if ((m = /\bje\s+joue\s+(du|de\s+la|de\s+l['’]|des)\s*([A-Za-zÀ-ÖØ-öø-ÿ-]+)/i.exec(brut))) {
      var ins = norm(m[2]);
      if (INSTRUMENTS.indexOf(ins) !== -1 || INSTRUMENTS.indexOf(ins.replace(/s$/, "")) !== -1) {
        var art = m[1].toLowerCase().replace(/\s+/g, " ");
        garder("instrument", { v: (art === "de l'" || art === "de l’" ? art : art + " ") + m[2].toLowerCase(), nu: m[2].toLowerCase() });
      }
    }
    return trouves;
  };
  Engine.prototype.varsFait = function (type, f) {
    var v = f.v;
    if (type === "animal") {
      var esp = v.v, vars = { animal: esp, animal_ton: v.pluriel ? "tes " + esp : (ANIMAUX[esp] || "ton " + esp) };
      if (v.nom) vars.nom_animal = v.nom;
      return vars;
    }
    if (type === "instrument") return { instrument: v.v, instrument_nu: v.nu };
    var o = {}; o[type] = v; return o;
  };
  Engine.prototype.rappelFait = function (sansDelai) {
    var e = this.etat, x = this.ext(), self = this;
    if (x.visite.faits >= 1) return null;
    var types = Object.keys(x.faits).filter(function (k) {
      var f = x.faits[k];
      var mur = sansDelai ? f.tour < e.tours || f.visite < e.visites : (f.tour + FAIT_DELAI <= e.tours || f.visite < e.visites);
      return mur && f.rappels < FAIT_MAX && f.vu !== e.visites && self.roles["fait_" + k];
    });
    if (!types.length) return null;
    var k = types[Math.floor(this.rng() * types.length)], f = x.faits[k];
    var part = this.piocherAvec(this.roles["fait_" + k], "c", this.varsFait(k, f));
    if (!part) return null;
    f.rappels++; f.vu = e.visites; x.visite.faits++;
    return part;
  };
  Engine.prototype.garderReponse = function (question, reponse) {
    var x = this.ext(), e = this.etat;
    var r = String(reponse || "").replace(/\s+/g, " ").trim();
    var th = this.trouverTheme(r), fiche = this.data.themes[th] || {};
    if (!r || th === "insulte" || fiche.sensible) return;
    if (r.length > 120) r = r.slice(0, 120).replace(/\s+\S*$/, "") + "…";
    x.reponses.push({ q: question, r: r, tour: e.tours, visite: e.visites, rappels: 0, vu: -1 });
    while (x.reponses.length > REPONSES_MAX) x.reponses.shift();
  };
  Engine.prototype.rappelReponse = function (sansDelai) {
    var e = this.etat, x = this.ext();
    if (x.visite.faits >= 1 || !this.roles.reponse_rappel) return null;
    var dispo = x.reponses.filter(function (r) {
      var mur = sansDelai ? r.tour < e.tours || r.visite < e.visites : (r.tour + FAIT_DELAI <= e.tours || r.visite < e.visites);
      return mur && r.rappels < FAIT_MAX && r.vu !== e.visites;
    });
    if (!dispo.length) return null;
    var r = dispo[Math.floor(this.rng() * dispo.length)];
    var part = this.piocherAvec(this.roles.reponse_rappel, "c", { question: r.q, reponse: r.r });
    if (!part) return null;
    r.rappels++; r.vu = e.visites; x.visite.faits++;
    return part;
  };

  /* « Oublie ce que je t'ai dit » : faits, réponses gardées et mots prêtés aux fils. */
  Engine.prototype.oubliDemande = function (texte) {
    var t = norm(texte);
    if (!OUBLI_FAITS.test(t) || !this.roles.fait_oubli) return null;
    var x = this.ext(), self = this;
    var avait = Object.keys(x.faits).length > 0 || x.reponses.length > 0;
    this.fils.forEach(function (f) { if (Object.keys(self.etatFil(f.id).data).length) avait = true; });
    x.faits = {}; x.reponses = [];
    this.fils.forEach(function (f) { self.oublierDonneesFil(f); });
    this.etat.vuLe = this.maintenant();
    return this.ligne(avait ? "fait_oubli" : "fait_oubli_rien");
  };
  /* Effacer ce que le lecteur a prêté à un fil le ramène à la question. */
  Engine.prototype.oublierDonneesFil = function (f) {
    var st = this.etatFil(f.id);
    if (!Object.keys(st.data).length) return;
    st.data = {};
    for (var i = 0; i < f.etapes.length; i++) {
      if (f.etapes[i].type === "question") { if (st.etape > i) st.etape = i; break; }
    }
  };

  /* ---- Le geste (lot 5) : effacer, hésiter, écrire longtemps. Jamais le texte effacé. ---- */
  Engine.prototype.gesteDe = function (g) {
    var x = this.ext(), e = this.etat;
    if (!g || x.visite.geste || e.tours <= 2) return null;
    var type = null;
    if ((g.efface || 0) >= GESTE_EFFACE || g.vide) type = "geste_efface";
    else if ((g.pause || 0) >= GESTE_PAUSE_MS && (g.duree || 0) >= 4000) type = "geste_hesite";
    else if ((g.duree || 0) >= GESTE_LONG_MS) type = "geste_long";
    if (!type || !this.roles[type] || this.rng() >= P_GESTE) return null;
    x.visite.geste = true;
    return type;
  };

  /* ---- Le toucher : la saturation de son image (cinq touches en dix secondes) et la caresse.
     L'humeur en garde la trace ; elle le dit au plus trois fois par visite, jamais pendant une question.
     sansMots : l'interface ne peut pas la laisser parler maintenant, seule la mémoire change. ---- */
  Engine.prototype.toucher = function (genre, sansMots) {
    var x = this.ext(), e = this.etat, h = x.humeur;
    if (!x.touche) x.touche = { saturations: 0, aRappeler: false };
    if (!x.visite.touches) x.visite.touches = { saturations: 0, caresse: false, dits: 0 };
    var v = x.visite.touches, role = null;
    if (genre === "saturation") {
      x.touche.saturations++; x.touche.aRappeler = true; v.saturations++;
      h.trouble = Math.min(1, h.trouble + 0.35);
      h.confiance = Math.max(0, h.confiance - 0.04);
      h.laconique = Math.max(h.laconique, 2);                 // plus distante pendant deux échanges
      role = v.saturations > 1 ? "touche_saturation_encore" : "touche_saturation";
    } else if (genre === "caresse") {
      if (v.caresse) return null;
      v.caresse = true;
      h.trouble *= 0.5;
      h.confiance = Math.min(1, h.confiance + 0.03);
      if (h.laconique > 0) return null;                       // encore distante : elle ne dit rien
      role = "touche_caresse";
    }
    if (sansMots || !role || !this.roles[role] || v.dits >= TOUCHES_DITES || this.fil().question) return null;
    var p = this.piocher(this.roles[role], "c");
    if (!p) return null;
    v.dits++;
    e.vuLe = this.maintenant();
    return { theme: this.roles[role], parts: [p], humeur: genre === "saturation" ? "trouble" : "douceur", toucher: genre };
  };

  /* Détresse, tristesse : le message passe avant tout le reste, porte comprise. */
  Engine.prototype.estSensible = function (texte) {
    var t = this.data.themes[this.trouverTheme(texte)];
    return !!(t && t.sensible);
  };

  /* Une question montrée puis coupée : elle ne l'attend plus. */
  Engine.prototype.annulerQuestion = function () {
    var fil = this.fil();
    fil.question = null; fil.questionTexte = null;
  };

  /* ---- Pistes sous la saisie (lecteur débutant) : trois suggestions, thèmes ouverts seulement,
     d'abord ceux qui n'ont pas encore été abordés. Rien quand elle attend une réponse. ---- */
  Engine.prototype.pistes = function (n) {
    n = n || 3;
    var P = this.pistesData, e = this.etat, fil = this.fil(), self = this;
    if (!P || fil.question) return [];
    if (!e.tours && P.debut) return P.debut.slice(0, n);
    var hasard = function (liste) { return liste[Math.floor(self.rng() * liste.length)]; };
    var out = [];
    if (fil.theme && P.suite && this.estDisponible(fil.theme) && this.rng() < 0.5) out.push(hasard(P.suite));
    var themes = Object.keys(P).filter(function (k) {
      return k !== "debut" && k !== "suite" && self.data.themes[k] && !self.data.themes[k].scelle && !self.data.themes[k].sensible;
    });
    var neufs = themes.filter(function (k) { return !e.comptes[k]; });
    var reserve = neufs.length >= n ? neufs : themes;
    var pris = {};
    while (out.length < n && Object.keys(pris).length < reserve.length) {
      var k = hasard(reserve);
      if (pris[k] || k === fil.theme) { pris[k] = true; continue; }
      pris[k] = true;
      out.push(hasard(P[k]));
    }
    return out;
  };

  /* ---- Le carnet : ce qu'elle garde du lecteur, lisible et effaçable ---- */
  Engine.prototype.carnet = function () {
    var e = this.etat, x = this.ext(), fil = this.fil(), self = this;
    var faits = Object.keys(x.faits).map(function (k) {
      var f = x.faits[k], v = f.v;
      var texte = k === "animal" ? (v.nom ? v.v + ", " + v.nom : v.v) : k === "instrument" ? v.nu : v;
      return { type: k, texte: texte };
    });
    var donneesFils = [];
    this.fils.forEach(function (f) {
      var st = self.etatFil(f.id);
      Object.keys(st.data).forEach(function (g) {
        if (g === "oui") return;
        donneesFils.push({ fil: f.id, nom: f.nom, garde: g, texte: st.data[g] });
      });
    });
    var fils = [];
    this.fils.forEach(function (f) {
      var st = x.fils[f.id];
      if (st && st.etape > 0) fils.push({ id: f.id, nom: f.nom, etape: st.etape, sur: f.etapes.length });
    });
    return {
      prenom: e.prenom || null,
      faits: faits,
      reponses: x.reponses.map(function (r, i) { return { i: i, q: r.q, r: r.r }; }),
      donneesFils: donneesFils,
      sujets: fil.vus.map(function (t) { return self.sujetDe(t); }).filter(Boolean),
      dettes: x.dettes.map(function (d) { return self.sujetDe(d.theme); }).filter(Boolean),
      fils: fils,
      saturations: x.touche ? x.touche.saturations : 0,
      confiance: x.humeur.confiance,
      trouble: x.humeur.trouble,
      visites: e.visites,
      tours: e.tours
    };
  };
  Engine.prototype.oublierCarnet = function (genre, cle) {
    var x = this.ext(), fil = this.fil(), self = this;
    if (genre === "prenom") delete this.etat.prenom;
    else if (genre === "fait") delete x.faits[cle];
    else if (genre === "reponse") x.reponses.splice(Number(cle), 1);
    else if (genre === "fil") this.fils.forEach(function (f) { if (f.id === cle) self.oublierDonneesFil(f); });
    else if (genre === "sujets") { fil.vus = []; fil.theme = null; }
    else if (genre === "dettes") x.dettes = [];
    else if (genre === "saturations" && x.touche) { x.touche.saturations = 0; x.touche.aRappeler = false; }
  };

  /* ---- Le lecteur se présente, demande son prénom, ou veut qu'on l'oublie ---- */

  /* Un mot peut-il être un prénom ? Renvoie { nom, cle, statut } ou null.
     statut : « sur » (gardé tout de suite), « doute » (elle demande), « perso » (un nom du roman), « naos ». */
  Engine.prototype.lirePrenom = function (brut, voie, majuscules) {
    var nom = String(brut || "").replace(/['’-]+$/, ""), cle = cleNom(nom);
    if (cle.length < 2 || nom.length > 24 || PAS_UN_PRENOM.indexOf(cle) !== -1) return null;
    var theme = this.trouverTheme(nom), t = this.data.themes[theme];
    if (theme === "insulte" || (t && t.sensible)) return null;
    var statut = SIENS.indexOf(cle) !== -1 ? "naos" : PERSONNAGES.indexOf(cle) !== -1 ? "perso" : null;
    var connu = PRENOMS.indexOf(cle) !== -1, majuscule = majuscules && /^[A-ZÀ-ÖØ-Þ]/.test(nom);
    if (!statut) {
      if (voie === "nommer") statut = connu || majuscule || AMBIGUS.indexOf(cle) !== -1 ? "sur" : "doute";
      // « Moi c'est Baudelaire » parle d'un poète : un mot que le canal connaît n'est pas un prénom.
      else if (connu || (voie === "moi" && majuscule && theme === this.roles.repli)) statut = "sur";
      else return null;
    }
    return { nom: capitaliser(nom), cle: cle, statut: statut };
  };

  /* Cherche dans le message la phrase où le lecteur se nomme. */
  Engine.prototype.chercherPrenom = function (texte) {
    var majuscules = !enMajuscules(texte), m, trouve;
    RE_NOMMER.lastIndex = 0;
    while ((m = RE_NOMMER.exec(texte))) {
      if ((trouve = this.lirePrenom(m[1], "nommer", majuscules))) return trouve;
    }
    RE_DIRE.lastIndex = 0;
    while ((m = RE_DIRE.exec(texte))) {
      var debut = m.index + m[0].search(RE_LETTRE), avant = texte.slice(0, debut).trim();
      if (avant && !/[.!?…,;:]$/.test(avant) && !DEVANT.test(norm(avant))) continue;
      var apres = texte.slice(m.index + m[0].length), suite = norm(apres).split(" ")[0];
      if (suite === "que" || suite === "qui" || suite === "qu" || suite === "dont") continue;   // « moi c'est Sena que je préfère »
      trouve = this.lirePrenom(m[2], /^moi/i.test(m[1]) ? "moi" : "suis", majuscules);
      if (!trouve) continue;
      if (trouve.statut !== "sur" && !/^\s*([.!?…,;:]|$)/.test(apres)) continue;
      return trouve;
    }
    return null;
  };

  /* Le bonjour du lecteur, rendu en tête de réponse. */
  Engine.prototype.bonjour = function (texte) {
    var m = SALUTS.exec(norm(texte));
    if (!m || !this.roles.presentation) return null;
    var mot = m[2] === "bonsoir" ? "bonsoir" : m[2] === "bonjour" || m[2] === "rebonjour" ? "bonjour" : "salut";
    return this.piocher(this.roles.presentation, "o", function (f) { return norm(f.t) === mot; });
  };

  /* Garder le prénom, puis le dire. */
  Engine.prototype.adopter = function (prenom, role, salut) {
    this.etat.prenom = prenom;
    var theme = this.roles[role];
    var parts = [salut, this.piocher(theme, "c")];
    if (role === "presentation" && this.rng() < 0.4) parts.push(this.piocher(theme, "f"));
    return { theme: theme, parts: parts.filter(Boolean) };
  };

  /* Renvoie une réponse si le message parle du prénom du lecteur, sinon null.
     La détresse passe avant tout : un prénom sûr est alors gardé sans un mot.
     Pendant un test, rien n'est intercepté (enTest). */
  Engine.prototype.presentation = function (texte, enTest) {
    var e = this.etat, attente = this.attente, t = norm(texte), r = null;
    this.attente = null;
    if (!t || enTest || !this.roles.presentation) return null;
    if (this.estSensible(texte)) {
      var cache = this.chercherPrenom(texte);
      if (cache && cache.statut === "sur") e.prenom = cache.nom;
      return null;
    }
    var nomme = / (nom|prenom)( |$)|m ap+el+e/.test(" " + t);
    if (nomme && PAS_OUBLI.test(t)) r = this.ligne(e.prenom ? "presentation_rappel" : "presentation_inconnu");
    else if (OUBLI.test(t)) {
      var avait = !!e.prenom;
      delete e.prenom;
      r = this.ligne(avait ? "presentation_oubli" : "presentation_rien");
    }
    else if (DEMANDE.test(t)) r = this.ligne(e.prenom ? "presentation_rappel" : "presentation_inconnu");
    else if (e.prenom && RECONNAIS.test(t)) r = this.ligne("presentation_rappel");
    else if (attente && (OUI.test(t) || t === norm(attente.nom))) {
      r = attente.statut === "doute" ? this.adopter(attente.nom, e.prenom ? "presentation_change" : "presentation")
                                     : this.adopter(attente.nom, "presentation_insiste");
    }
    else if (attente && NON.test(t)) r = this.ligne("presentation_non");
    else {
      var trouve = this.chercherPrenom(texte);
      if (!trouve) return null;
      var salut = this.bonjour(texte);
      if (trouve.statut === "perso" || trouve.statut === "naos") {
        if (attente && attente.cle === trouve.cle) r = this.adopter(trouve.nom, "presentation_insiste", salut);
        else {
          this.attente = trouve;
          r = this.ligne(trouve.statut === "naos" ? "presentation_naos" : "presentation_refus", { essai: trouve.nom });
        }
      } else if (trouve.statut === "doute") {
        this.attente = trouve;
        r = this.ligne("presentation_doute", { essai: trouve.nom });
      } else if (e.prenom && cleNom(e.prenom) === trouve.cle) r = this.ligne("presentation_rappel");
      else r = this.adopter(trouve.nom, e.prenom ? "presentation_change" : "presentation", salut);
      if (salut && r.parts[0] !== salut) r.parts.unshift(salut);
    }
    e.vuLe = this.maintenant();
    return r;
  };

  /* Les traces d'absence : ce qu'elle a fait pendant que le lecteur n'était pas là. */
  function deuxChiffres(n) { return (n < 10 ? "0" : "") + n; }
  Engine.prototype.tracesAbsence = function (debut, fin) {
    var ecart = fin - debut, nb = ecart < 24 * 3600000 ? 1 : ecart < 72 * 3600000 ? 2 : 3;
    var heures = [], i;
    for (i = 0; i < nb; i++) heures.push(debut + 600000 + this.rng() * Math.max(1, ecart - 1200000));
    heures.sort(function (a, b) { return a - b; });
    var lignes = [];
    for (i = 0; i < nb; i++) {
      var d = new Date(heures[i]);
      var p = this.piocherAvec(this.roles.absence, "c", { heure: deuxChiffres(d.getHours()) + ":" + deuxChiffres(d.getMinutes()) });
      if (p) lignes.push(p);
    }
    return lignes;
  };

  /* Ce qu'elle dit à l'ouverture de l'app. */
  Engine.prototype.accueillir = function (maintenant) {
    var e = this.etat, now = maintenant || this.maintenant();
    var role, vars = {}, ecart = 0, debutAbsence = e.vuLe || now;
    if (!e.visites) role = "accueil";
    else {
      ecart = now - (e.vuLe || now);
      vars.duree = dureeEnMots(ecart);
      role = ecart >= RETOUR_MIN_MS ? "retour" : "reprise";
    }
    var theme = this.roles[role] || this.roles.accueil;
    var parts = [], self = this, porteur = null;
    if (e.prenom && role === "retour" && this.rng() < NOM_RETOUR) porteur = this.rng() < NOM_RETOUR_O ? "o" : "c";
    var tirer = function (morceau) {
      if (!e.prenom || role !== "retour") return self.piocher(theme, morceau);
      return self.piocher(theme, morceau, porteur === morceau ? avecPrenom : sansPrenom) || self.piocher(theme, morceau, sansPrenom);
    };
    if (role !== "reprise") parts.push(tirer("o"));
    parts.push(remplir(tirer("c"), vars));
    var dernier = role === "retour" && e.fil && e.fil.theme && !(this.data.themes[e.fil.theme] || {}).sensible ? this.sujetDe(e.fil.theme) : null;
    if (dernier && this.roles.retour_sujet && this.rng() < P_RETOUR_SUJET) {
      parts.push(remplir(this.piocher(this.roles.retour_sujet, "c"), { sujet: dernier }));
    }
    else if (role === "accueil" || (role === "retour" && this.rng() < 0.6)) {
      parts.push(this.piocher(theme, "f"));
    }
    if (e.fil) { e.fil.question = null; e.fil.questionTexte = null; }
    e.visites++;
    e.vuLe = now;
    // Lot 5 : la nouvelle visite remet ses compteurs à zéro.
    var x = this.ext();
    x.dernierSensible = false;
    if (role === "retour") {
      x.humeur.confiance = Math.min(1, x.humeur.confiance + 0.03);
      x.humeur.laconique = 0;
      if (ecart >= ABSENCE_MIN_MS && this.roles.absence) parts = this.tracesAbsence(debutAbsence, now).concat(parts);
      var marquer = function (liste) { (liste || []).forEach(function (p) { if (p) p.apres = true; }); return (liste || []).filter(Boolean); };
      var ancienne = x.dettes.filter(function (d) { return d.visite < e.visites; })[0];
      var souvenir = x.touche && x.touche.aRappeler && this.roles.touche_souvenir ? this.piocher(this.roles.touche_souvenir, "c") : null;
      if (souvenir) {                                         // la saturation de la dernière fois : elle s'en souvient, un peu distante
        x.touche.aRappeler = false;
        x.humeur.laconique = 1;
        parts = parts.concat(marquer([souvenir]));
      }
      else if (ancienne && this.rng() < P_DETTE_RETOUR) parts = parts.concat(marquer(this.payerDette(ancienne, true)));
      else if (this.rng() < P_FIL_RETOUR) {
        var c = this.filPret(false);
        if (c) parts = parts.concat(marquer(this.direFil(c)));
      }
    } else if (role === "reprise") {
      x.humeur.confiance = Math.min(1, x.humeur.confiance + 0.01);
    }
    return { theme: theme, parts: parts.filter(Boolean) };
  };

  var api = { Engine: Engine, debrouiller: debrouiller, reveler: { oui: REVELER_OUI, non: REVELER_NON }, norm: norm, dureeEnMots: dureeEnMots, etatNeuf: etatNeuf,
              cleVersRegex: cleVersRegex, radical: radical, distance: distance };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NaosEngine = api;
})(typeof window !== "undefined" ? window : this);
