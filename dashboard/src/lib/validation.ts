import type { Doctor, Patient } from "../types/crm";

export class ValidationError extends Error {}
type Kind = "doctor" | "patient";
const common = { name: 200, gender: 20, phone: 50, photoUrl: 2_000_000 };
const fields = {
  doctor: { ...common, specialty: 200, department: 200, treatments: 0, floor: 100, room: 100, address: 500, shift: 200, availability: 30 },
  patient: { ...common, age: 0, visitType: 30, symptoms: 10000, treatmentRequested: 1000, assignedDoctorId: 100, status: 30, notes: 10000 },
};
const choices: Record<string, string[]> = {
  gender: ["Male", "Female", "Other"],
  availability: ["Available", "In Consultation", "Off Duty"],
  status: ["Waiting", "In Consultation", "Completed"],
  visitType: ["Walk-in", "Appointment", "Emergency"],
};

export function validateInput(kind: "doctor", input: unknown, partial?: boolean): Partial<Omit<Doctor, "id" | "createdAt">>;
export function validateInput(kind: "patient", input: unknown, partial?: boolean): Partial<Omit<Patient, "id" | "checkInTime" | "visitDate">>;
export function validateInput(kind: Kind, input: unknown, partial = false): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new ValidationError("Expected a JSON object.");
  const body = input as Record<string, unknown>;
  if (Object.keys(body).length === 0) throw new ValidationError("No fields supplied.");
  const allowed: Record<string, number> = fields[kind];
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!Object.prototype.hasOwnProperty.call(allowed, key)) throw new ValidationError(`Unknown or read-only field: ${key}`);
    if (key === "age") {
      if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 130) throw new ValidationError("Age must be an integer between 0 and 130.");
      result[key] = value;
    } else if (key === "treatments") {
      if (!Array.isArray(value) || value.length > 100 || value.some((v) => typeof v !== "string" || !v.trim() || v.length > 500)) throw new ValidationError("Treatments must be a list of up to 100 nonempty strings.");
      result[key] = value.map((v: string) => v.trim());
    } else {
      if (typeof value !== "string" || value.length > allowed[key]) throw new ValidationError(`Invalid ${key}.`);
      const clean = value.trim();
      if (choices[key] && !choices[key].includes(clean)) throw new ValidationError(`Invalid ${key}.`);
      if (["name", "specialty", "assignedDoctorId"].includes(key) && !clean) throw new ValidationError(`${key} cannot be empty.`);
      if (key === "photoUrl" && clean && !/^\/(?!\/)/.test(clean) && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(clean)) throw new ValidationError("Photo must be a local path or a JPEG, PNG, or WebP upload.");
      result[key] = clean;
    }
  }
  if (!partial) {
    for (const key of kind === "doctor" ? ["name", "specialty"] : ["name", "assignedDoctorId"]) {
      if (!result[key]) throw new ValidationError(`${key} is required.`);
    }
  }
  return result;
}
