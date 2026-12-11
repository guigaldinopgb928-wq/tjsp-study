export const questionClassificationsSql = `
  SELECT r.question_id, CONCAT('topic:', t.id) AS id, t.name, dis.id AS discipline_id, dis.name AS discipline, 'topic' AS classification_level
  FROM question_topic_reviews r JOIN questions rq ON rq.id = r.question_id AND rq.topic_id = r.topic_id
  JOIN topics t ON t.id = r.topic_id JOIN disciplines dis ON dis.id = t.discipline_id
  UNION ALL
  SELECT s.question_id, CONCAT('discipline:', dis.id) AS id, dis.name, dis.id AS discipline_id, dis.name AS discipline, 'discipline' AS classification_level
  FROM question_section_classifications s JOIN disciplines dis ON dis.id = s.discipline_id
  JOIN questions sq ON sq.id = s.question_id JOIN exam_books se ON se.id = sq.exam_id AND se.source_document_id = s.source_document_id
  JOIN source_assets sa ON sa.document_id = s.source_document_id AND sa.sha256 = s.source_sha256
  JOIN source_pages sp ON sp.id = s.heading_page_id AND sp.document_id = s.source_document_id AND sp.text_sha256 = s.heading_text_sha256
  WHERE NOT EXISTS (SELECT 1 FROM question_topic_reviews sr WHERE sr.question_id = sq.id AND sr.topic_id = sq.topic_id)
`;
