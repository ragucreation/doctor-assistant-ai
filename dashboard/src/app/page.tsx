"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCrm } from "@/lib/crm-store";

export default function HomePage() {
  const { isReady } = useCrm();
  const router = useRouter();

  useEffect(() => {
    if (!isReady) return;
    router.replace("/login");
  }, [isReady, router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F4F7F9]">
      <div className="flex items-center gap-3 text-slate-600 text-sm font-medium">
        <span className="h-2.5 w-2.5 rounded-full bg-teal-700 animate-pulse" />
        Loading Sunrise Hospital Reception CRM...
      </div>
    </div>
  );
}
