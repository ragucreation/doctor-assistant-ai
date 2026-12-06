"""Bounded temporary captures and reversible cleanup of unreferenced portraits."""
from pathlib import Path
import sqlite3
import threading
import time


class CaptureStore:
    def __init__(self, db_path: str, photos_dir: str, ttl: int = 3600):
        self.db_path = db_path
        self.photos_dir = Path(photos_dir).resolve()
        self.archive_dir = self.photos_dir.parent.parent / "data" / "photo-archive"
        self.ttl = ttl
        self._captures: dict[str, dict] = {}
        self._lock = threading.RLock()

    def add(self, key: str, capture: dict) -> None:
        with self._lock:
            self._captures[key] = {**capture, "expires_at": time.time() + self.ttl}

    def get(self, key: str) -> dict | None:
        with self._lock:
            capture = self._captures.get(key)
            if not capture or capture["expires_at"] <= time.time():
                self._captures.pop(key, None)
                return None
            capture["expires_at"] = time.time() + self.ttl
            return dict(capture)

    def cleanup(self, now: float | None = None) -> int:
        now = time.time() if now is None else now
        with self._lock:
            self._captures = {k: v for k, v in self._captures.items() if v["expires_at"] > now}
            protected = {v["photo_url"] for v in self._captures.values()}
            conn = sqlite3.connect(self.db_path, timeout=30)
            try:
                # Serialize reference check with patient creation in either app.
                conn.execute("BEGIN IMMEDIATE")
                protected.update(r[0] for r in conn.execute("SELECT photo_url FROM patients WHERE photo_url != ''"))
                moved = 0
                for photo in self.photos_dir.glob("patient_*.jpg"):
                    if photo.is_symlink() or photo.resolve().parent != self.photos_dir:
                        continue
                    if f"/patient-photos/{photo.name}" in protected or now - photo.stat().st_mtime < self.ttl:
                        continue
                    self.archive_dir.mkdir(parents=True, exist_ok=True)
                    destination = self.archive_dir / photo.name
                    if not destination.exists():
                        photo.rename(destination)
                        moved += 1
                conn.commit()
                return moved
            finally:
                conn.close()
