-- Mêmes tables et mêmes colonnes que la base locale de l'app (src/data/schema.ts),
-- plus trois colonnes serveur : owner_id, server_updated_at (curseur de synchronisation) et deleted_at (suppression propagée).

create table public.inspections (
  id text primary key,
  kind text not null default 'static_racking',
  schema_version integer not null,
  is_demo integer not null default 0,
  ref text not null default '',
  mission text not null default '',
  client_name text not null default '',
  site_name text not null default '',
  site_address text not null default '',
  date text not null default '',
  inspector text not null default '',
  conventions text not null,
  meta text not null,
  install text not null,
  report text not null,
  settings text not null,
  selection text not null,
  seq integer not null default 0,
  created_at text not null,
  updated_at text not null,
  row_updated_at text,
  owner_id uuid not null default auth.uid() references auth.users(id),
  server_updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- Affectation d'un dossier à un inspecteur par le responsable
create table public.inspection_members (
  inspection_id text not null references public.inspections(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (inspection_id, user_id)
);

create table public.cells (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  sort integer not null, code text not null, row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.aisles (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  cell_id text not null, sort integer not null, code text not null, pos_prefix text not null default '',
  done integer not null default 0, row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.positions (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  aisle_id text not null, sort integer not null, code text not null, row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.levels (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  n integer not null, ground integer not null default 0, label text not null default '', row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.slot_marks (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  position_id text not null, level_id text not null, status text not null, note text not null default '',
  marked_at text not null, row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.findings (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  num integer not null, cell_id text not null, aisle_id text not null, position_id text not null, level_ids text not null,
  marker text not null default '', sides text not null default '[]', component text not null, defect text not null,
  defect_text text not null default '', severity text not null, action text not null default '', action_text text not null default '',
  description text not null default '', measure text not null default '', unit text not null default 'mm',
  qty integer not null default 1, part_ref text not null default '', material_id text not null default '',
  notes text not null default '', photo_ids text not null default '[]', snap text,
  observed_at text not null, updated_at text not null, row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.checklist_items (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  sort integer not null, family text not null, label text not null, status text not null default 'nv',
  note text not null default '', row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.materials (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  sort integer not null, code text not null, label text not null default '', section text not null default '',
  dims text not null default '', finish text not null default '', row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.part_overrides (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  part_key text not null, qty integer, charac text not null default '', ok integer not null default 0, row_updated_at text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);
create table public.photos (
  id text primary key, inspection_id text not null references public.inspections(id) on delete cascade,
  file_name text not null, original_name text not null default '', width integer, height integer, created_at text not null,
  storage_path text,
  server_updated_at timestamptz not null default now(), deleted_at timestamptz
);

-- Horodatage serveur, utilisé comme curseur : « donne-moi tout ce qui a changé depuis… »
create or replace function public.touch_server_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_updated_at := now();
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['inspections','cells','aisles','positions','levels','slot_marks','findings','checklist_items','materials','part_overrides','photos'] loop
    execute format('create trigger touch_%1$s before insert or update on public.%1$I for each row execute function public.touch_server_updated_at()', t);
    execute format('create index idx_%1$s_sync on public.%1$I (server_updated_at)', t);
    if t <> 'inspections' then
      execute format('create index idx_%1$s_insp on public.%1$I (inspection_id)', t);
    end if;
  end loop;
end $$;

create index idx_inspections_owner on public.inspections (owner_id);
create index idx_members_user on public.inspection_members (user_id);
