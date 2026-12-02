-- Le responsable voit tout ; un inspecteur voit les dossiers qu'il a créés ou qui lui sont affectés.
create or replace function public.can_access_inspection(p_inspection_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case public.my_role()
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

alter table public.inspections enable row level security;
alter table public.inspection_members enable row level security;

grant select, insert, update, delete on public.inspections to authenticated;
grant select, insert, delete on public.inspection_members to authenticated;

create policy "Lecture des dossiers accessibles" on public.inspections for select to authenticated
  using ((select public.can_access_inspection(id)));
create policy "Création par un membre de l'équipe" on public.inspections for insert to authenticated
  with check (owner_id = (select auth.uid()) and (select public.my_role()) in ('responsable', 'inspecteur'));
create policy "Modification des dossiers accessibles" on public.inspections for update to authenticated
  using ((select public.can_access_inspection(id))) with check ((select public.can_access_inspection(id)));
create policy "Suppression définitive par le responsable" on public.inspections for delete to authenticated
  using ((select public.is_responsable()));

create policy "Voir ses affectations, le responsable voit tout" on public.inspection_members for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_responsable()));
create policy "Le responsable affecte" on public.inspection_members for insert to authenticated
  with check ((select public.is_responsable()));
create policy "Le responsable retire une affectation" on public.inspection_members for delete to authenticated
  using ((select public.is_responsable()));

do $$
declare t text;
begin
  foreach t in array array['cells','aisles','positions','levels','slot_marks','findings','checklist_items','materials','part_overrides','photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Lecture" on public.%I for select to authenticated using ((select public.can_access_inspection(inspection_id)))', t);
    execute format('create policy "Ajout" on public.%I for insert to authenticated with check ((select public.can_access_inspection(inspection_id)))', t);
    execute format('create policy "Modification" on public.%I for update to authenticated using ((select public.can_access_inspection(inspection_id))) with check ((select public.can_access_inspection(inspection_id)))', t);
    execute format('create policy "Suppression" on public.%I for delete to authenticated using ((select public.can_access_inspection(inspection_id)))', t);
  end loop;
end $$;

-- Photos : compartiment privé, rangé par dossier (photos/<id du dossier>/<id de la photo>.jpg)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp']);

create policy "Photos : lecture" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (select public.can_access_inspection((storage.foldername(name))[1])));
create policy "Photos : ajout" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (select public.can_access_inspection((storage.foldername(name))[1])));
create policy "Photos : remplacement" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (select public.can_access_inspection((storage.foldername(name))[1])));
create policy "Photos : suppression" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (select public.can_access_inspection((storage.foldername(name))[1])));

revoke execute on function public.can_access_inspection(text) from anon;
revoke execute on function public.my_role() from anon;
revoke execute on function public.is_responsable() from anon;
