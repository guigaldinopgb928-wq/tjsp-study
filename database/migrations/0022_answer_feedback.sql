ALTER TABLE attempt_answers
  ADD COLUMN confirmed_at DATETIME(3) NULL,
  ADD COLUMN feedback_correct_letter CHAR(1) NULL,
  ADD COLUMN feedback_key_official TINYINT(1) NULL;

CREATE TABLE IF NOT EXISTS question_feedback_explanations (
  question_id CHAR(36) NOT NULL,
  content_sha256 CHAR(64) NOT NULL,
  explanation TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  model VARCHAR(120) NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (question_id, content_sha256),
  CONSTRAINT fk_feedback_explanation_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
);
