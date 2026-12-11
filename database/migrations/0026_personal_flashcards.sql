CREATE TABLE IF NOT EXISTS personal_flashcards (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  subject VARCHAR(100) NOT NULL,
  theme VARCHAR(120) NOT NULL,
  front_md TEXT NOT NULL,
  back_md TEXT NOT NULL,
  source_page_id CHAR(36) NOT NULL,
  source_quote TEXT NOT NULL,
  page_text_sha256 CHAR(64) NOT NULL,
  model_id VARCHAR(120) NOT NULL,
  interval_days INT NOT NULL DEFAULT 0,
  repetitions INT NOT NULL DEFAULT 0,
  next_review_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_personal_flashcards_owner (user_id,subject,theme),
  CONSTRAINT fk_personal_flashcards_user FOREIGN KEY (user_id) REFERENCES profiles(id),
  CONSTRAINT fk_personal_flashcards_page FOREIGN KEY (source_page_id) REFERENCES source_pages(id)
);

CREATE TABLE IF NOT EXISTS personal_flashcard_reviews (
  id CHAR(36) NOT NULL PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  flashcard_id CHAR(36) NOT NULL,
  grade TINYINT NOT NULL,
  reviewed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_personal_reviews_user (user_id,reviewed_at),
  CONSTRAINT fk_personal_review_user FOREIGN KEY (user_id) REFERENCES profiles(id),
  CONSTRAINT fk_personal_review_card FOREIGN KEY (flashcard_id) REFERENCES personal_flashcards(id)
);
