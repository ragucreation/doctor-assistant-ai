import { requireAdmin, requireSameOrigin, localDemoEnabled } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import { validateInput } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { deletePatientById, updatePatientById } from "@/lib/db";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    if (!localDemoEnabled()) requireSameOrigin(req);
    const { id } = await context.params;
    const body = validateInput("patient", await req.json(), true);
    const patient = await updatePatientById(id, body);
    if (!patient) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }
    return NextResponse.json({ patient });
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
    const deleted = await deletePatientById(id);
    if (!deleted) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
