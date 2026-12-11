CREATE TABLE IF NOT EXISTS question_transcriptions (
  question_id CHAR(36) NOT NULL PRIMARY KEY,
  source_sha256 CHAR(64) NOT NULL,
  content_sha256 CHAR(64) NOT NULL,
  evidence_json JSON NOT NULL,
  verified_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_question_transcriptions_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
) ENGINE=InnoDB;
