import { NextResponse } from "next/server";
import { allowedEmail, AuthError, firebaseAuth, localDemoEnabled, requireSameOrigin, SESSION_COOKIE } from "@/lib/auth";
import { apiError } from "@/lib/api-error";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = await request.json();
    if (typeof body?.email !== "string" || typeof body?.password !== "string" || body.email.length > 254 || body.password.length > 1024) throw new AuthError("Enter your email and password.", 400);
    const email = body.email.trim().toLowerCase();
    if (localDemoEnabled()) {
      if (email !== "admin@sunrise.hospital" || body.password !== "admin123") throw new AuthError("Invalid credentials.");
      return NextResponse.json({ admin: { email, name: "Local Demo Admin", role: "Front Desk Supervisor" } });
    }
    if (!allowedEmail(email)) throw new AuthError("Invalid credentials.");
    const result = await firebaseAuth("signInWithPassword", { email, password: body.password, returnSecureToken: true });
    const lookup = await firebaseAuth("lookup", { idToken: result.idToken });
    const user = lookup.users?.[0];
    if (!user?.emailVerified || user.disabled || !allowedEmail(user.email || "")) throw new AuthError("Use a verified administrator account.", 403);
    const response = NextResponse.json({ admin: { email: user.email, name: user.displayName || "Reception Admin", role: "Front Desk Supervisor" } });
    response.cookies.set(SESSION_COOKIE, result.idToken, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/", maxAge: Math.min(Number(result.expiresIn) || 3600, 3600) });
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) { return apiError(error); }
}
