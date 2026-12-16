CREATE TABLE IF NOT EXISTS faq_proposals (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS faq_aliases (
  faq_id TEXT NOT NULL REFERENCES faqs(id) ON DELETE CASCADE,
  phrase TEXT NOT NULL,
  PRIMARY KEY (faq_id, phrase)
);
