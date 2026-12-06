CREATE TABLE IF NOT EXISTS exam_schedule_indexes (
  revision_id TEXT PRIMARY KEY REFERENCES revisions(id) ON DELETE CASCADE,
  complete INTEGER NOT NULL CHECK (complete IN (0,1)),
  page_count INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS exam_schedule_rows (
  revision_id TEXT NOT NULL REFERENCES exam_schedule_indexes(revision_id) ON DELETE CASCADE,
  row_number INTEGER NOT NULL,
  course TEXT NOT NULL,
  entry_json TEXT NOT NULL,
  PRIMARY KEY (revision_id,row_number)
);
CREATE INDEX IF NOT EXISTS exam_schedule_exact ON exam_schedule_rows(course,revision_id);
CREATE TABLE IF NOT EXISTS document_pages (
  revision_id TEXT NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
  page INTEGER NOT NULL,
  text TEXT NOT NULL,
  ocr INTEGER NOT NULL CHECK (ocr IN (0,1)),
  PRIMARY KEY (revision_id,page)
);
CREATE TABLE IF NOT EXISTS tuition_table_rows (
  chunk_id TEXT PRIMARY KEY REFERENCES chunks(id) ON DELETE CASCADE,
  revision_id TEXT NOT NULL REFERENCES revisions(id) ON DELETE CASCADE,
  major_code TEXT NOT NULL,
  major_name TEXT NOT NULL,
  credit_amount TEXT NOT NULL,
  semester_amount TEXT NOT NULL,
  notes TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tuition_table_exact ON tuition_table_rows(major_code,revision_id);
CREATE INDEX IF NOT EXISTS tuition_table_revision ON tuition_table_rows(revision_id);
