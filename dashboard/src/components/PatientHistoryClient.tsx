"use client";

import Image from "next/image";

import React, { useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Calendar,
  Clock,
  Phone,
  Stethoscope,
  User,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import { PatientStatus, VisitType } from "@/types/crm";

export function PatientHistoryClient({ patientId }: { patientId: string }) {
  const { patients, doctors } = useCrm();

  const doctorById = useMemo(
    () => new Map(doctors.map((d) => [d.id, d])),
    [doctors]
  );

  const currentPatient = useMemo(
    () => patients.find((p) => p.id === patientId) ?? null,
    [patients, patientId]
  );

  const visitHistory = useMemo(() => {
    if (!currentPatient) return [];
    const targetName = currentPatient.name.trim().toLowerCase();
    return patients
      .filter(
        (p) =>
          p.id === currentPatient.id ||
          p.name.trim().toLowerCase() === targetName
      )
      .sort((a, b) => {
        const dCmp = b.visitDate.localeCompare(a.visitDate);
        if (dCmp !== 0) return dCmp;
        return b.id.localeCompare(a.id);
      });
  }, [patients, currentPatient]);

  const statusBadge = (status: PatientStatus) => {
    switch (status) {
      case "Waiting":
        return "bg-amber-50 text-amber-800 border-amber-200";
      case "In Consultation":
        return "bg-sky-50 text-sky-800 border-sky-200";
      case "Completed":
        return "bg-emerald-50 text-emerald-800 border-emerald-200";
    }
  };

  const visitBadge = (type: VisitType) => {
    switch (type) {
      case "Emergency":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "Appointment":
        return "bg-teal-50 text-teal-800 border-teal-200";
      case "Walk-in":
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  if (!currentPatient) {
    return (
      <div className="space-y-6">
        <Link
          href="/dashboard/patients"
          className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-800"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Patient CRM
        </Link>
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
          Patient record <span className="font-mono">{patientId}</span> not
          found.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/dashboard/patients"
          className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:text-teal-800"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Patient CRM
        </Link>
      </div>

      {/* Patient Profile Summary Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
        <div className="flex items-center gap-4">
          {currentPatient.photoUrl ? (
            <Image width={96} height={96} unoptimized
              src={currentPatient.photoUrl}
              alt={currentPatient.name}
              className="w-20 h-20 rounded-2xl object-cover border-2 border-teal-600/30 bg-slate-100 shrink-0"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center font-bold text-2xl shrink-0">
              {currentPatient.name.slice(0, 1).toUpperCase()}
            </div>
          )}

          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
                {currentPatient.name}
              </h1>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                {currentPatient.id}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-sm text-slate-600 mt-1.5">
              <span className="inline-flex items-center gap-1.5">
                <User className="w-4 h-4 text-slate-400" />
                {currentPatient.age} yrs · {currentPatient.gender}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs">
                <Phone className="w-3.5 h-3.5 text-slate-400" />
                {currentPatient.phone}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-teal-50 border border-teal-200 px-5 py-3 text-center shrink-0">
          <div className="text-2xl font-bold text-teal-800">
            {visitHistory.length}
          </div>
          <div className="text-xs font-semibold uppercase tracking-wider text-teal-700">
            Total {visitHistory.length === 1 ? "Visit" : "Visits"}
          </div>
        </div>
      </div>

      {/* Visit History List */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Visit History ({visitHistory.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All recorded visits with date, check-in time, symptoms, and
              assigned doctor.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {visitHistory.map((visit, idx) => {
            const doc = doctorById.get(visit.assignedDoctorId);
            return (
              <div key={visit.id} className="p-5 hover:bg-slate-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-mono">
                      Visit #{visitHistory.length - idx} · {visit.id}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-800">
                      <Calendar className="w-4 h-4 text-teal-700" />
                      {visit.visitDate}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm font-mono text-slate-600">
                      <Clock className="w-4 h-4 text-slate-400" />
                      {visit.checkInTime}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded border ${visitBadge(
                        visit.visitType
                      )}`}
                    >
                      {visit.visitType}
                    </span>
                    <span
                      className={`text-xs font-medium px-2.5 py-0.5 rounded border ${statusBadge(
                        visit.status
                      )}`}
                    >
                      {visit.status}
                    </span>
                  </div>
                </div>

                <div className="text-sm text-slate-700">
                  <span className="font-semibold text-teal-800">
                    {visit.treatmentRequested}:
                  </span>{" "}
                  {visit.symptoms}
                  {visit.notes && (
                    <span className="ml-2 text-xs text-slate-500">
                      ({visit.notes})
                    </span>
                  )}
                </div>

                {doc && (
                  <div className="flex items-center gap-2.5 pt-2 border-t border-slate-100 text-xs text-slate-600">
                    <Image width={96} height={96} unoptimized
                      src={doc.photoUrl || "/doctors/DOC001.jpg"}
                      alt={doc.name}
                      className="w-7 h-7 rounded-full object-cover border border-slate-200"
                    />
                    <Stethoscope className="w-3.5 h-3.5 text-teal-700" />
                    <span className="font-semibold text-slate-800">
                      {doc.name}
                    </span>
                    <span>
                      · {doc.specialty} ·{" "}
                      {doc.floor ? `${doc.floor}, ` : ""}
                      {doc.room}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
