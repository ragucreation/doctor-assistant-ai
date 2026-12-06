import { NextResponse } from "next/server";
import { ValidationError } from "./validation";
import { AuthError } from "./auth";

export function apiError(error: unknown) {
  if (error instanceof AuthError) return NextResponse.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  if (code === "23503") return NextResponse.json({ error: "The selected doctor no longer exists." }, { status: 400 });
  if (["23514", "23502", "22P02"].includes(code)) return NextResponse.json({ error: "Invalid record values." }, { status: 400 });
  if (code === "23505") return NextResponse.json({ error: "Record already exists." }, { status: 409 });
  if (error instanceof ValidationError || error instanceof SyntaxError) {
    return NextResponse.json({ error: error instanceof SyntaxError ? "Invalid JSON body." : error.message }, { status: 400 });
  }
  const message = error instanceof Error ? error.message : "";
  if (/FOREIGN KEY constraint/.test(message)) return NextResponse.json({ error: "The selected doctor no longer exists. Refresh and select another doctor." }, { status: 400 });
  if (/CHECK constraint|NOT NULL constraint/.test(message)) return NextResponse.json({ error: "Invalid record values." }, { status: 400 });
  if (/UNIQUE constraint/.test(message)) return NextResponse.json({ error: "Record already exists." }, { status: 409 });
  if (/database is locked|SQLITE_BUSY/.test(message)) return NextResponse.json({ error: "Database is busy. Please retry." }, { status: 503 });
  console.error("Database operation failed", error);
  return NextResponse.json({ error: "Unable to complete the database operation." }, { status: 500 });
}
