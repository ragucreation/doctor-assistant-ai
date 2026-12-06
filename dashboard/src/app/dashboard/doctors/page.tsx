"use client";

import Image from "next/image";
import Link from "next/link";

import React, { useMemo, useState } from "react";
import {
  Clock,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  Users,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import { Doctor, DoctorAvailability } from "@/types/crm";
import { DoctorModal } from "@/components/DoctorModal";

export default function DoctorsPage() {
  const { doctors, patients, addDoctor, updateDoctor, removeDoctor } = useCrm();

  const [query, setQuery] = useState("");
  const [availabilityFilter, setAvailabilityFilter] = useState<
    "All" | DoctorAvailability
  >("All");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);

  const patientCountByDoctor = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pt of patients) {
      counts.set(pt.assignedDoctorId, (counts.get(pt.assignedDoctorId) ?? 0) + 1);
    }
    return counts;
  }, [patients]);

  const filteredDoctors = useMemo(() => {
    const q = query.trim().toLowerCase();
    return doctors.filter((doc) => {
      if (
        availabilityFilter !== "All" &&
        doc.availability !== availabilityFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        doc.name.toLowerCase().includes(q) ||
        doc.specialty.toLowerCase().includes(q) ||
        doc.department.toLowerCase().includes(q) ||
        doc.treatments.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [doctors, query, availabilityFilter]);

  const availabilityBadge = (status: DoctorAvailability) => {
    switch (status) {
      case "Available":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "In Consultation":
        return "bg-amber-50 text-amber-800 border-amber-200";
      case "Off Duty":
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  };

  const handleOpenCreate = () => {
    setEditingDoctor(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (doc: Doctor) => {
    setEditingDoctor(doc);
    setModalOpen(true);
  };

  const handleDelete = (doc: Doctor) => {
    const assignedCount = patientCountByDoctor.get(doc.id) ?? 0;
    const warning =
      assignedCount > 0
        ? `${doc.name} currently has ${assignedCount} assigned patient(s). Remove this doctor anyway?`
        : `Remove ${doc.name} (${doc.specialty}) from the directory?`;

    if (window.confirm(warning)) {
      removeDoctor(doc.id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Doctors & Treatments Directory
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Add, edit, or remove doctors and manage what treatments each
            specialist provides.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add New Doctor
        </button>
      </div>

      {/* Search & Filter */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by doctor name, specialty, or treatment (e.g. ECG, Fracture)..."
            className="w-full pl-10 pr-3.5 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
          />
        </div>

        <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1 self-start">
          {(["All", "Available", "In Consultation", "Off Duty"] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setAvailabilityFilter(st)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  availabilityFilter === st
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {st}
              </button>
            )
          )}
        </div>
      </div>

      {/* Doctors Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredDoctors.map((doc) => {
          const assignedCount = patientCountByDoctor.get(doc.id) ?? 0;
          return (
            <div
              key={doc.id}
              className="relative bg-white rounded-xl border border-slate-200 p-5 flex flex-col justify-between gap-4 hover:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <Image width={96} height={96} unoptimized
                      src={doc.photoUrl || "/doctors/DOC001.jpg"}
                      alt={doc.name}
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {doc.id}
                        </span>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${availabilityBadge(
                            doc.availability
                          )}`}
                        >
                          {doc.availability}
                        </span>
                      </div>
                      <h2 className="mt-1.5 text-base font-semibold text-slate-900 truncate">
                        <Link href={`/dashboard/doctors/${encodeURIComponent(doc.id)}`} aria-label={`View patients treated by ${doc.name}`} className="after:absolute after:inset-0 focus:outline-none">{doc.name}</Link>
                      </h2>
                      <p className="text-xs font-medium text-teal-700 flex items-center gap-1.5 mt-0.5">
                        <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                        {doc.specialty} · {doc.department}
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(doc)}
                      aria-label={`Edit ${doc.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-teal-700 hover:bg-teal-50 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      aria-label={`Remove ${doc.name}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Treatments section */}
                <div className="mt-4 pt-4 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-700 mb-2">
                    Treatments {doc.gender === "Male" ? "he" : doc.gender === "Female" ? "she" : "they"} treats:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {doc.treatments.map((t) => (
                      <span
                        key={t}
                        className="text-xs px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200 text-slate-700"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Footer metadata */}
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2 text-xs text-slate-500">
                <div className="flex items-center gap-1.5" title={doc.address}>
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">
                    {doc.floor ? `${doc.floor}, ` : ""}{doc.room}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{assignedCount} visits · {patients.filter((pt) => pt.assignedDoctorId === doc.id && pt.status === "Completed").length} treated</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{doc.shift}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate font-mono text-[11px]">
                    {doc.phone}
                  </span>
                </div>
              </div>
            </div>
          );
        })}

        {filteredDoctors.length === 0 && (
          <div className="col-span-full bg-white rounded-xl border border-slate-200 p-12 text-center">
            <p className="text-sm text-slate-500">
              No doctors match your search. Click &ldquo;Add New Doctor&rdquo;
              to create one.
            </p>
          </div>
        )}
      </div>

      <DoctorModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        initialDoctor={editingDoctor}
        onSave={(data) => {
          if (editingDoctor) {
            return updateDoctor(editingDoctor.id, data);
          } else {
            return addDoctor(data);
          }
        }}
      />
    </div>
  );
}
