ALTER TABLE flashcard_catalog
 ADD COLUMN topic VARCHAR(255) NOT NULL DEFAULT 'Conceitos essenciais',
 ADD COLUMN theme VARCHAR(120) NOT NULL DEFAULT 'Conceitos essenciais',
 ADD COLUMN course_part VARCHAR(100) NULL,
 ADD COLUMN card_type VARCHAR(80) NOT NULL DEFAULT 'Revisão',
 ADD COLUMN review_status VARCHAR(32) NOT NULL DEFAULT 'revisado',
 ADD COLUMN package_id VARCHAR(64) NULL,
 ADD COLUMN external_id VARCHAR(40) NULL,
 ADD UNIQUE KEY uq_flashcard_package (package_id,external_id),
 ADD INDEX idx_flashcard_topics (subject,theme,active);
