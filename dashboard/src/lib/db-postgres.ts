import { neon } from "@neondatabase/serverless";
import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { INITIAL_DOCTORS } from "./seed-data";
import { hospitalDate, hospitalTime } from "./hospital-time";
import type { Doctor, Patient } from "@/types/crm";

function sql() {
  if (!process.env.DATABASE_URL) throw new Error("Cloud database is not configured.");
  return neon(process.env.DATABASE_URL);
}
let initializing: Promise<void> | undefined;
export function ensureSchema(): Promise<void> {
  if (!initializing) initializing = initialize().catch(error => { initializing = undefined; throw error; });
  return initializing;
}
async function initialize() {
  const query = sql();
  const statements = readFileSync(path.join(process.cwd(), "db/schema-postgres.sql"), "utf8")
    .split(";").map(s => s.trim()).filter(Boolean);
  await query.transaction([
    query.query("SELECT pg_advisory_xact_lock(7412042)"),
    ...statements.map(statement => query.query(statement)),
    // Seed only the directory, never local patient records.
    ...INITIAL_DOCTORS.map(doctor => {
      const row = doctorValues({ ...doctor, floor: doctor.floor || "1st Floor", address: doctor.address || "" });
      return query.query(`INSERT INTO doctors (${Object.keys(row).join(",")}) VALUES (${Object.keys(row).map((_, i) => `$${i + 1}`).join(",")}) ON CONFLICT (id) DO NOTHING`, Object.values(row));
    }),
  ]);
}
export async function checkDatabase() { await sql().query("SELECT id FROM doctors LIMIT 1"); }

const doctorColumns: Record<string, string> = { id: "id", name: "name", gender: "gender", specialty: "specialty", department: "department", treatments: "treatments", floor: "floor", room: "room", address: "address", phone: "phone", shift: "shift", availability: "availability", photoUrl: "photo_url", createdAt: "created_at" };
const patientColumns: Record<string, string> = { id: "id", name: "name", age: "age", gender: "gender", phone: "phone", visitType: "visit_type", symptoms: "symptoms", treatmentRequested: "treatment_requested", assignedDoctorId: "assigned_doctor_id", status: "status", checkInTime: "check_in_time", visitDate: "visit_date", notes: "notes", photoUrl: "photo_url" };
function values(input: object, columns: Record<string, string>) {
  return Object.fromEntries(Object.entries(input).filter(([key, value]) => key in columns && value !== undefined).map(([key, value]) => [columns[key], key === "treatments" ? JSON.stringify(value) : key === "assignedDoctorId" && !value ? null : value]));
}
function doctorValues(input: object) { return values(input, doctorColumns); }
function mapRow(row: Record<string, unknown>, columns: Record<string, string>) {
  return Object.fromEntries(Object.entries(columns).map(([key, column]) => [key, key === "treatments" ? JSON.parse(String(row[column])) : key === "assignedDoctorId" ? row[column] || "" : row[column] ?? undefined]));
}
const mapDoctor = (row: Record<string, unknown>) => mapRow(row, doctorColumns) as unknown as Doctor;
const mapPatient = (row: Record<string, unknown>) => mapRow(row, patientColumns) as unknown as Patient;
async function list(table: "doctors" | "patients") {
  await ensureSchema();
  return sql().query(`SELECT * FROM ${table} ORDER BY created_at DESC, id DESC`);
}
async function insert(table: "doctors" | "patients", row: Record<string, unknown>) {
  await ensureSchema();
  const keys = Object.keys(row);
  const result = await sql().query(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(",")}) RETURNING *`, Object.values(row));
  return result[0];
}
async function update(table: "doctors" | "patients", id: string, row: Record<string, unknown>) {
  await ensureSchema();
  // Update just submitted columns: concurrent changes to other fields are preserved.
  const keys = Object.keys(row);
  const result = keys.length
    ? await sql().query(`UPDATE ${table} SET ${keys.map((key, i) => `${key}=$${i + 1}`).join(",")} WHERE id=$${keys.length + 1} RETURNING *`, [...Object.values(row), id])
    : await sql().query(`SELECT * FROM ${table} WHERE id=$1`, [id]);
  return result[0];
}
async function remove(table: "doctors" | "patients", id: string) {
  await ensureSchema();
  return (await sql().query(`DELETE FROM ${table} WHERE id=$1 RETURNING id`, [id])).length > 0;
}
export async function listDoctors(): Promise<Doctor[]> { return (await list("doctors")).map(mapDoctor); }
export async function listPatients(): Promise<Patient[]> { return (await list("patients")).map(mapPatient); }
export async function createDoctor(input: Omit<Doctor, "id" | "createdAt">): Promise<Doctor> {
  return mapDoctor(await insert("doctors", doctorValues({ ...input, id: `DOC-${randomUUID()}`, createdAt: hospitalDate(), floor: input.floor || "1st Floor", address: input.address || "" })));
}
export async function createPatient(input: Omit<Patient, "id" | "checkInTime" | "visitDate">): Promise<Patient> {
  const now = new Date();
  return mapPatient(await insert("patients", values({ ...input, id: `PT-${randomUUID()}`, checkInTime: hospitalTime(now), visitDate: hospitalDate(now) }, patientColumns)));
}
export async function updateDoctorById(id: string, input: Partial<Omit<Doctor, "id" | "createdAt">>): Promise<Doctor | null> {
  const row = await update("doctors", id, doctorValues(input));
  return row ? mapDoctor(row) : null;
}
export async function updatePatientById(id: string, input: Partial<Omit<Patient, "id">>): Promise<Patient | null> {
  const row = await update("patients", id, values(input, patientColumns));
  return row ? mapPatient(row) : null;
}
export const deleteDoctorById = (id: string) => remove("doctors", id);
export const deletePatientById = (id: string) => remove("patients", id);
