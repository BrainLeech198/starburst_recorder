ALTER TABLE snapshot_uploads RENAME COLUMN r2_upload_id TO multipart_upload_id;
ALTER TABLE monthly_r2_operations RENAME TO monthly_storage_operations;
ALTER TABLE monthly_storage_operations RENAME COLUMN class_a_used TO writes_used;
ALTER TABLE monthly_storage_operations RENAME COLUMN class_b_used TO reads_used;
