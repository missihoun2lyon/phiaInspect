-- Nombre de niveaux hors sol propre à une travée (NULL = celui de son allée)
alter table public.positions add column if not exists levels integer;
