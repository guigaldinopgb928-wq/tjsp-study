-- Corrige a idempotência do staging quando booklet_version é NULL.
-- MySQL permite múltiplos NULL em uma chave UNIQUE; preservamos um registro por chave natural.
DELETE s1 FROM staging_question_candidates s1
INNER JOIN staging_question_candidates s2
  ON s1.source_file_id = s2.source_file_id
 AND s1.source_year <=> s2.source_year
 AND s1.question_number <=> s2.question_number
 AND s1.booklet_version <=> s2.booklet_version
 AND s1.id > s2.id;
