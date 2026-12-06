"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { AdminUser, Doctor, Patient, PatientStatus } from "@/types/crm";
import { INITIAL_DOCTORS, INITIAL_PATIENTS } from "@/lib/seed-data";



interface CrmContextValue {
  admin: AdminUser | null;
  isReady: boolean;
  dbConnected: boolean;
  dbError: string | null;
  refreshData: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  doctors: Doctor[];
  addDoctor: (doctor: Omit<Doctor, "id" | "createdAt">) => Promise<Doctor>;
  updateDoctor: (
    id: string,
    updates: Partial<Omit<Doctor, "id" | "createdAt">>
  ) => Promise<void>;
  removeDoctor: (id: string) => Promise<void>;
  patients: Patient[];
  addPatient: (
    patient: Omit<Patient, "id" | "checkInTime" | "visitDate">
  ) => Promise<Patient>;
  updatePatient: (
    id: string,
    updates: Partial<Omit<Patient, "id">>
  ) => Promise<void>;
  updatePatientStatus: (id: string, status: PatientStatus) => Promise<void>;
  removePatient: (id: string) => Promise<void>;
}

const CrmContext = createContext<CrmContextValue | null>(null);

export function CrmProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [doctors, setDoctors] = useState<Doctor[]>(INITIAL_DOCTORS);
  const [patients, setPatients] = useState<Patient[]>(INITIAL_PATIENTS);
  const [isReady, setIsReady] = useState(false);
  const [dbConnected, setDbConnected] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    try {
      const [docRes, ptRes] = await Promise.all([
        fetch("/api/doctors", { cache: "no-store" }),
        fetch("/api/patients", { cache: "no-store" }),
      ]);

      if (docRes.status === 401 || ptRes.status === 401 || docRes.status === 403 || ptRes.status === 403) {
        setAdmin(null); setPatients([]); setDoctors([]);
        return;
      }
      if (!docRes.ok || !ptRes.ok) {
        const errBody = !docRes.ok
          ? await docRes.json().catch(() => ({}))
          : await ptRes.json().catch(() => ({}));
        throw new Error(
          errBody.error || "Unable to connect to database."
        );
      }

      const docData = await docRes.json();
      const ptData = await ptRes.json();

      setDoctors(docData.doctors ?? []);
      setPatients(ptData.patients ?? []);
      setDbConnected(true);
      setDbError(null);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Database connection unavailable.";
      setDbConnected(false);
      setDbError(message);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6000);
    void fetch("/api/auth/session", { cache: "no-store", signal: controller.signal }).then(async response => {
      const data = response.ok ? await response.json() : {};
      if (active) setAdmin(data.admin ?? null);
    }).catch(() => {}).finally(() => {
      window.clearTimeout(timer);
      if (active) setIsReady(true);
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!admin) return;
    void refreshData();
    const intervalId = setInterval(() => { void refreshData(); }, 30000);
    return () => clearInterval(intervalId);
  }, [admin, refreshData]);

  const signIn = async (email: string, password: string) => {
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const data = await response.json();
      if (!response.ok) return { ok: false, error: data.error || "Unable to sign in." };
      setAdmin(data.admin);
      return { ok: true };
    } catch { return { ok: false, error: "Unable to reach the sign-in service. Please retry." }; }
  };

  const signOut = useCallback(async () => {
    const response = await fetch("/api/auth/session", { method: "DELETE" });
    if (!response.ok) throw new Error("Unable to sign out. Please retry.");
    setAdmin(null);
    setPatients([]);
    setDoctors([]);
    localStorage.removeItem("meddesk_admin_session");
  }, []);

  const addDoctor = async (input: Omit<Doctor, "id" | "createdAt">) => {
    const res = await fetch("/api/doctors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (res.ok) {
      const data = await res.json();
      setDoctors((prev) => [data.doctor, ...prev]);
      setDbConnected(true);
      setDbError(null);
      return data.doctor as Doctor;
    }

    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to save doctor to the database.");
  };

  const updateDoctor = async (
    id: string,
    updates: Partial<Omit<Doctor, "id" | "createdAt">>
  ) => {
    const res = await fetch(`/api/doctors/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });

    if (res.ok) {
      const data = await res.json();
      setDoctors((prev) =>
        prev.map((doc) => (doc.id === id ? data.doctor : doc))
      );
      return;
    }

    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to update doctor in SQLite.");
  };

  const removeDoctor = async (id: string) => {
    const res = await fetch(`/api/doctors/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });

    if (res.ok) {
      setDoctors((prev) => prev.filter((doc) => doc.id !== id));
      return;
    }

    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to remove doctor from the database.");
  };

  const addPatient = async (
    input: Omit<Patient, "id" | "checkInTime" | "visitDate">
  ) => {
    const res = await fetch("/api/patients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });

    if (res.ok) {
      const data = await res.json();
      setPatients((prev) => [data.patient, ...prev]);
      setDbConnected(true);
      setDbError(null);
      return data.patient as Patient;
    }

    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to save patient to the database.");
  };

  const updatePatient = async (
    id: string,
    updates: Partial<Omit<Patient, "id">>
  ) => {
    const res = await fetch(`/api/patients/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });

    if (res.ok) {
      const data = await res.json();
      setPatients((prev) =>
        prev.map((pt) => (pt.id === id ? data.patient : pt))
      );
      return;
    }

    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to update patient in SQLite.");
  };

  const updatePatientStatus = async (id: string, status: PatientStatus) => {
    await updatePatient(id, { status });
  };

  const removePatient = async (id: string) => {
    const res = await fetch(`/api/patients/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });

    if (res.ok) {
      setPatients((prev) => prev.filter((pt) => pt.id !== id));
      return;
    }

    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || "Failed to remove patient from the database.");
  };

  return (
    <CrmContext.Provider
      value={{
        admin,
        isReady,
        dbConnected,
        dbError,
        refreshData,
        signIn,
        signOut,
        doctors,
        addDoctor,
        updateDoctor,
        removeDoctor,
        patients,
        addPatient,
        updatePatient,
        updatePatientStatus,
        removePatient,
      }}
    >
      {children}
    </CrmContext.Provider>
  );
}

export function useCrm() {
  const ctx = useContext(CrmContext);
  if (!ctx) {
    throw new Error("useCrm must be used within a CrmProvider");
  }
  return ctx;
}
