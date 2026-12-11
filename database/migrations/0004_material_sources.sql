-- Private immutable source files; only authenticated backend routes may serve them.
CREATE TABLE IF NOT EXISTS source_assets (
  document_id CHAR(36) NOT NULL PRIMARY KEY,
  sha256 CHAR(64) NOT NULL UNIQUE,
  private_path VARCHAR(512) NOT NULL,
  size_bytes BIGINT NOT NULL,
  page_count INT NOT NULL,
  extraction_version VARCHAR(40) NOT NULL,
  indexed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_asset_document FOREIGN KEY (document_id) REFERENCES source_documents(id)
);

CREATE TABLE IF NOT EXISTS source_pages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  document_id CHAR(36) NOT NULL,
  page_number INT NOT NULL,
  body_text LONGTEXT NOT NULL,
  text_sha256 CHAR(64) NOT NULL,
  text_length INT NOT NULL,
  extraction_status VARCHAR(32) NOT NULL,
  has_visual TINYINT(1) NOT NULL DEFAULT 0,
  rendered_path VARCHAR(512) NULL,
  UNIQUE KEY uq_source_page (document_id, page_number),
  CONSTRAINT fk_page_document FOREIGN KEY (document_id) REFERENCES source_documents(id)
);

-- Ordered original pages retain shared passages, figures, and continuation text.
CREATE TABLE IF NOT EXISTS question_source_pages (
  question_id CHAR(36) NOT NULL,
  source_page_id CHAR(36) NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  PRIMARY KEY (question_id, source_page_id),
  CONSTRAINT fk_qsource_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  CONSTRAINT fk_qsource_page FOREIGN KEY (source_page_id) REFERENCES source_pages(id)
);

CREATE TABLE IF NOT EXISTS exam_source_checks (
  exam_id CHAR(36) NOT NULL PRIMARY KEY,
  source_sha256 CHAR(64) NOT NULL,
  answer_sha256 CHAR(64) NOT NULL,
  booklet_version INT NOT NULL,
  exam_date DATE NOT NULL,
  evidence_json JSON NOT NULL,
  checked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_exam_source_check FOREIGN KEY (exam_id) REFERENCES exam_books(id) ON DELETE CASCADE
);
