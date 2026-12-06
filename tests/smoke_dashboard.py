"""Exercise the production server against an isolated database after npm run build."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]


def main():
    with tempfile.TemporaryDirectory(prefix="meddesk-smoke-") as directory:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        env = {**os.environ, "MEDDESK_DB": str(Path(directory) / "smoke.db")}
        with open(Path(directory) / "server.log", "w+", encoding="utf-8") as log:
            process = subprocess.Popen(
                ["node", "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", str(port)],
                cwd=ROOT / "dashboard", env=env, stdout=log, stderr=log,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )

            def request(path, method="GET", body=None):
                req = urllib.request.Request(
                    f"http://127.0.0.1:{port}{path}", method=method,
                    data=json.dumps(body).encode() if body is not None else None,
                    headers={"Content-Type": "application/json"},
                )
                try:
                    response = urllib.request.urlopen(req, timeout=5)
                except urllib.error.HTTPError as error:
                    response = error
                with response:
                    return response.status, response.headers, json.load(response)

            try:
                for attempt in range(60):
                    if process.poll() is not None:
                        raise RuntimeError("Production server exited before becoming ready")
                    try:
                        status, headers, health = request("/api/health")
                        break
                    except (OSError, ValueError):
                        time.sleep(0.25)
                else:
                    raise RuntimeError("Production server did not become ready")
                assert status == 200 and health["ok"]
                assert headers.get("Cache-Control") == "no-store"
                _, _, doctors = request("/api/doctors")
                doctor_id = doctors["doctors"][0]["id"]
                status, _, body = request("/api/patients", "POST", {
                    "name": "Synthetic smoke test", "age": 25, "gender": "Other", "assignedDoctorId": doctor_id,
                })
                assert status == 201, body
                patient_id = body["patient"]["id"]
                status, _, body = request(f"/api/patients/{patient_id}", "PATCH", {"notes": "persisted", "status": "Completed"})
                assert status == 200 and body["patient"]["notes"] == "persisted", body
                status, _, _ = request(f"/api/patients/{patient_id}", "PATCH", {"age": "not a number"})
                assert status == 400
                status, _, _ = request("/api/patients", "POST", {"name": "Invalid", "assignedDoctorId": "missing"})
                assert status == 400
                status, _, _ = request(f"/api/patients/{patient_id}", "DELETE")
                assert status == 200
                status, _, _ = request(f"/api/patients/{patient_id}", "PATCH", {"notes": "missing"})
                assert status == 404
                print("Production smoke checks passed: live health, creation, update, validation, deletion, and missing record.")
            except Exception:
                log.flush()
                log.seek(0)
                print(log.read())
                raise
            finally:
                process.terminate()
                try:
                    process.wait(timeout=10)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    main()
