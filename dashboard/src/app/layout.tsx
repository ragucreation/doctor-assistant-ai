import type { Metadata } from "next";
import "./globals.css";
import { CrmProvider } from "@/lib/crm-store";

export const metadata: Metadata = {
  title: "Sunrise Hospital — Reception CRM",
  description:
    "Hospital reception CRM for patient intake, doctor assignments, and treatment directory management.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#F4F7F9] text-[#0F172A] font-sans">
        <CrmProvider>{children}</CrmProvider>
      </body>
    </html>
  );
}
