CREATE TABLE study_activity_sessions (
 id CHAR(36) PRIMARY KEY,
 user_id CHAR(36) NOT NULL,
 route VARCHAR(180) NOT NULL,
 activity VARCHAR(80) NOT NULL,
 subject VARCHAR(120) NOT NULL DEFAULT '',
 topic VARCHAR(180) NOT NULL DEFAULT '',
 label VARCHAR(180) NOT NULL DEFAULT '',
 learned_note TEXT NULL,
 started_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 last_seen_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 active_seconds INT UNSIGNED NOT NULL DEFAULT 0,
 reported_seconds INT UNSIGNED NOT NULL DEFAULT 0,
 last_sequence INT UNSIGNED NOT NULL DEFAULT 0,
 INDEX idx_activity_user_date(user_id,started_at),
 FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
CREATE TABLE study_activity_clock (
 user_id CHAR(36) PRIMARY KEY,
 last_credit_at DATETIME(3) NOT NULL,
 FOREIGN KEY(user_id) REFERENCES profiles(id) ON DELETE CASCADE
);
CREATE TABLE study_activity_ticks (
 session_id CHAR(36) NOT NULL,
 sequence_number INT UNSIGNED NOT NULL,
 seconds INT UNSIGNED NOT NULL,
 recorded_at DATETIME(3) NOT NULL,
 PRIMARY KEY(session_id,sequence_number),
 INDEX idx_activity_tick_date(recorded_at),
 FOREIGN KEY(session_id) REFERENCES study_activity_sessions(id) ON DELETE CASCADE
);
