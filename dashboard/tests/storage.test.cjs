const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'meddesk-test-'));
process.env.MEDDESK_DB = path.join(temp, 'test.db');
const db = require('../src/lib/db.ts');
const { validateInput } = require('../src/lib/validation.ts');
const { hospitalDate, hospitalTime } = require('../src/lib/hospital-time.ts');
after(() => {
  db.getDb().close();
  assert.equal(path.dirname(path.resolve(temp)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temp).startsWith("meddesk-test-"));
  fs.rmSync(temp, { recursive: true, force: true });
});

test('hospital date uses IST across UTC midnight', () => {
  assert.equal(hospitalDate(new Date('2026-12-04T20:00:00Z')), '2026-12-05');
  assert.match(hospitalTime(new Date('2026-12-04T20:00:00Z')), /01:30/);
});

test('validation rejects malformed, unknown, readonly and invalid values', () => {
  for (const input of [null, [], {}, { age: -1 }, { age: 1.5 }, { name: '' }, { status: 'Deleted' }, { id: 'overwrite' }, { notes: {} }, JSON.parse('{"__proto__": {}}')]) {
    assert.throws(() => validateInput('patient', input, true));
  }
  assert.throws(() => validateInput('doctor', { treatments: [123] }, true));
  assert.deepEqual(validateInput('patient', { status: 'Completed', notes: '' }, true), { status: 'Completed', notes: '' });
});

test('bootstrap, unique IDs, persisted edits and token deletion integrity', async () => {
  const doctors = await db.listDoctors();
  assert.ok(doctors.length > 0);
  const input = { name: 'Synthetic', age: 30, gender: 'Other', phone: '', visitType: 'Walk-in', symptoms: 'test', treatmentRequested: 'test', assignedDoctorId: doctors[0].id, status: 'Waiting' };
  const patients = await Promise.all(Array.from({ length: 20 }, () => db.createPatient(input)));
  assert.equal(new Set(patients.map(p => p.id)).size, 20);
  const patient = patients[0];
  await db.updatePatientById(patient.id, { notes: 'saved', photoUrl: '/patient-photos/test.jpg' });
  const saved = (await db.listPatients()).find(p => p.id === patient.id);
  assert.equal(saved.notes, 'saved');
  assert.equal(saved.photoUrl, '/patient-photos/test.jpg');
  db.getDb().prepare("INSERT INTO tokens(token,patient_id,doctor_id,created_at) VALUES ('T-1', ?, ?, 'now')").run(patient.id, doctors[0].id);
  await db.deletePatientById(patient.id);
  assert.equal(db.getDb().prepare('SELECT patient_id FROM tokens').get().patient_id, null);
  assert.equal(db.getDb().prepare('PRAGMA foreign_key_check').all().length, 0);
  await assert.rejects(db.createPatient({ ...input, assignedDoctorId: 'missing' }));
});

test('PATCH routes return 400 for invalid input and malformed JSON', async () => {
  process.env.MEDDESK_LOCAL_DEMO = '1';
  const { PATCH } = require('../src/app/api/patients/[id]/route.ts');
  for (const body of ['{', JSON.stringify({ age: 'invalid' }), JSON.stringify({ status: 'invalid' })]) {
    const result = await PATCH(new Request('http://localhost/api/patients/p', { method: 'PATCH', body }), { params: Promise.resolve({ id: 'p' }) });
    assert.equal(result.status, 400);
  }
});
