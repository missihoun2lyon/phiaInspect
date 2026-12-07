# Feuille de route

## Repris du prototype dans la version 0.1

Dossiers multiples, configuration progressive, schéma d'allée, statuts d'emplacement, saisie d'anomalie complète,
favoris, composants courants et personnalisés, repères matériel, registre filtrable, synthèses, grille A à O,
pièces à prévoir avec quantités corrigeables, conclusion avec formule type et validation, rapport au plan PHIATEC,
sauvegarde JSON compatible, export CSV, dossier de démonstration.

## Observations n°1 de l'inspecteur (06/12/2026), faites

- « Nombre de lisses » devient « nombre de niveaux hors sol », réglable par cellule et par allée.
- Plusieurs travées sélectionnables à la fois (statut ou constat en une fois, un constat par travée).
- Pied de page du rapport : N/Réf., mention légale, numéro de page.
- Schéma de terminologie choisi dans l'onglet Rapport, placé au-dessus de la liste des 17 éléments.

## Observations n°2 (07/12/2026), faites

- Hauteur propre à une travée (bouton « Modifier » sous la grille), cases grises au-dessus.
- « Même défaut ici » (reprend le dernier constat) et « Copier vers d'autres emplacements » (depuis un constat).
- Pied de page sur iPhone écrit dans le PDF, aperçu du pied de page dans l'onglet Rapport.
- Annexe photo sans doublon quand une photo sert à plusieurs constats.
- Annuler et rétablir (40 étapes), flèches en haut à droite de chaque onglet du dossier.

## Comptes et synchronisation (07/12/2026), faits

- Connexion par adresse et mot de passe (comptes créés dans Supabase), écran Compte : état de la synchronisation,
  changement de mot de passe, déconnexion, demande de suppression du compte.
- Synchronisation des dossiers, constats, statuts et photos entre téléphones et version web.
- Connexion obligatoire à l'ouverture (écran de connexion, puis l'application) ; la session est gardée, hors réseau compris.
  Déconnexion : dernier envoi, puis l'appareil oublie dossiers et photos (ils restent en ligne).
- Accès au dossier (Synthèse, responsables) : ouvrir ou fermer un dossier à chaque inspecteur. Un dossier fermé
  quitte l'appareil de l'inspecteur à sa synchronisation suivante, sauf modifications pas encore envoyées.

## Nouvelle intervention sur un site connu (07/12/2026), faite

- Synthèse → « Nouvelle intervention sur ce site » : nouveau dossier avec la structure reprise (identifiants neufs)
  et la visite remise à zéro (`src/domain/intervention.ts`).
- Les anomalies de la visite précédente sont listées « À revérifier » dans la Synthèse du nouveau dossier,
  rattachées aux emplacements ; une ligne passe « Contrôlé » dès que l'emplacement porte un statut ou un constat.
- Piste : faire apparaître ce suivi dans le rapport (« anomalies de la visite du … : réparées / toujours présentes »).

## À décider

- Regrouper dans le rapport les constats identiques d'une même allée (« T01 à T04, T06 à T08 » sur une ligne).
  Affichage seulement, le registre reste un constat par travée. Interrupteur dans l'onglet Rapport.

## Pas encore repris

| Élément | Raison | Piste |
| --- | --- | --- |
| Prise de date au calendrier | Saisie au format AAAA-MM-JJ | `@react-native-community/datetimepicker` |
| Agrandissement d'une photo | Vignettes seulement | Écran plein écran avec `expo-image` |

## Étapes suivantes

1. **Essai terrain** : le père installe Expo Go, ouvre l'application, mène une vraie intervention en double du papier.
   À noter : temps passé, gestes gênants, ce qui manque au rapport.
2. **Comptes et synchronisation** (2 à 5 utilisateurs, rôle responsable et rôle inspecteur, deux inspecteurs
   sur un même dossier). Le choix du service reste à faire (voir plus bas).
3. **Photos en ligne**, liées à la synchronisation.
4. **Type d'intervention « rayonnages mobiles »** : le champ `kind` existe déjà dans le modèle et en base.
5. Sortie Word, plans d'implantation par cellule dans le rapport.

## Base Supabase (créée le 02/12/2026)

Tables, rôles (responsable, inspecteur), affectations, règles d'accès et stockage des photos : voir `supabase/README.md`.
Reste à faire côté app : écran de connexion, envoi et réception des modifications, envoi des photos.

## Décision prise sur la synchronisation

Supabase, avec une synchronisation écrite dans l'app à partir des lignes déjà suivies (`diffRows`, table des suppressions).
Le tableau ci-dessous garde la trace des options étudiées.

## Options étudiées pour la synchronisation

| Option | Pour | Contre |
| --- | --- | --- |
| Supabase (Postgres) + PowerSync | Hors ligne natif sur SQLite, rôles par règles SQL, données en Europe possibles | Deux services à configurer |
| Supabase seul, synchronisation maison | Un seul service | Gestion des conflits à écrire et à tester |
| Firebase (Firestore) | Hors ligne intégré, simple à démarrer | Modèle documents, migration de la base locale, dépendance à Google |

Le schéma actuel (une ligne par entité, `row_updated_at`, table des suppressions) convient aux deux premières options.
