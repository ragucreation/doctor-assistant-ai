"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Info,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { AVATAR_OPTIONS, type AvatarId } from "@/lib/avatars";

export default function SettingsPage() {
  const [selectedId, setSelectedId] = useState<AvatarId>("asha-gif");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<AvatarId | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const localSaved = window.localStorage.getItem("meddesk_selected_avatar");
    if (localSaved === "asha-gif" || localSaved === "lara" || localSaved === "stork-c" || localSaved === "anam" || localSaved === "elizabeth") {
      setSelectedId(localSaved);
    }

    fetch("/api/settings/avatar", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { avatarId?: AvatarId };
      })
      .then((data) => {
        if (!active || !data?.avatarId) return;
        setSelectedId(data.avatarId);
        window.localStorage.setItem("meddesk_selected_avatar", data.avatarId);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSelectAvatar = async (avatarId: AvatarId) => {
    setError(null);
    setMessage(null);
    setSavingId(avatarId);

    try {
      const res = await fetch("/api/settings/avatar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatarId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to save avatar selection.");
      }

      setSelectedId(avatarId);
      window.localStorage.setItem("meddesk_selected_avatar", avatarId);
      const chosen = AVATAR_OPTIONS.find((item) => item.id === avatarId);
      setMessage(
        `${chosen?.name ?? "Avatar"} is now active and will play on the AI Receptionist screen.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to update avatar setting."
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            Receptionist Settings
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Choose which 3D avatar plays the AI Receptionist role at the front desk.
          </p>
        </div>

        <Link
          href={`/?avatar=${selectedId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          Open AI Receptionist
        </Link>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-5 sm:p-6 shadow-xs">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              3D Avatar Options
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any avatar box below to activate it immediately.
            </p>
          </div>
          {loading && (
            <span className="text-xs text-slate-400">Syncing setting...</span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {AVATAR_OPTIONS.map((avatar) => {
            const isActive = selectedId === avatar.id;
            const isSaving = savingId === avatar.id;

            return (
              <div
                key={avatar.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isSaving) void handleSelectAvatar(avatar.id);
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !isSaving) {
                    e.preventDefault();
                    void handleSelectAvatar(avatar.id);
                  }
                }}
                className={`rounded-xl border p-5 transition-all cursor-pointer flex flex-col justify-between ${
                  isActive
                    ? "border-teal-600 bg-teal-50/40 ring-2 ring-teal-600/20"
                    : "border-slate-200 bg-white hover:border-teal-300 hover:bg-slate-50/60"
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                          isActive
                            ? "bg-teal-700 text-white"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        <UserCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-semibold text-slate-900">
                            {avatar.name}
                          </h4>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                            {avatar.format}
                          </span>
                          {avatar.recommended && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">
                              <Sparkles className="w-3 h-3" />
                              Recommended
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {avatar.role}
                        </p>
                      </div>
                    </div>

                    {isActive && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                        Active
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed mt-3.5">
                    {avatar.description}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    <CapabilityPill
                      label="Lip Sync"
                      supported={avatar.capabilities.lipSync}
                    />
                    <CapabilityPill
                      label="Eye Blink"
                      supported={avatar.capabilities.eyeBlink}
                    />
                    <CapabilityPill
                      label="Human Body Animations"
                      supported={avatar.capabilities.humanAnimations}
                    />
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-400 truncate">
                    {avatar.modelUrl}
                  </span>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleSelectAvatar(avatar.id);
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? "bg-teal-700 text-white"
                        : "bg-slate-900 hover:bg-slate-800 text-white"
                    }`}
                  >
                    {isSaving
                      ? "Activating..."
                      : isActive
                        ? "Selected"
                        : "Select Avatar"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 flex items-start gap-2.5 text-xs text-slate-600">
          <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
          <p>
            For full human-like lip sync, blinking, and arm/head gestures, use{" "}
            <strong className="text-slate-800">Asha (Lara VRM)</strong>. Static
            `.glb` meshes without humanoid bones or facial blendshapes cannot
            animate mouth shapes or body joints.
          </p>
        </div>
      </div>
    </div>
  );
}

function CapabilityPill({
  label,
  supported,
}: {
  label: string;
  supported: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full border ${
        supported
          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
          : "bg-slate-50 border-slate-200 text-slate-500"
      }`}
    >
      {supported ? (
        <CheckCircle2 className="w-3 h-3 text-emerald-600" />
      ) : (
        <XCircle className="w-3 h-3 text-slate-400" />
      )}
      {label}
    </span>
  );
}
