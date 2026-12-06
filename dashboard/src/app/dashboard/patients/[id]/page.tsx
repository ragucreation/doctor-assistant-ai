import React, { Suspense } from "react";
import { PatientHistoryClient } from "@/components/PatientHistoryClient";

export const instant = false;

async function PatientHistoryLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PatientHistoryClient patientId={decodeURIComponent(id)} />;
}

export default function PatientHistoryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Loading patient history...
        </div>
      }
    >
      <PatientHistoryLoader params={params} />
    </Suspense>
  );
}
