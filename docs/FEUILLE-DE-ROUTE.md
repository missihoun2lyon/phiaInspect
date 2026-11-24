# Feuille de route

## Repris du prototype dans la version 0.1

Dossiers multiples, configuration progressive, schéma d'allée, statuts d'emplacement, saisie d'anomalie complète,
favoris, composants courants et personnalisés, repères matériel, registre filtrable, synthèses, grille A à O,
pièces à prévoir avec quantités corrigeables, conclusion avec formule type et validation, rapport au plan PHIATEC,
sauvegarde JSON compatible, export CSV, dossier de démonstration.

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

## Décision à prendre : le service de synchronisation

| Option | Pour | Contre |
| --- | --- | --- |
| Supabase (Postgres) + PowerSync | Hors ligne natif sur SQLite, rôles par règles SQL, données en Europe possibles | Deux services à configurer |
| Supabase seul, synchronisation maison | Un seul service | Gestion des conflits à écrire et à tester |
| Firebase (Firestore) | Hors ligne intégré, simple à démarrer | Modèle documents, migration de la base locale, dépendance à Google |

Le schéma actuel (une ligne par entité, `row_updated_at`, table des suppressions) convient aux deux premières options.
