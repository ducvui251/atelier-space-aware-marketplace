-- Custom wall identifiers include the stable wall UUID and placement coordinates.
alter table room_preview.exhibition_placements alter column wall_id type text;
