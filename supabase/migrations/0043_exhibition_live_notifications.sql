-- PostgreSQL delivers NOTIFY only after commit, including changes from other replicas.
create function room_preview.notify_exhibition_change() returns trigger language plpgsql as $$
declare exhibition_id text;
begin
  if TG_TABLE_NAME = 'exhibition_placements' then
    if TG_OP = 'DELETE' then exhibition_id := old.exhibition_id::text;
    else exhibition_id := new.exhibition_id::text; end if;
  else
    if TG_OP = 'DELETE' then exhibition_id := old.id::text;
    else exhibition_id := new.id::text; end if;
  end if;
  perform pg_notify('atelier_exhibition_changed', exhibition_id);
  return null;
end $$;
create trigger exhibition_placement_changed after insert or update or delete on room_preview.exhibition_placements
  for each row execute function room_preview.notify_exhibition_change();
create trigger exhibition_metadata_changed after update or delete on room_preview.exhibitions
  for each row execute function room_preview.notify_exhibition_change();
