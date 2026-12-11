-- TJ-SP Study | schema interno MySQL/TiDB
-- O banco é acessado exclusivamente pelo backend Next.js.
-- Não há leitura direta pelo navegador; a proteção do gabarito fica nas APIs server-side.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version VARCHAR(120) NOT NULL PRIMARY KEY,
  checksum CHAR(64) NOT NULL,
  applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS profiles (
  id CHAR(36) NOT NULL PRIMARY KEY,
  email VARCHAR(320) NULL UNIQUE,
  display_name VARCHAR(160) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS source_documents (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  source_type VARCHAR(32) NOT NULL,
  source_year INT NULL,
  source_url TEXT NULL,
  source_filename VARCHAR(255) NULL,
  edition VARCHAR(120) NULL,
  license_type VARCHAR(64) NOT NULL DEFAULT 'uso_privado',
  verified_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_source_documents_type_year (source_type, source_year)
);

CREATE TABLE IF NOT EXISTS disciplines (
  id CHAR(36) NOT NULL PRIMARY KEY,
  slug VARCHAR(160) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  exam_block INT NULL,
  display_order INT NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS topics (
  id CHAR(36) NOT NULL PRIMARY KEY,
  discipline_id CHAR(36) NOT NULL,
  parent_id CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(160) NOT NULL,
  display_order INT NOT NULL DEFAULT 0,
  edital_2026 TINYINT(1) NOT NULL DEFAULT 0,
  edital_excerpt TEXT NULL,
  source_reference TEXT NULL,
  UNIQUE KEY uq_topics_discipline_slug (discipline_id, slug),
  INDEX idx_topics_parent (parent_id),
  CONSTRAINT fk_topics_discipline FOREIGN KEY (discipline_id) REFERENCES disciplines(id),
  CONSTRAINT fk_topics_parent FOREIGN KEY (parent_id) REFERENCES topics(id)
);

CREATE TABLE IF NOT EXISTS content_units (
  id CHAR(36) NOT NULL PRIMARY KEY,
  topic_id CHAR(36) NOT NULL,
  document_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  body_markdown LONGTEXT NOT NULL,
  page_start INT NULL,
  page_end INT NULL,
  level VARCHAR(32) NOT NULL DEFAULT 'base',
  editorial_status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  last_reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_content_units_topic (topic_id),
  CONSTRAINT fk_content_units_topic FOREIGN KEY (topic_id) REFERENCES topics(id),
  CONSTRAINT fk_content_units_document FOREIGN KEY (document_id) REFERENCES source_documents(id)
);

CREATE TABLE IF NOT EXISTS legal_references (
  id CHAR(36) NOT NULL PRIMARY KEY,
  topic_id CHAR(36) NULL,
  norm_title VARCHAR(255) NOT NULL,
  jurisdiction VARCHAR(120) NULL,
  article VARCHAR(120) NULL,
  official_url TEXT NULL,
  source_updated_at DATE NULL,
  source_checked_at DATETIME(3) NULL,
  body_excerpt TEXT NULL,
  validity_status VARCHAR(32) NOT NULL DEFAULT 'nao_verificado',
  INDEX idx_legal_references_topic (topic_id),
  CONSTRAINT fk_legal_references_topic FOREIGN KEY (topic_id) REFERENCES topics(id)
);

CREATE TABLE IF NOT EXISTS exam_books (
  id CHAR(36) NOT NULL PRIMARY KEY,
  year INT NOT NULL,
  exam_code VARCHAR(120) NULL,
  exam_name VARCHAR(255) NOT NULL DEFAULT 'TJ-SP Escrevente',
  booklet_version INT NULL,
  question_count INT NOT NULL,
  source_document_id CHAR(36) NULL,
  answer_document_id CHAR(36) NULL,
  ingestion_status VARCHAR(32) NOT NULL DEFAULT 'bruto',
  answer_match_status VARCHAR(40) NOT NULL DEFAULT 'nao_verificado',
  UNIQUE KEY uq_exam_book (year, booklet_version, exam_code),
  CONSTRAINT fk_exam_source FOREIGN KEY (source_document_id) REFERENCES source_documents(id),
  CONSTRAINT fk_exam_answer_document FOREIGN KEY (answer_document_id) REFERENCES source_documents(id)
);

CREATE TABLE IF NOT EXISTS passages (
  id CHAR(36) NOT NULL PRIMARY KEY,
  exam_id CHAR(36) NOT NULL,
  title VARCHAR(255) NULL,
  body LONGTEXT NOT NULL,
  page_number INT NULL,
  visual_required TINYINT(1) NOT NULL DEFAULT 0,
  visual_description TEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  INDEX idx_passages_exam (exam_id),
  CONSTRAINT fk_passages_exam FOREIGN KEY (exam_id) REFERENCES exam_books(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS questions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  exam_id CHAR(36) NOT NULL,
  question_number INT NOT NULL,
  topic_id CHAR(36) NULL,
  passage_id CHAR(36) NULL,
  stem LONGTEXT NOT NULL,
  source_page_number INT NULL,
  source_column VARCHAR(40) NULL,
  image_required TINYINT(1) NOT NULL DEFAULT 0,
  ingestion_status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  difficulty VARCHAR(32) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_question_exam_number (exam_id, question_number),
  INDEX idx_questions_exam (exam_id, question_number),
  INDEX idx_questions_status (ingestion_status, image_required),
  CONSTRAINT fk_questions_exam FOREIGN KEY (exam_id) REFERENCES exam_books(id) ON DELETE CASCADE,
  CONSTRAINT fk_questions_topic FOREIGN KEY (topic_id) REFERENCES topics(id),
  CONSTRAINT fk_questions_passage FOREIGN KEY (passage_id) REFERENCES passages(id)
);

CREATE TABLE IF NOT EXISTS question_options (
  id CHAR(36) NOT NULL PRIMARY KEY,
  question_id CHAR(36) NOT NULL,
  option_letter CHAR(1) NOT NULL,
  option_text LONGTEXT NOT NULL,
  UNIQUE KEY uq_question_option (question_id, option_letter),
  CONSTRAINT fk_question_options_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS answer_keys (
  question_id CHAR(36) NOT NULL PRIMARY KEY,
  correct_letter CHAR(1) NOT NULL,
  source_document_id CHAR(36) NULL,
  is_official TINYINT(1) NOT NULL DEFAULT 1,
  checked_twice TINYINT(1) NOT NULL DEFAULT 0,
  checked_at DATETIME(3) NULL,
  amended TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_answer_keys_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  CONSTRAINT fk_answer_keys_document FOREIGN KEY (source_document_id) REFERENCES source_documents(id)
);

CREATE TABLE IF NOT EXISTS question_explanations (
  question_id CHAR(36) NOT NULL PRIMARY KEY,
  explanation_md LONGTEXT NOT NULL,
  option_analysis JSON NULL,
  legal_basis TEXT NULL,
  cited_content_unit_ids JSON NULL,
  explanation_status VARCHAR(32) NOT NULL DEFAULT 'rascunho',
  ai_model VARCHAR(120) NULL,
  reviewed_at DATETIME(3) NULL,
  CONSTRAINT fk_explanations_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attempts (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  exam_id CHAR(36) NULL,
  mode VARCHAR(32) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'em_andamento',
  started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  submitted_at DATETIME(3) NULL,
  deadline_at DATETIME(3) NULL,
  duration_seconds INT NULL,
  time_limit_seconds INT NULL,
  random_seed VARCHAR(120) NULL,
  requested_distribution JSON NULL,
  results JSON NULL,
  question_count INT NOT NULL DEFAULT 0,
  correct_count INT NULL,
  wrong_count INT NULL,
  blank_count INT NULL,
  score_numeric DECIMAL(7,3) NULL,
  score_portuguese DECIMAL(7,3) NULL,
  score_law DECIMAL(7,3) NULL,
  eligible_thresholds TINYINT(1) NULL,
  details JSON NULL,
  INDEX idx_attempts_user_date (user_id, started_at),
  CONSTRAINT fk_attempts_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_attempts_exam FOREIGN KEY (exam_id) REFERENCES exam_books(id)
);

CREATE TABLE IF NOT EXISTS attempt_items (
  id CHAR(36) NOT NULL PRIMARY KEY,
  attempt_id CHAR(36) NOT NULL,
  question_id CHAR(36) NOT NULL,
  position INT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_attempt_position (attempt_id, position),
  UNIQUE KEY uq_attempt_question (attempt_id, question_id),
  CONSTRAINT fk_attempt_items_attempt FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
  CONSTRAINT fk_attempt_items_question FOREIGN KEY (question_id) REFERENCES questions(id)
);

CREATE TABLE IF NOT EXISTS attempt_answers (
  id CHAR(36) NOT NULL PRIMARY KEY,
  attempt_id CHAR(36) NOT NULL,
  question_id CHAR(36) NOT NULL,
  selected_letter CHAR(1) NULL,
  is_correct TINYINT(1) NULL,
  response_seconds INT NULL,
  submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_attempt_answer (attempt_id, question_id),
  CONSTRAINT fk_attempt_answers_attempt FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
  CONSTRAINT fk_attempt_answers_question FOREIGN KEY (question_id) REFERENCES questions(id)
);

CREATE TABLE IF NOT EXISTS error_queue (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  question_id CHAR(36) NOT NULL,
  topic_id CHAR(36) NULL,
  first_wrong_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_reviewed_at DATETIME(3) NULL,
  next_review_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  interval_days INT NOT NULL DEFAULT 1,
  ease_factor DECIMAL(5,2) NOT NULL DEFAULT 2.50,
  consecutive_correct INT NOT NULL DEFAULT 0,
  times_wrong INT NOT NULL DEFAULT 1,
  times_right_in_review INT NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  UNIQUE KEY uq_error_user_question (user_id, question_id),
  INDEX idx_errors_due (user_id, next_review_at, status),
  CONSTRAINT fk_error_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_error_question FOREIGN KEY (question_id) REFERENCES questions(id),
  CONSTRAINT fk_error_topic FOREIGN KEY (topic_id) REFERENCES topics(id)
);

CREATE TABLE IF NOT EXISTS review_events (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  queue_id CHAR(36) NOT NULL,
  question_id CHAR(36) NOT NULL,
  is_correct TINYINT(1) NOT NULL,
  confidence TINYINT NULL,
  duration_seconds INT NULL,
  reviewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  interval_days_after INT NULL,
  notes TEXT NULL,
  CONSTRAINT fk_review_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_queue FOREIGN KEY (queue_id) REFERENCES error_queue(id) ON DELETE CASCADE,
  CONSTRAINT fk_review_question FOREIGN KEY (question_id) REFERENCES questions(id)
);

CREATE TABLE IF NOT EXISTS flashcards (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  topic_id CHAR(36) NULL,
  front_md LONGTEXT NOT NULL,
  back_md LONGTEXT NOT NULL,
  source_question_id CHAR(36) NULL,
  source_unit_id CHAR(36) NULL,
  next_review_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  interval_days INT NOT NULL DEFAULT 1,
  ease_factor DECIMAL(5,2) NOT NULL DEFAULT 2.50,
  repetitions INT NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_flashcards_due (user_id, next_review_at),
  CONSTRAINT fk_flashcards_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_flashcards_topic FOREIGN KEY (topic_id) REFERENCES topics(id),
  CONSTRAINT fk_flashcards_question FOREIGN KEY (source_question_id) REFERENCES questions(id),
  CONSTRAINT fk_flashcards_unit FOREIGN KEY (source_unit_id) REFERENCES content_units(id)
);

CREATE TABLE IF NOT EXISTS flashcard_reviews (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  flashcard_id CHAR(36) NOT NULL,
  grade TINYINT NOT NULL,
  reviewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_flashcard_reviews_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_flashcard_reviews_card FOREIGN KEY (flashcard_id) REFERENCES flashcards(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS mind_maps (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  topic_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  nodes JSON NOT NULL,
  edges JSON NOT NULL,
  mermaid_source LONGTEXT NULL,
  verified TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_mind_maps_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_mind_maps_topic FOREIGN KEY (topic_id) REFERENCES topics(id)
);

CREATE TABLE IF NOT EXISTS teacher_resources (
  id CHAR(36) NOT NULL PRIMARY KEY,
  discipline_id CHAR(36) NULL,
  topic_id CHAR(36) NULL,
  professor VARCHAR(255) NOT NULL,
  title VARCHAR(255) NOT NULL,
  url TEXT NULL,
  free_access TINYINT(1) NOT NULL DEFAULT 1,
  verification_status VARCHAR(32) NOT NULL DEFAULT 'nao_verificado',
  recommended_order INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_teacher_discipline FOREIGN KEY (discipline_id) REFERENCES disciplines(id),
  CONSTRAINT fk_teacher_topic FOREIGN KEY (topic_id) REFERENCES topics(id)
);

CREATE TABLE IF NOT EXISTS study_tasks (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  topic_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  task_type VARCHAR(32) NOT NULL,
  planned_for DATE NULL,
  estimated_minutes INT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  completed_at DATETIME(3) NULL,
  CONSTRAINT fk_study_tasks_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_study_tasks_topic FOREIGN KEY (topic_id) REFERENCES topics(id)
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  topic_id CHAR(36) NULL,
  task_id CHAR(36) NULL,
  minutes_studied INT NOT NULL,
  started_at DATETIME(3) NULL,
  completed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  notes TEXT NULL,
  CONSTRAINT fk_study_sessions_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  CONSTRAINT fk_study_sessions_topic FOREIGN KEY (topic_id) REFERENCES topics(id),
  CONSTRAINT fk_study_sessions_task FOREIGN KEY (task_id) REFERENCES study_tasks(id)
);

CREATE TABLE IF NOT EXISTS essays (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  prompt_title VARCHAR(255) NOT NULL,
  theme VARCHAR(255) NULL,
  essay_text LONGTEXT NOT NULL,
  submitted_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  word_count INT NULL,
  rubric_version VARCHAR(120) NOT NULL DEFAULT 'TJSP_2026_PENDENTE_VALIDACAO',
  CONSTRAINT fk_essays_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS essay_feedback (
  id CHAR(36) NOT NULL PRIMARY KEY,
  essay_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  feedback_json JSON NOT NULL,
  score_estimate DECIMAL(6,2) NULL,
  warnings TEXT NULL,
  is_official TINYINT(1) NOT NULL DEFAULT 0,
  model_id VARCHAR(120) NULL,
  generated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_essay_feedback_essay FOREIGN KEY (essay_id) REFERENCES essays(id) ON DELETE CASCADE,
  CONSTRAINT fk_essay_feedback_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS import_batches (
  id CHAR(36) NOT NULL PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  source_document_id CHAR(36) NULL,
  source_sha256 CHAR(64) NULL,
  raw_text LONGTEXT NULL,
  total_questions INT NULL,
  imported_questions INT NOT NULL DEFAULT 0,
  warnings JSON NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pendente',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_import_source FOREIGN KEY (source_document_id) REFERENCES source_documents(id)
);

CREATE TABLE IF NOT EXISTS app_sessions (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_sessions_expiry (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
