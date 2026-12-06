import contextlib
import io
import sqlite3
import tempfile
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from capture_store import CaptureStore
from storage import hospital_now, initialize_database


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.db = str(self.root / "data/test.db")
        initialize_database(self.db)

    @contextlib.contextmanager
    def connect(self):
        conn = sqlite3.connect(self.db)
        conn.execute("PRAGMA foreign_keys=ON")
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def test_fresh_database_and_repeat_migration(self):
        initialize_database(self.db)
        with self.connect() as conn:
            self.assertIn("face_vector", [r[1] for r in conn.execute("PRAGMA table_info(patients)")])
            self.assertEqual(len(conn.execute("PRAGMA foreign_key_list(tokens)").fetchall()), 2)
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])

    def test_legacy_orphans_are_preserved_and_invalid_new_links_rejected(self):
        with self.connect() as conn:
            conn.execute("DROP TABLE tokens")
            conn.execute("CREATE TABLE tokens(id INTEGER PRIMARY KEY, token TEXT, patient_id TEXT, doctor_id TEXT, created_at TEXT)")
            conn.execute("INSERT INTO tokens VALUES (7, 'T-107', 'missing-patient', 'missing-doctor', '2026-12-05')")
        initialize_database(self.db)
        with self.connect() as conn:
            self.assertEqual(conn.execute("SELECT patient_id, doctor_id FROM tokens").fetchone(), (None, None))
            self.assertEqual(conn.execute("SELECT patient_id FROM token_orphans").fetchone()[0], "missing-patient")
            with self.assertRaises(sqlite3.IntegrityError):
                conn.execute("INSERT INTO tokens(token, patient_id, created_at) VALUES ('bad', 'missing', 'now')")

    def test_concurrent_bootstrap(self):
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(initialize_database, [self.db] * 8))

    def test_capture_expiry_archives_only_unreferenced_photos(self):
        photos = self.root / "public/patient-photos"
        photos.mkdir(parents=True)
        store = CaptureStore(self.db, str(photos), ttl=10)
        for name in ["old", "pending", "registered"]:
            (photos / f"patient_{name}.jpg").write_bytes(b"synthetic image")
        now = time.time()
        import os
        for photo in photos.iterdir():
            os.utime(photo, (now - 100, now - 100))
        store.add("pending", {"photo_url": "/patient-photos/patient_pending.jpg"})
        with self.connect() as conn:
            conn.execute("INSERT INTO patients(id,name,age,gender,phone,visit_type,symptoms,treatment_requested,status,check_in_time,photo_url) VALUES ('p','Test',1,'Other','','Walk-in','','','Waiting','12:00','/patient-photos/patient_registered.jpg')")
        self.assertEqual(store.cleanup(now), 1)
        self.assertTrue((store.archive_dir / "patient_old.jpg").exists())
        self.assertIsNotNone(store.get("pending"))
        self.assertEqual(store.cleanup(now + 20), 1)
        self.assertIsNone(store.get("pending"))
        self.assertTrue((photos / "patient_registered.jpg").exists())

    def test_hospital_clock_is_ist(self):
        self.assertEqual(hospital_now().utcoffset().total_seconds(), 19800)

    def test_concurrent_bookings_and_deleted_patient_tokens(self):
        from main import HospitalToolkit
        with self.connect() as conn:
            conn.execute("INSERT INTO doctors(id,name,gender,specialty,department,room,phone,shift,availability) VALUES ('DOC1','Test','Other','General Physician','General','101','','','Available')")
        def book(_):
            toolkit = HospitalToolkit(self.db, str(self.root / 'intakes'))
            try:
                functions = {f.__name__: f for f in toolkit.get_tools()}
                return functions['book_appointment']('Synthetic patient', 'DOC1')['patient_id']
            finally:
                toolkit.close()
        with contextlib.redirect_stdout(io.StringIO()), ThreadPoolExecutor(max_workers=4) as pool:
            ids = list(pool.map(book, range(12)))
        self.assertEqual(len(set(ids)), 12)
        with self.connect() as conn:
            conn.execute('DELETE FROM patients WHERE id=?', (ids[0],))
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM tokens WHERE patient_id IS NULL').fetchone()[0], 1)
            self.assertEqual(conn.execute('PRAGMA foreign_key_check').fetchall(), [])

    def test_vision_bootstraps_without_dashboard(self):
        from main import FaceVisionEngine
        fresh = str(self.root / 'fresh/meddesk.db')
        vision = FaceVisionEngine('', fresh)
        self.assertIsNotNone(vision)


if __name__ == '__main__':
    unittest.main()
