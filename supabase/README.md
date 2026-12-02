# Base Supabase de Phiainspect

Projet Supabase « phiainspect » (organisation « Marwin Org », région Paris `eu-west-3`).

- URL : https://rdctpivbsrtuiptyruri.supabase.co
- Clé publique (utilisable dans l'app, protégée par les règles d'accès) : `sb_publishable_iiaZe4MvqqzbRw7Xhz2sJg_TNFRlt-s`
- Ne jamais mettre la clé `service_role` dans l'app ni dans ce dépôt.

## Contenu

- Mêmes tables que la base locale de l'app (`src/data/schema.ts`), avec en plus `owner_id`,
  `server_updated_at` (curseur de synchronisation, posé par le serveur) et `deleted_at` (suppression propagée).
- `profiles` : un profil par compte, rôle `responsable`, `inspecteur` ou `aucun`.
- `allowed_emails` : seules ces adresses reçoivent un rôle à la création du compte. Un compte créé avec une autre
  adresse n'a accès à rien.
- `inspection_members` : le responsable affecte un dossier à un inspecteur.
- Compartiment de stockage privé `photos`, rangé par dossier : `photos/<id du dossier>/<id de la photo>.jpg`.

## Règles d'accès

| Qui | Voit et modifie |
| --- | --- |
| Responsable | tous les dossiers, l'équipe, les affectations |
| Inspecteur | les dossiers qu'il a créés et ceux qui lui sont affectés |
| Compte hors liste | rien |

Les fonctions utilisées par ces règles sont dans le schéma `private`, non exposé par l'API.

## Ajouter une personne à l'équipe

```sql
insert into public.allowed_emails (email, role, full_name)
values ('prenom.nom@exemple.fr', 'inspecteur', 'Prénom Nom');
```

La personne crée ensuite son compte depuis l'app avec cette adresse.

## Migrations

Les fichiers de `migrations/` ont été appliqués dans l'ordre le 02/12/2026. Ne pas les modifier : en ajouter de nouveaux.
