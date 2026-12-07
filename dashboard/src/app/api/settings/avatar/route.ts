import { NextResponse } from "next/server";
import { requireAdmin, requireSameOrigin } from "@/lib/auth";
import { apiError } from "@/lib/api-error";
import {
  AVATAR_OPTIONS,
  DEFAULT_AVATAR_ID,
  getAvatarById,
  type AvatarId,
} from "@/lib/avatars";
import { ensureSchema, getDb } from "@/lib/db-sqlite";

const globalForAvatar = globalThis as unknown as {
  selectedAvatarId?: AvatarId;
};

async function readSavedAvatarId(): Promise<AvatarId> {
  if (globalForAvatar.selectedAvatarId) {
    return globalForAvatar.selectedAvatarId;
  }
  if (!process.env.DATABASE_URL) {
    try {
      await ensureSchema();
      const db = getDb();
      db.exec(
        "CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
      );
      const row = db
        .prepare("SELECT value FROM app_settings WHERE key = 'active_avatar'")
        .get() as { value?: string } | undefined;
      if (row?.value) {
        const resolved = getAvatarById(row.value).id;
        globalForAvatar.selectedAvatarId = resolved;
        return resolved;
      }
    } catch {
      // Fallback to default
    }
  }
  return DEFAULT_AVATAR_ID;
}

async function saveAvatarId(avatarId: AvatarId): Promise<void> {
  globalForAvatar.selectedAvatarId = avatarId;
  if (!process.env.DATABASE_URL) {
    try {
      await ensureSchema();
      const db = getDb();
      db.exec(
        "CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
      );
      db.prepare(
        "INSERT INTO app_settings (key, value) VALUES ('active_avatar', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      ).run(avatarId);
    } catch {
      // Keep in-memory setting even if DB write fails
    }
  }
}

export async function GET() {
  const avatarId = await readSavedAvatarId();
  const avatar = getAvatarById(avatarId);
  const storkSiteKey =
    process.env.STORK_SITE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_STORK_SITE_KEY?.trim() ||
    "";
  return NextResponse.json(
    {
      avatarId: avatar.id,
      modelUrl: avatar.modelUrl,
      avatar,
      avatars: AVATAR_OPTIONS,
      storkSiteKey,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    await requireAdmin();
    const body = (await request.json()) as { avatarId?: string };
    const matched = AVATAR_OPTIONS.find((item) => item.id === body?.avatarId);
    if (!matched) {
      return NextResponse.json(
        { error: "Invalid avatar selection." },
        { status: 400 }
      );
    }
    await saveAvatarId(matched.id);
    return NextResponse.json({
      ok: true,
      avatarId: matched.id,
      modelUrl: matched.modelUrl,
      avatar: matched,
    });
  } catch (error) {
    return apiError(error);
  }
}
