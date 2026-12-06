"use client";

import Image from "next/image";

import React, { useState } from "react";
import Link from "next/link";
import { hospitalDate } from "@/lib/hospital-time";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Stethoscope,
  UserPlus,
  Users,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import { PatientModal } from "@/components/PatientModal";
import { PatientStatus } from "@/types/crm";

export default function DashboardOverviewPage() {
  const { patients, doctors, addPatient, updatePatientStatus } = useCrm();
  const [modalOpen, setModalOpen] = useState(false);

  const today = hospitalDate();
  const todaysPatients = patients.filter((p) => p.visitDate === today);
  const waitingCount = patients.filter((p) => p.status === "Waiting").length;
  const consultingCount = patients.filter(
    (p) => p.status === "In Consultation"
  ).length;
  const completedCount = patients.filter(
    (p) => p.status === "Completed"
  ).length;
  const availableDoctors = doctors.filter(
    (d) => d.availability === "Available"
  ).length;

  const doctorById = new Map(doctors.map((d) => [d.id, d]));

  const doctorLoad = doctors.map((doc) => {
    const assigned = patients.filter((p) => p.assignedDoctorId === doc.id);
    const active = assigned.filter((p) => p.status !== "Completed").length;
    return {
      doctor: doc,
      total: assigned.length,
      active,
    };
  });

  const maxLoad = Math.max(1, ...doctorLoad.map((d) => d.total));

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

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Reception Overview
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Daily patient arrivals, active queue, and doctor assignments.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/doctors"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors"
          >
            <Stethoscope className="w-4 h-4 text-teal-700" />
            Manage Doctors
          </Link>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Register Patient
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Total Patients in CRM
            </span>
            <Users className="w-4 h-4 text-teal-700" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold text-slate-900 tabular-nums">
            {patients.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {todaysPatients.length} arrived today
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Waiting / In Consultation
            </span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold text-slate-900 tabular-nums">
            {waitingCount + consultingCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {waitingCount} waiting · {consultingCount} with doctor
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Completed Visits
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold text-slate-900 tabular-nums">
            {completedCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Discharged or checked out
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Doctors Available
            </span>
            <Stethoscope className="w-4 h-4 text-teal-700" />
          </div>
          <p className="mt-2.5 text-3xl font-semibold text-slate-900 tabular-nums">
            {availableDoctors}
            <span className="text-base font-normal text-slate-400">
              {" "}
              / {doctors.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Ready for patient assignment
          </p>
        </div>
      </div>

      {/* Main Grid: Recent Patient Arrivals + Doctor Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Patient Arrivals with Assigned Doctor */}
        <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Patient Arrivals
              </h2>
              <p className="text-xs text-slate-500">
                Patient intake queue with assigned doctor and treatment details
              </p>
            </div>
            <Link
              href="/dashboard/patients"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              Open Patient CRM
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Treatment</th>
                  <th className="py-3 px-4">Assigned Doctor</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {patients.slice(0, 6).map((pt) => {
                  const doc = doctorById.get(pt.assignedDoctorId);
                  return (
                    <tr key={pt.id} className="hover:bg-slate-50/60">
                      <td className="py-3.5 px-4 align-top">
                        <div className="flex items-center gap-2.5">
                          {pt.photoUrl ? (
                            <Image width={96} height={96} unoptimized
                              src={pt.photoUrl}
                              alt={pt.name}
                              className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center font-semibold text-xs shrink-0">
                              {pt.name.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <Link
                              href={`/dashboard/patients/${encodeURIComponent(pt.id)}`}
                              className="font-medium text-slate-900 hover:text-teal-700 hover:underline"
                            >
                              {pt.name}
                            </Link>
                            <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2">
                              <span className="font-mono">{pt.id}</span>
                              <span>·</span>
                              <span>
                                {pt.age}y, {pt.gender}
                              </span>
                              <span>·</span>
                              <span>{pt.checkInTime}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <div className="text-slate-800 font-medium text-xs">
                          {pt.treatmentRequested}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 line-clamp-1 max-w-[200px]">
                          {pt.symptoms}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        {doc ? (
                          <div className="flex items-center gap-2.5">
                            <Image width={96} height={96} unoptimized
                              src={doc.photoUrl || "/doctors/DOC001.jpg"}
                              alt={doc.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0"
                            />
                            <div>
                              <div className="font-medium text-slate-900 text-xs">
                                {doc.name}
                              </div>
                              <div className="text-xs text-teal-700 mt-0.5">
                                {doc.specialty} · {doc.room}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-xs text-rose-600">
                            Unassigned
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 align-top">
                        <select
                          aria-label={`Status for ${pt.name}`}
                          value={pt.status}
                          onChange={(e) =>
                            updatePatientStatus(
                              pt.id,
                              e.target.value as PatientStatus
                            )
                          }
                          className={`text-xs font-medium px-2.5 py-1 rounded-md border cursor-pointer focus:outline-none ${statusBadge(
                            pt.status
                          )}`}
                        >
                          <option value="Waiting">Waiting</option>
                          <option value="In Consultation">
                            In Consultation
                          </option>
                          <option value="Completed">Completed</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
                {patients.length === 0 && (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-10 text-center text-sm text-slate-500"
                    >
                      No patients registered yet. Click &ldquo;Register
                      Patient&rdquo; to add the first arrival.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Doctor Load & Availability */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Doctor Patient Load
              </h2>
              <p className="text-xs text-slate-500">
                Patients assigned per specialist
              </p>
            </div>
            <Link
              href="/dashboard/doctors"
              className="text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              All Doctors
            </Link>
          </div>

          <div className="space-y-4 flex-1">
            {doctorLoad.map(({ doctor, total, active }) => {
              const widthPct = Math.round((total / maxLoad) * 100);
              const dotColor =
                doctor.availability === "Available"
                  ? "bg-emerald-500"
                  : doctor.availability === "In Consultation"
                  ? "bg-amber-500"
                  : "bg-slate-400";
              return (
                <Link key={doctor.id} href={`/dashboard/doctors/${encodeURIComponent(doctor.id)}`} aria-label={`View patients treated by ${doctor.name}`} className="block space-y-1.5 rounded-lg p-2 -m-2 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Image width={96} height={96} unoptimized
                        src={doctor.photoUrl || "/doctors/DOC001.jpg"}
                        alt={doctor.name}
                        className="w-6 h-6 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`}
                      />
                      <span className="font-medium text-slate-900 truncate">
                        {doctor.name}
                      </span>
                    </div>
                    <span className="font-mono text-slate-600 shrink-0 ml-2">
                      {total} pts ({active} active)
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center justify-between">
                    <span>{doctor.specialty}</span>
                    <span>{doctor.room}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-teal-600 transition-all"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </Link>
              );
            })}
            {doctors.length === 0 && (
              <p className="text-xs text-slate-500 py-6 text-center">
                No doctors added yet.
              </p>
            )}
          </div>
        </div>
      </div>

      <PatientModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        doctors={doctors}
        onSave={(data) => addPatient(data)}
      />
    </div>
  );
}
