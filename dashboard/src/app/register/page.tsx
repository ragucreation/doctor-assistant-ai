"use client";

import Image from "next/image";

import React, { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  MapPin,
  Phone,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import { Patient, VisitType } from "@/types/crm";

export default function PatientRegistrationPortalPage() {
  const { doctors, addPatient, dbConnected } = useCrm();

  const defaultDoc =
    doctors.find((d) => d.availability === "Available") ?? doctors[0];

  const [name, setName] = useState("");
  const [age, setAge] = useState("");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">("Female");
  const [phone, setPhone] = useState("");
  const [visitType, setVisitType] = useState<VisitType>("Walk-in");
  const [symptoms, setSymptoms] = useState("");
  const [selectedDoctorId, setSelectedDoctorId] = useState(
    defaultDoc?.id ?? ""
  );
  const [treatmentRequested, setTreatmentRequested] = useState(
    defaultDoc?.treatments[0] ?? ""
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedPatient, setConfirmedPatient] = useState<Patient | null>(
    null
  );

  const effectiveDoctorId =
    selectedDoctorId ||
    doctors.find((d) => d.availability === "Available")?.id ||
    doctors[0]?.id ||
    "";

  const selectedDoctor = doctors.find((d) => d.id === effectiveDoctorId);

  const handleSelectDoctor = (docId: string) => {
    setSelectedDoctorId(docId);
    const doc = doctors.find((d) => d.id === docId);
    if (doc && doc.treatments.length > 0) {
      setTreatmentRequested(doc.treatments[0]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !effectiveDoctorId) {
      setError("Please enter your full name and select a doctor.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await addPatient({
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
        assignedDoctorId: effectiveDoctorId,
        status: "Waiting",
        notes: notes.trim() || undefined,
      });
      setConfirmedPatient(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not submit registration. Make sure SQLite is running."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setName("");
    setAge("");
    setPhone("");
    setSymptoms("");
    setNotes("");
    setConfirmedPatient(null);
    setError(null);
  };

  const confirmedDoctor = confirmedPatient
    ? doctors.find((d) => d.id === confirmedPatient.assignedDoctorId)
    : null;

  return (
    <div className="min-h-screen bg-[#F4F7F9] flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Image width={96} height={96} unoptimized
              src="/logo.png"
              alt="Sunrise Hospital"
              className="h-10 w-auto object-contain"
            />
            <span className="hidden sm:inline-block text-xs text-slate-500 border-l border-slate-200 pl-3">
              Patient Registration Portal
            </span>
          </div>

          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-teal-700 px-3 py-1.5 rounded-lg border border-slate-200 hover:border-teal-600 bg-white transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Reception Admin Sign In
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8">
        {confirmedPatient ? (
          <div className="max-w-xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="mt-4 text-2xl font-semibold text-slate-900">
              Registration Confirmed
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Your details have been sent to the hospital reception CRM. Please
              wait in the reception lounge until your name is called.
            </p>

            <div className="mt-6 rounded-xl bg-slate-50 border border-slate-200 p-5 text-left space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <div>
                  <p className="text-xs text-slate-500">Patient Name</p>
                  <p className="text-base font-semibold text-slate-900">
                    {confirmedPatient.name}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Ticket ID</p>
                  <p className="font-mono text-sm font-semibold text-teal-800 bg-teal-50 px-2.5 py-0.5 rounded border border-teal-200">
                    {confirmedPatient.id}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-slate-500">Check-In Time</span>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {confirmedPatient.checkInTime}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Treatment</span>
                  <p className="font-medium text-slate-900 mt-0.5">
                    {confirmedPatient.treatmentRequested}
                  </p>
                </div>
              </div>

              {confirmedDoctor && (
                <div className="pt-3 border-t border-slate-200 flex items-center gap-3">
                  <Image width={96} height={96} unoptimized
                    src={confirmedDoctor.photoUrl || "/doctors/DOC001.jpg"}
                    alt={confirmedDoctor.name}
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0"
                  />
                  <div>
                    <p className="text-xs text-slate-500">Assigned Doctor</p>
                    <p className="text-sm font-semibold text-slate-900">
                      {confirmedDoctor.name}
                    </p>
                    <p className="text-xs text-teal-700">
                      {confirmedDoctor.specialty} · {confirmedDoctor.room}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              Register Another Patient
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
                Patient Check-In & Registration
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                Fill out your details and select your preferred doctor or
                treatment. Your registration goes directly to the reception CRM.
              </p>
            </div>

            {!dbConnected && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                SQLite database is currently unavailable. Check server permissions
                for <code className="font-mono bg-amber-100 px-1 rounded">data/meddesk.db</code>.
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              {/* Left: Patient Info */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
                <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
                  1. Patient Information
                </h2>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700"
                  >
                    {error}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                  <div className="sm:col-span-6">
                    <label
                      htmlFor="pt-name"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Full Name *
                    </label>
                    <input
                      id="pt-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Aarav Mehta"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="pt-age"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Age *
                    </label>
                    <input
                      id="pt-age"
                      type="number"
                      min={0}
                      max={120}
                      required
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      placeholder="32"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label
                      htmlFor="pt-gender"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Gender
                    </label>
                    <select
                      id="pt-gender"
                      value={gender}
                      onChange={(e) =>
                        setGender(e.target.value as "Male" | "Female" | "Other")
                      }
                      className="w-full px-3 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    >
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="pt-phone"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Phone Number *
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        id="pt-phone"
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+1 (555) 019-2834"
                        className="w-full pl-9 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="pt-visit-type"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Visit Type
                    </label>
                    <select
                      id="pt-visit-type"
                      value={visitType}
                      onChange={(e) =>
                        setVisitType(e.target.value as VisitType)
                      }
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                    >
                      <option value="Walk-in">Walk-in</option>
                      <option value="Appointment">Appointment</option>
                      <option value="Emergency">Emergency</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="pt-symptoms"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Symptoms / Reason for Visit *
                  </label>
                  <textarea
                    id="pt-symptoms"
                    rows={3}
                    required
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    placeholder="Describe your symptoms or reason for visiting today..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pt-treatment"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Treatment Needed
                  </label>
                  <input
                    id="pt-treatment"
                    type="text"
                    value={treatmentRequested}
                    onChange={(e) => setTreatmentRequested(e.target.value)}
                    placeholder="Select a treatment from your chosen doctor or type here"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                  {selectedDoctor && selectedDoctor.treatments.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selectedDoctor.treatments.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTreatmentRequested(t)}
                          className={`text-xs px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                            treatmentRequested === t
                              ? "bg-teal-700 text-white border-teal-700"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:border-teal-600"
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="pt-notes"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Additional Notes (Optional)
                  </label>
                  <input
                    id="pt-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Allergies, wheelchair assistance, insurance..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
                  />
                </div>
              </div>

              {/* Right: Choose Doctor with Photos */}
              <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <h2 className="text-base font-semibold text-slate-900 border-b border-slate-100 pb-3">
                    2. Select Attending Doctor
                  </h2>

                  <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                    {doctors.map((doc) => {
                      const selected = doc.id === effectiveDoctorId;
                      return (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => handleSelectDoctor(doc.id)}
                          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                            selected
                              ? "border-teal-700 bg-teal-50/50 ring-1 ring-teal-700"
                              : "border-slate-200 hover:border-slate-300 bg-white"
                          }`}
                        >
                          <Image width={96} height={96} unoptimized
                            src={doc.photoUrl || "/doctors/DOC001.jpg"}
                            alt={doc.name}
                            className="w-12 h-12 rounded-full object-cover border border-slate-200 shrink-0 bg-slate-100"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {doc.name}
                              </p>
                              <span
                                className={`text-[10px] font-medium px-2 py-0.5 rounded-full border shrink-0 ${
                                  doc.availability === "Available"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : doc.availability === "In Consultation"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                                }`}
                              >
                                {doc.availability}
                              </span>
                            </div>
                            <p className="text-xs text-teal-700 font-medium flex items-center gap-1 mt-0.5">
                              <Stethoscope className="w-3 h-3 shrink-0" />
                              {doc.specialty}
                            </p>
                            <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              {doc.room} · {doc.treatments.slice(0, 2).join(", ")}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || doctors.length === 0}
                  className="w-full py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {submitting
                    ? "Submitting Registration..."
                    : "Complete Patient Registration"}
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
