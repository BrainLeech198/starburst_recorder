-- B2 buckets retain object versions by default. Store the exact immutable version
-- created by multipart completion so download and permanent deletion never rely
-- on the mutable current-key pointer.
ALTER TABLE snapshot_uploads ADD COLUMN object_version_id TEXT;
