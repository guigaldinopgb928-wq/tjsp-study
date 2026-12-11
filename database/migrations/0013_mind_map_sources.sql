-- Keep the passages used to generate a map, so reopening preserves its evidence.
ALTER TABLE mind_maps
  ADD COLUMN source_text LONGTEXT NULL,
  ADD COLUMN citations_json JSON NULL,
  ADD COLUMN model_id VARCHAR(120) NULL;
