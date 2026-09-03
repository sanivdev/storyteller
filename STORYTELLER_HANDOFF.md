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

### Session du 2026-09-01 (soir) — refonte du surlignage, non commité

Trois défauts signalés par le user : un même mot pouvait porter plusieurs highlights
(donc plusieurs lignes dans la liste), et supprimer un highlight tenait de l'exploit.

**La clé technique : ne jamais comparer deux locators.** Un highlight est stocké en
locator Readium, c'est-à-dire une *citation* (`text.before/highlight/after`) recollée
sur le document au moment de le dessiner. Deux citations ne se comparent pas. Tout ce
qui décide d'un chevauchement se calcule donc dans la WebView, en **offsets de
caractères dans `document.body.textContent`** — exactement l'espace dans lequel Readium
découpe ses propres locators de sélection (`readium-reflowable.js`, la fonction qui
construit `{highlight, before, after}` à partir de `body.textContent` et de 200
caractères de contexte rognés au mot). `storyteller.locatorTextForSpan()` reproduit ce
découpage à l'identique, sinon la citation pourrait se recoller sur une *autre*
occurrence des mêmes mots.

Deux ressources déjà là, qu'il ne faut pas réécrire :

- `readium.getDecorations('highlights').items` expose, pour chaque décoration,
  `{ id, decoration, range }` — le **Range DOM** du highlight tel qu'il est dessiné.
  C'est la seule source fiable de la position d'un highlight existant.
- `navigator.currentLocation.copy(text:)` : c'est mot pour mot ce que fait Readium
  pour fabriquer le locator d'une sélection (`EPUBNavigatorViewController.swift`
  l. 1233). `buildHighlightLocator` fait pareil, donc les locators produits sont
  indiscernables de ceux d'avant.

**Nouveau geste.** Un clic rapide sur un highlight pose la **sélection native** sur ses
mots (`storyteller.selectHighlight`), et le menu s'ouvre avec sa couleur en surbrillance.
La pastille reste allumée tant que la sélection reste **dans** le highlight ; dès
qu'elle déborde, un clic fabrique un autre highlight et la pastille s'éteint pour le
dire. Les règles sont dans `components/highlightPlan.ts` (fonction pure) et couvertes
par `components/highlightPlan.test.ts` — 9 cas, `yarn test` les inclut désormais.

**Deux pièges rencontrés, tous deux résolus dans le script injecté :**

1. `selectionchange` est maintenant **entièrement débouncé (100 ms), y compris la
   disparition de la sélection**. Poser une sélection par le code fait
   `removeAllRanges()` puis `addRange()` : l'instant vide entre les deux partait en
   « sélection annulée » et refermait le menu qu'on venait d'ouvrir.
2. Le tap sur un highlight est **retiré aux autres gestes** : notre écouteur de clic
   sort tout de suite si le point tombe sur une décoration (`decorationAtPoint`), sans
   quoi le même tap tournait la page ou rappelait le lecteur audio. C'est la règle de
   priorité demandée par le user.

**Ménage des doublons existants :** `getBookHighlights` (dans `store/localApi.ts`)
supprime les lignes dont (href, citation, contexte avant) sont identiques à une autre.
Rien ne peut les distinguer, et ce sont exactement les doublons que le user voyait.

**Vérifié par le user dans le simulateur : les poignées natives apparaissent bien sur une
sélection posée par le code.** Trois retouches ont suivi :

1. **La liste des highlights** ne montre plus ni titre de chapitre ni numéro de page,
   seulement les passages, espacés, dans l'ordre de lecture (demande du user).
2. **Sélectionner à la main dans un highlight existant** allume désormais sa pastille :
   `storyteller.selectionSpan()` renvoie le highlight qui **contient** la sélection
   (`enclosingHighlight`), et le menu le prend comme highlight en cours d'édition. Une
   fois adopté il le reste, même si les poignées sortent de ses bords — c'est ce à quoi
   ressemble un highlight qu'on déplace.
3. **On ne pouvait pas tirer une poignée du premier coup** : le menu se fermait et la
   sélection ne suivait pas le doigt ; il fallait toucher la poignée une deuxième fois.
   Ce n'était pas WebKit : le `SelectionMenu` posait un **calque invisible plein écran**
   (`styles.backdrop`) pour se fermer au tap à côté. Il avalait le premier toucher.
   Supprimé — la sélection qui s'annule ferme déjà le menu.

### Session du 2026-09-01 (nuit) — aller au highlight depuis la liste

Deux demandes du user, la liste des highlights étant maintenant nue (ni chapitre ni
page) :

- **Le bouton « Back to previous position »** a été retiré de la feuille de navigation
  (`app/(root)/navigation-menu/_layout.tsx`). Le composant
  `NavigationReturnControl.tsx`, l'état `returnToPositions` et les actions
  `clearReturnPosition` / `returnToPreviousPosition` **restent en place** : le user veut
  refaire cette fonctionnalité mieux plus tard.
- **Taper un highlight y emmène le lecteur.** `navItemPressed` porte désormais un
  `highlightUuid` facultatif ; le slice le range dans
  `bookshelf.pendingHighlightScroll`, et `Epub.tsx` réclame
  `scrollHighlightIntoView(uuid)` toutes les 250 ms (20 essais) jusqu'à ce que le
  chapitre soit dessiné, puis vide l'état.

**Pourquoi ce détour plutôt que de laisser faire le locator.** Naviguer vers le locator
d'un highlight amène bien la bonne partie du livre — Readium retrouve la citation — mais
il colle la ligne **en haut du viewport**, c'est-à-dire sous la barre d'outils, et sans
la moindre marge de lecture. Le défilement explicite passe par
`storyteller.scrollElementIntoView`, celui qui suit la narration : le highlight se pose
à `readingAnchorRatio` (35 % de la hauteur), exactement là où atterrit une phrase lue.

*Détail qui fait que c'est court :* un `Range` se mesure comme un élément — les deux
répondent à `getClientRects()` — donc `elementCenter()` et `scrollElementIntoView()`
acceptent le Range du highlight sans une ligne de plus. Ce Range vient de
`readium.getDecorations('highlights').items`, seule source fiable de la position
réellement dessinée.

### Highlights présents dans la liste, absents de la page — résolu

Symptôme : au **démarrage à froid** de l'app, aucun highlight n'apparaît dans le texte,
alors qu'ils sont listés. App déjà lancée : tout va bien. Et le highlight invisible reste
**cliquable**, et le clic depuis la liste l'atteint — ce qui excluait d'emblée un
problème de données ou de résolution du texte.

**Cause, mesurée et non devinée.** Readium construit la boîte de chaque décoration puis
l'attache à la page **dans un `requestAnimationFrame`**
(`readium-reflowable.js`, fonction `c()` du groupe : `requestAnimationFrame(function(){
null != o && document.body.append(o) })`). Au démarrage à froid, cette image n'arrive
jamais — la WebView ne dessine pas encore — donc les boîtes existent, complètes, et ne
sont jamais posées. Relevé de la sonde, premier passage puis les suivants :

```
items=2 withRange=2 withContainer=2 containerInDom=0   ← construites, détachées
items=2 withRange=2 withContainer=2 containerInDom=2   ← après relayout
```

**Correctif :** `requestLayout()` reprogramme l'attache, et à ce moment-là la vue est
vivante. Il est déclenché de deux côtés, indépendants l'un de l'autre :

- **depuis la page** — `load` puis un `setTimeout` à 1,2 s (`EPUBView.swift`, fin du
  script injecté) ;
- **depuis le natif** — `redrawHighlightsIfMissing()` compte les décorations résolues à
  0,8 s puis toutes les 2 s (4 passages) ; s'il en manque, il **efface puis repose**
  (redemander la même liste ne fait rien : Readium n'envoie que la *différence*), sinon
  il fait re-mesurer.

Le script enveloppe aussi `registerDecorationTemplates` pour redessiner quand les
gabarits arrivent : une décoration posée avant eux est conservée mais jamais peinte
(`if (!i) return void I("Unknown decoration style")`). Course jamais observée en
pratique, garde-fou gardé — il ne coûte rien.

**Deux pièges qui ont coûté cher, à retenir :**

1. **Une affectation de fonction suivie d'une parenthèse, dans le script injecté, tue
   tout ce qui suit.**

   ```js
   storyteller.foo = function () { … }   // ← pas de point-virgule
   (function bar() { … })(0);            // ← lu comme un APPEL de foo
   ```

   `node --check` valide, le build passe, et l'erreur n'apparaît nulle part : tout ce
   qui suit dans le script n'existe simplement plus. Ici, c'est
   `updateEndOfChapterSpacer` qui a disparu — le user a vu la fin de chapitre recollée
   en bas de l'écran, et c'est **ce symptôme-là** qui a mis sur la piste. Écrire les
   fonctions auxiliaires en `storyteller.x = function x() {}` puis les appeler sur une
   ligne à part, jamais en IIFE.
2. **`print` Swift ne ressort pas** via `simctl launch --console-pty` dans cette app
   (la note antérieure du handoff est fausse sur ce point) : le flux s'arrête au
   chargement du bundle JS. Ce qui marche : écrire dans un fichier de
   `Documents/`, puis le lire depuis le Mac avec
   `find ~/Library/Developer/CoreSimulator/Devices/<UDID>/data/Containers/Data/Application -name "<fichier>"`.
   La sonde qui a tranché faisait dix lignes et a donné la réponse en un essai, après
   trois hypothèses fausses.

**Garde-fou gardé côté TS :** `highlights ?? []` était un ordre, pas une absence — tant
que la requête RTK n'a pas répondu, `data` vaut `undefined`, et envoyer `[]` au natif
fait faire à Readium un `clear()` de toutes les décorations. `Epub.tsx` garde la
dernière liste connue (`lastKnownHighlights`).

**Méthode de test sans interface**, à réutiliser :

```
xcrun simctl terminate <UDID> dev.smoores.Storyteller.dev
xcrun simctl launch <UDID> dev.smoores.Storyteller.dev
xcrun simctl openurl <UDID> "storyteller:///read/<bookUuid>?format=readaloud"
xcrun simctl io <UDID> screenshot shot.png
```

Le lien profond ouvre le lecteur sans toucher à l'interface, et la capture se lit
directement. Attention : le lecteur **réécrit sa position de lecture au lancement**,
donc fixer une position dans la base ne tient pas — c'est ce qui rend le cadrage des
captures imprévisible.

**Vérifié dans le simulateur, à froid : les highlights sont dessinés dès l'ouverture.**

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

### Session du 2026-09-01 (nuit) — retour d'arrière-plan : le lecteur reculait, non commité

Symptôme du user : quitter l'app pour une autre, revenir, et retrouver la page
« rechargée » à une position différente. Analyse avant de toucher — trois mécanismes
empilés, dont le premier vient d'upstream :

1. **Le lecteur était détruit dès le passage en arrière-plan.**
   `app/(root)/read/[uuid].tsx` faisait dépendre `showEpub` de `useIsNotBackground()`.
   Sur `AppState === "background"`, `<Epub>` était démonté et la WebView Readium avec
   lui ; le retour reconstruisait tout. C'est ça, le « rechargement ». (Le hook date du
   commit upstream `aa236ade`, pas de nos sessions. `"inactive"` compte comme
   non-arrière-plan, donc le sélecteur d'apps ne déclenchait rien.)

2. **Au remontage, la position vient de la base**, `book.position.locator` — pas de
   l'écran quitté. Or les petits défilements ne sont pas enregistrés :
   `emitCurrentLocator` (`EPUBView.swift`) n'émet rien tant que le fragment du locator
   courant est encore **visible ne serait-ce qu'en partie** (`isFirstClientRectOnScreen`).
   On peut donc scroller près d'un écran entier sans que rien ne soit sauvegardé.

3. **La restauration n'est pas symétrique de l'enregistrement.** On enregistre
   `firstVisibleElementLocator()` — l'élément du **haut** de l'écran ; on restaure via
   `go(locator:, scrollAfterNavigation: true)` → `scrollElementIntoView`, qui place le
   **centre** de cet élément à **35 %** de la hauteur (`readingAnchorRatio`). Le
   paragraphe qui était en haut se retrouve au tiers de l'écran : **on recule d'environ
   un tiers d'écran à chaque retour**, toujours dans le même sens. Cette ancre à 0.35
   est faite pour la narration (voir venir le texte suivant) ; elle n'a aucun sens sur
   un chemin de restauration.

**Correctif retenu (option A, une ligne de TS) :** `isNotBackground` retiré de la
condition `showEpub` — le lecteur reste monté en arrière-plan, donc plus de
reconstruction, plus de restauration, plus de recalage. Le hook `useIsNotBackground`
reste en place : `components/toolbarItems/SleepTimerItem.tsx` s'en sert toujours.
**Vérifié par le user dans le simulateur.**

**Cas résiduel connu, à ne pas confondre avec un retour du bug :** si iOS tue l'app en
arrière-plan (mémoire, très longue absence), le retour est un vrai lancement et le
décalage d'un tiers d'écran réapparaît. C'est l'option B qui le couvrirait — voir les
pistes de reprise.

**Écarté par le user, à ne pas rouvrir sans raison :** la synchro serveur
(`positionSyncListener.ts`, boucle de 3 s qui ne tourne que quand l'app est active,
donc qui repart exactement au premier plan, et qui sur 409 tire la position du serveur
et dispatche `serverPositionUpdated`). C'était le second suspect, mais le user ne se
connecte pas ailleurs entre-temps. Signature qui les distingue : décalage **régulier,
vers l'arrière, d'un tiers d'écran** = points 2-3 ; saut **variable ou lointain** =
synchro serveur.

### Session du 2026-09-01 (fin de soirée) — dégagement de la barre d'outils, non commité

Symptôme du user : beaucoup de blanc au début des chapitres, et surtout **on pouvait
remonter au-dessus du texte**. Exigence posée : « on ne doit pas être capable de
scroller vers le haut ».

**Cause.** La WebView occupe tout l'écran et la barre d'outils flotte par-dessus, donc
il faut réserver sa hauteur. On le faisait en `padding-top` CSS sur le premier bloc du
document (`--st-padding-top`, alimenté par la prop `marginTop` = hauteur mesurée de la
barre). Or **un padding est du contenu** : ce blanc appartient à la page, il se parcourt
au doigt. C'est ça, la zone morte.

Pire, le mécanisme prévu pour ce besoin existait et on le désactivait :
`navigatorContentInset` renvoyait `.zero`. En mode défilement, Readium en fait un
`scrollView.contentInset` (`EPUBReflowableSpreadView.swift:104`), c'est-à-dire une
**butée** : le défilement s'arrête là, il n'y a rien au-dessus.

**Correctif.** `navigatorContentInset` renvoie la hauteur de la barre, et la ligne
`document.body.firstElementChild.style.paddingTop` disparaît du script injecté. La
variable CSS `--st-padding-top` reste stampée : le script en a besoin pour savoir quelle
part du viewport la barre couvre.

Piège d'ordonnancement : Readium ne recalcule l'inset que depuis `applySettings()`,
`safeAreaInsetsDidChange()` et `traitCollectionDidChange()` — jamais au gré de nos props.
Or la barre est mesurée (`onLayout`) *après* la construction du premier chapitre. D'où
`applyTopContentInset()`, qui repousse la valeur sur les vues de défilement déjà
construites. Sans lui, ça ne marcherait qu'à partir du deuxième chapitre.

**Mesuré, pas déduit** (`web` = cadre de la WKWebView en coordonnées écran) :

```
avant :  web (12, 0, 378, 844)   scrollY 0 → bodyTop 35   ← texte sous la barre
après :  web (12, 92, 378, 752)  scrollY 0 = butée, vvOffsetTop 0
```

`vvOffsetTop: 0` est le point qui comptait : le repère JavaScript n'est **pas** décalé
par l'inset, donc `readingAnchorRatio` (0.35) continue de viser la zone visible et
l'ancrage de la narration n'avait rien à corriger.

**Ce qui reste, et qu'on garde volontairement :** ~137 pt de blanc avant la première
ligne, entièrement dus au livre (`marTop: 35px` sur le bloc + ~100 pt de marge interne à
l'épigraphe de Dune). Décision du user : **on laisse le choix de l'éditeur.** Ne pas le
plafonner sans demande explicite.

**Le piège de mesure qui a coûté trois hypothèses fausses.** `window.innerHeight` valait
752 sur un écran de 844 ; j'en ai conclu que la WebView commençait à 92 et que le
dégagement était compté deux fois. Faux : ces 92 pt manquants étaient le **mini-lecteur
audio** en bas, qui réduit la vue quand il est affiché. `innerHeight` ne dit rien de la
position de la vue à l'écran. Ce qui a tranché, c'est de logguer le **cadre natif**
(`self.convert(self.bounds, to: nil)`) au même instant que le relevé JS — corrélation
directe, plus d'arithmétique à l'aveugle. À refaire de cette façon.

Deux détails de la recette d'instrumentation, appris à la dure :

- **`override` est interdit dans une extension Swift.** Une sonde en `override func
  layoutSubviews()` posée dans une `extension EPUBView` ne compile pas. La mettre dans le
  corps de la classe, ou se greffer sur une méthode existante (ici :
  `userContentController(_:didReceive:)`, en lisant la géométrie **avant** le `Task`,
  pour que ce soit le cadre tel qu'il est disposé à cet instant).
- Filtrer la sortie de `expo run:ios` avec `grep` **cache l'erreur de compilation**
  (`xcodebuild` la met sur plusieurs lignes). Rediriger tout le log dans un fichier, puis
  grepper le fichier.

**Vérifié dans le simulateur** (cadre natif + capture) ; ressenti du geste à confirmer
par le user.

### Session du 2026-09-01 (nuit) — la pause ramenait au chapitre de l'audio, non commité

Symptôme : audio en cours, le lecteur défile jusqu'au chapitre suivant, appuie sur
pause — et se retrouve rejeté au chapitre où l'audio en était.

**Deux mécanismes, corrigés tous les deux** (le premier est très probablement celui qui
faisait le mal : le correctif TS seul n'avait rien changé) :

1. **`ScrollEPUBLayoutBehavior.shouldNavigateToLocator` était une simple comparaison de
   chapitres**, ré-évaluée à *chaque* changement de prop — donc aussi au basculement de
   `isPlaying` à la pause. Aucune écriture de position n'était nécessaire pour être
   ramené en arrière : la seule pause suffisait, puisque la position enregistrée était
   restée celle de l'audio (le défilement du lecteur n'est pas enregistré pendant la
   narration). Elle exige désormais `locatorChangedFromExternalUpdate` : seule une
   position qui a réellement bougé peut déplacer la page. Effet de bord bienvenu, à
   vérifier : un changement de typographie ne peut plus déplacer la page non plus
   (piste de reprise n° 1).

2. **Le listener de pause** (`syncListeners.ts`, sur `isPlayingChanged(false)`)
   enregistrait la position de l'audio comme position de lecture, qui redescend en prop
   `locator` vers la vue. Il s'appuie maintenant sur deux nouveaux états du slice :
   `readerLocatorWhilePlaying` (le natif n'émet un locator pendant la narration que
   lorsque la phrase lue a quitté l'écran — une émission veut donc dire « le lecteur est
   parti ailleurs ») et `readerScrolledWhilePlaying` (alimenté par `onScroll`, que le
   script injecté **ne déclenche que pour de vrais gestes**, son propre défilement de
   suivi étant filtré). Si le lecteur a pris la main : on enregistre sa position à lui,
   ou, à défaut, on n'enregistre rien du tout. Les deux états sont remis à zéro dès
   qu'on repart en lecture (la narration reprend le lead) et au démontage du lecteur.

**Vérifié par le user sur son iPhone.** Non instrumenté : les sondes posées n'ont jamais
remonté (les logs de l'appareil ne ressortent pas dans le `expo run:ios` lancé depuis
l'agent — le flux s'arrête à « Connecting to: iPhone »). On ne sait donc pas lequel des
deux correctifs porte réellement ; les deux se défendent séparément.

**Fausse alerte pendant cette session, à reconnaître au vol :** juste après le build,
le user a signalé coup sur coup que l'espace de fin de chapitre avait disparu (dernière
phrase collée en bas) et que l'interligne semblait cassé — les deux « tout le temps »,
audio ou non. Rien dans l'arbre ne pouvait l'expliquer : le script injecté était
syntaxiquement intact (vérifié en extrayant le littéral `scriptSource` et en le passant
à `node --check`, après avoir remplacé les interpolations `\(…)` et désescapé `\\`),
et le seul changement natif ne touche qu'à la navigation. **Un rechargement complet de
Metro a tout remis d'aplomb.** C'était un état bancal de Fast Refresh — les fichiers TS
avaient été édités pendant que l'app tournait. Avant de chercher une régression sur ces
deux symptômes-là : demander un reload franc.

**À savoir pour la prochaine fois : le user teste maintenant sur son iPhone**
(`APP_VARIANT=development npx expo run:ios --device 00008110-001C50D93AD0A01E`), pas sur
le simulateur. La recette « écrire dans un fichier de `Documents/` et le lire depuis le
Mac » ne s'applique plus telle quelle ; `logger.info` (`logger.ts`, transport console +
fichier) sort dans **le terminal Metro du user**, qu'il faut lui demander de copier.

### Session du 2026-09-01 (nuit) — la mise en page cassait chapitre par chapitre, non commité

Symptôme du user, après plusieurs allers-retours entre deux chapitres : l'espacement des
paragraphes disparaît **dans un chapitre et pas dans l'autre**, l'espace de fin de
chapitre disparaît, et parfois le bord haut de la fenêtre de lecture se rabaisse en
laissant un vide sous la barre d'outils.

**Cause, trouvée par la sonde et par rien d'autre.** Le script injecté **meurt en cours
d'exécution** dans certains documents :

```
TypeError: Argument 1 ('target') to IntersectionObserver.observe
must be an instance of Element
```

`setupUserScripts` stampe dans **chaque** WebView les fragments d'alignement de
`props.locator`, c'est-à-dire ceux du chapitre affiché. Or Readium construit les
chapitres voisins à l'avance : ces identifiants n'existent pas dans leur document,
`getElementById` renvoie `null`, `observe(null)` lève — et **tout ce qui suit dans le
script n'existe jamais** dans ce document. Or ce qui suit, c'est la règle d'espacement
des paragraphes, les marges latérales et l'espace de fin de chapitre.

Ce n'était donc pas intermittent : les chapitres préparés à l'avance étaient
**systématiquement** cassés, et ne redevenaient corrects que reconstruits alors qu'ils
étaient le chapitre affiché. D'où l'illusion d'aléatoire. Ne touchait que les livres
**avec alignement audio** : sans fragments, la liste est vide et rien ne plante.

**Correctif :** `storyteller.observeFragments(ids)` ignore les identifiants absents du
document. `locationDidChange` lui redonne les bons dès que le chapitre est affiché, donc
ne rien observer dans un voisin ne coûte rien. **Vérifié par le user sur son iPhone.**

#### Deux garde-fous permanents posés au passage

1. **Le script est enveloppé dans un `try/catch`** qui enregistre l'erreur dans
   `globalThis.__stScriptError` au lieu de mourir en silence. Indispensable :
   **WebKit anonymise les erreurs non rattrapées d'un script injecté** en
   `"Script error." @0:0`, sans ligne ni pile — un `window.addEventListener('error')`
   ne sert donc à rien ici. L'objet attrapé dans un `catch`, lui, porte son message et
   sa pile. C'est ce qui a livré la réponse en un essai.
2. **`emitSpreadHealthReport()`** interroge chaque chapitre chargé après un changement
   de chapitre et ne parle **que** si l'un d'eux est cassé (script présent mais
   `scriptReachedEnd` faux). Il sort en `logger.error` via l'événement `onDebug`, donc
   dans le terminal Metro. Un chapitre cassé n'a aucun signe extérieur — le texte est
   là, la narration suit, les taps marchent — d'où l'utilité de le dire.

**Recette d'instrumentation qui a marché**, à réutiliser telle quelle : ajouter un
événement à la vue (`Events(...)` dans `ReadiumModule.swift`, `EventDispatcher` dans
`EPUBView.swift`, la prop dans `Readium.types.ts`, un `logger.info` dans `Epub.tsx`),
puis évaluer une sonde JS dans **toutes** les WebViews et renvoyer un JSON par chapitre.
Le tableau comparatif entre chapitres voisins au même instant est ce qui a rendu la
cause évidente :

```
043 ranToEnd true  paraStyleEl true  spacer 321px
045 ranToEnd FALSE paraStyleEl false spacer absent  ← cassé
047 ranToEnd true  paraStyleEl true  spacer 239px
```

#### Deux corrections annexes, faites avant de trouver la vraie cause

Elles se défendent seules et sont gardées :

- **`setCssVar`, `relayoutDecorations` et `refreshEndOfChapterSpacer` diffusent
  maintenant à toutes les WebViews chargées** (`spreadWebViews()` /
  `evaluateInAllSpreads()`). `EPUBNavigatorViewController.evaluateJavaScript` ne parle
  qu'à `paginationView.currentView` (l. 945 du pod) : un chapitre déjà en mémoire ratait
  tout changement de réglage. Readium fait pareil pour ses propres propriétés
  (`runScript: ..., in: .loadedResources`).
- **`applyTopContentInset` ne pose plus l'inset que sur les scroll views des WebViews.**
  Il parcourait toutes les `UIScrollView` sous `navigator.view`, or la `PaginationView`
  de Readium **en est une** et vient en premier. Elle recevait la hauteur de barre et
  **descendait tout le bloc des chapitres** — le vide sous la barre, avec le texte coupé
  en haut. Rien ne réécrit jamais cet inset : c'était définitif jusqu'au relancement.
  Ne se déclenchait qu'au changement de `marginTop`, donc au retour d'une feuille de
  réglages. Ajouté aussi : en mode paginé Readium réserve la place en déplaçant la
  WebView (`EPUBReflowableSpreadView.updateContentInset`), y écrire un inset compterait
  la barre deux fois — d'où le garde `props?.scrollMode == true`.

#### Effet de bord assumé : les titres que le livre centrait

Une fois le script réparé, la règle `text-align: var(--st-text-align) !important`
s'applique enfin dans les chapitres liminaires — qui sont **exactement** ceux qui
étaient cassés (une page de titre tient en un écran). « Book Three / THE PROPHET » de
Dune est passé du centre à la gauche. Ce n'est pas une régression : c'est le
« point à surveiller » écrit lors de la session sur les interrupteurs typographiques,
qui vient de se réaliser. Le bug centrait ces titres par accident.

Les vrais titres sont épargnés : `h1`–`h6` ne sont pas dans `paragraphSelector`. Ne
sont touchés que les livres qui font leurs titres en `<p>` ou en `<div>`. C'est le
piège inverse de la règle « ne jamais nommer une balise » : à décrire les blocs par leur
forme, on attrape aussi ce que l'éditeur centre volontairement.

**Le user a vu, ça lui convient, et il a demandé de ne pas corriger** — la crainte, tout
à fait fondée, d'introduire pire en touchant à ce script. Décision partagée.

**Si on y revient un jour**, la méthode et ses deux pièges de timing :

- mesurer `getComputedStyle(bloc).textAlign` **avant** d'injecter notre règle, sinon on
  lit sa propre valeur (même famille d'erreur que le « piège du repli » de l'aperçu
  vivant) ;
- mais pas à `documentEnd` : les feuilles du livre ne sont pas forcément chargées, on
  mesurerait l'alignement par défaut et on ne détecterait rien — en silence. Donc au
  `load`, en désactivant temporairement notre feuille (`styleEl.disabled = true`) le
  temps de la mesure ;
- **ne mesurer que les blocs courts** (< ~200 caractères). Un titre centré est court par
  nature, et un `getComputedStyle` par bloc force un recalcul de mise en page : un
  chapitre de ce Dune fait 35 000 px. C'est ce qui rend l'idée viable.

Exclure alors ces blocs de l'alignement **et** de l'alinéa, mais pas de l'espacement.

### Session du 2026-09-01 (nuit) — le cooldown mourait avec le chapitre, commité

Symptôme du user : audio en cours, il lit en avance et passe dans le chapitre
suivant ; là, la pause de 8 s ne joue plus du tout et il est rapatrié **dès la
phrase suivante**. Accessoirement, la barre du bas masquée réapparaissait à ce
rapatriement-là, alors qu'elle reste masquée pour un recentrage ordinaire.

**Cause, et c'est la troisième fois que ce piège mord.** Le compte à rebours vivait
dans `storyteller.lastUserScrollAt`, c'est-à-dire dans le **document** du chapitre.
Readium construit une WebView par chapitre : lire en avant en fabrique une neuve, qui
naît avec `lastUserScrollAt = 0`. Le cooldown n'était pas expiré, il n'avait jamais
existé là.

Et surtout, le retour au chapitre de l'audio ne passe **pas par le script** : c'est
`ScrollEPUBLayoutBehavior.shouldNavigateToLocator` (Swift), qui compare les href et ne
consultait aucun cooldown. Aucun des deux bouts ne protégeait ce cas.

**La règle qui en sort, à tenir :** *tout état qui doit survivre à un changement de
chapitre ne peut pas vivre dans le script injecté.* Déjà rencontré pour les variables
CSS (session du 2026-08-31) et pour les fragments observés (session « la mise en page
cassait chapitre par chapitre »). La vue native survit à toutes les WebViews : c'est là
que va l'état.

**Correctif.** `lastUserScrollAt` est désormais une `Date` sur `EPUBView`. Le script la
lui signale (`storyteller.noteUserScroll()` → message `storytellerUserScroll`, au plus
un toutes les 200 ms), le natif la lui **renvoie** avant chaque recentrage
(`scrollFragmentIntoView` stampe `Date.now() - elapsed` dans le document, quel qu'il
soit), et `shouldNavigateToLocator` refuse un changement de chapitre pendant la
narration tant qu'elle court.

#### Le piège de conception : ne pas *effacer* le cooldown pour laisser passer le lecteur

Première version : choisir un chapitre dans le sommaire effaçait le cooldown pour que la
navigation ne soit pas bloquée. Le user l'a fait tomber en un essai — **ça marchait s'il
scrollait dans le chapitre choisi, pas s'il n'y touchait pas** : la navigation partait
sans aucune protection, et la phrase suivante le ramenait.

Une demande explicite doit donc **réarmer** le cooldown, pas le lever. Elle a maintenant
un laissez-passer **nominatif** : le natif retient l'href demandé (3 s de validité,
`readerNavigationRequest`), et tant qu'il est en attente, **seul ce chapitre-là** peut
déplacer la page — un locator de narration qui arriverait entre-temps est refusé au lieu
de passer devant. Au moment où la navigation demandée s'exécute, le cooldown redémarre.

*Pourquoi l'href et pas un simple drapeau :* la narration envoie ses propres locators
pendant tout le trajet (dispatch → base → RTK → prop). Un drapeau « une navigation
autorisée » aurait été consommé par le mauvais, et le chapitre choisi aurait alors été
refusé. Comparaison tolérante (`hrefsMatch` : égalité ou suffixe commun), l'href faisant
un aller-retour par la base et par Readium.

Le double-tap, lui, **efface** bien le cooldown (côté script *et* côté natif) : il
demande un recentrage immédiat, pas un séjour.

Chemin de la demande : `navItemPressed` (sommaire **et** résultats de recherche) →
`bookshelf.readerNavigationRequest` → effet dans `Epub.tsx` →
`noteReaderNavigationRequest(href)`.

#### La barre du bas qui revenait

Le mini-lecteur ne peut réapparaître que par un `onMiddleTouch`, donc par un **clic dans
la WebView**. Le rapatriement déplace un chapitre entier sous le doigt du lecteur : le
toucher interrompu ressortait en tap sur le texte. `go()` pose donc une fenêtre d'1 s
(`suppressTapsUntil`) pendant laquelle les messages de tap sont ignorés.
**Raisonné, pas mesuré** — je n'ai pas pu instrumenter le tap sur l'appareil ; vérifié
par le user, mais si le symptôme revient, c'est cette hypothèse qu'il faut confirmer
avant de la retoucher.

#### Le délai est devenu un réglage

Demande du user dans la foulée : **Réglages → Narration Recentering**, curseur *Delay*
de 1 à 60 s, défaut 8, juste sous « Skip Intervals ». Préférence globale
`narrationRecenterDelay` (migration `1788307200000_…`), descendue au natif en prop comme
la typographie.

Piège déjà connu, évité d'emblée : la valeur est stampée dans le script de chaque
chapitre construit **et** repoussée dans les chapitres déjà en mémoire quand elle change
(`applyUserScrollCooldown()` / `evaluateInAllSpreads`). Readium garde les voisins en
mémoire : sans ça, ils gardent l'ancienne valeur.

**Vérifié par le user sur son iPhone** : les trois scénarios (lecture en avance, barre du
bas, sommaire sans y toucher) et le curseur.

### Session du 2026-09-01 (nuit) — le premier mot d'un paragraphe était insélectionnable, commité

Symptôme du user : impossible d'inclure le **premier caractère d'un paragraphe** dans une
sélection de texte. La poignée gauche refusait de descendre sous la deuxième lettre (« W »
de « Within » inatteignable), et le fond bleu de la sélection s'arrêtait juste après elle.

**Cause : une seule ligne de CSS injecté.** La règle d'indentation
(`storyteller-para-spacing`, `EPUBView.swift`) remettait `text-indent: 0` sur
`paragraphSelector + ':first-letter'` — copiée telle quelle de ReadiumCSS
(`ReadiumCSS-after.css` l. 764-765). **Nommer ce pseudo-élément suffit à faire construire
à WebKit une boîte séparée pour la première lettre**, et le premier caractère se met alors
à mentir sur sa propre position. Une poignée de sélection se posant par hit-test sur cette
géométrie visait un endroit où la lettre n'est pas.

Mesuré dans un WKWebView hors app (paragraphe dont le « W » est réellement à x=16, large
de 24 px ; `Range` sur ce seul caractère, `getBoundingClientRect`) :

```
sans :first-letter →  [left 16, largeur 24]   ← la vraie boîte
avec :first-letter →  [left 39, largeur  8]   ← une boîte fantôme, ailleurs
```

**Correctif :** le sélecteur `:first-letter` est retiré, `paragraphSelector + ' *'` reste
(c'est lui qui empêche un `inline-block` d'hériter de l'alinéa). Le reset ne servait à
rien de toute façon : **`text-indent` ne s'applique pas à `::first-letter`**, qui n'est pas
un conteneur de bloc. Le relevé ci-dessus est recopié en commentaire au-dessus de la règle,
pour que personne ne le réimporte de ReadiumCSS.

La règle jumelle de ReadiumCSS ne mord pas : elle est gardée par `--USER__paraIndent` sur
`:root`, variable que l'app ne pose jamais (l'alinéa passe entièrement par notre
`--st-para-indent`, pas par les `EPUBPreferences`). Retirer la nôtre suffit donc — vérifié
avant de toucher au code.

**Vérifié par le user sur son iPhone.** Effet de bord attendu et bienvenu : le même défaut
faussait probablement le dessin d'un **highlight commençant sur le premier mot** d'un
paragraphe, Readium mesurant lui aussi des `getClientRects()`.

**Ce qui rend ce diagnostic bon marché, à réutiliser :** un `swift` en ligne de commande qui
charge deux fois la même page dans un `WKWebView` — une fois avec la règle suspecte, une
fois sans — et compare `getBoundingClientRect()` d'un `Range` et l'offset renvoyé par
`document.caretRangeFromPoint()` au centre du glyphe (c'est exactement le hit-test qu'une
poignée de sélection effectue). Pas de rebuild, pas d'appareil, réponse en un essai. La
recette du handoff mentionnait déjà ce banc d'essai pour valider une règle CSS ; il sert
aussi à mesurer une **géométrie de sélection**.

### Session du 2026-09-02 — suivi de narration par palier, commité

Demande du user : le recentrage à chaque phrase (la page bougeait d'une ligne ou deux
sans arrêt) est remplacé par un défilement **par palier**, comme on tourne une page.

**Deux hauteurs au lieu d'une**, dans le script injecté (`EPUBView.swift`) :

- `recenterTriggerRatio = 0.70` — le seuil bas. Tant que la phrase lue reste au-dessus,
  **rien ne bouge**, sur plusieurs phrases.
- `readingLandingRatio = 0.12` — où elle atterrit quand elle franchit le seuil : juste
  sous la barre du haut.
- `placementAnchorRatio = 0.35` — l'ancienne ancre unique (`readingAnchorRatio`),
  conservée pour les arrivées **délibérées**.

**Mesure par les deux bords.** `elementCenter` devient `storyteller.elementBounds`
(`{top, bottom}`). Une phrase fait plusieurs lignes : c'est son **bas** qui décide
qu'elle est trop basse, et son **haut** qui se pose sous la barre. Un seul point (le
centre) ne pouvait pas porter deux hauteurs distinctes.

**`scrollElementIntoView(element, respectUserScroll, mode)`** — le mode est le cœur du
changement :

- `follow` (narration, double-tap sur une phrase du chapitre courant) : si la phrase est
  **entièrement visible** et que son bas est au-dessus du seuil → on ne fait rien. Sinon
  on la remonte à la zone d'atterrissage. En mode suivi la page **ne recule jamais**,
  sauf justement quand la phrase n'est pas entièrement visible — c'est ce qui rattrape
  la lecture en arrière, le tap sur une phrase déjà passée, et la phrase plus haute que
  l'écran.
- `place` : comportement d'avant (centre à 35 %). Utilisé par le clic sur un highlight
  dans la liste et par le défilement qui suit un `go()` de chapitre. Sans ce mode, une
  arrivée par le sommaire se serait collée sous la barre : Readium aligne déjà le
  fragment en haut, `follow` n'aurait rien eu à corriger et le texte serait resté au
  ras de la barre.

Côté Swift : `enum ScrollPlacementMode { follow, place }` et
`scrollFragmentIntoView(locator:respectUserScroll:mode:)`.

**Fin de chapitre — décision du user :** la dernière phrase **s'arrête au seuil bas**,
elle ne remonte pas jusqu'à la zone d'atterrissage. Sinon il aurait fallu ~88 % d'écran
de blanc à la fin de chaque chapitre pour lui donner la course nécessaire. D'où
`lastContentCenter` → `lastContentBottom` et un espace de fin dimensionné sur
`1 - recenterTriggerRatio` (30 %) : en pratique le plancher de 40 % d'écran
(`endOfChapterSpacerRatio`) redevient la contrainte dominante, donc **il y a moins de
blanc en fin de chapitre qu'avant**. Le reste vient tout seul : `scrollElementIntoView`
plafonne déjà sa cible à `maxScrollTop`.

Les deux valeurs sont **en dur**, choix explicite du user (« on verra en testant »).

**Vérifié par le user sur son iPhone.**

### Session du 2026-09-02 — le résultat de recherche marqué en bleu, commité

Demande du user : taper un résultat dans la feuille de recherche le laissait **collé en
haut de l'écran**, sous la barre d'outils. Il voulait le cadrage d'un highlight tapé dans
la liste, **le mot marqué en bleu**, et **pas de sélection native** (ni poignées ni menu).

**Trois choses, toutes petites parce que le chemin existait déjà.**

1. **Le cadrage.** Naviguer vers le locator amène la bonne partie du livre mais aligne le
   fragment en haut du viewport — c'est exactement le défaut déjà décrit pour les
   highlights (session du 2026-09-01, nuit). Donc le même détour :
   `storyteller.scrollSearchResultIntoView()` prend le `Range` de la décoration et le
   passe à `scrollElementIntoView(…, 'place')`, qui pose son centre à
   `placementAnchorRatio` (35 %). Un `Range` se mesure comme un élément, rien à écrire de
   plus.

2. **Le bleu.** Un **troisième groupe de décorations**, `search`, à côté de `highlights`
   et `overlay` (le marqueur de narration) : une seule décoration à la fois, et les
   highlights du user ne sont jamais touchés.

   Le point qui n'était pas évident : **le gabarit par défaut ne peut pas donner cette
   couleur.** `HTMLDecorationTemplate.defaultTemplates()` peint un highlight à
   `alpha: 0.3` **par-dessus** le texte. Sur le fond crème du lecteur, viser le bleu-gris
   demandé (#9CC3D5) donne une composante rouge **négative** — c'est arithmétiquement
   hors d'atteinte, quelle que soit la teinte. D'où un **style à part**
   (`Decoration.Style.Id("storytellerSearchResult")`, ajouté au dictionnaire `templates`),
   opaque et dessiné **derrière** le texte via `experimentalPositioning: true`
   (`--decoration-z-index: -1`). Les mots gardent leur couleur, le fond de page reste
   visible : un enfant de `body` en z-index négatif se peint au-dessus du fond du canvas
   et sous le texte.

3. **L'effacement.** Le marquage est un pointeur, pas un highlight. Exigence du user :
   il part au premier geste **sans gêner ce geste**. `clearSearchResult()` est appelé en
   tête de `userContentController(_:didReceive:)`, avant que le message parte faire son
   travail : le scroll scrolle, le tap tape, la sélection se pose.

**Le piège qu'il fallait voir venir**, et la seule vraie subtilité du lot : Readium
scrolle lui-même jusqu'au résultat avant qu'on le recentre, et la page qui bouge sous le
lecteur ressort du script en `storytellerUserScroll` — le marquage se serait effacé à la
seconde où il arrivait. D'où `searchResultSettledAt` : 1,5 s de protection posées à
l'affichage, et **re-posées quand le recentrage réussit**, parce que le défilement fluide
continue après le retour de l'appel.

Côté TS, `pendingSearchMark` dans le slice (alimenté par `navItemPressed` avec
`searchResult: true`) et, dans `Epub.tsx`, la même boucle que pour les highlights —
20 essais toutes les 250 ms — parce que la décoration n'a pas de `Range` tant que son
chapitre n'est pas dessiné.

**Vérifié par le user sur son iPhone.**

### Session du 2026-09-02 — texte en gras d'iOS : libellés coupés, toggles décalés, non commité

Le user a activé **Réglages iOS → Accessibilité → Écran et taille du texte → Texte en
gras** (préférence personnelle). Dans l'app, les libellés de l'interface étaient
**coupés net sur le bord droit**, sans points de suspension : « Manage custom themes »,
« Readaloud decoration », « Highlight color »…

**Deux choses à ne pas confondre.** « Texte en gras » n'est **pas** un agrandissement :
iOS rend la police système en plus grasse, les glyphes deviennent plus larges, la taille
de police ne change pas. Les `maxFontSizeMultiplier={1}` déjà posés partout dans les
réglages bloquent le **Dynamic Type** et ne font **rien** contre le gras. C'est ce qui
rendait le symptôme surprenant malgré des garde-fous apparemment en place.

La coupe elle-même venait des lignes de réglages : `flex-row items-center
justify-between` avec un `<Text>` sans `flexShrink`. En React Native, un texte qui n'a
pas le droit de rétrécir **ne se replie pas** — il déborde et se fait rogner par le bord.

**Correctif (choix du user : tronquer, pas passer à la ligne).** Chaque libellé prend
`shrink pr-3` + `numberOfLines={1}`, donc une ellipse. Le contrôle de droite ne rétrécit
pas (`flexShrink: 0` est le défaut RN), c'est bien le texte qui cède. Appliqué à
`components/ReadingSettings.tsx`, `app/(root)/settings.tsx`,
`components/SkipIntervalPicker.tsx` (un seul endroit, deux lignes à l'écran),
`app/(root)/custom-theme/index.tsx` et `app/(root)/custom-fonts.tsx` (le nom d'une
police y est affiché **dans cette police**, largeur de glyphes inconnue à l'avance).

Retouches d'interface demandées dans la foulée : « Dark mode » renommé **« Theme »** et
déplacé **au-dessus** de ses trois boutons (Light / Device / Dark), alignés à gauche.

#### Le vrai enseignement : les vues `@expo/ui` hébergées se mesurent trop tard

Symptôme suivant, signalé par le user : les toggles étaient **décalés vers le haut d'une
demi-hauteur**, **rognés sur leur extrémité droite**, et **se recalaient une seconde plus
tard** ou dès qu'on les touchait.

Le `Switch` du design system était une vue **SwiftUI** rendue dans un `<Host>`
(`@expo/ui`). Ce type de vue renvoie sa taille à la mise en page avec une ou plusieurs
images de retard ; jusque-là sa boîte mesure zéro, et une ligne qui centre ses enfants
centre donc **une boîte vide** — d'où le décalage et le rognage, puis le recalage au
premier relayout.

**Deux correctifs ont échoué avant le bon**, les deux consistant à réserver la taille :
d'abord sur la `View` enveloppante, puis sur le `Host` lui-même (51×31 pt, avec le
`Slider` comme précédent — lui a un `height: 32` en dur, `slider.tsx`). Ni l'un ni
l'autre n'a suffi.

**Ce qui a tranché, et c'est le user qui l'a fourni :** « bizarrement, il n'y a pas ce
problème dans Appearance ». Or les toggles fautifs (*Justified*, *Hyphenation*,
*Paragraph indent*) **sont** ceux de `ReadingSettings`, rendu à l'intérieur de l'écran
Settings (`settings.tsx` l. 244). Le même composant, au même endroit du code, correct
dans un conteneur et faux dans l'autre : aucune taille réservée ne pouvait corriger ça,
puisque le retard de mesure dépend de la mise en page environnante.

**Correctif retenu :** sur iOS, `components/ui/switch.tsx` rend le `Switch` de **React
Native** au lieu du `Switch` SwiftUI hébergé. C'est le même `UISwitch` à l'écran (rail
actif toujours en `--color-primary`), mais avec une taille intrinsèque mesurée dès la
première image. Le code iOS devenu mort (`BaseIOSSwitch`, `IOSSwitchProps`) est
supprimé ; la branche Android est intacte. **Vérifié par le user sur son iPhone.**

**Règle à tenir :** un composant `@expo/ui` dans un `<Host>` ne se laisse pas raisonner
par une taille réservée. Sur iOS, prendre l'équivalent React Native.

**Restent à surveiller, mêmes symptômes possibles :** le `Slider`
(`components/ui/slider.tsx`) — un curseur a été vu dessiné **par-dessus** le bouton
« Enable debug logging » en bas de l'écran Settings, non corrigé ; et le `Picker` de
`components/SkipIntervalPicker.tsx`. Attention : il n'existe pas de `Slider` en standard
dans React Native, il faudrait `@react-native-community/slider`, donc une dépendance de
plus **et un rebuild natif**.

**Note de méthode :** le simulateur a été démarré pour vérifier soi-même
(`com.gabrielvinas.storyteller.dev` — et non `dev.smoores.…` comme l'écrivait ce
handoff), l'app se branche bien sur le Metro de l'agent, mais `simctl` ne sait pas
**taper** sur l'écran : le lien profond `storyteller:///settings` ouvre une boîte de
dialogue « Ouvrir dans Storyteller (dev) ? » qu'il faut valider à la main. Sans moyen de
cliquer, la vérification visuelle en autonomie s'arrête là.

### Session du 2026-09-02 — la phrase autour du highlight dans la liste, commité

Demande du user : la liste des highlights n'affichait que les mots surlignés, hors
contexte. Il voulait voir **la phrase dans laquelle ils sont**, à la manière des
résultats de recherche.

**Le contexte était déjà en base**, et c'est ce qui rend la première moitié du travail
minuscule : un highlight est stocké en locator Readium, qui porte `text.before` /
`text.highlight` / `text.after` — 200 caractères de chaque côté, rognés au mot par
`locatorTextForSpan` (`EPUBView.swift`). On les jetait simplement à l'affichage.
`components/toolbarItems/navigation/Highlights.tsx` les découpe désormais à la
**frontière de phrase** : la ponctuation forte la plus proche à gauche, la première
rencontrée à droite. Fond teinté conservé **uniquement** sur les mots surlignés,
contexte en `text-muted-foreground` ; le soulignement est retiré (c'était la même
teinte à 0,5 au lieu de 0,3 — il doublait le fond, invisible une fois du texte autour).

Décisions du user : phrase entière plutôt que longueur fixe (c'est justement ce que
fait la recherche, avec 48/160 caractères, et il n'en voulait pas ici) ; les anciens
highlights peuvent rester imparfaits.

#### Le bug que le user a sorti en une capture, et sa vraie cause

Sur Dune, une ligne affichait l'épigraphe entière (« …by the Princess Irulan ») avant le
paragraphe du highlight. **Deux causes empilées :**

1. **`document.body.textContent` colle les blocs bout à bout, sans séparateur.** Entre
   la fin de l'épigraphe (« by the Princess Irulan », **sans point**) et l'ouverture du
   chapitre (« THE BARON Vladimir Harkonnen… ») il n'y a *aucune* ponctuation dans le
   texte capturé. La frontière est structurelle, pas typographique : aucun découpeur de
   phrases ne peut la trouver. C'est la même famille de piège que « ne jamais nommer une
   balise » — on raisonne sur une forme qui a été aplatie.
2. La coupure à « presently. » était **refusée** par ma garde anti-abréviation, qui
   exigeait une majuscule après le point ; venait un tiret cadratin (`—“Count Fenring`).
   On remontait donc à la phrase encore précédente.

#### Correctif 1 — frontières de phrase élargies

`SENTENCE_START` accepte maintenant guillemets, parenthèses, crochets **et tirets**
(cadratin, demi-cadratin, trait d'union) en plus des majuscules. La garde anti-abréviation
(« Mr. Halleck », « J. R. R. ») tient toujours : vérifié.

#### Correctif 2 — le paragraphe est capturé à la création du highlight

**Le point à ne pas rater : `text.before` / `text.after` du locator sont intouchables.**
Ce sont eux qui re-ancrent la citation sur le document quand Readium la redessine ; y
insérer un séparateur de bloc ou les recadrer casserait le dessin des highlights. Le
paragraphe voyage donc **à côté du locator**, jamais dedans.

- **JS** : `storyteller.blockContext(text, start, end)` remonte au bloc englobant via
  `storyteller.blockAncestor`, qui repère un bloc par son **`display` calculé**
  (`indexOf('inline') !== 0`, et `contents` exclu), **jamais par son nom de balise** —
  règle du projet. Plafond à 400 caractères par côté pour un livre sans vraie structure,
  avec une ellipse si ça coupe. `locatorTextForSpan` renvoie `contextBefore` /
  `contextAfter` en plus, donc **un seul aller-retour** vers la WebView.
- **Swift** : `buildHighlightLocator` renvoie maintenant
  `["locator": …, "contextBefore": …, "contextAfter": …]` au lieu du seul locator.
- **Base** : nouvelle colonne `highlight.context` (JSON `{before, after}`), migration
  `1788393600000_add_context_to_highlight`. `ParseJSONResultsPlugin` la reparse toute
  seule à la lecture — rien à écrire côté `database/highlights.ts` sinon le type d'insert.
- **TS** : `SelectionMenu` → `applyHighlightPlan` / `createHighlight` (`localApi.ts`)
  transportent le contexte. La liste préfère `highlight.context`, et retombe sur le
  locator pour les anciens.

Le drapeau `whole` passé aux deux fonctions de découpe porte une distinction qui compte :
un **paragraphe** commence et finit où il le dit, donc n'y trouver aucune ponctuation
signifie que la phrase *est* le paragraphe — pas d'ellipse. Une **ancre** sans ponctuation,
elle, a été tronquée, et le dit.

#### Vérifié avant tout rebuild, et c'est ce qui a rendu ça rapide

Le banc d'essai `swift` en ligne de commande du handoff (un `WKWebView` hors app) a servi
à mesurer `blockContext` sur le cas exact de la capture, en gardant l'échappement
**tel qu'il est dans le `.swift`** (le JS extrait est déjà échappé pour une chaîne Swift :
le désescaper casse `\p{L}` et `\u2026`, qui ne sont pas des échappements Swift valides).

```
ancre (ancien) : "…I will relate this presently. —"Count Fenring…" by the Princess
                  Irulan THE BARON Vladimir Harkonnen raged down… "
bloc (nouveau) : "THE BARON Vladimir Harkonnen raged down the corridor from his
                  private apartments, "
```

Les deux fonctions de découpe ont été passées à `node` sur quatre cas (paragraphe capturé,
ancien highlight à tiret, abréviation, début de paragraphe). Script injecté revalidé par
`node --check`. Compilation vérifiée par `xcodebuild -destination 'id=<UDID simulateur>'`.

**Rebuild natif obligatoire**, et seuls les highlights créés **après** ce build portent le
paragraphe.

### Session du 2026-09-02 — les dialogues invisibles : Reanimated et « Réduire les animations », non commité

Deux bugs signalés séparément — l'import de police et le choix de la couleur de
narration — n'en faisaient qu'un. Ce sont **les deux seuls `Dialog` de l'app**, et
tous deux étaient rendus, montés, correctement dimensionnés… et **entièrement
transparents**.

**Cause :** `DialogOverlay` enveloppait son contenu dans deux `NativeOnlyAnimatedView`
portant `entering={FadeIn}`. Une animation d'entrée Reanimated part d'`opacity: 0`. Sur
un appareil où **« Réduire les animations » est actif** (Réglages iOS → Accessibilité →
Mouvement), l'animation ne joue jamais et la vue reste à son état de départ. Rien ne le
signale : pas d'erreur, pas d'avertissement, une géométrie parfaite.

**Le relevé qui a tranché**, après trois hypothèses fausses :

```
colour swatch pressed
DialogContent open=true hasChildren=true host=e6d45995-…
DialogOverlay render
overlay root laid out 320x693     ← plein écran
dialog content   320x660.3        ← taille réelle
```

Tout est correct, et l'écran est vide. C'est **exactement** la signature d'une opacité
nulle, et rien d'autre ne produit ce tableau.

#### Les trois hypothèses fausses, pour ne pas les refaire

1. **Le portail** partirait derrière la modale native (c'était le diagnostic du bug
   connu n° 1, corrigé en `b8269c81`). Faux : le `host=` du relevé montre un
   `PortalHost` local bien résolu.
2. **`FullWindowOverlay`** (react-native-screens) ne peindrait pas. Il a bien un défaut
   — *il ne transmet aucune dimension à ses enfants*, donc un `absolute inset-0` s'y
   résout contre une boîte de taille nulle — mais le corriger n'a rien changé, et le
   supprimer non plus. **Il a été retiré** : chaque écran qui ouvre un dialogue rend
   déjà son propre `PortalHost`, c'est *lui* qui met le dialogue au-dessus d'une modale
   native, pas la fenêtre séparée.
3. **Les gestes** de `reanimated-color-picker` ne parviendraient pas dans cette fenêtre
   (elle est hors du `GestureHandlerRootView`). Vrai en théorie, sans objet une fois le
   `FullWindowOverlay` retiré.

#### Deux autres symptômes, même racine

- **La feuille de réglages ne glisse pas.** `app/(root)/_layout.tsx` fait
  `useReducedMotion()` et pose `animation: "none"` sur tout le `Stack`. Comportement
  voulu, pas un bug.
- **L'aperçu de police ne s'affiche pas** (`components/ui/accordion.tsx`). L'accordéon
  s'ouvre pour de bon — sonde : `isExpanded=true` — mais l'élément garde la hauteur
  qu'il avait replié (la `LinearTransition` ne joue pas) et `native:overflow-hidden`
  découpe le contenu déplié. **Corrigé :** `useAccordionLayout()` retire *à la fois* la
  transition et l'`overflow-hidden` quand `useReducedMotion()` est vrai — les deux, car
  l'un sans l'autre ne suffit pas.

**Règle qui en sort :** *ne jamais faire dépendre la visibilité d'un élément d'une
animation Reanimated.* Un `entering`, une layout transition ou un `overflow-hidden`
adossé à une animation deviennent des interrupteurs marche/arrêt sur un appareil en
mode mouvement réduit. Le projet utilise déjà `useReducedMotion()` pour la navigation ;
c'est le hook à consulter partout ailleurs.

#### L'appareil du user, à garder en tête

Trois réglages d'accessibilité actifs, qui expliquent beaucoup :

- **Réduire les animations** — la cause ci-dessus.
- **Texte en gras** — déjà traité (session du matin).
- **Zoom d'affichage** : l'écran fait **320×693 points** (960×2079 pixels ÷ 3), soit
  bien plus étroit et court qu'un iPhone standard. C'est mesuré, pas supposé. Toute
  boîte dimensionnée « à vue » y déborde : c'est ce qui a fait sortir les deux bugs de
  mise en page ci-dessous.

*Reanimated lit le réglage de mouvement réduit **au démarrage**. Le désactiver sans
relancer l'app ne change rien — piège vérifié pendant cette session.*

#### Ce qui a changé

- `components/ui/dialog.tsx` — plus d'animation d'entrée, plus de `FullWindowOverlay`,
  hauteur bornée à l'espace réellement disponible, marges (zones sûres comprises)
  regroupées en style inline.
- `components/FontLoader.tsx` — dialogue **contrôlé** par `showFontName`. Le bouton
  n'est plus un `DialogTrigger` : il ouvrait la boîte *avant* le sélecteur de fichiers,
  qui s'affichait par-dessus, et le contenu vide se démontait entre-temps. Le champ
  « Font name » est désormais **pré-rempli** avec le nom du fichier sans extension
  (demande du user), et reste modifiable.
- `app/(root)/custom-fonts.tsx` — **bug connu n° 2 corrigé** : supprimer la police en
  cours d'usage réinitialise `typography.fontFamily`, au lieu d'écrire `"Literata"`
  dans `customFonts` (ce qui remplaçait la *liste* par une chaîne). Symptôme observé :
  le réglage continuait d'afficher la police disparue jusqu'à ce qu'on en choisisse une
  autre, et le lecteur retombait sur une police système.
- **Le sélecteur de couleur de narration est devenu une feuille** —
  `app/(root)/readaloud-color.tsx` + `components/ReadaloudColorPicker.tsx`,
  `presentation: "formSheet"`, comme `reading-settings` et `book-search`. Demande
  explicite du user : coins arrondis, collée aux bords, fermeture en glissant, pas de
  croix. `components/ColorPickerDialog.tsx` est **supprimé**.
- Les panneaux et barres de teinte reçoivent `overflow: "visible"`
  (`ReadaloudColorPicker.tsx`, `CustomThemeEditor.tsx` ×2). Le curseur est centré sur la
  couleur choisie, donc il déborde volontairement du bord ; le `borderRadius` du
  conteneur le découpait en demi-lune dans les coins.

#### Barre de défilement décalée dans l'écran Settings — corrigé

`app/(root)/settings.tsx` posait `px-6` sur la `View` **parente** de la `ScrollView`.
Un padding sur le conteneur rétrécit **la zone qui défile elle-même**, et l'indicateur
de défilement lui appartient : il se retrouvait 24 pt à l'intérieur du bord de l'écran
au lieu d'y être collé. Le padding est passé sur `contentContainerClassName` — le
contenu garde exactement le même aspect, la barre revient au bord.

*À reconnaître ailleurs :* un padding horizontal sur le conteneur d'une `ScrollView`
est presque toujours une erreur ; il va sur le `contentContainer`.

#### Trois pièges de mise en page rencontrés, tous coûteux

1. **Un `paddingLeft` inline écrase silencieusement un `px-*`.** Avoir ajouté
   `paddingLeft: insets.left` (valant 0 en portrait) a neutralisé le `px-6` posé au tour
   suivant, et le dialogue est reparti coller les bords. Depuis, **toutes** les marges de
   l'overlay sont au même endroit, en inline, insets compris.
2. **Ne pas deviner la hauteur d'un contenu, la lui laisser prendre.** Première tentative :
   réduire le panneau de saturation en soustrayant une constante « tout le reste = 410pt ».
   Faux — les 25 pastilles de la bibliothèque se replient sur quatre rangées et pèsent plus
   que le panneau. La bonne réponse : **borner le dialogue** à l'écran utile et donner au
   panneau `flexGrow`/`flexShrink`.
3. **Un contenu plus grand que son conteneur centré déborde des deux côtés.** Ajouter le
   padding de zone sûre ne le redescend pas d'un pixel : il faut borner sa hauteur.

#### La recette d'instrumentation, améliorée

Le handoff disait que `logger.info` sort dans le terminal Metro du user, « qu'il faut lui
demander de copier ». Mieux : **lancer Metro depuis l'agent**, l'iPhone s'y reconnecte
tout seul, et les logs de l'appareil deviennent lisibles directement.

```
cd applications/mobile && npx expo start --dev-client > /tmp/metro.log 2>&1 &
cp /tmp/metro.log /tmp/metro.mark      # marqueur avant le test
# … le user manipule l'app …
diff /tmp/metro.mark /tmp/metro.log | grep stprobe
```

Le marqueur avant/après est ce qui rend la lecture immédiate. Vérifier qu'une
modification compile sans passer par l'appareil :
`curl -o /dev/null -w "%{http_code}" "http://localhost:8081/.expo/.virtual-metro-entry.bundle?platform=ios&dev=true"`
(l'entrée est **virtuelle** : `/index.bundle` renvoie 404 dans ce monorepo).

**Ne jamais tuer ce Metro-là.** C'est celui auquel l'iPhone du user est branché : un
`pkill -f "expo start"` après une vérification de compilation lui a donné
« Could not connect to development server » (session du 2026-09-03). Le lancer en tâche
de fond et l'y laisser. Pour vérifier qu'il est joignable depuis l'appareil, interroger
l'IP du Mac et pas seulement `localhost` :
`curl -o /dev/null -w "%{http_code}" "http://$(ipconfig getifaddr en0):8081/.expo/.virtual-metro-entry.bundle?platform=ios&dev=true"`.

**Tout a été vérifié par le user sur son iPhone**, point par point.

### Session du 2026-09-02 — un tap n'importe où masque la barre du bas, commité

Demande du user : les zones latérales de navigation sont une **relique** du temps où
le lecteur paginait. En mode défilement, le doigt fait déjà le travail. Elles sont
retirées — **sauf en butée de chapitre**, où elles gardent leur sens, et où elles
priment sur la barre du bas.

**Ordre de priorité d'un tap, désormais :**

1. **sur un highlight** → menu du highlight, rien d'autre. Déjà en place et inchangé :
   le script sort en tête sur `storyteller.decorationAtPoint(...)` **sans poster aucun
   message**, et c'est l'écouteur de Readium qui signale la décoration juste après.
   Ça prime donc aussi sur la règle 2, y compris pour un highlight posé dans les 20 %
   latéraux à l'instant où l'on est en butée.
2. **dans les 20 % latéraux ET en butée** — fin de chapitre → chapitre suivant, début
   de chapitre → chapitre précédent. La barre ne bouge pas.
3. **partout ailleurs** (le reste de l'écran, et les côtés hors butée) → **bascule** de
   la barre du bas.

Le masquage au défilement vers le bas est conservé tel quel.

**Où la décision est prise, et pourquoi là.** Le script injecté ne dit toujours que
*où* le doigt s'est posé (`storytellerNavPrev` / `storytellerNavNext` /
`storytellerMiddleTouch`). Savoir si un côté veut dire quelque chose demande de mesurer
la position de défilement, donc un aller-retour JavaScript : c'est le natif qui tranche,
son gestionnaire de messages étant déjà `async`.

`goBackwardFromScript` / `goForwardFromScript` sont remplacées par une seule méthode du
protocole, **qui rend un booléen** :

```swift
func handleEdgeTap(on view: EPUBView, forward: Bool) async -> Bool
```

`false` veut dire « ce tap n'a pas de sens de navigation ici » — le natif le renvoie
alors en `onMiddleTouch`, donc en bascule de barre. En mode défilement :
`guard await view.isAtScrollBoundary(end: forward) else { return false }`. En mode
paginé, le comportement d'avant est intact.

**Deux suppressions.**

- `scrollCurrentResource` — le défilement d'un écran par tap de côté. C'est *elle*, la
  relique ; plus rien ne l'appelle.
- `navigationTapsSuppressed` et tout son chemin (`AsyncFunction` dans
  `ReadiumModule.swift`, entrée de `EPUBViewRef`, effet dans `Epub.tsx`). C'était le
  contournement qui détournait les taps de côté en `onMiddleTouch` quand la barre était
  masquée ; les côtés ne naviguant plus qu'en butée, où la navigation prime de toute
  façon, il n'a plus d'objet.

**Le détail qui évite un tap mort :** `goFromEdgeTap` renvoie ce que Readium renvoie, et
Readium renvoie `false` quand il n'y a nulle part où aller — tout début du livre, toute
fin. Sans ça, un tap à droite sur la dernière butée du livre n'aurait strictement rien
fait ; là il retombe en bascule, comme n'importe quel autre tap.

#### Cas limite connu, signalé au user : le chapitre qui tient dans un écran

Page de titre, dédicace, épigraphe — fréquent en début de livre. Il n'y a rien à
défiler, donc `scrollTop` vaut **0 et son maximum en même temps** : les deux butées
sont vraies. Sur ce chapitre-là, le tap gauche *et* le tap droit naviguent, et aucun des
deux ne bascule la barre. Ce n'est pas nouveau (la logique de butée était déjà ainsi),
c'est seulement visible maintenant que les côtés ne naviguent plus partout. Le milieu de
l'écran bascule dans tous les cas, donc **aucune page n'a la barre bloquée**.

Si ça gêne un jour : sur un chapitre sans course de défilement, ne garder que la butée
de fin et laisser le tap gauche basculer la barre.

**Vérifié par le user sur son iPhone.**

### Session du 2026-09-02 (soir) — la barre en verre, et une leçon de méthode

Objectif du user : une barre du haut en verre translucide, avec le texte du livre qui
passe **derrière** et se devine à travers — comme sur l'écran Bibliothèque, et comme
dans ElevenReader.

**Une seule ligne bloquait tout**, et il a fallu toute la soirée pour la trouver parce
que j'ai raisonné au lieu de mesurer. Lire la section « Méthode » plus bas avant
d'ouvrir un chantier de ce genre.

#### La cause : une prop qui portait un nom de Yoga

La prop qui descend au natif la hauteur de la barre s'appelait **`marginTop`**. C'est
aussi un nom de propriété de mise en page React Native. Sur un composant natif, Yoga
l'a donc appliquée **comme une vraie marge**, en plus de son usage prévu.

La place de la barre était réservée deux fois :

1. par cette marge fantôme, qui descend toute la vue de la hauteur de la barre ;
2. par le `contentInset` donné à Readium (`navigatorContentInset`), qui est le
   mécanisme prévu et **le seul qui serve de butée de défilement**.

Conséquence : la WebView commençait pile sous la barre. **Il n'y avait aucun texte
derrière elle.** Ce n'était pas masqué, c'était coupé — et à l'écran les deux sont
indiscernables tant que la barre est opaque.

Relevé qui a tranché, la chaîne des vues natives depuis `EPUBView` jusqu'à la fenêtre :

```
EPUBView:91..693 < RCTViewComponentView:0..693 < RNSSafeAreaViewComponentView:0..693
  < RNSScreenContentWrapper:0..693 < RNSScreenView:0..693 < ... < UILayoutContainerView:0..693
```

Le décalage naît **au premier maillon** : le parent occupe tout l'écran, notre vue est
posée à 91 dedans. Et 91 est exactement la valeur de `marginTop`.

`marginLeft`, `marginRight` et `marginBottom` portaient le **même défaut** : les marges
latérales étaient elles aussi comptées deux fois, une fois en marge réelle sur la vue,
une fois en CSS dans la page. C'est ce qui explique la mesure notée plus haut dans ce
fichier — des retraits **égaux** de 20 de chaque côté pour un réglage de 24 à gauche et
0 à droite — attribuée à l'époque au seul `firstElementChild`.

**Correctif :** les quatre props sont renommées `toolbarInset`, `pageInsetLeft`,
`pageInsetRight`, `pageInsetBottom`. Les clés de préférences gardent leur nom, seules
les props traversant le pont changent.

**Règle qui en sort : ne jamais donner à une prop de vue native un nom de propriété de
mise en page** (`margin*`, `padding*`, `top`, `left`, `width`, `flex`…). Yoga les
interprète en silence, sans erreur ni avertissement, et le symptôme apparaît très loin
de la cause. Un commentaire le dit sur `toolbarInset` dans `Readium.types.ts`.

#### La théorie fausse qu'il ne faut pas refaire

J'ai affirmé, avec assurance et pendant des heures, que **Liquid Glass ne peut pas
flouter une WKWebView** : WebKit rend les pages dans un processus séparé, donc les
matériaux d'Apple n'auraient rien à échantillonner. Le raisonnement est plausible, la
prémisse est exacte — **et la conclusion est fausse**. Le rendu du processus web est
recomposé dans les couches de l'app ; le verre y a accès.

Ce qui l'a fait croire : le verre ne floutait effectivement rien. Mais parce qu'**il n'y
avait rien derrière la barre**, à cause du bug ci-dessus. J'ai testé le verre à un
endroit où il n'y avait rien à voir, et j'ai pris ce vide pour une limite du système.

Une fois `marginTop` corrigé, **le vrai Liquid Glass d'Apple fonctionne dans le lecteur**,
sans une ligne d'imitation. Vérifié par le user.

#### La relique de ReadiumCSS qui casse tout `position: fixed`

Trouvée en chemin, gardée sur la branche `essai-flou-webview` uniquement.
`ReadiumCSS-after.css`, dans le bloc `:root` qui met en place les colonnes :

```css
/* Fix bug for older Chrome */
-webkit-perspective: 1;
```

Une `perspective` fait de l'élément le **référentiel** de tous ses descendants
`position: fixed`, qui se comportent alors comme des `absolute`. **Aucun élément
flottant ne peut donc tenir en place dans une page du lecteur.** Mesuré : le `top`
client de l'élément était court de exactement `scrollY`, à chaque relevé.

Le contournement vise un moteur disparu et ne porte pas de `!important`, donc un style
en ligne suffit à le lever :

```js
document.documentElement.style.setProperty('-webkit-perspective', 'none');
document.documentElement.style.setProperty('perspective', 'none');
```

Inutile aujourd'hui ; indispensable le jour où on voudra poser quoi que ce soit de
flottant dans la page.

#### Méthode : SONDER D'ABORD

**La règle, et il n'y en a qu'une : poser la sonde avant la première tentative de
correctif.** Pas après la deuxième, pas quand on est à court d'idées — d'abord.

Cette session : **quatre correctifs, quatre échecs, tous fondés sur un raisonnement
plausible. La sonde a donné la réponse en un essai.** Chaque tentative a coûté un
rebuild au user et une attente. La sonde en coûtait un aussi. Sonder d'emblée aurait
économisé la soirée entière.

Le piège n'est pas de ne pas savoir mesurer : c'est que **le raisonnement paraît
suffisant**. « Le code dit que le contentInset ne déplace pas la vue, donc le texte
passe derrière la barre » — impeccable, et faux. « WebKit rend hors processus, donc le
verre ne voit rien » — impeccable, et faux. Une déduction juste sur une prémisse non
vérifiée donne une certitude, pas une vérité. Dans ce fichier, **toute affirmation de
géométrie ou de rendu qui n'est pas accompagnée d'un relevé est à traiter comme une
hypothèse**, y compris celles des sessions précédentes : deux d'entre elles étaient
fausses et ont égaré cette session.

Le coût d'une sonde est d'un rebuild. Le coût d'une hypothèse fausse est de tous les
rebuilds qui suivent, plus la confiance du user.

Ce qui a marché, une fois la décision prise :

- **Mesurer la géométrie native, pas déduire de `innerHeight`.** `innerHeight` ne dit
  rien de la position d'une vue à l'écran. `view.convert(view.bounds, to: nil)` donne
  le cadre réel. Une déduction sur `innerHeight` m'a coûté un correctif entier bâti sur
  une prémisse fausse.
- **Remonter la chaîne des superviews** quand deux mesures se contredisent (ici RN
  disait 0..693 et le natif 91..693). Le maillon où le nombre change **est** le
  coupable. Boucle de huit sauts, dix lignes de Swift.
- **Afficher la sonde à l'écran**, pas dans Metro : le user teste sur son iPhone et ne
  lit pas les logs. Un bandeau noir en bas de `Epub.tsx` alimenté par l'événement
  `onDebug`, qu'il photographie. Bien plus rapide qu'un aller-retour de copier-coller.
- **Vérifier qu'une sonde s'exécute sur le chemin que le user emprunte.** La première
  n'a rien affiché : elle partait de `locationDidChange`, gardé par « le chapitre a
  changé », alors que rouvrir un livre sur sa position enregistrée n'emprunte pas ce
  chemin. Le correctif précédent ne tournait donc pas non plus — un échec qui
  n'existait pas.
- **Compiler avant de faire rebuilder le user** : `xcodebuild -workspace
  Storytellerdev.xcworkspace -scheme Storytellerdev -destination 'id=<UDID simulateur>'`.
  Une suppression trop large a mangé `cssTextAlign` et `cssHyphens` ; le build de
  contrôle l'a attrapée avant lui.
- **Valider une règle CSS dans Safari du simulateur, pas par `takeSnapshot`.** La
  capture WebKit **ne rend pas** les effets composés : un `backdrop-filter` parfaitement
  fonctionnel y apparaît comme inopérant. Servir la page sur un `python3 -m
  http.server`, `xcrun simctl openurl`, puis `xcrun simctl io <UDID> screenshot`.

#### État des branches à la fin de la session

| Branche | Contenu |
|---|---|
| `ios-only` | **fusionné** : barre en verre + les quatre props renommées. Vérifié par le user sur son iPhone. |
| `barre-glass-sans-flou` (tag) | l'état d'avant les correctifs de props, si besoin de comparer |
| `essai-flou-webview` | l'imitation abandonnée : flou `backdrop-filter` dans la page, barre teintée, sonde à l'écran. Seule branche à porter le correctif de la `perspective`. |

L'imitation entière (flou dans la page, barre translucide) a été construite pour
contourner un obstacle qui n'existait pas. Elle est conservée mais **n'a plus lieu
d'être** : le vrai verre fait le travail.

### Session du 2026-09-03 — le retour au toucher des boutons de barre, commité

Demande du user : retrouver dans l'app « l'effet qu'Apple met quand tu cliques sur des
boutons ». Trois conventions cohabitaient — aplat gris arrondi (`Button variant="ghost"`,
`active:bg-secondary`), fondu d'opacité (`TouchableOpacity` du logo), rien du tout — et
aucune n'était celle d'iOS.

**Résultat : `GlassBar` porte `isInteractive`, et c'est tout.** Le verre de la barre
répond lui-même au doigt ; les boutons qu'elle contient ne portent **aucun matériau**,
ce sont de simples `Pressable`. `components/ui/glass.tsx` ne dessine plus rien —
174 lignes, pas une ligne de géométrie ni de couleur calculée (hors repli non-iOS 26).

Le composant est branché sur les deux barres : `app/(root)/index.tsx` (Library) et
`components/Epub.tsx` (lecteur, via `Toolbar` et les cinq `toolbarItems`). `BackButton`
est laissé tel quel : il est partagé avec des écrans sans verre. Le logo de Library aussi
— c'est une image, une lueur derrière se lirait mal (décision du user).

#### Ce qui est mesuré, et qui ferme des pistes

Quatre configurations essayées sur l'iPhone du user, chacune en un reload Metro (**tout
est en TypeScript, aucun rebuild natif de toute la session**) :

| Configuration | Résultat mesuré |
|---|---|
| capsule `clear` permanente sur le bouton | rond gris visible **au repos** — rejeté |
| capsule créée à l'appui (`{style, animate}`) | « le fond du bouton se grise » — rejeté |
| `GlassContainer` (`UIGlassContainerEffect`, `spacing`) | ne fond pas la capsule dans la barre — rejeté |
| `isInteractive` sur **la barre** | **retenu** |

**La conclusion qui ferme le sujet : `UIGlassEffect` allume la FORME ENTIÈRE, il ne
localise pas autour du doigt.** Donc *localisé ⇒ capsule* : la seule façon d'obtenir une
lueur près du doigt en natif est que le verre réactif soit petit, c'est-à-dire une
capsule sur le bouton — ce que le user rejette. **Il n'y a pas de troisième voie
native.** La barre de recherche d'iOS que le user a citée en exemple s'allume elle aussi
en entier ; elle a simplement la taille d'une pilule, pas la largeur de l'écran.

Deux règles qui en découlent, valables pour toute nouvelle surface :

1. **Du verre imbriqué dans du verre, ce sont deux matériaux empilés**, et ça se lit
   comme une dalle grise sur le glyphe — jamais comme une barre qui s'allume. Un bouton
   dans une barre en verre ne porte pas de verre.
2. **`glassEffectUnion(id:namespace:)`** (que le user a trouvé dans la doc Apple)
   **ne répond pas à ce besoin** : la doc dit elle-même « *even when your content is at
   rest* » — c'est un outil de **forme au repos**, qui fait lire plusieurs capsules comme
   une seule pilule. Aucun rapport avec le retour au toucher. C'est de la SwiftUI ;
   `expo-glass-effect` n'expose que la brique UIKit (`spacing`), pas l'`id`/`namespace`.
   Ce serait l'outil si on voulait un jour que la barre du lecteur devienne **un groupe
   de boutons flottant en pilule** plutôt qu'un bandeau pleine largeur — chantier de
   design, pas de correction.

#### L'imitation construite puis jetée, et ce qu'elle a coûté

Entre-temps, une lueur radiale a été **dessinée à la main** : `Svg`/`RadialGradient`
centré sur le bouton, position obtenue par `measureLayout` contre la racine de la barre,
fondu en `Animated` de React Native (**pas Reanimated** : il lit « Réduire les
animations » au démarrage et aurait laissé la lueur bloquée à son opacité de départ sur
cet appareil). Ça marchait, le user l'a validée à l'écran — puis **rejetée sur le
principe** : « je ne suis pas à l'aise avec le fait de compliquer mon code en ne passant
pas par la voie `isInteractive` ». 111 lignes supprimées.

**Elle n'aurait pas dû être écrite.** La configuration gagnante — `isInteractive` sur la
barre — n'avait *jamais* été essayée quand j'ai commencé à dessiner. J'ai supposé que la
voie native était fermée après un seul essai non instrumenté, et j'ai construit
l'alternative sur cette supposition. **C'est exactement l'erreur consignée à la session
du 2026-09-02 au soir**, à l'identique : une déduction plausible sur une prémisse non
vérifiée, et tout ce qui suit bâti dessus. La règle « sonder d'abord » ne vaut pas que
pour les bugs — elle vaut aussi pour « cette API ne sait pas faire ce que je veux ».

Ici le sondage coûtait **un reload Metro**. Épuiser les configurations natives avant
d'écrire une ligne de dessin aurait économisé tout ce détour.

#### État des branches à la fin de la session

| Branche | Contenu |
|---|---|
| `ios-only` | **fusionné**, vérifié par le user sur son iPhone |
| `essai-glass-container` | l'imitation SVG complète, fonctionnelle — gardée comme point de comparaison |
| `essai-barre-interactive` | identique à `ios-only`, c'est la branche d'où vient la fusion |

### Session du 2026-09-03 — le suivi de narration se mesure sous la barre, commité

Symptôme du user : depuis que le texte passe **derrière** la barre du haut, la phrase
lue se repose trop haut à chaque palier — la position de retour de focus a « monté ».

**Cause, et c'est une dette laissée par la session « barre en verre ».** Les trois
hauteurs du suivi de narration sont des **proportions de `window.innerHeight`**
(`EPUBView.swift`) :

- `recenterTriggerRatio = 0.70` — le seuil bas ;
- `readingLandingRatio = 0.12` — où la phrase atterrit ;
- `placementAnchorRatio = 0.35` — les arrivées délibérées (highlight, sommaire,
  résultat de recherche).

Elles ont été réglées à l'œil **quand la prop parasite `marginTop` descendait encore la
WebView sous la barre** : `y = 0` en JavaScript voulait alors dire « juste sous la
barre », et `innerHeight` ne comptait que la zone lisible. Corriger cette prop — le but
même de la barre en verre — a déplacé le repère sans que personne ne rouvre ces
constantes.

Chiffré sur l'appareil du user (écran 693 pt, barre ~91 pt) :

| | avant le verre | bug | après |
|---|---|---|---|
| atterrissage | ~163 pt | **~83 pt** (derrière la barre) | ~163 pt |
| seuil | ~512 pt | ~485 pt | ~512 pt |
| ancre de placement | ~302 pt | ~243 pt | ~302 pt |

**Correctif : les ratios ne bougent pas** (ce sont les valeurs réglées à l'usage), ils
se mesurent depuis le bas de la barre et sur la hauteur réellement lisible. Deux
helpers dans le script injecté, `storyteller.readableTop()` / `readableHeight()`, qui
lisent `--st-padding-top` — la hauteur de barre est **déjà** dans la page, rien de neuf
ne traverse le pont.

Deux conséquences voulues :

- **« entièrement visible » exclut ce qui est sous la barre** (`bounds.top >=
  readableTop`). Mesuré depuis 0, une phrase à moitié cachée comptait comme bien placée
  et **ne redescendait jamais**.
- **L'espace de fin de chapitre** se dimensionne sur la même hauteur utile, sinon la
  dernière phrase ne s'arrête plus au même endroit que le seuil.

#### La règle à tenir

**Une constante géométrique du lecteur exprimée en proportion de `window.innerHeight`
est fausse d'une hauteur de barre.** Le repère JavaScript commence au haut de l'écran,
derrière la barre ; `innerHeight` compte des pixels que le lecteur ne voit pas. Toute
nouvelle valeur de ce genre se mesure sur `storyteller.readableHeight()`, décalée de
`readableTop()` — jamais sur le viewport brut. Les quatre points existants sont
corrigés ; c'est le genre de piège qui remord à la prochaine valeur ajoutée.

C'est aussi la **deuxième** conséquence tardive du même bug de prop : la première était
les retraits latéraux comptés deux fois, notée plus haut dans ce fichier. Corriger un
repère de coordonnées invalide **tout ce qui a été réglé à l'œil dans l'ancien**.

*Non instrumenté :* le diagnostic est un raisonnement géométrique, appuyé sur les
relevés des sessions précédentes (91 pt de barre, 693 pt d'écran), pas sur une sonde
posée ce jour-là. Ce qui l'a rendu acceptable ici, contrairement aux cas de la règle
« sonder d'abord » : le correctif est **visuellement auto-vérifiable** — la phrase se
repose au bon endroit ou pas. Si un symptôme voisin revient, c'est cette prémisse qu'il
faut mesurer avant de retoucher.

**Vérifié : `node --check` sur le script injecté extrait, compilation `xcodebuild`
complète, puis build sur l'iPhone du user — validé par lui.**

### Session du 2026-09-03 — la barre du bas remplacee par trois boutons flottants

Branche **`plus-de-barre-bas-anymore`**, non fusionnee : le user veut la comparer a
`main` a l'usage avant de trancher. Tout est en TypeScript, **aucun rebuild natif de
toute la session** — chaque essai a coute un reload Metro.

#### Ce qui disparait

`components/MiniPlayer.tsx` est **supprime**, et avec lui le slider de progression, la
vignette de couverture et son tap vers les details du livre, le titre de chapitre,
« pg. X / Y » et le pourcentage. Le user a explicitement abandonne l'acces aux details
depuis le lecteur : ils restent joignables depuis la Bibliotheque.

Toute la machinerie de masquage tombe avec la barre : `miniPlayerHidden`, le masquage au
defilement vers le bas, la bascule au tap et le retour au double-tap. **`onMiddleTouch`
n'a plus aucun ecouteur** — le natif emet toujours l'evenement, plus personne ne
l'ecoute. Un tap au milieu du texte ne fait donc plus rien ; les taps lateraux en butee
de chapitre, le tap sur highlight et le double-tap sont intacts.

#### Ce qui le remplace — `components/PlayerControls.tsx`

Trois glyphes nus en bas de l'ecran, **sans capsule ni materiau**, poses sur une bande ou
le texte se fond dans la couleur de page. Rendu seulement en `format !== "ebook"`.

Le user a d'abord demande du **Liquid Glass**, puis un **flou progressif** facon
« scroll edge effect » d'iOS 26, puis s'est arrete sur un **degrade vers la couleur de
fond**. Ce dernier choix a un effet secondaire heureux : il evite d'ajouter `expo-blur`
(le projet n'a aucun outil de flou), donc rien de natif ne bouge — `react-native-svg`
etait deja la.

*A savoir si le flou revient sur la table :* le vrai scroll edge effect d'Apple ne
s'applique qu'a une `UIScrollView` native et notre texte defile dans une WebView Readium.
Il faudrait l'imiter en empilant des bandes de flou d'intensite croissante.

Reglages, tous en tete du fichier :

| Constante | Valeur | Role |
|---|---|---|
| `SKIP_SIZE` / `PLAY_SIZE` | 32 / 40 | taille des glyphes |
| `HIT_SIZE` | 56 | zone de touche autour de chacun |
| `GAP` | 6 | ecart **entre zones de touche** |
| `ROW_LIFT` | 0 | la rangee repose sur la zone sure |
| `TEXT_CLEARANCE` | 8 | du haut des glyphes a la fin du texte |
| `FADE_HEIGHT` | 104 | longueur du degrade |

**Le piege de reglage, revenu trois fois :** ces constantes ne decrivent pas ce qui se
voit. Un glyphe de 36 dans une boite de 56, lui-meme dessine plus petit que sa viewBox,
ajoute une trentaine de points invisibles a `GAP` et une douzaine a `TEXT_CLEARANCE`.
Chaque fois que le user a demande « plus pres », la valeur a corriger etait bien plus
petite que l'ecart annonce.

#### Le degrade : deux defauts corriges, tous deux mesures a l'oeil du user

Premiere version, 56 pt de haut et une rampe lineaire a deux arrets : **le texte etait
coupe net**, pas efface. Deux causes cumulees.

1. **56 pt, c'est moins d'une ligne et demie.** Le haut d'une ligne restait presque
   opaque quand son bas avait deja disparu. Porte a 104 pt.
2. **Une rampe lineaire casse a ses deux bouts.** L'opacite y change de pente d'un coup
   et l'oeil lit ces deux cassures comme des bords francs — bande de Mach, au pire sur du
   texte noir sur blanc. La rampe est passee en **smoothstep sur treize arrets**.

La bande est coupee en deux : une `View` pleine pour la partie opaque, le SVG pour le
seul degrade. Les offsets sont alors la rampe elle-meme, sans remise a l'echelle contre
une hauteur qui depend de la zone sure — **et ils redeviennent des enfants litteraux, ce
que le type de `LinearGradient` exige** : un `.map()` en enfant unique est refuse
(`Element[]` n'est pas `ReactElement`). Le hook pre-commit l'a attrape.

#### Les deux animations, en `Animated` de React Native

Demandees par le user : un saut fait tourner la fleche d'un tour complet (450 ms) ;
play/pause se remplacent en deux temps (l'ancien glyphe retrecit et s'efface en 90 ms,
le nouveau grandit en 130 ms avec un leger depassement).

**Pas Reanimated, et c'est le point a ne pas perdre :** il lit « Reduire les animations »
au demarrage, reglage actif sur l'appareil du user, et laisserait ces deux animations
mortes. C'est la meme cause que les dialogues invisibles du 2026-09-02. Choix assume,
signale au user : on passe outre un reglage d'accessibilite qu'il a active, pour deux
micro-animations sur un appui volontaire.

#### L'icone de saut : trois dessins maison, trois echecs

Le user voulait le cercle avec le nombre de secondes au centre, comme ElevenReader.
J'ai voulu le dessiner parce que SF Symbols ne fournit `gobackward.N` que pour quelques
valeurs fixes alors que l'intervalle est reglable. Trois tentatives :

1. **Tete ecrite en coordonnees fixes, dessinee a plat** alors que l'extremite de l'arc
   arrive inclinee de 30 degres. Pointait a l'horizontale la ou le cercle ne va pas.
2. **Tete construite depuis la tangente**, posee sur l'extremite opposee. Corrigeait un
   defaut reel (la fleche marque le bout vers lequel le mouvement va) mais restait faux.
3. **Cotes relevees au pixel sur le vrai symbole** — `NSImage(systemSymbolName:)` rendu
   en 235x248 par un script `swift`, puis mesure : centre (116,5 / 134), rayon median 90,
   ouverture ±32°, tete pointe (91 / 46) et base verticale x=137 de y=18 a 74. **La tete
   d'Apple est plate, pas tangentielle** : un triangle horizontal a cheval sur le haut du
   cercle. Toujours refuse par le user.

C'est **le user qui a coupe court** : « reprends l'icone de l'ancienne barre ». Et le
rendu de controle de ma troisieme version — mon propre path redessine en PNG par un
script `swift` — montrait que **l'arc lui-meme etait faux**, reduit a un fragment en bas
du cercle. Je ne l'avais jamais regarde.

**`RotateCcw` / `RotateCw` de lucide**, celles que portait la barre supprimee, sont
revenues, a 32 pt avec le nombre par-dessus.

**La regle qui en sort, et elle est plus large que les icones :** avant de redessiner ce
qu'une bibliotheque fournit deja, essayer ce qu'elle fournit. C'est le meme detour que
l'imitation SVG du retour au toucher (session du 2026-09-03, matin), abandonnee elle
aussi apres coup au profit d'`isInteractive`. Deux fois en deux jours.

Et le corollaire de methode : **rendre son propre travail et le regarder**. La sonde qui
a tranche (rasteriser le glyphe en ASCII, puis le rendre en PNG) coutait dix lignes et
n'est venue qu'a la troisieme tentative.

#### Etat des branches

| Branche | Contenu |
|---|---|
| `plus-de-barre-bas-anymore` | ce chantier, **non fusionne**, a comparer a l'usage |
| `ios-only` | la barre du bas d'origine |

### Session du 2026-09-03 (suite) — la scroll bar de chapitre, non commitee

Cahier des charges arrete la session precedente, construit cette fois-ci. Recap et trois
questions posees au user avant d'ecrire une ligne (methode demandee explicitement) :
priorite du tap en butee, ou dessiner la barre, forme de la pastille. Les trois reponses
retenues sont les recommandations initiales — voir plus bas, elles ferment chacune une
piste alternative.

**Priorite du tap : un couloir etroit pour la barre.** La bande de 28 pt sur le bord
droit ne prend **aucun** toucher (`pointerEvents="box-none"`) ; seule la pastille elle-
meme (4 pt de large, ~25 pt de zone de touche) est saisissable. Les deux zones ne se
recouvrent jamais : le tap de changement de chapitre en butee garde donc la priorite
**sans qu'aucune regle n'ait a l'arbitrer**, y compris quand la barre est affichee. Un
chapitre qui tient dans un ecran (`maxScrollTop <= 1`) n'a d'ailleurs pas de pastille du
tout — exactement le cas ou les deux butees sont vraies en meme temps et ou il ne faut
surtout rien voler au tap lateral.

**Rendu : overlay React Native**, comme `PlayerControls`. Chaque reglage (position,
epaisseur, zone de touche) a couté un reload Metro, aucun rebuild natif pour l'habillage
lui-meme.

**Forme : pastille de hauteur proportionnelle**, plancher 44 pt — plus le chapitre est
long, plus elle est courte, comme une scroll bar systeme.

#### Le signal qui manquait, et ce qu'il a fallu lui faire dire

`onScroll` ne portait que la direction. Il fallait la position, et surtout **deux
usages contradictoires du meme flux** : montrer la barre seulement au geste du lecteur,
mais faire suivre la pastille aussi pendant que la narration fait defiler — sinon elle
mentirait des la prochaine fois qu'elle s'affiche. D'ou `onScrollProgress`, emis a
**chaque** defilement avec `{scrollTop, maxScrollTop, readableHeight, user}` :

- `user` decide seul si la barre **s'affiche** (`ChapterScrollBar.tsx`, `show()` +
  minuterie de 1,1 s) ;
- la position de la pastille, elle, se met a jour dans les deux cas — la narration la
  deplace sans jamais la reveler.

`readableHeight` vient de `storyteller.readableHeight()`, jamais de `innerHeight` —
regle posee cette meme journee (voir plus haut, « le suivi de narration se mesure sous
la barre »), sans quoi la pastille aurait ete faussee d'une hauteur de barre du haut.

Etrangle a 32 ms avec **une emission de queue a 60 ms** : sans elle, le dernier
evenement d'un lancer — celui qui dit ou la page s'est vraiment arretee — est justement
celui que l'etranglement aurait jete.

**Le drag** appelle `storyteller.dragToProgression(ratio)` (script injecte) →
`setChapterProgression` (Swift, `evaluateJavaScript` sur le seul chapitre courant). Il
appelle aussi `noteUserScroll()` : tirer la pastille est un geste comme un autre, il
arme le cooldown de recentrage. Pendant le drag, les rapports de progression entrants
sont ignores cote TS — le doigt mene, la page suit, jamais l'inverse.

#### Le bug signale par le user : la barre flashait au recentrage automatique

« Pas tout le temps » : quand le recentrage de narration ramenait le texte, la barre
apparaissait puis s'effacait tout de suite apres. Jamais au repos, jamais pendant un
vrai scroll du lecteur — seulement a l'arrivee d'un recentrage automatique, et pas a
chaque fois.

**Cause, trouvee dans le code, sans sonde.** `handleScroll` suit un defilement
programmatique (recentrage, saut a une phrase) jusqu'a ce qu'il se « stabilise », et
c'est cette detection qui etait fausse : **une seule image sans mouvement** suffisait a
conclure que l'animation etait finie. Or une animation fluide en plein vol peut elle
aussi marquer une pause d'une image — la fenetre `requestAnimationFrame` n'est pas un
metronome. La garde se relachait donc une image trop tot, et l'image suivante (la
**vraie** fin de l'animation, celle qui pose enfin le texte a l'ecran) ressortait comme
un defilement du lecteur : `user: true`, la barre s'allume, puis s'efface aussitot
puisque plus rien ne bouge derriere. Le « pas tout le temps » venait de la : ca ne
mordait que quand le hasard du timing faisait tomber une image de pause au mauvais
endroit dans l'animation.

**Correctif, deux temps :**

1. Il faut **deux images stables de suite**, pas une, pour declarer l'animation
   terminee (`programmaticScrollStalls >= 2`).
2. Que l'animation soit jugee terminee ou non, **les 250 ms qui suivent restent
   couvertes par la garde anti-scroll** (`suppressScrollUntil`) dans les deux branches —
   avant, seule la branche « pas encore fini » la reposait. Une animation qui vient tout
   juste d'atterrir peut encore emettre une image ou deux de queue, et celles-la sont a
   elle aussi.

**Vérifié par le user sur son iPhone**, plusieurs recentrages de suite.

#### Methode de build sans passer par le user

Le user teste sur son iPhone personnel (compte Apple gratuit, pas d'acces direct au
Mac de build). Chemin retenu, **sans toucher au Metro auquel son telephone est deja
branche** (`npx expo start --dev-client`, laisse tourner) :

```
cd applications/mobile/ios
xcodebuild -workspace Storytellerdev.xcworkspace -scheme Storytellerdev \
  -configuration Debug -destination 'id=<UDID appareil>' -allowProvisioningUpdates build
xcrun devicectl device install app --device <identifiant devicectl> \
  ~/Library/Developer/Xcode/DerivedData/Storytellerdev-*/Build/Products/Debug-iphoneos/Storytellerdev.app
xcrun devicectl device process launch --device <identifiant devicectl> \
  com.gabrielvinas.storyteller.dev
```

`xcodebuild` seul suffit a compiler pour l'appareil (pas seulement le simulateur) avec
la bonne `-destination`. `devicectl install` est le contournement deja connu du
`NO_SPACE_LEFT` d'`expo run:ios` (voir plus bas, « Installation iOS NO_SPACE_LEFT ») —
il s'est trouve utile ici pour une raison differente : eviter qu'`expo run:ios` ne
relance son propre Metro par-dessus celui du user. `xcrun devicectl list devices`
donne l'identifiant devicectl (different de l'UDID) et confirme que l'appareil est vu
(« available (paired) »).

#### A savoir avant de commiter

Le script injecte et `Epub.tsx` portent, **non commites et non touches par cette
session**, un autre chantier deja fonctionnel : le bouton « play from here » sur une
phrase tapee une fois (`sentencePlayRequested` dans `store/actions.ts`,
`PlayFromHereButton.tsx`, `hasPendingPlayRequest` dans `EPUBView.swift`). Les deux
chantiers vivent **dans les memes fichiers** (`Epub.tsx`, `EPUBView.swift`,
`ReadiumModule.swift`), entremeles diff a diff — aucune coupure fichier par fichier ne
les separe. `store/actions.ts` et `store/listeners/syncListeners.ts`, eux, n'appartiennent
qu'au bouton « play from here » : la scroll bar n'y touche pas.

### Session du 2026-09-03 — les boutons de l'ecran verrouille, branche `saut-widget-configurable`

Les commandes distantes (ecran verrouille, Centre de controle, Dynamic Island)
sautaient de **30 s en avant et 15 s en arriere, en dur** dans l'`init` de
`AudiobookPlayerActor` — jamais par phrases, contrairement a l'impression du user.
Elles sont desormais pilotees par une preference.

**Preference distincte, pas un partage de `skipIntervals`.** Choix du user : dans le
lecteur on regarde le texte et on ajuste finement, a l'ecran verrouille on marche ou on
conduit. `widgetSkipIntervals` (migration `1788566400000_…`, defauts 15/30 — donc rien
ne change tant qu'on n'y touche pas), section « Lock Screen Skip Intervals » dans les
reglages, sous « Skip Intervals ».

**Les chevrons ⏮⏭ sont desactives.** Tant qu'ils sont actifs, iOS les dessine *a la
place* des fleches chiffrees, et ce sont les fleches que le user veut voir. On ne peut
pas cacher un bouton en gardant sa commande vivante : desactiver `nextTrackCommand` /
`previousTrackCommand` rend **muets** les gestes qui n'emettent qu'eux — double appui
sur ecouteurs filaires, certains casques Bluetooth, une partie des interfaces voiture.
Cout signale et accepte explicitement par le user (« je m'en fous des ecouteurs »).
C'est le commentaire d'origine du code upstream qui expliquait pourquoi ils avaient ete
detournes vers un saut en secondes ; il est remplace par un commentaire qui dit
pourquoi ils sont eteints.

**La liste des valeurs est mesuree, pas supposee.** iOS dessine lui-meme le bouton a
partir de `preferredIntervals` et n'a de glyphe chiffre que pour certaines valeurs. Une
sonde `swift` de dix lignes sur le Mac (`NSImage(systemSymbolName: "goforward.N")`,
aucun build, aucun telephone) donne la liste exacte : **5, 10, 15, 30, 45, 60, 75, 90**
— et rien d'autre parmi les 17 candidats testes. `WIDGET_SKIP_INTERVALS`
(`components/SkipIntervalPicker.tsx`) s'y tient ; le picker accepte un tableau
d'intervalles en prop, celui du lecteur garde le sien.

**Ce qu'on ne controle pas, et qu'il ne faut pas promettre :** le dessin du bouton.
`MPRemoteCommandCenter` n'expose aucune API d'icone — on ne fournit qu'un intervalle.
Le glyphe qu'iOS choisit (fleche circulaire avec le chiffre, comme Podcasts et Books)
est **une hypothese non mesuree** : impossible a verifier sans une capture de l'ecran
verrouille du user. Si ce n'est pas ca, il n'y a rien a faire cote code.

Chemin : preference → deux listeners TS (`playerListeners.ts`, copie exacte de la paire
d'`automaticRewind` : un au changement, un sur `getGlobalPreferences.matchFulfilled`
pour le demarrage) → `setSkipIntervals` → deux static `nonisolated(unsafe)` sur
l'acteur. Statiques parce que les handlers de commandes sont enregistres dans `init`,
avant que `self` existe pour leurs closures, et lus depuis le thread de MediaPlayer.
La meme fonction repousse `preferredIntervals`, qui est ce qui fait suivre le chiffre
dessine.

**Verifie :** `eslint` et `tsc` sur les fichiers touches (les erreurs qui restent sont
preexistantes : `global.css`, `debounce.ts`, une apostrophe dans `settings.tsx`),
`xcodebuild` complet pour l'appareil, installation par `devicectl` sur l'iPhone du user
sans toucher a son Metro. **Le parcours dans l'app reste a verifier par lui.**

Branche non fusionnee, a comparer a l'usage.

#### Le picker desaligne, et la sonde qui a ferme le sujet

Dans la nouvelle section, la valeur se posait une dizaine de points **au-dessus** de son
libelle. Section du dessus (« Skip Intervals ») : parfaite. Le user a pose la bonne
question — « pourquoi ne pas reprendre exactement le meme format ? » — et la reponse
etait : **c'est deja le meme**, meme composant, JSX identique ligne pour ligne, seul le
tableau `intervals` change.

Deux correctifs raisonnes ont echoue avant que je mesure (hauteur epinglee,
`matchContents={{ horizontal: true }}` + `onLayoutContent`). La sonde — `onLayout` sur la
ligne, sur l'enveloppe du `Host`, et `onLayoutContent` pour la taille rendue par SwiftUI,
etiquetes par section — a donne ceci a la derniere image :

```
row Rewind/13  h=34.3   wrap y=0.0 h=34.3   content h=34.3   ← alignee
row Rewind/8   h=34.3   wrap y=0.0 h=34.3   content h=34.3   ← desalignee a l'ecran
```

**Les quatre lignes sont identiques au dixieme de point.** L'ecart n'est donc pas dans
l'arbre React Native : il est dans le placement de la vue SwiftUI hebergee, la ou
`onLayout` ne voit rien — meme famille que « `innerHeight` ne dit rien de la position
d'une vue a l'ecran ». Aucune mise en page RN ne pouvait l'atteindre, et c'est ce que les
deux tentatives precedentes essayaient de faire.

**Premier correctif, fonctionnel mais abandonne :** sortir du `<Host>` — un `Pressable`
React Native ouvrant un `ActionSheetIOS`. Ca marchait, et le user a pose la bonne
question : « c'est moins propre non ? ». Oui, sur trois points — le bleu systeme ecrit en
dur (#007AFF / #0A84FF) au lieu d'heriter du tint, la coche remplacee par un `✓` colle
dans une chaine, et le chevron redessine. On reprenait a la main ce que la plateforme
donnait.

**Correctif retenu : toute la ligne passe en SwiftUI.** Un seul `Host` contenant un
`HStack` — libelle en `Text` SwiftUI, `Spacer`, puis le `Picker` en menu. Le libelle et
la valeur sont alignes **l'un contre l'autre par SwiftUI** : la couture entre les deux
moteurs, celle sur laquelle ils se decalaient, n'existe plus. Menu deroulant, coche et
tint natifs sont revenus. **Verifie par le user.**

Detail qui compte : la hauteur (34 pt) est **donnee** au `Host`, pas mesuree depuis son
contenu — la largeur vient de RN (`width: "100%"`), la hauteur est fixee, SwiftUI dispose
dedans. Sans ca, la taille remontant en retard, la ligne sauterait une fois a l'arrivee.
`lineLimit(1)` tient le libelle sur une ligne.

**La regle a corriger dans les notes precedentes :** « sur iOS, prendre l'equivalent
React Native » valait pour le `Switch`, ou l'equivalent existe a l'identique. Pour une
vue qui n'a pas d'equivalent RN (un menu deroulant natif), la bonne sortie n'est pas de
la reconstruire cote RN mais de **faire passer toute la ligne du cote SwiftUI**, pour
qu'il n'y ait plus rien a aligner entre les deux mondes.

Et le corollaire de methode, neuf celui-la : `onLayout` **ne suffit pas** a innocenter la
mise en page RN pour ce type de vue — quand il dit que tout est symetrique alors que
l'ecran dit le contraire, c'est le `Host` qui ment, pas la mesure.


### Bugs connus, en attente

1. ~~**Import de police personnalisée.**~~ **Résolu le 2026-09-02**, vérifié par le user
   sur son iPhone. Le `PortalHost` local (commit `b8269c81`) était nécessaire mais ne
   traitait que la moitié du problème : la boîte partait au bon endroit, elle n'était
   simplement jamais visible. Voir la session « les dialogues invisibles ».

2. ~~**Suppression d'une police en cours d'usage.**~~ **Résolu le 2026-09-02**, vérifié
   par le user. `typography.fontFamily` est réinitialisé au lieu d'écraser la liste
   `customFonts`.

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

### Deux apps sur l'iPhone du user (etat 2026-09-03)

Depuis le renommage, **deux apps distinctes** cohabitent sur l'appareil. Ne pas les
confondre : elles ont des conteneurs separes, donc des bibliotheques separees.

| | Nom affiche | Identifiant | Icone | Configuration | Metro |
|---|---|---|---|---|---|
| Developpement | Sanivteller (dev) | `com.gabrielvinas.storyteller.dev` | bandeau DEV | Debug | oui |
| Autonome | Sanivteller | `com.gabrielvinas.storyteller` | Icon Composer | Release | non |

Le nom vient du reglage de build `APP_DISPLAY_NAME`, l'identifiant et l'icone de la
configuration ; les trois sont poses par `plugins/withVariantIdentity.ts`, donc ils
survivent a un `expo prebuild`. **Ne pas les remettre a la main dans `ios/`** : ce
dossier est git-ignore, la correction n'y vivrait que sur cette machine (c'est le
piege qui a rendu le plugin necessaire).

**L'icone de developpement** — le logo sur fond noir, bandeau blanc en diagonale
portant « DEV » — vit dans `assets/icon-dev.png`. Le plugin la copie dans le jeu
`AppIcon` que `expo prebuild` laisse vide, et ne nomme ce jeu que sur la configuration
Debug (`ASSETCATALOG_COMPILER_APPICON_NAME`) : **la Release garde l'icone Icon
Composer**, verifiable sur le paquet produit par `CFBundleIconName` dans son
`Info.plist`. La regenerer :

```
cd applications/mobile
swift scripts/make-dev-icon.swift \
  assets/storyteller-ios.icon/Assets/Storyteller_Logo.png assets/icon-dev.png
```

Le script consigne les trois pieges mesures en la fabriquant, tous invisibles au
raisonnement : `NSString.draw` **ne suit pas** la matrice du contexte alors que le
dessin d'une image la suit (d'ou le texte rendu a part puis pose tourne) ; sur une
diagonale a 45 degres la largeur d'un bandeau et le decalage de ses sommets sur les
axes different d'un facteur racine de 2 ; et le centre d'une boite de texte n'est pas
celui de son encre, l'interligne et les jambages la decalant.

**Le travail de tous les jours se fait dans la version dev**, comme avant. La build
Release ne se refait qu'a la demande du user, quand il veut figer une version
utilisable sans le Mac :

```
cd applications/mobile/ios
xcodebuild -workspace Storytellerdev.xcworkspace -scheme Storytellerdev \
  -configuration Release -destination 'id=00008110-001C50D93AD0A01E' \
  -allowProvisioningUpdates build
xcrun devicectl device install app --device E55C900F-87C7-535E-9FF1-AF5CDC17281E \
  ~/Library/Developer/Xcode/DerivedData/Storytellerdev-*/Build/Products/Release-iphoneos/Storytellerdev.app
```

C'est la meme recette que le build de dev, avec `-configuration Release` en plus (et
sans `xcrun devicectl ... process launch`, inutile). Elle ne touche pas au Metro auquel
le telephone est branche. Verifier avant d'installer que le bundle JavaScript est bien
embarque — sans lui l'app chercherait Metro :

```
ls ~/Library/Developer/Xcode/DerivedData/Storytellerdev-*/Build/Products/Release-iphoneos/Storytellerdev.app/main.jsbundle
```

**Reinstaller par-dessus le meme identifiant conserve les donnees** (bibliotheque,
positions, highlights) : refaire une Release ne fait pas repartir le user de zero.
Compte Apple gratuit : signature valable **7 jours**, remise a zero a chaque
installation, et **3 apps installees au maximum**.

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
2. **Option B du bug de retour d'arrière-plan**, si iOS tue l'app assez souvent pour
   que ça gêne : enregistrer la position exacte au passage en arrière-plan (émission
   forcée, sans le filtre « encore visible ») et restaurer l'élément **en haut** plutôt
   qu'à 35 %. Swift + TS, rebuild natif. Corrigerait aussi les autres remontages (retour
   depuis la bibliothèque).
3. **Autres composants dépendant d'une animation Reanimated pour être visibles** — le
   `Switch` et le `Slider` de `components/ui/` ont déjà été traités pour d'autres raisons,
   mais tout `entering`, `layout` ou `overflow-hidden` adossé à une animation est suspect
   sur cet appareil (voir la session « les dialogues invisibles »).
4. **Titres que le livre centre, écrasés par l'alignement global** — le user a vu et a
   choisi de ne pas y toucher. Ne rouvrir que si un livre en souffre visiblement (vers,
   épigraphe, dédicace). Méthode et pièges de timing : session du 2026-09-01 (nuit),
   « la mise en page cassait chapitre par chapitre ».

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
