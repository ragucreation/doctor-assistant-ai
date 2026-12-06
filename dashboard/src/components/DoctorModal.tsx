"use client";

import Image from "next/image";

import React, { useState } from "react";
import { Plus, Upload, X } from "lucide-react";
import { Doctor, DoctorAvailability } from "@/types/crm";
import { DEFAULT_DOCTOR_PHOTOS } from "@/lib/seed-data";

interface DoctorModalProps {
  open: boolean;
  onClose: () => void;
  initialDoctor?: Doctor | null;
  onSave: (data: Omit<Doctor, "id" | "createdAt">) => unknown | Promise<unknown>;
}

const SPECIALTY_PRESETS = [
  "Cardiologist",
  "General Physician",
  "Pediatrician",
  "Orthopedic Surgeon",
  "Dermatologist",
  "Neurologist",
  "Gynecologist",
  "ENT Specialist",
];

export function DoctorModal(props: DoctorModalProps) {
  if (!props.open) return null;
  return (
    <DoctorModalContent key={props.initialDoctor?.id ?? "new"} {...props} />
  );
}

function DoctorModalContent({
  onClose,
  initialDoctor,
  onSave,
}: DoctorModalProps) {
  const [name, setName] = useState(initialDoctor?.name ?? "");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">(
    initialDoctor?.gender ?? "Female"
  );
  const [specialty, setSpecialty] = useState(
    initialDoctor?.specialty ?? "General Physician"
  );
  const [department, setDepartment] = useState(
    initialDoctor?.department ?? "General Medicine"
  );
  const [floor, setFloor] = useState(initialDoctor?.floor ?? "1st Floor");
  const [room, setRoom] = useState(initialDoctor?.room ?? "Room 108");
  const [address, setAddress] = useState(
    initialDoctor?.address ?? "Main Outpatient Wing, 1st Floor, Room 108"
  );
  const [phone, setPhone] = useState(initialDoctor?.phone ?? "");
  const [shift, setShift] = useState(
    initialDoctor?.shift ?? "09:00 AM – 05:00 PM"
  );
  const [availability, setAvailability] = useState<DoctorAvailability>(
    initialDoctor?.availability ?? "Available"
  );
  const [photoUrl, setPhotoUrl] = useState(
    initialDoctor?.photoUrl ?? DEFAULT_DOCTOR_PHOTOS[0]
  );
  const [treatments, setTreatments] = useState<string[]>(
    initialDoctor?.treatments ?? ["Routine Health Checkup"]
  );
  const [treatmentInput, setTreatmentInput] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const addTreatmentTag = () => {
    const clean = treatmentInput.trim();
    if (!clean) return;
    if (!treatments.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTreatments((prev) => [...prev, clean]);
    }
    setTreatmentInput("");
  };

  const removeTreatmentTag = (item: string) => {
    setTreatments((prev) => prev.filter((t) => t !== item));
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !name.trim() || !specialty.trim()) return;

    const finalTreatments =
      treatmentInput.trim() &&
      !treatments.some(
        (t) => t.toLowerCase() === treatmentInput.trim().toLowerCase()
      )
        ? [...treatments, treatmentInput.trim()]
        : treatments;

    setSaving(true);
    setSaveError(null);
    try {
      await onSave({
        name: name.trim(),
        gender,
        specialty: specialty.trim(),
        department: department.trim() || specialty.trim(),
        treatments:
          finalTreatments.length > 0
            ? finalTreatments
            : ["General Consultation"],
        floor: floor.trim() || "1st Floor",
        room: room.trim() || "Room 101",
        address:
          address.trim() ||
          `${floor.trim() || "1st Floor"}, ${room.trim() || "Room 101"}`,
        phone: phone.trim() || "Not listed",
        shift: shift.trim() || "09:00 AM – 05:00 PM",
        availability,
        photoUrl: photoUrl.trim() || DEFAULT_DOCTOR_PHOTOS[0],
      });
      onClose();
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Unable to save doctor.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {initialDoctor ? "Edit Doctor Details" : "Add New Doctor"}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Define the doctor&apos;s photo, specialty type, and treatments{" "}
              {gender === "Male" ? "he" : gender === "Female" ? "she" : "they"}{" "}
              will provide.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
              disabled={saving}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {/* Doctor Photo Picker */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <Image width={96} height={96} unoptimized
              src={photoUrl || DEFAULT_DOCTOR_PHOTOS[0]}
              alt="Doctor preview"
              className="w-16 h-16 rounded-full object-cover border-2 border-white shadow-sm bg-slate-200 shrink-0"
            />
            <div className="flex-1 space-y-2 w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  Doctor Photo
                </span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {DEFAULT_DOCTOR_PHOTOS.map((preset, idx) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPhotoUrl(preset)}
                    className={`rounded-full p-0.5 border-2 transition-colors cursor-pointer ${
                      photoUrl === preset
                        ? "border-teal-700"
                        : "border-transparent hover:border-slate-300"
                    }`}
                    title={`Preset portrait ${idx + 1}`}
                  >
                    <Image width={96} height={96} unoptimized
                      src={preset}
                      alt={`Preset ${idx + 1}`}
                      className="w-8 h-8 rounded-full object-cover bg-slate-200"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
            <div className="sm:col-span-8">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Doctor Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Kavita Rao"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div className="sm:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) =>
                  setGender(e.target.value as "Male" | "Female" | "Other")
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Doctor Type / Specialty *
              </label>
              <input
                type="text"
                required
                list="specialty-presets"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                placeholder="e.g. Cardiologist, Neurologist"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              <datalist id="specialty-presets">
                {SPECIALTY_PRESETS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Cardiology, Neurology"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Treatments & Procedures Provided
            </label>
            <p className="text-xs text-slate-500 mb-2.5">
              Add each treatment or condition this doctor handles so reception
              can match incoming patients accurately.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={treatmentInput}
                onChange={(e) => setTreatmentInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTreatmentTag();
                  }
                }}
                placeholder="e.g. Migraine Care, ECG, Fracture Cast..."
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
              <button
                type="button"
                onClick={addTreatmentTag}
                className="inline-flex items-center gap-1 px-3.5 py-2 text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add
              </button>
            </div>

            {treatments.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {treatments.map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-medium text-slate-700"
                  >
                    {item}
                    <button
                      type="button"
                      onClick={() => removeTreatmentTag(item)}
                      aria-label={`Remove ${item}`}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Floor
              </label>
              <input
                type="text"
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                placeholder="e.g. 1st Floor"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Consultation Room
              </label>
              <input
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder="e.g. Room 204"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Availability Status
              </label>
              <select
                value={availability}
                onChange={(e) =>
                  setAvailability(e.target.value as DoctorAvailability)
                }
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              >
                <option value="Available">Available</option>
                <option value="In Consultation">In Consultation</option>
                <option value="Off Duty">Off Duty</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Wing / Room Address
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="e.g. Main Outpatient Wing, 1st Floor, Room 101"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Direct Phone / Extension
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 234-8890"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shift Hours
              </label>
              <input
                type="text"
                value={shift}
                onChange={(e) => setShift(e.target.value)}
                placeholder="09:00 AM – 05:00 PM"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-700"
              />
            </div>
          </div>

          {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {saving
                ? "Saving..."
                : initialDoctor
                ? "Save Doctor"
                : "Create Doctor"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
