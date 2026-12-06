import fs from "node:fs";
import { randomUUID } from "node:crypto";
import { hospitalDate, hospitalTime } from "./hospital-time";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { INITIAL_DOCTORS, INITIAL_PATIENTS } from "@/lib/seed-data";
import { Doctor, Patient } from "@/types/crm";

const globalForSqlite = globalThis as unknown as {
  sqliteDb?: DatabaseSync;
  sqliteInitialized?: boolean;
};

export function getDb(): DatabaseSync {
  if (!globalForSqlite.sqliteDb) {
    const tmpPath = path.join("/tmp", "meddesk.db");
    const bundledPath = path.join(process.cwd(), "data", "meddesk.db");
    if (process.env.VERCEL && !process.env.MEDDESK_DB && !fs.existsSync(tmpPath) && fs.existsSync(bundledPath)) {
      fs.copyFileSync(bundledPath, tmpPath);
    }
    const defaultPath = process.env.VERCEL ? tmpPath : bundledPath;
    const dbPath = process.env.MEDDESK_DB || defaultPath;
    const dataDir = path.dirname(dbPath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec("PRAGMA busy_timeout = 30000;");
    globalForSqlite.sqliteDb = db;
  }
  return globalForSqlite.sqliteDb;
}

export async function ensureSchema(): Promise<void> {
  const db = getDb();
  if (globalForSqlite.sqliteInitialized) return;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(fs.readFileSync(path.join(process.cwd(), "db/schema.sql"), "utf8"));
    // Safe migration for existing meddesk.db without floor/address columns
    const docCols = db
      .prepare("PRAGMA table_info(doctors)")
      .all() as unknown as { name: string }[];
    const colNames = new Set(docCols.map((c) => c.name));
    if (!colNames.has("floor")) {
      db.exec("ALTER TABLE doctors ADD COLUMN floor TEXT NOT NULL DEFAULT '1st Floor';");
    }
    if (!colNames.has("address")) {
      db.exec("ALTER TABLE doctors ADD COLUMN address TEXT NOT NULL DEFAULT '';");
    }

    const ptCols = db
      .prepare("PRAGMA table_info(patients)")
      .all() as unknown as { name: string }[];
    const ptColNames = new Set(ptCols.map((c) => c.name));
    if (!ptColNames.has("photo_url")) {
      db.exec("ALTER TABLE patients ADD COLUMN photo_url TEXT NOT NULL DEFAULT '';");
    }
    if (!ptColNames.has("face_vector")) {
      db.exec("ALTER TABLE patients ADD COLUMN face_vector BLOB;");
    }

    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_patients_visit_date ON patients(visit_date);
      CREATE INDEX IF NOT EXISTS idx_patients_doctor ON patients(assigned_doctor_id);
    `);

    if (db.prepare("PRAGMA foreign_key_list(tokens)").all().length === 0) {
      db.exec(fs.readFileSync(path.join(process.cwd(), "db/migrate-tokens.sql"), "utf8"));
    }

    const countRow = db
      .prepare("SELECT COUNT(*) AS count FROM doctors")
      .get() as { count: number };

    if ((countRow?.count ?? 0) === 0) {
      const insertDoc = db.prepare(`
        INSERT OR IGNORE INTO doctors (id, name, gender, specialty, department, treatments, room, phone, shift, availability, photo_url, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const doc of INITIAL_DOCTORS) {
        insertDoc.run(
          doc.id,
          doc.name,
          doc.gender,
          doc.specialty,
          doc.department,
          JSON.stringify(doc.treatments),
          doc.room,
          doc.phone,
          doc.shift,
          doc.availability,
          doc.photoUrl,
          doc.createdAt
        );
      }

      const insertPt = db.prepare(`
        INSERT OR IGNORE INTO patients (id, name, age, gender, phone, visit_type, symptoms, treatment_requested, assigned_doctor_id, status, check_in_time, visit_date, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const pt of INITIAL_PATIENTS) {
        insertPt.run(
          pt.id,
          pt.name,
          pt.age,
          pt.gender,
          pt.phone,
          pt.visitType,
          pt.symptoms,
          pt.treatmentRequested,
          pt.assignedDoctorId,
          pt.status,
          pt.checkInTime,
          pt.visitDate,
          pt.notes ?? null
        );
      }
    }

    db.exec("COMMIT");
    globalForSqlite.sqliteInitialized = true;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

interface DoctorRow {
  id: string;
  name: string;
  gender: "Male" | "Female" | "Other";
  specialty: string;
  department: string;
  treatments: string;
  floor: string;
  room: string;
  address: string;
  phone: string;
  shift: string;
  availability: "Available" | "In Consultation" | "Off Duty";
  photo_url: string;
  created_at: string;
}

interface PatientRow {
  id: string;
  name: string;
  age: number;
  gender: "Male" | "Female" | "Other";
  phone: string;
  visit_type: "Walk-in" | "Appointment" | "Emergency";
  symptoms: string;
  treatment_requested: string;
  assigned_doctor_id: string | null;
  status: "Waiting" | "In Consultation" | "Completed";
  check_in_time: string;
  visit_date: string;
  notes: string | null;
  photo_url?: string;
}

function parseTreatments(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function mapDoctor(row: DoctorRow): Doctor {
  return {
    id: row.id,
    name: row.name,
    gender: row.gender,
    specialty: row.specialty,
    department: row.department,
    treatments: parseTreatments(row.treatments),
    floor: row.floor || "1st Floor",
    room: row.room,
    address: row.address || `${row.floor || "1st Floor"}, ${row.room}`,
    phone: row.phone,
    shift: row.shift,
    availability: row.availability,
    photoUrl: row.photo_url || "/doctors/DOC001.jpg",
    createdAt: String(row.created_at).slice(0, 10),
  };
}

function mapPatient(row: PatientRow): Patient {
  return {
    id: row.id,
    name: row.name,
    age: row.age,
    gender: row.gender,
    phone: row.phone,
    visitType: row.visit_type,
    symptoms: row.symptoms,
    treatmentRequested: row.treatment_requested,
    assignedDoctorId: row.assigned_doctor_id ?? "",
    status: row.status,
    checkInTime: row.check_in_time,
    visitDate: String(row.visit_date).slice(0, 10),
    notes: row.notes ?? undefined,
    photoUrl: row.photo_url || undefined,
  };
}

export async function listDoctors(): Promise<Doctor[]> {
  await ensureSchema();
  const rows = getDb()
    .prepare("SELECT * FROM doctors ORDER BY created_at DESC, id DESC")
    .all() as unknown as DoctorRow[];
  return rows.map(mapDoctor);
}

export async function createDoctor(
  input: Omit<Doctor, "id" | "createdAt">
): Promise<Doctor> {
  await ensureSchema();
  const db = getDb();
  const id = `DOC-${randomUUID()}`;
  const createdAt = hospitalDate();

  db.prepare(
    `INSERT INTO doctors (id, name, gender, specialty, department, treatments, floor, room, address, phone, shift, availability, photo_url, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.name,
    input.gender,
    input.specialty,
    input.department,
    JSON.stringify(input.treatments),
    input.floor || "1st Floor",
    input.room,
    input.address || `${input.floor || "1st Floor"}, ${input.room}`,
    input.phone,
    input.shift,
    input.availability,
    input.photoUrl || "/doctors/DOC001.jpg",
    createdAt
  );

  const row = db
    .prepare("SELECT * FROM doctors WHERE id = ?")
    .get(id) as unknown as DoctorRow;
  return mapDoctor(row);
}

export async function updateDoctorById(
  id: string,
  updates: Partial<Omit<Doctor, "id" | "createdAt">>
): Promise<Doctor | null> {
  await ensureSchema();
  const db = getDb();
  const currentRow = db
    .prepare("SELECT * FROM doctors WHERE id = ?")
    .get(id) as unknown as DoctorRow | undefined;
  if (!currentRow) return null;

  const current = mapDoctor(currentRow);
  const merged = { ...current, ...updates };

  db.prepare(
    `UPDATE doctors
     SET name=?, gender=?, specialty=?, department=?, treatments=?, floor=?, room=?, address=?, phone=?, shift=?, availability=?, photo_url=?
     WHERE id=?`
  ).run(
    merged.name,
    merged.gender,
    merged.specialty,
    merged.department,
    JSON.stringify(merged.treatments),
    merged.floor || "1st Floor",
    merged.room,
    merged.address || `${merged.floor || "1st Floor"}, ${merged.room}`,
    merged.phone,
    merged.shift,
    merged.availability,
    merged.photoUrl,
    id
  );

  const updated = db
    .prepare("SELECT * FROM doctors WHERE id = ?")
    .get(id) as unknown as DoctorRow;
  return mapDoctor(updated);
}

export async function deleteDoctorById(id: string): Promise<boolean> {
  await ensureSchema();
  const res = getDb().prepare("DELETE FROM doctors WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export async function listPatients(): Promise<Patient[]> {
  await ensureSchema();
  const rows = getDb()
    .prepare("SELECT * FROM patients ORDER BY created_at DESC, id DESC")
    .all() as unknown as PatientRow[];
  return rows.map(mapPatient);
}

export async function createPatient(
  input: Omit<Patient, "id" | "checkInTime" | "visitDate">
): Promise<Patient> {
  await ensureSchema();
  const db = getDb();
  const id = `PT-${randomUUID()}`;
  const now = new Date();
  const checkInTime = hospitalTime(now);
  const visitDate = hospitalDate(now);

  db.prepare(
    `INSERT INTO patients (id, name, age, gender, phone, visit_type, symptoms, treatment_requested, assigned_doctor_id, status, check_in_time, visit_date, notes, photo_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.name,
    input.age,
    input.gender,
    input.phone,
    input.visitType,
    input.symptoms,
    input.treatmentRequested,
    input.assignedDoctorId || null,
    input.status,
    checkInTime,
    visitDate,
    input.notes ?? null,
    input.photoUrl ?? ""
  );

  const row = db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get(id) as unknown as PatientRow;
  return mapPatient(row);
}

export async function updatePatientById(
  id: string,
  updates: Partial<Omit<Patient, "id">>
): Promise<Patient | null> {
  await ensureSchema();
  const db = getDb();
  const currentRow = db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get(id) as unknown as PatientRow | undefined;
  if (!currentRow) return null;

  const current = mapPatient(currentRow);
  const merged = { ...current, ...updates };

  db.prepare(
    `UPDATE patients
     SET name=?, age=?, gender=?, phone=?, visit_type=?, symptoms=?, treatment_requested=?, assigned_doctor_id=?, status=?, notes=?, photo_url=?
     WHERE id=?`
  ).run(
    merged.name,
    merged.age,
    merged.gender,
    merged.phone,
    merged.visitType,
    merged.symptoms,
    merged.treatmentRequested,
    merged.assignedDoctorId || null,
    merged.status,
    merged.notes ?? null,
    merged.photoUrl ?? "",
    id
  );

  const updated = db
    .prepare("SELECT * FROM patients WHERE id = ?")
    .get(id) as unknown as PatientRow;
  return mapPatient(updated);
}

export async function deletePatientById(id: string): Promise<boolean> {
  await ensureSchema();
  const res = getDb().prepare("DELETE FROM patients WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}
