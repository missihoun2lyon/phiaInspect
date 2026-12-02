# Phiainspect

Application mobile d'inspection de rayonnages métalliques pour PHIATEC (iPhone, iPad et Android).
Elle reprend le prototype web validé (version terrain du 14/11/2026) dans une vraie structure d'application native :
Expo SDK 58, React Native 0.88, TypeScript strict, Expo Router.

## Lancer l'application

Prérequis : Node.js 22 ou plus récent.

```bash
npm install
npx expo start
```

Sur le téléphone, installer **Expo Go** (App Store ou Play Store) puis scanner le QR code affiché.
Tous les modules utilisés font partie d'Expo Go : aucune compilation n'est nécessaire pour tester.

Autres commandes :

| Commande | Rôle |
| --- | --- |
| `npm test` | tests du domaine, de la persistance et du rapport (Jest) |
| `npm run typecheck` | vérification TypeScript |
| `npx expo start --web` | aperçu dans le navigateur (pratique pour une démonstration, pas pour le terrain) |

## Organisation du code

```
src/
  app/            Écrans (Expo Router : un fichier = un écran)
    index.tsx                 liste des dossiers
    nouveau.tsx               création d'un dossier
    dossier/[id]/_layout.tsx  charge le dossier ouvert
    dossier/[id]/(onglets)/   Synthèse, Site, Inspection, Constats, Bilan, Rapport
    dossier/[id]/constat.tsx  saisie d'une anomalie (fenêtre)
  domain/         Règles métier pures, sans React Native ; testées avec Jest
  data/           SQLite (schéma, migrations, lecture/écriture), photos, fichiers échangés
  report/         Rapport HTML au plan PHIATEC, converti en PDF
  state/          État du dossier ouvert (Zustand + Immer) et enregistrement automatique
  features/       Composants propres à un écran (schéma d'allée, fiche de constat…)
  ui/             Thème PHIATEC et composants communs
```

Règle de dépendance : `domain` ne dépend de rien ; `data` et `report` dépendent de `domain` ;
`state` dépend de `data` ; les écrans utilisent tout le reste. Le détail est dans [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Version web (Vercel)

En ligne : https://phiainspect.vercel.app (projet Vercel « phiainspect », équipe « phiatec », branche de production `app-expo`).
Chaque envoi sur `app-expo` met le site à jour automatiquement.

Le dépôt contient un `vercel.json` : Vercel construit l'app avec `npx expo export -p web` et publie le dossier `dist`.
Dans le navigateur, les données restent dans ce navigateur (SQLite en WebAssembly), les photos sont gardées en base,
les exports se téléchargent et le rapport s'imprime ou s'enregistre en PDF depuis la fenêtre d'impression.
Cette version sert aux démonstrations ; sur le terrain, utiliser l'app mobile.

Fichiers propres au web : `src/data/photos.web.ts` et `src/data/files.web.ts` (Metro les choisit automatiquement).

## Ce que fait la version 0.1

- Dossiers stockés sur l'appareil (SQLite), utilisables sans réseau.
- Configuration progressive : cellules et allées au départ, positions créées devant le rayonnage
  (« Position T04 » prolonge la série ; référence libre possible : P038, I043…).
- Schéma d'allée position × niveau, états non inspecté / sans anomalie / anomalie / incomplet.
- Saisie d'anomalie : composant, repère matériel, défaut, criticité (proposée en rouge pour goupille ou plaque de charges manquante, jamais imposée), action, 8 photos, mesure, quantité.
- Registre filtrable, synthèses, grille d'examen d'état général A à O (51 points).
- Rapport PDF au plan PHIATEC (page de garde, sections 1 à 7, annexe photo), partagé par la feuille de partage du téléphone.
- Sauvegarde JSON (dossier + photos) et export CSV. **Les exports JSON du prototype web s'importent tels quels.**

## Déploiement (pour Matis)

1. Créer un compte Expo et lancer `npx eas-cli@latest login`, puis `npx eas-cli@latest init` (renseigne `extra.eas.projectId` dans `app.json`).
2. Vérifier les identifiants `fr.phiatec.phiainspect` (iOS et Android) dans `app.json` : à confirmer avec PHIATEC avant la première publication, ils ne pourront plus changer ensuite.
3. Version de test interne : `npx eas-cli@latest build --profile preview --platform android` (APK installable directement) et `--platform ios` (nécessite un compte Apple Developer, 99 $/an).
4. Publication : `npx eas-cli@latest build --profile production` puis `npx eas-cli@latest submit`.
5. Correctifs sans repasser par les stores : `npx eas-cli@latest update` (configurer `expo-updates` au préalable).

Les dossiers `ios/` et `android/` ne sont pas versionnés : ils sont générés par EAS à partir de `app.json`.

## Limites connues

Voir [docs/FEUILLE-DE-ROUTE.md](docs/FEUILLE-DE-ROUTE.md). En bref : un seul appareil par dossier (pas encore de comptes
ni de synchronisation), pas de bouton « Annuler », pas de sortie Word, rayonnages mobiles non couverts.
