"use client";

import React, { useState } from "react";
import { X, Stethoscope } from "lucide-react";
import { Doctor, Patient, PatientStatus, VisitType } from "@/types/crm";

interface PatientModalProps {
  open: boolean;
  onClose: () => void;
  doctors: Doctor[];
  initialPatient?: Patient | null;
  onSave: (data: {
    name: string;
    age: number;
    gender: "Male" | "Female" | "Other";
    phone: string;
    visitType: VisitType;
    symptoms: string;
    treatmentRequested: string;
    assignedDoctorId: string;
    status: PatientStatus;
    notes?: string;
  }) => unknown | Promise<unknown>;
}

export function PatientModal(props: PatientModalProps) {
  if (!props.open) return null;
  return (
    <PatientModalContent
      key={props.initialPatient?.id ?? "new"}
      {...props}
    />
  );
}

function PatientModalContent({
  onClose,
  doctors,
  initialPatient,
  onSave,
}: PatientModalProps) {
  const defaultDoc =
    doctors.find((d) => d.availability === "Available") ?? doctors[0];

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [name, setName] = useState(initialPatient?.name ?? "");
  const [age, setAge] = useState(
    initialPatient ? String(initialPatient.age) : "32"
  );
  const [gender, setGender] = useState<"Male" | "Female" | "Other">(
    initialPatient?.gender ?? "Female"
  );
  const [phone, setPhone] = useState(initialPatient?.phone ?? "");
  const [visitType, setVisitType] = useState<VisitType>(
    initialPatient?.visitType ?? "Walk-in"
  );
  const [symptoms, setSymptoms] = useState(initialPatient?.symptoms ?? "");
  const [assignedDoctorId, setAssignedDoctorId] = useState(
    initialPatient?.assignedDoctorId ?? defaultDoc?.id ?? ""
  );
  const [treatmentRequested, setTreatmentRequested] = useState(
    initialPatient?.treatmentRequested ?? defaultDoc?.treatments[0] ?? ""
  );
  const [status, setStatus] = useState<PatientStatus>(
    initialPatient?.status ?? "Waiting"
  );
  const [notes, setNotes] = useState(initialPatient?.notes ?? "");

  const selectedDoctor = doctors.find((d) => d.id === assignedDoctorId);

  const handleDoctorChange = (docId: string) => {
    setAssignedDoctorId(docId);
    const doc = doctors.find((d) => d.id === docId);
    if (doc && doc.treatments.length > 0 && !initialPatient) {
      setTreatmentRequested(doc.treatments[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !name.trim() || !assignedDoctorId) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({
        name: name.trim(),
        age: Math.max(0, parseInt(age, 10) || 0),
        gender,
        phone: phone.trim() || "Not provided",
        visitType,
        symptoms: symptoms.trim() || "General consultation",
        treatmentRequested:
          treatmentRequested.trim() ||
          selectedDoctor?.treatments[0] ||
          "General Consultation",
        assignedDoctorId,
        status,
        notes: notes.trim(),
      });
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to save patient.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {initialPatient
                ? "Edit Patient Record"
                : "Register Incoming Patient"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter patient intake details and assign an attending doctor.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
              disabled={saving}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-6">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Patient Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priya Sharma"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Age *
              </label>
              <input
                type="number"
                min={0}
                max={120}
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) =>
                  setGender(e.target.value as "Male" | "Female" | "Other")
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone Number *
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 019-2834"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Visit Type
              </label>
              <select
                value={visitType}
                onChange={(e) => setVisitType(e.target.value as VisitType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="Walk-in">Walk-in</option>
                <option value="Appointment">Appointment</option>
                <option value="Emergency">Emergency</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Queue Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as PatientStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="Waiting">Waiting</option>
                <option value="In Consultation">In Consultation</option>
                <option value="Completed">Completed</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Symptoms / Reason for Visit *
            </label>
            <input
              type="text"
              required
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="e.g. Fever since 2 days, mild chest discomfort, knee pain..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assign Doctor *
              </label>
              <select
                required
                value={assignedDoctorId}
                onChange={(e) => handleDoctorChange(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                {doctors.length === 0 && (
                  <option value="">
                    No doctors available — add a doctor first
                  </option>
                )}
                {doctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name} — {doc.specialty} ({doc.room}) [{doc.availability}
                    ]
                  </option>
                ))}
              </select>
            </div>

            {selectedDoctor && (
              <div className="text-xs text-slate-600 flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 font-medium text-teal-800">
                  <Stethoscope className="w-3.5 h-3.5" />
                  {selectedDoctor.department}
                </span>
                <span className="text-slate-300">|</span>
                <span>{selectedDoctor.room}</span>
                <span className="text-slate-300">|</span>
                <span>Shift: {selectedDoctor.shift}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Treatment Needed
              </label>
              <input
                type="text"
                value={treatmentRequested}
                onChange={(e) => setTreatmentRequested(e.target.value)}
                placeholder="Select a treatment below or type custom"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              {selectedDoctor && selectedDoctor.treatments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedDoctor.treatments.map((t) => {
                    const active = treatmentRequested === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTreatmentRequested(t)}
                        className={`text-xs px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                          active
                            ? "bg-teal-700 text-white border-teal-700"
                            : "bg-white text-slate-700 border-slate-200 hover:border-teal-600"
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Reception Notes (Optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Insurance note, wheelchair needed, accompanying family..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || doctors.length === 0}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {saving ? "Saving..." : initialPatient ? "Save Changes" : "Register Patient"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
