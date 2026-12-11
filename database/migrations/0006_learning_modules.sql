-- Textos originais e versões são preservados. Nenhuma rubrica oficial é criada por esta migração.
CREATE TABLE IF NOT EXISTS essay_versions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  essay_id CHAR(36) NOT NULL,
  version_number INT NOT NULL,
  essay_text LONGTEXT NOT NULL,
  word_count INT NOT NULL,
  text_sha256 CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_essay_version (essay_id, version_number),
  CONSTRAINT fk_essay_versions_essay FOREIGN KEY (essay_id) REFERENCES essays(id) ON DELETE CASCADE
);

INSERT IGNORE INTO essay_versions (id, essay_id, version_number, essay_text, word_count, text_sha256, created_at)
SELECT id, id, 1, essay_text, COALESCE(word_count, 0), SHA2(essay_text, 256), submitted_at FROM essays;

CREATE TABLE IF NOT EXISTS essay_rubrics (
  id CHAR(36) NOT NULL PRIMARY KEY,
  version VARCHAR(120) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  source_document_id CHAR(36) NOT NULL,
  source_page_start INT NOT NULL,
  source_page_end INT NOT NULL,
  source_excerpt LONGTEXT NOT NULL,
  source_sha256 CHAR(64) NOT NULL,
  criteria_json JSON NOT NULL,
  max_score DECIMAL(8,2) NOT NULL,
  verified_by CHAR(36) NOT NULL,
  verified_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_rubric_source FOREIGN KEY (source_document_id) REFERENCES source_documents(id),
  CONSTRAINT fk_rubric_verifier FOREIGN KEY (verified_by) REFERENCES profiles(id)
);

CREATE TABLE IF NOT EXISTS essay_version_feedback (
  id CHAR(36) NOT NULL PRIMARY KEY,
  version_id CHAR(36) NOT NULL,
  rubric_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  model_id VARCHAR(120) NOT NULL,
  feedback_json JSON NOT NULL,
  score_estimate DECIMAL(8,2) NOT NULL,
  is_official TINYINT(1) NOT NULL DEFAULT 0,
  generated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_version_rubric_feedback (version_id, rubric_id),
  CONSTRAINT fk_version_feedback_version FOREIGN KEY (version_id) REFERENCES essay_versions(id) ON DELETE CASCADE,
  CONSTRAINT fk_version_feedback_rubric FOREIGN KEY (rubric_id) REFERENCES essay_rubrics(id),
  CONSTRAINT fk_version_feedback_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tutor_threads (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(255) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_tutor_user (user_id, updated_at),
  CONSTRAINT fk_tutor_thread_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tutor_messages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  thread_id CHAR(36) NOT NULL,
  role VARCHAR(16) NOT NULL,
  body_text TEXT NOT NULL,
  citations_json JSON NULL,
  response_kind VARCHAR(32) NOT NULL,
  model_id VARCHAR(120) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_tutor_messages_thread (thread_id, created_at),
  CONSTRAINT fk_tutor_message_thread FOREIGN KEY (thread_id) REFERENCES tutor_threads(id) ON DELETE CASCADE
);

-- Um topic_id sugerido por importação não comprova classificação editorial.
CREATE TABLE IF NOT EXISTS question_topic_reviews (
  question_id CHAR(36) NOT NULL PRIMARY KEY,
  topic_id CHAR(36) NOT NULL,
  reviewed_by CHAR(36) NOT NULL,
  reviewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  method VARCHAR(120) NOT NULL DEFAULT 'revisao_humana',
  CONSTRAINT fk_topic_review_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  CONSTRAINT fk_topic_review_topic FOREIGN KEY (topic_id) REFERENCES topics(id),
  CONSTRAINT fk_topic_review_user FOREIGN KEY (reviewed_by) REFERENCES profiles(id)
);

CREATE TABLE IF NOT EXISTS ai_usage_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  feature VARCHAR(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_ai_usage_user (user_id, created_at),
  CONSTRAINT fk_ai_usage_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
