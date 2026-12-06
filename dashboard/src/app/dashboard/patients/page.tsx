"use client";

import Image from "next/image";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Pencil,
  Phone,
  Search,
  Stethoscope,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import { Patient, PatientStatus, VisitType } from "@/types/crm";
import { PatientModal } from "@/components/PatientModal";

export default function PatientCrmPage() {
  const {
    patients,
    doctors,
    addPatient,
    updatePatient,
    updatePatientStatus,
    removePatient,
  } = useCrm();

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | PatientStatus>("All");
  const [doctorFilter, setDoctorFilter] = useState<string>("All");
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);

  const doctorById = useMemo(
    () => new Map(doctors.map((d) => [d.id, d])),
    [doctors]
  );

  const filteredPatients = useMemo(() => {
    const q = query.trim().toLowerCase();
    return patients.filter((pt) => {
      if (statusFilter !== "All" && pt.status !== statusFilter) return false;
      if (doctorFilter !== "All" && pt.assignedDoctorId !== doctorFilter)
        return false;
      if (!q) return true;

      const doc = doctorById.get(pt.assignedDoctorId);
      return (
        pt.name.toLowerCase().includes(q) ||
        pt.id.toLowerCase().includes(q) ||
        pt.phone.toLowerCase().includes(q) ||
        pt.symptoms.toLowerCase().includes(q) ||
        pt.treatmentRequested.toLowerCase().includes(q) ||
        (doc &&
          (doc.name.toLowerCase().includes(q) ||
            doc.specialty.toLowerCase().includes(q)))
      );
    });
  }, [patients, query, statusFilter, doctorFilter, doctorById]);

  const visitBadge = (type: VisitType) => {
    switch (type) {
      case "Emergency":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "Appointment":
        return "bg-indigo-50 text-indigo-700 border-indigo-200";
      case "Walk-in":
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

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

  const handleOpenCreate = () => {
    setEditingPatient(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (pt: Patient) => {
    setEditingPatient(pt);
    setModalOpen(true);
  };

  const handleDelete = (pt: Patient) => {
    if (window.confirm(`Remove patient record for ${pt.name} (${pt.id})?`)) {
      removePatient(pt.id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Patient CRM
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            All registered patients with their symptoms, treatments, and
            assigned doctor details.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium transition-colors cursor-pointer self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          Register Patient
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patient name, ID, phone, treatment, or doctor..."
            className="w-full pl-10 pr-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
            {(["All", "Waiting", "In Consultation", "Completed"] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    statusFilter === st
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>

          <select
            aria-label="Filter by assigned doctor"
            value={doctorFilter}
            onChange={(e) => setDoctorFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          >
            <option value="All">All Doctors</option>
            {doctors.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.name} ({doc.specialty})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* CRM Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Patient Details</th>
                <th className="py-3.5 px-4">Visit & Symptoms</th>
                <th className="py-3.5 px-4">Assigned Doctor Details</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredPatients.map((pt) => {
                const doc = doctorById.get(pt.assignedDoctorId);
                return (
                  <tr
                    key={pt.id}
                    onClick={() => router.push(`/dashboard/patients/${encodeURIComponent(pt.id)}`)}
                    className="hover:bg-teal-50/40 cursor-pointer transition-colors"
                  >
                    <td className="py-4 px-4 align-top">
                      <div className="flex items-start gap-3">
                        {pt.photoUrl ? (
                          <Image width={96} height={96} unoptimized
                            src={pt.photoUrl}
                            alt={pt.name}
                            className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-full bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center font-semibold text-sm shrink-0">
                            {pt.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <Link
                              href={`/dashboard/patients/${encodeURIComponent(pt.id)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-semibold text-slate-900 hover:text-teal-700 hover:underline"
                            >
                              {pt.name}
                            </Link>
                            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                              {pt.id}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 mt-1">
                            {pt.age} yrs · {pt.gender}
                          </div>
                          <div className="text-xs text-slate-500 mt-1 inline-flex items-center gap-1 font-mono">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {pt.phone}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4 align-top max-w-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded border ${visitBadge(
                            pt.visitType
                          )}`}
                        >
                          {pt.visitType}
                        </span>
                        <span className="text-xs text-slate-400 font-mono">
                          {pt.checkInTime}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-teal-800 mt-1.5">
                        Treatment: {pt.treatmentRequested}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        {pt.symptoms}
                      </p>
                    </td>

                    <td className="py-4 px-4 align-top">
                      {doc ? (
                        <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-2.5 max-w-xs flex items-center gap-2.5">
                          <Image width={96} height={96} unoptimized
                            src={doc.photoUrl || "/doctors/DOC001.jpg"}
                            alt={doc.name}
                            className="w-9 h-9 rounded-full object-cover border border-slate-200 bg-slate-100 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-medium text-slate-900 text-xs truncate">
                              <Stethoscope className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                              <span className="truncate">{doc.name}</span>
                            </div>
                            <div className="text-xs text-teal-700 font-medium mt-0.5 truncate">
                              {doc.specialty} · {doc.department}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {doc.room} · {doc.availability}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-rose-600 font-medium">
                          Doctor removed — please reassign
                        </span>
                      )}
                    </td>

                    <td
                      className="py-4 px-4 align-top"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <select
                        aria-label={`Status for ${pt.name}`}
                        value={pt.status}
                        onChange={(e) =>
                          updatePatientStatus(
                            pt.id,
                            e.target.value as PatientStatus
                          )
                        }
                        className={`text-xs font-medium px-2.5 py-1.5 rounded-md border cursor-pointer focus:outline-none ${statusBadge(
                          pt.status
                        )}`}
                      >
                        <option value="Waiting">Waiting</option>
                        <option value="In Consultation">In Consultation</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </td>

                    <td
                      className="py-4 px-4 align-top text-right"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(pt)}
                          aria-label={`Edit ${pt.name}`}
                          className="p-2 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(pt)}
                          aria-label={`Delete ${pt.name}`}
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredPatients.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-12 text-center text-sm text-slate-500"
                  >
                    No matching patient records found. Try clearing your filters
                    or register a new patient.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PatientModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        doctors={doctors}
        initialPatient={editingPatient}
        onSave={(data) => {
          if (editingPatient) {
            return updatePatient(editingPatient.id, data);
          } else {
            return addPatient(data);
          }
        }}
      />
    </div>
  );
}
