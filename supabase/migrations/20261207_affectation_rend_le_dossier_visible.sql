-- Quand le responsable affecte un dossier à un inspecteur, les lignes du dossier existent déjà sur le serveur,
-- avec une date plus ancienne que le curseur de l'inspecteur : il ne les recevrait jamais.
-- On les « touche » (server_updated_at = maintenant) pour qu'elles partent au prochain passage.
create or replace function private.touch_inspection_rows()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text;
  iid text := new.inspection_id;
begin
  update public.inspections set id = id where id = iid;
  foreach t in array array['cells','aisles','positions','levels','slot_marks','findings','checklist_items','materials','part_overrides','photos'] loop
    execute format('update public.%I set id = id where inspection_id = $1', t) using iid;
  end loop;
  return null;
end;
$$;

revoke execute on function private.touch_inspection_rows() from public, anon, authenticated;

create trigger touch_on_assignment
  after insert on public.inspection_members
  for each row execute function private.touch_inspection_rows();
