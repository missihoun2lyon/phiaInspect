-- Nombre de niveaux hors sol propre à une cellule ou à une allée (null = celui du niveau au-dessus), comme dans l'app.
alter table public.cells add column levels integer;
alter table public.aisles add column levels integer;
