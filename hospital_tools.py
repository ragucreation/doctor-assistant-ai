from __future__ import annotations

from storage import hospital_now
from datetime import datetime
import json
import os
import sqlite3
from typing import Any

DOCTORS_CATALOG: list[dict[str, Any]] = [
    {
        "doctor_id": "DOC-GP-01",
        "name": "Dr. Meenakshi Sundaram",
        "specialty": "General Physician",
        "available_now": True,
        "floor": "Ground Floor",
        "turn": "right",
        "room": "104",
        "landmark": "next to the Pharmacy",
    },
    {
        "doctor_id": "DOC-GP-02",
        "name": "Dr. Arjun Verma",
        "specialty": "General Physician",
        "available_now": False,
        "floor": "Ground Floor",
        "turn": "right",
        "room": "106",
        "landmark": "opposite the Waiting Lounge",
    },
    {
        "doctor_id": "DOC-CARD-01",
        "name": "Dr. Kavitha Rajan",
        "specialty": "Cardiology",
        "available_now": True,
        "floor": "2nd Floor",
        "turn": "left",
        "room": "208",
        "landmark": "near the ECG Lab",
    },
    {
        "doctor_id": "DOC-PULM-01",
        "name": "Dr. Suresh Nair",
        "specialty": "Pulmonology",
        "available_now": True,
        "floor": "2nd Floor",
        "turn": "right",
        "room": "214",
        "landmark": "beside Respiratory Care",
    },
    {
        "doctor_id": "DOC-NEUR-01",
        "name": "Dr. Priya Menon",
        "specialty": "Neurology",
        "available_now": False,
        "floor": "3rd Floor",
        "turn": "left",
        "room": "305",
        "landmark": "next to the MRI Wing",
    },
    {
        "doctor_id": "DOC-ORTH-01",
        "name": "Dr. Rajesh Kulkarni",
        "specialty": "Orthopedics",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "left",
        "room": "112",
        "landmark": "across from Physiotherapy",
    },
    {
        "doctor_id": "DOC-ENT-01",
        "name": "Dr. Ananya Iyer",
        "specialty": "ENT",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "right",
        "room": "118",
        "landmark": "near the Audiology Room",
    },
    {
        "doctor_id": "DOC-GAST-01",
        "name": "Dr. Vikram Deshmukh",
        "specialty": "Gastroenterology",
        "available_now": True,
        "floor": "2nd Floor",
        "turn": "right",
        "room": "220",
        "landmark": "near the Endoscopy Suite",
    },
    {
        "doctor_id": "DOC-DERM-01",
        "name": "Dr. Sneha Kapoor",
        "specialty": "Dermatology",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "right",
        "room": "122",
        "landmark": "at the end of the corridor",
    },
    {
        "doctor_id": "DOC-GYN-01",
        "name": "Dr. Lakshmi Narayanan",
        "specialty": "Gynecology",
        "available_now": True,
        "floor": "3rd Floor",
        "turn": "right",
        "room": "312",
        "landmark": "next to the Maternity Desk",
    },
    {
        "doctor_id": "DOC-PED-01",
        "name": "Dr. Rahul Sharma",
        "specialty": "Pediatrics",
        "available_now": True,
        "floor": "1st Floor",
        "turn": "left",
        "room": "102",
        "landmark": "next to the Kids Play Area",
    },
]

EMERGENCY_KEYWORDS = (
    "chest pain",
    "severe breathlessness",
    "can't breathe",
    "cannot breathe",
    "difficulty breathing",
    "face drooping",
    "slurred speech",
    "one-sided weakness",
    "stroke",
    "heavy bleeding",
    "unconscious",
    "seizure",
    "suicidal",
    "suicide",
    "severe injury",
)

SPECIALTY_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("Cardiology", ("heart", "palpitation", "blood pressure", "bp", "chest tightness")),
    ("Pulmonology", ("cough", "asthma", "wheezing", "breath", "lung", "sputum")),
    ("Neurology", ("migraine", "headache", "numbness", "tingling", "dizziness", "vertigo", "tremor")),
    ("Orthopedics", ("bone", "joint", "knee", "back pain", "fracture", "sprain", "shoulder", "neck pain")),
    ("ENT", ("ear", "throat", "tonsil", "sinus", "nose", "hearing", "voice")),
    ("Gastroenterology", ("stomach", "abdomen", "acidity", "vomit", "nausea", "diarrhea", "constipation", "liver")),
    ("Dermatology", ("skin", "rash", "itch", "acne", "eczema", "allergy rash")),
    ("Gynecology", ("pregnancy", "pregnant", "period", "menstrual", "pelvic")),
    ("Pediatrics", ("child", "baby", "infant", "kid", "toddler")),
]


class HospitalToolkit:
    """Provides Asha's receptionist tools backed by SQLite persistence."""

    def __init__(self, db_path: str = "memory.db", intakes_dir: str = "intakes") -> None:
        self.db_path = db_path
        self.intakes_dir = intakes_dir
        os.makedirs(self.intakes_dir, exist_ok=True)
        self._conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_tables()

    def _init_tables(self) -> None:
        with self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS appointments (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    token TEXT NOT NULL,
                    patient_name TEXT NOT NULL,
                    patient_phone TEXT NOT NULL,
                    doctor_id TEXT NOT NULL,
                    doctor_name TEXT NOT NULL,
                    specialty TEXT NOT NULL,
                    appt_date TEXT NOT NULL,
                    appt_time TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS intake_summaries (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    patient_name TEXT NOT NULL,
                    urgency TEXT NOT NULL,
                    suggested_specialty TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS staff_alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    reason TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

    def close(self) -> None:
        self._conn.close()

    def _find_doctor(self, doctor_id: str) -> dict[str, Any] | None:
        for doc in DOCTORS_CATALOG:
            if doc["doctor_id"].lower() == doctor_id.strip().lower():
                return doc
        return None

    def get_tools(self) -> list[Any]:
        """Return bound tool callables compatible with google-genai LiveConnectConfig."""

        def triage(symptoms: str) -> dict[str, Any]:
            """Suggest medical specialty and urgency ('routine', 'urgent', or 'emergency') from symptoms."""
            text = symptoms.lower()
            for kw in EMERGENCY_KEYWORDS:
                if kw in text:
                    return {
                        "specialty": "Emergency Ward",
                        "urgency": "emergency",
                        "note": "Emergency red-flag detected. Stop intake and call alert_staff().",
                    }
            for specialty, keywords in SPECIALTY_KEYWORDS:
                if any(k in text for k in keywords):
                    urgency = "urgent" if any(u in text for u in ("severe", "high fever", "intense")) else "routine"
                    return {
                        "specialty": specialty,
                        "urgency": urgency,
                        "note": "Suggested specialty only, not a diagnosis.",
                    }
            return {
                "specialty": "General Physician",
                "urgency": "routine",
                "note": "Suggested General Physician as symptoms are general/unclear.",
            }

        def search_doctors(specialty: str) -> list[dict[str, Any]]:
            """Find up to 3 doctors for a specialty with their floor, room, and availability."""
            target = specialty.strip().lower()
            matches = [
                {
                    "doctor_id": d["doctor_id"],
                    "name": d["name"],
                    "specialty": d["specialty"],
                    "available_now": d["available_now"],
                    "floor": d["floor"],
                    "turn": d["turn"],
                    "room": d["room"],
                    "landmark": d["landmark"],
                }
                for d in DOCTORS_CATALOG
                if target in d["specialty"].lower()
            ]
            if not matches:
                matches = [
                    {
                        "doctor_id": d["doctor_id"],
                        "name": d["name"],
                        "specialty": d["specialty"],
                        "available_now": d["available_now"],
                        "floor": d["floor"],
                        "turn": d["turn"],
                        "room": d["room"],
                        "landmark": d["landmark"],
                    }
                    for d in DOCTORS_CATALOG
                    if d["specialty"] == "General Physician"
                ]
            return matches[:3]

        def book_appointment(
            patient_name: str,
            doctor_id: str,
        ) -> dict[str, Any]:
            """Issue a token for the patient with the selected doctor (no phone or time slot needed)."""
            doc = self._find_doctor(doctor_id) or DOCTORS_CATALOG[0]
            appt_date = hospital_now().strftime("%Y-%m-%d")
            appt_time = "walk-in"
            now_str = hospital_now().strftime("%Y-%m-%d %H:%M:%S")

            with self._conn:
                cur = self._conn.execute(
                    """
                    INSERT INTO appointments (
                        token, patient_name, patient_phone, doctor_id,
                        doctor_name, specialty, appt_date, appt_time, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        "PENDING",
                        patient_name,
                        "",
                        doc["doctor_id"],
                        doc["name"],
                        doc["specialty"],
                        appt_date,
                        appt_time,
                        now_str,
                    ),
                )
                token = f"T-{100 + cur.lastrowid}"
                self._conn.execute(
                    "UPDATE appointments SET token = ? WHERE id = ?",
                    (token, cur.lastrowid),
                )

            print(
                f"\n[TOKEN ISSUED] {token} | {patient_name} -> {doc['name']} "
                f"({doc['floor']}, Room {doc['room']}, available_now={doc['available_now']})",
                flush=True,
            )
            return {
                "status": "token_issued",
                "token": token,
                "doctor_id": doc["doctor_id"],
                "doctor_name": doc["name"],
                "specialty": doc["specialty"],
                "available_now": doc["available_now"],
                "floor": doc["floor"],
                "turn": doc["turn"],
                "room": doc["room"],
                "landmark": doc["landmark"],
            }

        def get_directions(doctor_id: str) -> dict[str, Any]:
            """Get floor, turn, room, landmark, and availability for a doctor_id."""
            doc = self._find_doctor(doctor_id) or DOCTORS_CATALOG[0]
            return {
                "doctor_name": doc["name"],
                "available_now": doc["available_now"],
                "floor": doc["floor"],
                "turn": doc["turn"],
                "room": doc["room"],
                "landmark": doc["landmark"],
            }

        def save_intake_summary(intake_json: str) -> dict[str, Any]:
            """Save the structured patient intake summary JSON for the doctor."""
            try:
                parsed = json.loads(intake_json)
            except json.JSONDecodeError:
                parsed = {"raw_summary": intake_json}

            patient_info = parsed.get("patient", {}) if isinstance(parsed, dict) else {}
            patient_name = str(patient_info.get("name", "Unknown"))
            urgency = str(parsed.get("urgency", "routine")) if isinstance(parsed, dict) else "routine"
            specialty = str(parsed.get("suggested_specialty", "")) if isinstance(parsed, dict) else ""
            now_str = hospital_now().strftime("%Y-%m-%d %H:%M:%S")
            pretty_json = json.dumps(parsed, indent=2, ensure_ascii=False)

            with self._conn:
                cur = self._conn.execute(
                    """
                    INSERT INTO intake_summaries (
                        patient_name, urgency, suggested_specialty, payload_json, created_at
                    ) VALUES (?, ?, ?, ?, ?)
                    """,
                    (patient_name, urgency, specialty, pretty_json, now_str),
                )
                intake_id = cur.lastrowid

            file_path = os.path.join(self.intakes_dir, f"intake_{intake_id}.json")
            with open(file_path, "w", encoding="utf-8") as f:
                f.write(pretty_json)

            print(f"\n[INTAKE SAVED -> {file_path}]\n{pretty_json}", flush=True)
            return {"status": "saved", "intake_id": intake_id, "file": file_path}

        def alert_staff(reason: str) -> dict[str, Any]:
            """Alert emergency hospital staff immediately."""
            now_str = hospital_now().strftime("%Y-%m-%d %H:%M:%S")
            with self._conn:
                self._conn.execute(
                    "INSERT INTO staff_alerts (reason, created_at) VALUES (?, ?)",
                    (reason, now_str),
                )
            print(f"\n[EMERGENCY ALERT STAFF] {reason}", flush=True)
            return {"status": "alerted", "reason": reason, "time": now_str}

        def transfer_to_human(reason: str = "Patient requested human receptionist") -> dict[str, Any]:
            """Transfer the conversation to a human receptionist."""
            print(f"\n[TRANSFER TO HUMAN] {reason}", flush=True)
            return {"status": "transferred", "reason": reason}

        return [
            triage,
            search_doctors,
            book_appointment,
            get_directions,
            save_intake_summary,
            alert_staff,
            transfer_to_human,
        ]
