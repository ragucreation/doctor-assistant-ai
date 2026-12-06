export type DoctorAvailability = "Available" | "In Consultation" | "Off Duty";

export interface Doctor {
  id: string;
  name: string;
  gender: "Male" | "Female" | "Other";
  specialty: string;
  department: string;
  treatments: string[];
  floor?: string;
  room: string;
  address?: string;
  phone: string;
  shift: string;
  availability: DoctorAvailability;
  photoUrl: string;
  createdAt: string;
}

export type PatientStatus = "Waiting" | "In Consultation" | "Completed";
export type VisitType = "Walk-in" | "Appointment" | "Emergency";

export interface Patient {
  id: string;
  name: string;
  age: number;
  gender: "Male" | "Female" | "Other";
  phone: string;
  visitType: VisitType;
  symptoms: string;
  treatmentRequested: string;
  assignedDoctorId: string;
  status: PatientStatus;
  checkInTime: string;
  visitDate: string; // YYYY-MM-DD
  notes?: string;
  photoUrl?: string;
}

export interface AdminUser {
  email: string;
  name: string;
  role: string;
}
