import * as local from "./db-sqlite";
import * as cloud from "./db-postgres";
function backend() {
 if (process.env.DATABASE_URL) return cloud;
 if (process.env.VERCEL) throw new Error("Cloud database is not configured.");
 return local;
}
export const getDb = local.getDb;
export async function ensureSchema() { await backend().ensureSchema(); }
export async function checkDatabase() {
 await ensureSchema();
 if (process.env.DATABASE_URL) await cloud.checkDatabase();
 else local.getDb().prepare("SELECT id FROM doctors LIMIT 1").get();
 return process.env.DATABASE_URL ? "postgresql" : "sqlite";
}
export async function listDoctors(...args: Parameters<typeof local.listDoctors>): ReturnType<typeof local.listDoctors> {
 return backend().listDoctors(...args);
}
export async function createDoctor(...args: Parameters<typeof local.createDoctor>): ReturnType<typeof local.createDoctor> {
 return backend().createDoctor(...args);
}
export async function updateDoctorById(...args: Parameters<typeof local.updateDoctorById>): ReturnType<typeof local.updateDoctorById> {
 return backend().updateDoctorById(...args);
}
export async function deleteDoctorById(...args: Parameters<typeof local.deleteDoctorById>): ReturnType<typeof local.deleteDoctorById> {
 return backend().deleteDoctorById(...args);
}
export async function listPatients(...args: Parameters<typeof local.listPatients>): ReturnType<typeof local.listPatients> {
 return backend().listPatients(...args);
}
export async function createPatient(...args: Parameters<typeof local.createPatient>): ReturnType<typeof local.createPatient> {
 return backend().createPatient(...args);
}
export async function updatePatientById(...args: Parameters<typeof local.updatePatientById>): ReturnType<typeof local.updatePatientById> {
 return backend().updatePatientById(...args);
}
export async function deletePatientById(...args: Parameters<typeof local.deletePatientById>): ReturnType<typeof local.deletePatientById> {
 return backend().deletePatientById(...args);
}
