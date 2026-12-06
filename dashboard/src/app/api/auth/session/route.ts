import { NextResponse } from "next/server";
import { localDemoEnabled, requireAdmin, requireSameOrigin, SESSION_COOKIE } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

export async function GET() {
  try {
    // Local demos also require an explicit click on the sign-in form.
    const admin = localDemoEnabled() ? null : await requireAdmin();
    return NextResponse.json({ admin }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return apiError(error); }
}
export async function DELETE(request: Request) {
  try {
    requireSameOrigin(request);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: 0 });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) { return apiError(error); }
}
