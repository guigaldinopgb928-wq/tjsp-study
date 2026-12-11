CREATE TABLE memory_exercises (
 id CHAR(36) PRIMARY KEY, catalog_id CHAR(36) NOT NULL, source_page_id CHAR(36) NOT NULL,
 kind VARCHAR(24) NOT NULL, prompt TEXT NOT NULL, answer TEXT NOT NULL, aliases_json JSON NOT NULL,
 choices_json JSON NOT NULL, explanation TEXT NOT NULL, source_excerpt TEXT NOT NULL, active TINYINT NOT NULL DEFAULT 1,
 FOREIGN KEY(catalog_id) REFERENCES flashcard_catalog(id), FOREIGN KEY(source_page_id) REFERENCES source_pages(id)
);
CREATE TABLE memory_sessions (
 id CHAR(36) PRIMARY KEY, user_id CHAR(36) NOT NULL, mode VARCHAR(24) NOT NULL, status VARCHAR(24) NOT NULL DEFAULT 'active',
 deck_json JSON NOT NULL, position INT NOT NULL DEFAULT 0, lives INT NOT NULL DEFAULT 3,
 correct_count INT NOT NULL DEFAULT 0, streak INT NOT NULL DEFAULT 0, best_streak INT NOT NULL DEFAULT 0,
 last_result_json JSON NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 INDEX idx_memory_user(user_id,updated_at), FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
CREATE TABLE memory_answers (
 session_id CHAR(36) NOT NULL, position INT NOT NULL, answer TEXT NOT NULL, correct TINYINT NOT NULL,
 feedback_json JSON NOT NULL, created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(session_id,position), FOREIGN KEY(session_id) REFERENCES memory_sessions(id) ON DELETE CASCADE
);
CREATE TABLE memory_mistakes (
 user_id CHAR(36) NOT NULL, exercise_id CHAR(36) NOT NULL, times_wrong INT NOT NULL DEFAULT 1,
 status VARCHAR(24) NOT NULL DEFAULT 'pending', next_review_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 PRIMARY KEY(user_id,exercise_id), FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE,
 FOREIGN KEY(exercise_id) REFERENCES memory_exercises(id)
);
