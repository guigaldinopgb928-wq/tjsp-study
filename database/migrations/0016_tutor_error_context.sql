ALTER TABLE tutor_threads ADD COLUMN error_queue_id CHAR(36) NULL;
CREATE INDEX idx_tutor_error ON tutor_threads(user_id, error_queue_id, updated_at);
ALTER TABLE tutor_threads ADD CONSTRAINT fk_tutor_error FOREIGN KEY (error_queue_id) REFERENCES error_queue(id) ON DELETE SET NULL;
