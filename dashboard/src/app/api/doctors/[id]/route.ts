import { requireAdmin, requireSameOrigin, localDemoEnabled } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { validateInput } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { deleteDoctorById, updateDoctorById } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    if (!localDemoEnabled()) requireSameOrigin(req);
    const { id } = await context.params;
    const body = validateInput("doctor", await req.json(), true);
    const doctor = await updateDoctorById(id, body);
    if (!doctor) {
      return NextResponse.json({ error: "Doctor not found" }, { status: 404 });
    }
    return NextResponse.json({ doctor });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    if (!localDemoEnabled()) requireSameOrigin(req);
    const { id } = await context.params;
    const deleted = await deleteDoctorById(id);
    if (!deleted) {
      return NextResponse.json({ error: "Doctor not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
