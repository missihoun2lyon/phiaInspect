-- Les fonctions d'aide aux règles d'accès ne doivent pas être appelables par l'API : schéma privé non exposé.
create schema if not exists private;
grant usage on schema private to authenticated;

alter function public.my_role() set schema private;
alter function public.is_responsable() set schema private;
alter function public.can_access_inspection(text) set schema private;

create or replace function private.is_responsable()
returns boolean language sql stable security definer set search_path = ''
as $$ select private.my_role() = 'responsable'; $$;

create or replace function private.can_access_inspection(p_inspection_id text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select case private.my_role()
    when 'responsable' then true
    when 'inspecteur' then exists (
      select 1 from public.inspections i
      where i.id = p_inspection_id
        and (i.owner_id = (select auth.uid())
             or exists (select 1 from public.inspection_members m where m.inspection_id = i.id and m.user_id = (select auth.uid())))
    )
    else false
  end;
$$;

revoke execute on function private.my_role(), private.is_responsable(), private.can_access_inspection(text) from public, anon;
grant execute on function private.my_role(), private.is_responsable(), private.can_access_inspection(text) to authenticated;
