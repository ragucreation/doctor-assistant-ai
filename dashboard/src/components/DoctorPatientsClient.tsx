"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, Search } from "lucide-react";
import { useCrm } from "@/lib/crm-store";
import type { PatientStatus } from "@/types/crm";

export function DoctorPatientsClient({ doctorId }: { doctorId: string }) {
  const { doctors, patients, isReady, dbConnected, refreshData } = useCrm();
  const [status, setStatus] = useState<"All" | PatientStatus>("All");
  const [query, setQuery] = useState("");
  const doctor = doctors.find((item) => item.id === doctorId);
  const visits = patients.filter((patient) => patient.assignedDoctorId === doctorId);
  const completed = visits.filter((visit) => visit.status === "Completed").length;
  const waiting = visits.filter((visit) => visit.status === "Waiting").length;
  const consulting = visits.filter((visit) => visit.status === "In Consultation").length;
  const search = query.trim().toLowerCase();
  const visibleVisits = visits.filter((visit) =>
    (status === "All" || visit.status === status) &&
    (!search || `${visit.name} ${visit.id} ${visit.treatmentRequested}`.toLowerCase().includes(search))
  ).sort((a, b) => b.visitDate.localeCompare(a.visitDate));

  if (!isReady) return <p role="status" className="p-8 text-slate-500">Loading doctor patients...</p>;
  if (!dbConnected) return (
    <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-6">
      <p>Unable to load this doctor’s patient list.</p>
      <button onClick={() => void refreshData()} className="mt-3 font-medium text-teal-800 underline">Retry</button>
    </div>
  );
  if (!doctor) return (
    <div className="space-y-4">
      <Link href="/dashboard/doctors" className="text-teal-700 underline">Back to doctors</Link>
      <p>This doctor is no longer in the directory.</p>
    </div>
  );

  return (
    <div className="space-y-6">
      <Link href="/dashboard/doctors" className="inline-flex items-center gap-2 text-sm font-medium text-teal-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to doctors
      </Link>
      <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-6">
        <Image src={doctor.photoUrl || "/doctors/DOC001.jpg"} alt={doctor.name} width={80} height={80} unoptimized className="h-20 w-20 rounded-xl object-cover" />
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{doctor.name} — Patients</h1>
          <p className="mt-1 text-sm text-slate-600">{doctor.specialty} · {doctor.floor} · {doctor.room}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[["Assigned visits", visits.length], ["Treated visits", completed], ["In consultation", consulting], ["Waiting", waiting]].map(([label, count]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-slate-900">{count}</p>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="space-y-4 border-b border-slate-200 p-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Patient list</h2>
            <p className="mt-1 text-sm text-slate-500">Treated means the visit is marked Completed. Each row is one recorded visit.</p>
          </div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <label className="relative block">
              <Search aria-hidden="true" className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input aria-label="Search this doctor's patients" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, ID, or treatment" className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm lg:w-80" />
            </label>
            <div className="flex flex-wrap gap-2" aria-label="Filter patient visits">
              {(["All", "Completed", "In Consultation", "Waiting"] as const).map((value) => (
                <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)} className={`rounded-lg px-3 py-2 text-sm ${status === value ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                  {value === "Completed" ? "Treated" : value === "All" ? "All visits" : value}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-500"><tr>
              <th scope="col" className="px-5 py-3">Patient</th>
              <th scope="col" className="px-5 py-3">Visit date</th>
              <th scope="col" className="px-5 py-3">Treatment / symptoms</th>
              <th scope="col" className="px-5 py-3">Status</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visibleVisits.map((visit) => (
                <tr key={visit.id} className="hover:bg-slate-50">
                  <td className="px-5 py-4">
                    <Link href={`/dashboard/patients/${encodeURIComponent(visit.id)}`} className="font-semibold text-teal-700 hover:underline">{visit.name}</Link>
                    <p className="mt-1 text-xs text-slate-500">{visit.id} · {visit.age} years · {visit.gender}</p>
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-600">{visit.visitDate}<p className="text-xs">{visit.checkInTime}</p></td>
                  <td className="px-5 py-4 text-slate-700">{visit.treatmentRequested}<p className="mt-1 text-xs text-slate-500">{visit.symptoms}</p></td>
                  <td className="whitespace-nowrap px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${visit.status === "Completed" ? "bg-emerald-50 text-emerald-700" : visit.status === "Waiting" ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700"}`}>{visit.status}</span></td>
                </tr>
              ))}
              {visibleVisits.length === 0 && <tr><td colSpan={4} className="p-10 text-center text-slate-500">{visits.length === 0 ? "No patients have been assigned to this doctor yet." : "No visits match this filter."}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
