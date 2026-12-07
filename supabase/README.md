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

1. Ajouter l'adresse à la liste (SQL Editor) :

```sql
insert into public.allowed_emails (email, role, full_name)
values ('prenom.nom@exemple.fr', 'inspecteur', 'Prénom Nom');
```

2. Authentication → Users → Add user → Create new user : l'adresse, un mot de passe provisoire, « Auto Confirm User ».
   Le rôle est attribué à la création du compte d'après la liste. La personne change son mot de passe dans l'app
   (Compte → Changer mon mot de passe).

L'inscription libre est coupée (Authentication → Sign In / Providers → « Allow new users to sign up » désactivé) :
l'application ne propose que la connexion. Aucun mail n'est envoyé, le service d'envoi par défaut de Supabase
n'étant pas fait pour un usage réel. Mot de passe oublié : le responsable en donne un nouveau depuis Authentication → Users.

## Affecter un dossier à un inspecteur

Dans l'app : Synthèse du dossier → « Accès au dossier » (responsables). Cela écrit dans `inspection_members`.
Le déclencheur `touch_on_assignment` (schéma `private`) date à nouveau les lignes du dossier pour que l'inspecteur
les reçoive, même si elles sont plus anciennes que son dernier passage.

## Synchronisation (côté application)

Voir `src/sync/engine.ts`. Envoi des lignes notées dans la file `outbox` de l'appareil, puis réception de tout ce
qui a changé depuis le dernier passage (curseur `server_updated_at`, puis `id`). Une suppression est une marque
`deleted_at`. La sélection de l'inspecteur (case touchée) n'est jamais envoyée. Les dossiers de démonstration
restent sur l'appareil. Photos : stockage privé `photos/<dossier>/<fichier>`, ligne dans `public.photos`.
Numéros de constat pris en même temps sur deux appareils : le constat relevé en premier garde le sien.

## Migrations

Les fichiers de `migrations/` ont été appliqués dans l'ordre le 02/12/2026. Ne pas les modifier : en ajouter de nouveaux.
