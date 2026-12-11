// Legacy command retained for compatibility. Unreviewed staging candidates must
// never be promoted based only on a parsable A-E segment or a candidate key.
// The replacement requires original PDF hashes, complete page images, and the
// independently checked answer-source manifest before touching the database.
await import('./import-private-materials.mjs');
