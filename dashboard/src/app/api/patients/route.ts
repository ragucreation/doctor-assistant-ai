import { requireAdmin, requireSameOrigin, localDemoEnabled } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { validateInput } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { createPatient, listPatients } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const patients = await listPatients();
    return NextResponse.json({ patients });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    if (!localDemoEnabled()) requireSameOrigin(req);
    const body = validateInput("patient", await req.json(), false);
    if (!body?.name || !body?.assignedDoctorId) {
      return NextResponse.json(
        { error: "Patient name and assigned doctor are required." },
        { status: 400 }
      );
    }

    const patient = await createPatient({
      name: String(body.name),
      age: Math.max(0, Number(body.age) || 0),
      gender: body.gender || "Female",
      phone: String(body.phone || "Not provided"),
      visitType: body.visitType || "Walk-in",
      symptoms: String(body.symptoms || "General consultation"),
      treatmentRequested: String(
        body.treatmentRequested || "General Consultation"
      ),
      assignedDoctorId: String(body.assignedDoctorId),
      status: body.status || "Waiting",
      notes: body.notes ? String(body.notes) : undefined,
      photoUrl: body.photoUrl ? String(body.photoUrl) : undefined,
    });

    return NextResponse.json({ patient }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
