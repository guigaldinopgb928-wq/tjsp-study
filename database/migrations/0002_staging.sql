-- TJ-SP Study | staging interno de materiais e candidatos
-- O staging preserva a fonte original e não alimenta o fluxo de prova até validação editorial.

CREATE TABLE IF NOT EXISTS staged_files (
  id CHAR(36) NOT NULL PRIMARY KEY,
  relative_path VARCHAR(512) NOT NULL UNIQUE,
  filename VARCHAR(255) NOT NULL,
  source_kind VARCHAR(32) NOT NULL,
  sha256 CHAR(64) NOT NULL,
  size_bytes BIGINT NOT NULL,
  content LONGTEXT NULL,
  imported_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS staging_question_candidates (
  id CHAR(36) NOT NULL PRIMARY KEY,
  source_file_id CHAR(36) NOT NULL,
  source_year INT NULL,
  question_number INT NULL,
  booklet_version INT NULL,
  page_pdf INT NULL,
  source_column VARCHAR(40) NULL,
  raw_segment LONGTEXT NOT NULL,
  visible_options JSON NULL,
  candidate_answer CHAR(1) NULL,
  requires_validation TINYINT(1) NOT NULL DEFAULT 1,
  validation_status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  raw_payload JSON NOT NULL,
  imported_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_staging_candidate (source_file_id, source_year, question_number, booklet_version),
  INDEX idx_staging_year_number (source_year, question_number),
  CONSTRAINT fk_staging_candidate_file FOREIGN KEY (source_file_id) REFERENCES staged_files(id) ON DELETE CASCADE
);
