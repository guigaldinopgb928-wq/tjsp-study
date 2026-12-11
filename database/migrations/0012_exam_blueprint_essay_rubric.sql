-- Preserve previous attempts and weighted rubrics. New simulations freeze discipline labels.
ALTER TABLE attempt_items ADD COLUMN discipline_id CHAR(36) NULL, ADD COLUMN discipline_name VARCHAR(255) NULL;
ALTER TABLE essay_rubrics ADD COLUMN scoring_mode VARCHAR(24) NOT NULL DEFAULT 'weighted';
