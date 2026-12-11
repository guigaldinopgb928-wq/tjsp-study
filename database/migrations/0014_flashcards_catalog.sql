CREATE TABLE IF NOT EXISTS flashcard_catalog (
  id CHAR(36) NOT NULL PRIMARY KEY,
  subject VARCHAR(100) NOT NULL,
  front_md TEXT NOT NULL,
  back_md TEXT NOT NULL,
  source_page_id CHAR(36) NOT NULL,
  source_sha256 CHAR(64) NOT NULL,
  page_text_sha256 CHAR(64) NOT NULL,
  evidence_excerpt TEXT NOT NULL,
  curation_method VARCHAR(60) NOT NULL,
  display_order INT NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_flashcard_catalog_page FOREIGN KEY (source_page_id) REFERENCES source_pages(id)
);

ALTER TABLE flashcards ADD COLUMN catalog_id CHAR(36) NULL,
  ADD UNIQUE KEY uq_flashcards_user_catalog (user_id, catalog_id),
  ADD CONSTRAINT fk_flashcards_catalog FOREIGN KEY (catalog_id) REFERENCES flashcard_catalog(id);
