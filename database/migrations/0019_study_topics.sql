CREATE TABLE study_topics (
 id VARCHAR(80) NOT NULL PRIMARY KEY,
 subject VARCHAR(100) NOT NULL,
 theme VARCHAR(160) NOT NULL,
 parent_theme VARCHAR(160) NULL,
 syllabus_ref VARCHAR(100) NOT NULL,
 syllabus_excerpt TEXT NOT NULL,
 syllabus_page_id CHAR(36) NOT NULL,
 display_order INT NOT NULL,
 INDEX idx_study_topic_subject(subject,display_order),
 FOREIGN KEY(syllabus_page_id) REFERENCES source_pages(id)
);
CREATE TABLE study_topic_sources (
 topic_id VARCHAR(80) NOT NULL,
 source_page_id CHAR(36) NOT NULL,
 match_method VARCHAR(32) NOT NULL DEFAULT 'keyword_candidate',
 PRIMARY KEY(topic_id,source_page_id),
 FOREIGN KEY(topic_id) REFERENCES study_topics(id),
 FOREIGN KEY(source_page_id) REFERENCES source_pages(id)
);
ALTER TABLE memory_exercises ADD COLUMN topic_id VARCHAR(80) NULL, ADD INDEX idx_memory_topic(topic_id), ADD CONSTRAINT fk_memory_topic FOREIGN KEY(topic_id) REFERENCES study_topics(id);
