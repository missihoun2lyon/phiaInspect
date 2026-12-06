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

## Pas encore repris

| Élément | Raison | Piste |
| --- | --- | --- |
| Bouton « Annuler » (40 étapes) | Les suppressions passent par une confirmation | Pile d'états Immer, facile à ajouter dans `dossierStore` |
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
