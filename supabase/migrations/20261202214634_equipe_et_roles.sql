-- Équipe PHIATEC : seules les adresses autorisées obtiennent un rôle.
create table public.allowed_emails (
  email text primary key check (email = lower(email)),
  role text not null check (role in ('responsable', 'inspecteur')),
  full_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'aucun' check (role in ('responsable', 'inspecteur', 'aucun')),
  created_at timestamptz not null default now()
);

-- À la création d'un compte, le rôle vient de la liste des adresses autorisées ; sinon aucun accès.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed public.allowed_emails%rowtype;
begin
  select * into allowed from public.allowed_emails where email = lower(new.email);
  insert into public.profiles (id, email, full_name, role)
  values (new.id, lower(new.email), coalesce(allowed.full_name, ''), coalesce(allowed.role, 'aucun'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Fonctions d'aide pour les règles d'accès (security definer : elles lisent profiles sans boucle de RLS)
create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select role from public.profiles where id = (select auth.uid())), 'aucun');
$$;

create or replace function public.is_responsable()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role() = 'responsable';
$$;

alter table public.allowed_emails enable row level security;
alter table public.profiles enable row level security;

grant select, insert, update, delete on public.allowed_emails to authenticated;
grant select, update on public.profiles to authenticated;

create policy "Le responsable gère la liste des adresses"
  on public.allowed_emails for all to authenticated
  using ((select public.is_responsable())) with check ((select public.is_responsable()));

create policy "Chacun voit son profil, le responsable voit l'équipe"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_responsable()));

create policy "Seul le responsable modifie les profils"
  on public.profiles for update to authenticated
  using ((select public.is_responsable())) with check ((select public.is_responsable()));

revoke execute on function public.handle_new_user() from public, anon, authenticated;
