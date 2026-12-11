ALTER TABLE teacher_resources
  ADD COLUMN resource_kind VARCHAR(24) NOT NULL DEFAULT 'video',
  ADD COLUMN review_note VARCHAR(1000) NULL,
  ADD COLUMN reviewed_at DATE NULL;
