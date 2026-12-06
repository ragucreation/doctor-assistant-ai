-- MedDesk Hospital Reception CRM PostgreSQL Schema

CREATE TABLE IF NOT EXISTS doctors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
  specialty TEXT NOT NULL,
  department TEXT NOT NULL,
  treatments TEXT NOT NULL DEFAULT '[]',
  floor TEXT NOT NULL DEFAULT '1st Floor',
  room TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL,
  shift TEXT NOT NULL,
  availability TEXT NOT NULL CHECK (availability IN ('Available', 'In Consultation', 'Off Duty')),
  photo_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (CURRENT_DATE::text)
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  age INTEGER NOT NULL CHECK (age >= 0),
  gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
  phone TEXT NOT NULL,
  visit_type TEXT NOT NULL CHECK (visit_type IN ('Walk-in', 'Appointment', 'Emergency')),
  symptoms TEXT NOT NULL,
  treatment_requested TEXT NOT NULL,
  assigned_doctor_id TEXT REFERENCES doctors(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('Waiting', 'In Consultation', 'Completed')),
  check_in_time TEXT NOT NULL,
  visit_date TEXT NOT NULL DEFAULT (CURRENT_DATE::text),
  notes TEXT,
  photo_url TEXT NOT NULL DEFAULT '',
  face_vector BYTEA,
  created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP::text)
);

CREATE INDEX IF NOT EXISTS idx_patients_visit_date ON patients(visit_date);
CREATE INDEX IF NOT EXISTS idx_patients_doctor ON patients(assigned_doctor_id);
