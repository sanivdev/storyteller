# Storyteller — Context Handoff

Please reply in **French**. The user is a French speaker with limited terminal
experience and beginner-to-intermediate coding skills (some web/scripting). Explain
what commands do before running them, and prefer running them yourself over asking
the user to type them.

---

## Objectif courant

Le user auto-héberge **Storyteller** (lecteur de livres audio immersif open source :
synchronise un EPUB avec son livre audio, le texte se surligne pendant la narration).
Le moteur d'alignement lui convient ; le travail porte sur l'**app mobile iOS**, dont
il retravaille l'expérience de lecture.

Chantier en cours (branche `ios-only`) : refonte du lecteur en « mode focus »,
accueil en grille Bibliothèque, app ciblée iPhone uniquement (Android retiré), et
réglages fins du défilement pendant la narration.

Le recentrage automatique pendant la narration est suspendu dès que le lecteur
scrolle et reprend 8 s après son dernier mouvement (`modules/readium/ios/EPUBView.swift` :
`storyteller.lastUserScrollAt`, `userScrollCooldown`, et
`scrollFragmentIntoView(locator:respectUserScroll:)`).

### Session du 2026-08-31 (soir) — tout est dans `EPUBView.swift`, non commité

Le user a ajouté un réglage **espacement des paragraphes** (curseur 0 → 2 rem,
`preferences.typography.paragraphSpacing`, poussé jusqu'au natif via la prop
`paragraphSpacing`). Il a fait sortir quatre bugs, tous corrigés et **vérifiés dans
le simulateur** :

1. **Le surlignage de narration ne suivait plus le texte.** La règle CSS d'espacement
   visait « tout bloc contenant du texte et aucun autre bloc », pour attraper les EPUB
   qui font leurs paragraphes en `<div>`. Readium dessine ses surlignages exactement
   comme ça : des `<div>` nus positionnés en absolu. Ils recevaient donc une marge et
   se décalaient. La règle exclut maintenant `[data-writing-mode]`,
   `[id^="r2-decoration"]` et les classes `readium-highlight` / `readium-underline`.
   `relayoutDecorations()` refait mesurer les boîtes quand l'espacement change.

2. **Le curseur d'espacement (et les marges) mouraient au changement de chapitre.**
   Readium construit une WebView par chapitre et prépare les voisins à l'avance ;
   `setCssVar` ne parle qu'à la WebView affichée. Un chapitre préparé en arrière-plan
   naissait sans les variables CSS → tous les `var()` invalides → marges et espacement
   à zéro, sans retour possible. Le script injecté pose désormais lui-même les cinq
   variables sur `documentElement` (`storyteller.applyReadingStyle`, valeurs stampées
   par `setupUserScripts`, appelé une fois par spread view avec les props à jour), et
   `applyReadingStyleVars()` les repousse à chaque changement de chapitre.

3. **Fin de chapitre : la dernière phrase restait collée en bas au double-clic.**
   Trois causes empilées, trouvées à l'instrumentation (voir plus bas), pas au
   raisonnement :
   - le double-clic tombait dans le cooldown anti-scroll de 8 s → recentrage annulé.
     Un double-clic remet maintenant `lastUserScrollAt = 0` : c'est le lecteur qui
     demande explicitement à être emmené quelque part.
   - `updateEndOfChapterSpacer` repliait l'espace de fin à zéro pour mesurer, ce qui
     raccourcit le document, fait rogner la position par le navigateur **et annule le
     défilement fluide en cours**. Elle mesure maintenant *autour* de l'espace
     (`scrollHeight` moins sa hauteur actuelle) et ne touche plus jamais au scroll.
   - l'espace de fin était dimensionné depuis le centre de la *dernière ligne* alors
     que le recentrage vise le centre de *toute la phrase* → un décalage d'une ligne.
     Les deux passent par `storyteller.elementCenter()`, et la hauteur vaut
     `max(0.4 × écran, ce qui manque pour atteindre l'ancre)` avec
     `readingAnchorRatio = 0.35` partagé.

4. **Faux positif à connaître.** Le user lisait le même livre sur son iPhone pendant
   les tests ; la synchro de position via le serveur poussait des locators externes
   dans le simulateur et brouillait les essais. Avant tout test de défilement :
   fermer le livre sur les autres appareils.

### Session du 2026-09-01 — trois interrupteurs typographiques, `EPUBView.swift` + TS, non commité

Le réglage « Text alignment » (justify / left) ne changeait rien à l'alignement chez
le user. **Cause :** ReadiumCSS pose `text-align` sur `:root` et ne le force
(`text-align: inherit !important`) que sur `body`, `p` et `li`
(`ReadiumCSS-after.css` l. 520-528). Les EPUB qui font leurs paragraphes en `<div>`
— très courant — leur donnent un `text-align: justify` explicite dans leur propre
feuille de style, qui bat la valeur héritée. C'est **exactement le même angle mort**
que pour l'espacement des paragraphes la veille, et il touche aussi `--USER__paraIndent`
(l. 758, `p` uniquement).

Ce qui *marchait* en revanche, et expliquait l'illusion d'un réglage actif : Readium
lie automatiquement la césure à l'alignement (`ReadiumCSS-after.css` l. 559-577,
`hyphens: auto` si justify, `none` si left), et `hyphens` n'est pas déclaré par les
EPUB sur leurs `<div>`, donc l'héritage passe. Le réglage « left » ne faisait donc que
couper la césure — en laissant le texte justifié, soit la pire combinaison possible
(gros trous blancs).

**Remplacé par trois interrupteurs** dans `components/ReadingSettings.tsx` :
`Justified`, `Hyphenation`, `Paragraph indent` — la césure est désormais indépendante
de l'alignement, ce qui rend « drapeau + césure » atteignable. Nouvelles préférences
`typography.hyphenation` et `typography.paragraphIndent` (booléens, `true` par
défaut) ; `typography.alignment` est conservé tel quel pour ne pas casser les
préférences déjà enregistrées. Alinéa fixé à 1 rem. L'espacement des paragraphes reste
un curseur séparé — demande explicite du user, ne pas le coupler à l'alinéa.

Côté natif : props `hyphenation: Bool` et `paragraphIndent: Double` (en rem), variables
CSS `--st-text-align`, `--st-hyphens`, `--st-para-indent` stampées comme les autres, et
la règle injectée `storyteller-para-spacing` porte maintenant les quatre propriétés sur
le même sélecteur « bloc contenant du texte et aucun autre bloc ».

Trois garde-fous de césure posés **en dur**, pas exposés en réglages (ce sont des choix
de typographe, pas des préférences de lecteur) : `hyphenate-limit-chars: 6 3 3`,
`hyphenate-limit-lines: 2` (pas d'échelle de tirets), `hyphenate-limit-zone: 8%` (ne
couper que si ça sert vraiment), avec les équivalents `-webkit-` pour l'ancienne
syntaxe WebKit.

**Vérifié dans le simulateur, ça marche.**

*Langue de césure : rien à faire.* Readium injecte lui-même `lang` sur `<html>` s'il
manque, depuis `<body>` ou depuis le `dc:language` des métadonnées
(`ReadiumCSS.swift:171-194`). Un EPUB sans aucune des deux couperait de travers — à
regarder en premier si un livre coupe n'importe comment un jour.

**Point à surveiller :** `text-align` est appliqué en `!important`, donc un paragraphe
que le livre centrait volontairement (titre en `<p>`, épigraphe, vers) suit maintenant
l'alignement global. Ce n'est pas une régression — ReadiumCSS le faisait déjà pour tous
les `<p>` — mais c'est désormais vrai aussi pour les `<div>`. Si ça abîme quelque chose
de visible, exclure les blocs dont le `text-align` calculé vaut `center` ou `right`.

### Session du 2026-09-01 (après-midi) — aperçu vivant des réglages : **suspendu**

Tentative de copier l'écran d'apparence d'Apple Books : un panneau en haut de la
modale montrant le vrai passage en cours de lecture, restylé en direct pendant qu'on
manipule les réglages, ancré par sa première ligne pour que le texte ne saute pas.
Le user a demandé d'y **revenir en arrière** après une longue série d'allers-retours :
« too difficult, maybe later ». L'interface est revenue à la feuille (`formSheet`)
d'origine.

**Ne pas reprendre ça sans lire ce qui suit.** Le travail marchait presque ; ce qui a
coûté, ce sont les bugs qu'il a mis au jour dans le lecteur.

#### Ce qui reste dans l'arbre, non branché

- `components/ReadingSettingsPreview.tsx` — le panneau. Complet, jamais rendu.
- `storyteller.getPreviewPassage()` dans `EPUBView.swift`, exposé en
  `AsyncFunction("getPreviewPassage")` et sur `EPUBViewRef`. Plus appelé par personne.
- `bookshelf.settingsPreviewPassage` dans le slice, plus jamais alimenté.

Pour rebrancher : re-rendre le panneau dans `app/(root)/reading-settings.tsx`, repasser
l'écran en `presentation: "modal"` dans `app/(root)/_layout.tsx`, et remettre dans
`Epub.tsx` l'effet qui appelle `getPreviewPassage()` quand la route `reading-settings`
s'ouvre (voir l'historique git de cette session).

#### Ce qui a été appris, et qui vaut plus que le code

1. **L'aperçu doit être une WebView, pas du texte React Native.** Césure, justification
   et alinéa n'existent pas dans le moteur de texte de RN : l'aperçu mentirait
   précisément sur les réglages qu'il sert à montrer.

2. **Ne pas reconstruire la géométrie depuis les réglages — la mesurer.** Le rendu réel
   est le produit de ReadiumCSS, de nos règles injectées et de la feuille de style du
   livre. Exemple mesuré : interligne calculé à **1,65 pour un réglage à 1,4** —
   ReadiumCSS applique une compensation. Reconstruire aurait donné un aperçu faux de
   18 %. L'extracteur renvoie donc les cotes réelles (retraits en proportion de la
   largeur, taille de police, interligne, taille de police racine) et l'aperçu n'en
   dérive que par facteurs.

3. **Piège du repli.** Quand il n'y a rien à mesurer, la référence de repli doit être
   une **constante**. Elle lisait les réglages courants : tous les rapports valaient
   donc 1 et l'aperçu ignorait les curseurs — symptôme parfaitement trompeur.

4. **Un passage qui repasse à `null`, même une fraction de seconde, fait basculer
   l'aperçu en mode dégradé** (extrait de secours + mesures inventées). Symptôme :
   « ça a l'air bon puis ça redevient mauvais ». D'où la mémorisation de la dernière
   mesure valide, et le fait de ne plus vider le passage à la fermeture.

5. **Polices dans une WebView.** Les polices intégrées passent par `UIAppFonts`, donc
   la WebView les nomme directement — mais **sous leur nom de famille système**, qui
   n'est pas celui que l'app affiche : `Literata` s'enregistre en **« Literata
   Medium »** (lu dans la table de noms du .ttf), et `font-family: Literata` ne trouve
   rien. Le lecteur ne le voit pas : Readium déclare sa propre `@font-face`. Une police
   importée par le user doit voyager en base64 dans la page, WKWebView refusant de lire
   un fichier local depuis une page en mémoire.

6. **Fusion des préférences : profonde, jamais superficielle.** Un livre stocke des
   objets entiers ; un objet écrit avant qu'un réglage existe n'a pas la clé. Un simple
   étalement écrase alors la valeur globale par du vide → `text-align: undefined`,
   `font-size: NaNpx`, que le navigateur **jette en silence**. Une clé absente ne se
   voit pas comme un réglage manquant mais comme un réglage cassé.

7. **Instrumenter, encore.** Trois hypothèses successives sur l'écart de marges, toutes
   fausses. C'est le HTML sorti dans le log qui a livré la réponse en une fois. Recette
   inchangée (voir plus bas), avec un ajout : `xcrun simctl io <UDID> screenshot` permet
   de regarder l'écran soi-même au lieu de demander une description.

### Session du 2026-09-01 (fin) — recherche plein texte dans le livre, non commité

Nouvelle loupe dans la barre du lecteur, à gauche du « Aa », qui ouvre une feuille de
recherche plein texte à la Apple Books.

**Ne rien réécrire : le moteur existe déjà.** Readium embarque `StringSearchService`,
activé d'office par `EPUBParser` (`EPUBParser.swift` l. 81). Il donne exactement ce
qu'il faut — titre de chapitre issu du sommaire, extrait avant/terme/après (200
caractères de chaque côté, sans couper les mots), progression dans le livre — et il
est **insensible à la casse et aux accents** par défaut. Aucun index à construire.

**Le point de conception qui compte :** son itérateur traite **une ressource (un
chapitre) par appel à `next()`**. C'est ce qui rend la recherche instantanée à l'œil :
au lieu d'attendre le balayage complet, on tire les résultats chapitre par chapitre et
on les empile dans la liste. L'API a donc été exposée en curseur, pas en appel unique :
`startBookSearch` / `nextBookSearchResults` / `closeBookSearch`
(`modules/readium/ios/BookSearchService.swift`, un acteur qui garde les itérateurs dans
un dictionnaire).

Côté JS, `hooks/useBookTextSearch.ts` : recherche à la frappe, anti-rebond 200 ms,
minimum 2 caractères, la recherche précédente est abandonnée et fermée à chaque
nouvelle frappe, plafond à 500 résultats. L'écran est `app/(root)/book-search.tsx`
(feuille `formSheet` **plein écran** — les autres font 2/3, mais le clavier mange la
place ; champ de saisie en haut, pas de croix, on ferme en tirant vers le bas).

Deux décisions prises avec le user :

- **Pas de numéro de page.** Readium peut en fournir (ses *positions*, ~1024
  caractères), mais elles ne correspondent à aucune édition papier et l'app n'en
  affiche nulle part ailleurs. Refusé explicitement.
- L'amorce affichée avant le terme trouvé est coupée à ~48 caractères
  (`MAX_BEFORE_LENGTH`) pour que le mot cherché reste toujours visible sur la ligne.
  Les 200 caractères de Readium le poussaient hors des trois lignes affichées.

**Piège de build à retenir :** ajouter un fichier `.swift` au module Readium ne suffit
pas. Le podspec le prend par glob (`**/*.{h,m,mm,swift,…}`), mais CocoaPods ne
régénère la liste de fichiers du projet Xcode qu'au `pod install`. Sans lui, le
fichier existe et n'est jamais compilé — l'erreur qui en découle est un « symbole
inconnu » très loin de la cause. Faire `cd ios && pod install` avant le rebuild.

**Compilé et installé sur le simulateur ; le parcours dans l'app reste à vérifier par
le user.**

### Bug corrigé au passage : la marge latérale ne s'appliquait qu'au premier paragraphe

Trouvé en cherchant pourquoi l'aperçu « mentait » — il était fidèle, c'est le lecteur
qui avait tort. Mesures du log sur Dune : `innerWidth 366`, `boxLeft 20`,
`boxRight 346` (retraits **égaux**) alors que le réglage était à 24px à gauche et 0 à
droite ; `bodyChildTag: "p"`, `sampleInsideChild: false`.

`--st-padding-left/right` étaient posés sur `document.body.firstElementChild`, ce qui
suppose que le livre enveloppe son contenu dans un conteneur. Ce Dune met ses
paragraphes directement dans `body` : seul le **premier** se décalait.

Corrigé, et **vérifié dans le simulateur**.

### Règle à tenir : ne jamais nommer une balise dans une nouvelle règle

Trois bugs de la même famille en deux jours (`<p>` contre `<div>`, puis conteneur
contre pas-de-conteneur). Le haut du script injecté (`EPUBView.swift`, section
« Selectors ») définit désormais quatre sélecteurs partagés, et un commentaire qui
explique pourquoi il faut composer à partir d'eux :

- `storyteller.notDecoration` — tout ce que Readium dessine par-dessus le texte
  (surlignages, soulignements, marqueur de narration). Ce sont des `<div>` nus
  positionnés en absolu, **indiscernables d'un paragraphe par la forme**. Leur donner
  une marge décale chaque boîte hors des mots qu'elle marque. Source unique de vérité,
  plus de duplication entre règles.
- `storyteller.notOurs` — `notDecoration` plus l'espace de fin de chapitre.
- `storyteller.paragraphSelector` — « bloc qui contient du texte et aucun autre bloc ».
  La forme, pas la balise.
- `storyteller.topLevelBlockSelector` — les enfants directs de `body`, quelle que soit
  la structure du livre. C'est là que va tout ce qui met la page en page (les marges
  latérales), plutôt que sur un pari quant à la forme employée.

Si une nouvelle règle a besoin d'un sélecteur, le définir **là**, à côté des autres,
pour que les exclusions ne puissent pas diverger.

### Bugs connus, en attente

1. **Import de police personnalisée.** Symptôme (2026-08-30) : le sélecteur de
   fichiers s'ouvre, la police est choisie, mais rien ne s'affiche au retour — la
   boîte de dialogue « Adding new font » n'apparaît jamais, la police n'est pas
   enregistrée.

   *Diagnostic :* `custom-fonts` est un écran `modal` natif
   (`app/(root)/_layout.tsx`). Le dialogue `FontLoader` passe par
   `@rn-primitives/portal` vers le `PortalHost` le plus proche ; `custom-fonts.tsx`
   n'en rendait aucun, donc le dialogue partait dans le host racine de
   `app/_layout.tsx`, situé *derrière* la modale native.

   *Correctif appliqué* (commit `b8269c81`) : `<PortalHost>` local dans
   `app/(root)/custom-fonts.tsx`. **Pas encore vérifié dans le simulateur.**

2. **Suppression d'une police en cours d'usage** (`custom-fonts.tsx`) : le code écrit
   `{ name: "customFonts", value: "Literata" }` — il devrait réinitialiser
   `typography.fontFamily` au lieu d'écraser la liste `customFonts` avec une chaîne.
   Non corrigé.

**Pas un bug :** la durée du saut arrière. Une note antérieure la disait non
configurable ; le user a confirmé qu'elle fonctionne. Ne pas y toucher.

Une réécriture complète en SwiftUI avait été envisagée puis **abandonnée**. Ne rien
reconstruire : ce sont des modifications ciblées dans une base de code qui marche.

---

## Repo

- Working copy: `~/Developer/storyteller`
- Fork: `github.com/sanivdev/storyteller` (origin)
- Upstream: `github.com/smoores-dev/storyteller` (added as `upstream` remote)
- **Canonical repo is GitLab**, not GitHub: `gitlab.com/storyteller-platform/storyteller`.
  GitHub is a mirror. Any upstream contribution goes to GitLab.
- Branche de travail : `ios-only` (`my-tweaks` était l'ancienne branche, abandonnée)
- License: MIT

### Layout

Yarn 4 monorepo:

```
applications/   mobile, web, docs
libraries/      align, audiobook, epub, fs, path, ghost-story
config/         eslint etc.
```

The mobile app is at `applications/mobile` — note it is NOT at the repo root.

### Mobile stack

- React Native + Expo, TypeScript
- Redux Toolkit + redux-saga for state
- **react-native-track-player** for audio playback
- **Readium** Swift/Kotlin toolkits for EPUB rendering (native code lives in the
  `Readium` module)

---

## Official docs (authoritative — prefer these over anything else)

- Environment setup: https://storyteller-platform.dev/contributing/environment-setup
- Mobile development: https://storyteller-platform.dev/contributing/mobile-development

### Key points from those docs

**Required dependencies:** Git LFS (plus `git lfs pull`), Node.js **24.x**, and
`gcc`, `ffmpeg`, `yarn`, `sqlite`.

**For TypeScript-only changes, Xcode is not required.** Run the dev server with
`yarn start:device` from the mobile directory and scan the QR code with an existing
development build. The user may need to ask the maintainer for a dev build, or build
one themselves (they do have Xcode).

**For native changes:** le dossier `ios/` existe déjà (projet `Storytellerdev`) — ne
pas relancer `expo prebuild --clean` sans raison, cela écraserait les réglages
natifs. Rebuild : `APP_VARIANT=development npx expo run:ios --device <UDID>`.

**Note:** `redux-saga` changes can break hot reload — press `r` in the terminal to
force a reload.

---

## Environment state

### Done

- macOS upgraded to Tahoe (26.x)
- Xcode 26.6 installed, with iOS 26.5 platform support and simulator runtime.
  `xcode-select -p` → `/Applications/Xcode.app/Contents/Developer`
- Homebrew 6.0.20 at `/opt/homebrew`
- Node **v24.20.0** via Homebrew (`/opt/homebrew/bin/node`)
- Corepack + Yarn (project resolves to Yarn 4.14.1 via `.yarnrc.yml`)
- Git 2.50.1 (Apple)
- Repo cloned, `upstream` remote added, branche de travail `ios-only`
- `yarn install` run — 3421 packages installed

### Not done yet

- `git lfs install` / `git lfs pull` — **important**, le repo utilise LFS pour les
  gros assets et ils n'ont pas été récupérés.

### Build & test (état 2026-08-31)

- Un simulateur **iPhone 13 / iOS 26.5** sert aux tests
  (`D464AACA-7585-4801-9954-16D806B03B06`).
- **Commande unique** pour compiler, installer et lancer, depuis `applications/mobile` :
  `APP_VARIANT=development npx expo run:ios --device D464AACA-7585-4801-9954-16D806B03B06`
  (lance aussi Metro). Elle sert aussi de vérification de compilation.
- **Ne pas** faire de build de contrôle séparé avec
  `-destination 'generic/platform=iOS Simulator'` : il compile arm64 + x86_64 alors
  que le build de l'app ne fait qu'arm64, invalide le cache des pods Readium et
  déclenche une longue recompilation. Si un `xcodebuild` direct est nécessaire,
  utiliser `-destination 'id=<UDID du simulateur>'`.
- Toute modification du **Swift** (y compris le JavaScript injecté dans la WebView
  Readium, qui vit dans `EPUBView.swift`) impose un rebuild natif : un simple reload
  Metro ne suffit pas.
- **Déposer un fichier dans l'app Fichiers du simulateur** (EPUB, audio, police…) :
  le copier dans le dossier « Sur mon iPhone », qui vit sur le Mac à
  `~/Library/Developer/CoreSimulator/Devices/D464AACA-7585-4801-9954-16D806B03B06/data/Containers/Shared/AppGroup/AC931E65-EF00-435D-A33A-813B68DF0BA6/File Provider Storage`.
  Le sous-dossier `AC931E65-…` est propre à ce simulateur ; s'il disparaît, chercher le
  conteneur dont le `MCMMetadataIdentifier` (dans
  `.com.apple.mobile_container_manager.metadata.plist`) vaut
  `group.com.apple.FileProvider.LocalStorage`. Alternative sans chemin : glisser le
  fichier sur la fenêtre du simulateur, iOS ouvre « Enregistrer dans Fichiers ».

### Known issue

`better-sqlite3@12.4.1` fails to compile during `yarn install` (`YN0009`).

Under Node 26 the error was `no member named 'GetIsolate' in 'v8::Context'` — a
genuine Node 26 incompatibility. Node has since been downgraded to 24.20.0, but the
failure persisted; the last build log still referenced Node 26 paths, so it may have
been stale state, or it may be the missing `sqlite` dependency. **Not yet
re-tested after downgrading and with sqlite installed.**

Likely irrelevant: `better-sqlite3` is a server-side database driver. The mobile app
does not use it. Do not spend time on this unless it actually blocks the mobile build.

Peer-dependency warnings during install (`YN0060`, `YN0002`, `YN0086`) are normal for
this repo and can be ignored.

### Old Node in /usr/local

There is a leftover Node installation at `/usr/local/bin/node` from before (official
installer, not Homebrew). It caused `EACCES` permission errors with corepack. It is
currently shadowed — PATH prefers `/opt/homebrew` via a line added to `~/.zprofile`.
It can be removed once everything works, but leave it alone until then.

---

## Pistes de reprise

0. **Aperçu vivant des réglages** — suspendu à la demande du user, le code dort dans
   l'arbre. Voir la session du 2026-09-01 (après-midi) avant d'y revenir.
1. **Demandé par le user, pas encore commencé :** garder la position de lecture fixe
   quand on change taille de texte, interligne ou espacement. Aujourd'hui le texte
   défile puisque la longueur du document change. Méthode convenue : relever avant le
   changement l'élément le plus haut visible et sa distance au bord haut, puis, après
   le reflux, le remettre à la même distance — avec une petite boucle de réajustement
   (~1 s), parce que Readium tente sa propre restauration de position au relayout et
   qu'il faut passer après lui. En mode paginé il faudra renaviguer vers le locator.
   Reste à trancher : ancrer sur la première ligne visible, ou sur la phrase en cours
   de narration quand l'audio joue. À noter : le correctif de `updateEndOfChapterSpacer`
   (elle ne touche plus au scroll) en a peut-être déjà réglé une partie — mesurer ce
   qu'il reste avant d'écrire quoi que ce soit.
2. Vérifier l'import d'une police personnalisée (correctif `PortalHost`).
3. Corriger le bug de suppression de police décrit plus haut.

## Debugger la WebView Readium (méthode qui a marché)

Deviner coûte cher ici : trois hypothèses plausibles sur le bug de fin de chapitre
étaient fausses, l'instrumentation a tranché en un essai. Recette :

- Poser un handler `userContentController.add(self, name: "storytellerDebug")` et un
  `case` qui fait `print(...)`, puis appeler
  `window.webkit.messageHandlers.storytellerDebug.postMessage(JSON.stringify({...}))`
  depuis le JavaScript injecté. Échantillonner la position à 100/400/900/1600 ms après
  une action révèle *qui* la reprend derrière.
- Lire ces `print` : `xcrun simctl terminate <UDID> dev.smoores.Storyteller.dev` puis
  `xcrun simctl launch --console-pty <UDID> dev.smoores.Storyteller.dev > log.txt`.
  Le flux de logs d'`expo run:ios` se perd facilement ; `--console-pty` est fiable.
  `log stream` d'os_log ne montre **pas** les `print` Swift.
- Vérifier une règle CSS ou la syntaxe du script injecté sans rebuild : charger la
  règle dans un `WKWebView` via un script `swift` en ligne de commande, et passer le
  littéral `scriptSource` extrait du `.swift` à `node --check`.

## Constraints

- Keep changes confined to `applications/mobile`. Leave `libraries/` and
  `applications/web` untouched so upstream fixes can still be merged cleanly.
- The user has a **free** Apple ID, not a paid developer account. Device builds expire
  after 7 days. The simulator avoids this entirely.
- Before writing a fix, check whether the bug is already reported upstream on GitLab or
  their Discord. It may already be fixed or have a known cause.
