-- Duration is populated only from verified public video metadata.
ALTER TABLE teacher_resources
  ADD COLUMN duration_seconds INT UNSIGNED NULL;
