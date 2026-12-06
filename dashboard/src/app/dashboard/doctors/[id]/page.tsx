import { Suspense } from "react";
import { DoctorPatientsClient } from "@/components/DoctorPatientsClient";

export const instant = false;

async function DoctorPatientsLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DoctorPatientsClient doctorId={id} />;
}

export default function DoctorPatientsPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<p className="p-8 text-slate-500">Loading doctor patients...</p>}>
    <DoctorPatientsLoader params={params} />
  </Suspense>;
}
