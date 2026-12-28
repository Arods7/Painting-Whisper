ALTER TABLE posts ADD COLUMN origin TEXT NOT NULL DEFAULT 'telegram' CHECK(origin IN ('telegram','manual'));
ALTER TABLE posts ADD COLUMN draft_image_keys TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(draft_image_keys) AND json_type(draft_image_keys)='array');
