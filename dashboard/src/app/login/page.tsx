"use client";

import Image from "next/image";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Stethoscope,
  Users,
} from "lucide-react";
import { useCrm } from "@/lib/crm-store";

export default function AdminLoginPage() {
  const { admin, isReady, signIn, signOut } = useCrm();
  const router = useRouter();
  const loginInitializedRef = useRef(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loginReady, setLoginReady] = useState(false);

  useEffect(() => {
    if (!isReady) return;
    // Opening the sign-in page always starts a new explicit sign-in attempt.
    if (!loginInitializedRef.current) {
      loginInitializedRef.current = true;
      void signOut().then(() => setLoginReady(true)).catch(() => setError("Unable to start a new sign-in session. Reload to retry."));
      const params = new URLSearchParams(window.location.search);
      if (params.has("fresh")) window.history.replaceState({}, "", "/login");
      return;
    }
    // A restored session alone must never submit this page or redirect it.
    if (submitting && admin) {
      router.replace("/dashboard");
    }
  }, [admin, isReady, router, signOut, submitting]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReady || !loginReady || submitting) return;
    setError(null);
    setSubmitting(true);

    const result = await signIn(email, password);
    // Navigate in the effect after the provider commits the authenticated state.
    if (!result.ok) {
      setError(result.error ?? "Unable to sign in.");
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F4F7F9]">
      {/* Left clinical identity panel */}
      <div className="lg:col-span-5 bg-[#0F172A] text-white p-8 sm:p-12 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center bg-white rounded-xl px-4 py-2.5 shadow-sm">
            <Image width={96} height={96} unoptimized
              src="/sunrise-logo.png"
              alt="Sunrise Hospital"
              className="h-10 w-auto object-contain"
            />
          </div>

          <h1 className="mt-8 text-3xl sm:text-4xl font-semibold tracking-tight leading-tight">
            Sunrise Hospital CRM
          </h1>
          <p className="mt-3 text-slate-300 text-sm sm:text-base leading-relaxed max-w-md">
            Centralized reception desk to register incoming patients, track daily
            patient volume, assign doctors, and manage specialist treatments.
          </p>

          <div className="mt-10 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 p-2 rounded-lg bg-slate-800 border border-slate-700 text-teal-300">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">
                  Live Patient Intake & Queue
                </p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Track how many patients arrive each day, their visit type, and
                  consultation progress in real time.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 p-2 rounded-lg bg-slate-800 border border-slate-700 text-teal-300">
                <Stethoscope className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">
                  Doctors & Treatments Directory
                </p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Add, update, or remove doctors with their specialty type and
                  exact treatments they provide.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 p-2 rounded-lg bg-slate-800 border border-slate-700 text-teal-300">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-medium text-white">
                  Matched Doctor Assignment
                </p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Every patient record in the CRM displays full assigned doctor
                  details, room number, and treatment focus.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-slate-800 text-xs text-slate-400 flex items-center justify-between">
          <span>Sunrise Hospital</span>
          <span className="font-mono text-slate-500">Reception Portal</span>
        </div>
      </div>

      {/* Right admin sign-in form */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 shadow-sm p-8">
          <div>
            <h2 className="text-2xl font-semibold text-slate-900 tracking-tight">
              Admin Sign In
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Sign in with your reception administrator account to open the CRM
              dashboard.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="mt-7 space-y-5">
            {error && (
              <div
                role="alert"
                className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {error}
              </div>
            )}

            <div>
              <label
                htmlFor="admin-email"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Admin Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@sunrise.hospital"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-700"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full pl-10 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/25 focus:border-teal-700"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={!isReady || !loginReady || submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-medium transition-colors cursor-pointer"
            >
              {!isReady ? "Loading sign-in..." : submitting ? "Signing in..." : "Sign In to Dashboard"}
            </button>
          </form>

          <div className="mt-4 pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Patient arriving at reception?
            </span>
            <Link
              href="/register"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              Open Registration Form
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
