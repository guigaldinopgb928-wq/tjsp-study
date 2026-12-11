-- An undated editorial exercise must not be assigned an invented exam year.
ALTER TABLE exam_books MODIFY COLUMN year INT NULL;

-- Structural extraction checks tied to the source and the exact published text.
-- This record is not an official key, a legal review, or a second human review.
CREATE TABLE IF NOT EXISTS apostila_question_checks (
  question_id CHAR(36) NOT NULL PRIMARY KEY,
  source_document_id CHAR(36) NOT NULL,
  source_sha256 CHAR(64) NOT NULL,
  method VARCHAR(64) NOT NULL,
  evidence_json JSON NOT NULL,
  checked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_apostila_checks_source (source_document_id),
  CONSTRAINT fk_apostila_check_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  CONSTRAINT fk_apostila_check_document FOREIGN KEY (source_document_id) REFERENCES source_documents(id)
);
