import { requireAdmin, requireSameOrigin, localDemoEnabled } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { validateInput } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { createDoctor, listDoctors } from "@/lib/db";

export async function GET() {
  try {
    await requireAdmin();
    const doctors = await listDoctors();
    return NextResponse.json({ doctors });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
    if (!localDemoEnabled()) requireSameOrigin(req);
    const body = validateInput("doctor", await req.json(), false);
    if (!body?.name || !body?.specialty) {
      return NextResponse.json(
        { error: "Doctor name and specialty are required." },
        { status: 400 }
      );
    }

    const doctor = await createDoctor({
      name: String(body.name),
      gender: body.gender || "Female",
      specialty: String(body.specialty),
      department: String(body.department || body.specialty),
      treatments: Array.isArray(body.treatments)
        ? body.treatments.map(String)
        : ["General Consultation"],
      floor: String(body.floor || "1st Floor"),
      room: String(body.room || "Room 101"),
      address: String(body.address || ""),
      phone: String(body.phone || "Not listed"),
      shift: String(body.shift || "09:00 AM – 05:00 PM"),
      availability: body.availability || "Available",
      photoUrl: String(body.photoUrl || "/doctors/DOC001.jpg"),
    });

    return NextResponse.json({ doctor }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
