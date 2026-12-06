-- Executed inside BEGIN IMMEDIATE by both applications, once for legacy tables.
CREATE TABLE IF NOT EXISTS tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  patient_id TEXT,
  doctor_id TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS token_orphans (
  token_id INTEGER PRIMARY KEY,
  token TEXT NOT NULL,
  patient_id TEXT,
  doctor_id TEXT,
  created_at TEXT NOT NULL,
  archived_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO token_orphans(token_id, token, patient_id, doctor_id, created_at)
SELECT t.id, t.token, t.patient_id, t.doctor_id, t.created_at FROM tokens t
LEFT JOIN patients p ON p.id=t.patient_id
LEFT JOIN doctors d ON d.id=t.doctor_id
WHERE (t.patient_id IS NOT NULL AND p.id IS NULL) OR (t.doctor_id IS NOT NULL AND d.id IS NULL);
CREATE TABLE tokens_migrated (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT NOT NULL,
  patient_id TEXT REFERENCES patients(id) ON DELETE SET NULL,
  doctor_id TEXT REFERENCES doctors(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
INSERT INTO tokens_migrated(id, token, patient_id, doctor_id, created_at)
SELECT t.id, t.token, p.id, d.id, t.created_at FROM tokens t
LEFT JOIN patients p ON p.id=t.patient_id
LEFT JOIN doctors d ON d.id=t.doctor_id;
DROP TABLE tokens;
ALTER TABLE tokens_migrated RENAME TO tokens;
CREATE INDEX idx_tokens_patient ON tokens(patient_id);
CREATE INDEX idx_tokens_doctor ON tokens(doctor_id);
