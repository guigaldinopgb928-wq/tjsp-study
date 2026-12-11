CREATE TABLE IF NOT EXISTS question_section_classifications (
  question_id CHAR(36) NOT NULL PRIMARY KEY,
  discipline_id CHAR(36) NOT NULL,
  source_document_id CHAR(36) NOT NULL,
  heading_page_id CHAR(36) NOT NULL,
  source_sha256 CHAR(64) NOT NULL,
  heading_text_sha256 CHAR(64) NOT NULL,
  evidence_json JSON NOT NULL,
  method VARCHAR(120) NOT NULL,
  imported_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_section_question FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  CONSTRAINT fk_section_discipline FOREIGN KEY (discipline_id) REFERENCES disciplines(id),
  CONSTRAINT fk_section_source FOREIGN KEY (source_document_id) REFERENCES source_documents(id),
  CONSTRAINT fk_section_heading FOREIGN KEY (heading_page_id) REFERENCES source_pages(id)
);
