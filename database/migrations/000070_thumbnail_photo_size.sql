-- Speed on phones: a 320 px copy of each photo (`<uuid>-320.webp`) for gallery thumbnails, made
-- on first request like `-1080` (000069). Deleted with the photo.
ALTER TABLE platform.media_files DROP CONSTRAINT media_files_file_check;
ALTER TABLE platform.media_files ADD CONSTRAINT media_files_file_check CHECK (
  file ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-640|-1080|-320)?\.(jpg|png|webp)$'
);
