# Note — installer et publier l'app sur l'iPhone du user

Cette note couvre tout ce qui touche à l'**installation sur l'appareil** : la
configuration de signature, l'installation de la build de développement (faite), et la
build de production (à faire).

Le travail quotidien sur l'iPhone — boucle de rebuild, lecture des logs, pièges de
l'app — est dans `DEVELOPPER-SUR-IPHONE.md`. Le contexte général du projet est dans
`STORYTELLER_HANDOFF.md`.

**Répondre en français**, expliquer les commandes avant de les lancer, et les lancer
soi-même plutôt que de les faire taper au user.

---

## Acquis — ne pas refaire

Installation de la build **de développement** réussie le 2026-09-01.

- Appareil : **iPhone de Gabriel**, iPhone 13, iOS 26.6,
  UDID `00008110-001C50D93AD0A01E`. **Mode développeur activé** sur le téléphone.
- Équipe de signature : `DEVELOPMENT_TEAM = 75RLSXPQN3` (équipe personnelle),
  *Automatically manage signing* coché. Certificat créé :
  `Apple Development: ghvinas@gmail.com`.
- **Nom de bundle changé.** `dev.smoores.Storyteller*` appartient à l'auteur amont ;
  un compte gratuit ne peut pas l'enregistrer (« Failed Registering Bundle
  Identifier »). Remplacé par `com.gabrielvinas.storyteller.dev` (dev) et
  `com.gabrielvinas.storyteller` (prod), **aux deux endroits** : `app.config.ts`
  (l. 139-141) et `ios/Storytellerdev.xcodeproj/project.pbxproj` (l. 472, 505). Les
  garder d'accord, sinon Expo resynchronise le projet et écrase la saisie faite dans
  Xcode.
- Le certificat de développeur a été approuvé sur l'iPhone (Réglages → Général → VPN et
  gestion de l'appareil).

**L'app expire au bout de 7 jours** — compte Apple gratuit. Cela vaut pour la
production comme pour le développement : c'est une limite du compte, pas de la build.
Réinstaller depuis le Mac avec la même procédure.

## Réinstaller la build de développement

Depuis `applications/mobile` :

```
APP_VARIANT=development npx expo run:ios --device 00008110-001C50D93AD0A01E
```

Elle compile, installe et lance Metro. C'est la même commande qui sert de rebuild
après toute modification Swift.

## Build de production — à faire

Le JavaScript y est empaqueté dans l'app : elle s'ouvre comme n'importe quelle app,
sans Mac, sans Metro, sans écran de sélection de serveur, et le code est optimisé.

1. Brancher l'iPhone, le déverrouiller.
2. Ouvrir `applications/mobile/ios/Storytellerdev.xcworkspace`, cible
   **Storytellerdev**, onglet **Signing & Capabilities**. Sans `APP_VARIANT`, le bundle
   vaut `com.gabrielvinas.storyteller` (sans `.dev`) : c'est un **second** identifiant,
   jamais enregistré chez Apple, donc *Status* affichera une erreur au premier passage.
   Choisir **l'iPhone** comme destination en haut de la fenêtre — pas « Any iOS
   Device » — puis **Try Again**.
3. Depuis `applications/mobile` :

   ```
   npx expo run:ios --configuration Release --device 00008110-001C50D93AD0A01E
   ```

   (sans `APP_VARIANT=development`). Rediriger tout le log dans un fichier.
4. Les fenêtres de trousseau `codesign` reviendront pour ce nouvel identifiant :
   **Always Allow**, et compter les processus si le user doute (voir piège 3).
5. Approuver le certificat sur l'iPhone si iOS le redemande.

Elle s'installera **à côté** de la version dev, sous le nom « Storyteller » (la
variante dev s'appelle « Storyteller (dev) », `CFBundleDisplayName` dans
`ios/Storytellerdev/Info.plist`). La version dev pourra être supprimée ensuite.
Bibliothèque vide au départ : reconnecter le serveur Storyteller et retélécharger les
livres.

## Pièges de signature et d'installation, rencontrés et résolus

1. **`connected (no DDI)`** dans `xcrun devicectl list devices` = mode développeur non
   activé sur le téléphone. Réglages → Confidentialité et sécurité → Mode développeur,
   puis **redémarrage**. Tant que l'appareil est dans cet état, Xcode ne le compte pas,
   n'émet aucun profil, et affiche « Your team has no devices » — message qui n'oriente
   pas vers la vraie cause.
2. **La destination doit être l'iPhone**, pas « Any iOS Device (arm64) ». Avec la cible
   générique, Xcode n'inscrit pas l'appareil auprès d'Apple et la même erreur persiste
   même une fois le mode développeur actif. C'est ça qui a débloqué la signature.
3. **Les fenêtres de trousseau `codesign` s'empilent.** Le build signe les frameworks en
   parallèle (`COCOAPODS_PARALLEL_CODE_SIGN=true`) : neuf processus, neuf boîtes de
   dialogue identiques. Le user a cru que son mot de passe était refusé alors qu'il
   validait des fenêtres successives. **Vérifier par les faits** :
   `pgrep -f "^/usr/bin/codesign" | wc -l` — le nombre décroît si ça passe. Cliquer
   **Always Allow**, pas *Allow* (qui n'autorise qu'une seule signature). Vérifier aussi
   que le trousseau n'est pas en cause avant d'accuser le mot de passe :
   `security show-keychain-info ~/Library/Keychains/login.keychain-db`.
4. **L'échec au lancement après une installation réussie est normal** : *« its profile
   has not been explicitly trusted by the user »*. Réglages → Général → VPN et gestion
   de l'appareil → l'Apple ID → Faire confiance. L'app est **déjà installée** à ce
   stade ; seul le lancement a échoué, et `expo run:ios` sort en erreur, emportant Metro
   avec lui — le relancer à part.
5. **Ne pas relancer `expo prebuild --clean`** : le dossier `ios/` contient des réglages
   natifs qui seraient écrasés.
6. **Ne pas faire de build de contrôle** avec
   `-destination 'generic/platform=iOS Simulator'` : deux architectures, cache des pods
   Readium invalidé, très longue recompilation.
7. **Ne pas filtrer la sortie d'`expo run:ios` avec `grep`** : les erreurs xcodebuild
   sont multilignes et disparaissent. Rediriger dans un fichier, grepper le fichier.
8. **Ajouter un `.swift` au module Readium impose `cd ios && pod install`** avant le
   rebuild, sinon le fichier n'est jamais compilé et l'erreur ressemble à un symbole
   inconnu, très loin de la cause.
