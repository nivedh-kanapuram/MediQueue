'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const bcrypt = require('bcrypt');

process.env.NODE_ENV = 'test';

const createApp = require('../src/app');
const { connectMongo, closeMongo, syncModelIndexes } = require('../src/db/mongo');
const models = require('../src/models');
const { signAccessToken } = require('../src/utils/jwt');
const { getLocalDateString } = require('../src/utils/timezone');
const { env } = require('../src/config/env');
const {
  UPLOAD_DIR,
  EXPORT_DIR,
  resolveSafeUploadPath,
  detectFileSignature,
  safeDeleteFile,
} = require('../src/utils/fileHelper');
const { writeCsvToFile } = require('../src/streams/csvTransform');

// Minimal valid binary payloads matching real magic-byte signatures
const VALID_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'utf8');
const VALID_PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const SPOOFED_PDF_BUFFER = Buffer.from('Not actually a PDF — spoofed text payload!', 'utf8');

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dayOfWeekOf(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

describe('Phase 7 — Medical Records, Multer Uploads, Buffer Checks & Streams', () => {
  const runId = crypto.randomBytes(3).toString('hex').toUpperCase();
  const queueDate = addDays(getLocalDateString(new Date(), env.DEFAULT_TIMEZONE), 4);
  const dow = dayOfWeekOf(queueDate);

  let server;
  let baseUrl;
  let adminToken;
  let deptId;
  let doc1Id;
  let doc1Token;
  let doc2Token;
  let p1Id;
  let p1Token;
  let p2Token;
  let appointmentMongoId;
  let recordId;
  let uploadedPdfDocId;
  let initialUploadFiles = new Set();

  const createdUserIds = [];
  const createdDeptIds = [];
  const createdDoctorIds = [];
  const createdPatientIds = [];
  const tempExportFiles = [];

  before(async () => {
    await connectMongo();
    await syncModelIndexes(models);

    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.mkdir(EXPORT_DIR, { recursive: true });
    initialUploadFiles = new Set(await fs.readdir(UPLOAD_DIR));

    const hash = await bcrypt.hash('TestPass123', 8);
    const admin = await models.User.create({
      fullName: `P7 Admin ${runId}`,
      email: `p7_admin_${runId.toLowerCase()}@mediqueue.test`,
      passwordHash: hash,
      role: 'admin',
      isActive: true,
    });
    createdUserIds.push(admin._id);
    adminToken = signAccessToken(admin);

    const dept = await models.Department.create({
      code: `M${runId}`.slice(0, 10),
      name: `MedRec Dept ${runId}`,
      isActive: true,
    });
    deptId = dept._id;
    createdDeptIds.push(deptId);

    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api/v1`;

    async function makeDoctor(tag) {
      const email = `p7_doc_${tag}_${runId.toLowerCase()}@mediqueue.test`;
      const res = await fetch(`${baseUrl}/doctors`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          fullName: `Dr. ${tag} ${runId}`,
          email,
          password: 'Password123',
          departmentId: String(deptId),
          specialization: 'Cardiology',
          consultationFee: 600,
          avgConsultationMinutes: 15,
          maxDailyPatients: 10,
          weeklySchedule: [{ dayOfWeek: dow, startTime: '09:00', endTime: '12:00', slotDurationMinutes: 15 }],
        }),
      });
      const body = await res.json();
      assert.equal(res.status, 201);
      createdDoctorIds.push(body.data.id);
      createdUserIds.push(body.data.user.id);
      const login = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'Password123' }),
      });
      return { id: body.data.id, token: (await login.json()).data.accessToken };
    }

    async function makePatient(tag) {
      const res = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: `Patient ${tag} ${runId}`,
          email: `p7_p_${tag}_${runId.toLowerCase()}@mediqueue.test`,
          password: 'Password123',
        }),
      });
      const body = await res.json();
      assert.equal(res.status, 201);
      createdUserIds.push(body.data.user.id);
      createdPatientIds.push(body.data.patient.id);
      return { id: body.data.patient.id, token: body.data.accessToken };
    }

    const d1 = await makeDoctor('One');
    doc1Id = d1.id;
    doc1Token = d1.token;
    doc2Token = (await makeDoctor('Two')).token;

    const p1 = await makePatient('One');
    p1Id = p1.id;
    p1Token = p1.token;
    p2Token = (await makePatient('Two')).token;

    const apptRes = await fetch(`${baseUrl}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ doctorId: doc1Id, queueDate, startTime: '09:00', reason: 'Chest pain' }),
    });
    const apptBody = await apptRes.json();
    assert.equal(apptRes.status, 201);
    appointmentMongoId = apptBody.data.id;
  });

  after(async () => {
    // Clean up any files created during tests in uploads/ and exports/
    const currentUploads = await fs.readdir(UPLOAD_DIR).catch(() => []);
    for (const file of currentUploads) {
      if (!initialUploadFiles.has(file)) {
        await safeDeleteFile(path.join(UPLOAD_DIR, file));
      }
    }
    for (const f of tempExportFiles) {
      await safeDeleteFile(f);
    }

    await models.MedicalRecord.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.Notification.deleteMany({ userId: { $in: createdUserIds } });
    await models.AuditLog.deleteMany({ actorUserId: { $in: createdUserIds } });
    await models.Queue.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.QueueCounter.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.Appointment.deleteMany({ doctorId: { $in: createdDoctorIds } });
    await models.Doctor.deleteMany({ _id: { $in: createdDoctorIds } });
    await models.Patient.deleteMany({ _id: { $in: createdPatientIds } });
    await models.Department.deleteMany({ _id: { $in: createdDeptIds } });
    await models.User.deleteMany({ _id: { $in: createdUserIds } });
    if (server) await new Promise((resolve) => server.close(resolve));
    await closeMongo();
  });

  it('Buffer & path safety helpers detect real signatures and block path traversal', () => {
    assert.equal(detectFileSignature(VALID_PDF_BUFFER), 'pdf');
    assert.equal(detectFileSignature(VALID_PNG_BUFFER), 'png');
    assert.equal(detectFileSignature(VALID_JPEG_BUFFER), 'jpeg');
    assert.equal(detectFileSignature(SPOOFED_PDF_BUFFER), null);

    assert.equal(resolveSafeUploadPath('../.env'), null);
    assert.equal(resolveSafeUploadPath('..\\..\\package.json'), null);
    assert.equal(resolveSafeUploadPath('sub/file.pdf'), null);
    assert.ok(resolveSafeUploadPath('abc-123.pdf').endsWith(path.join('storage', 'uploads', 'abc-123.pdf')));
  });

  it('Medical Record CRUD with RBAC, ownership, and duplicate appointment guard', async () => {
    // Patient cannot create medical record -> 403
    const patCreate = await fetch(`${baseUrl}/medical-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${p1Token}` },
      body: JSON.stringify({ appointmentId: appointmentMongoId, diagnosis: 'Self diagnosis' }),
    });
    assert.equal(patCreate.status, 403);

    // Unassigned Doctor 2 cannot create record for Doctor 1's appointment -> 403
    const doc2Create = await fetch(`${baseUrl}/medical-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc2Token}` },
      body: JSON.stringify({ appointmentId: appointmentMongoId, diagnosis: 'Unauthorized' }),
    });
    assert.equal(doc2Create.status, 403);

    // Assigned Doctor 1 creates record -> 201
    const createRes = await fetch(`${baseUrl}/medical-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({
        appointmentId: appointmentMongoId,
        diagnosis: 'Mild Hypertension, advice low-sodium diet',
        symptoms: ['Headache', 'Fatigue'],
        vitals: { bloodPressure: '140/90', heartRateBpm: 82 },
        prescriptions: [
          {
            medicineName: 'Amlodipine',
            dosage: '5mg',
            frequency: 'Once daily',
            durationDays: 30,
          },
        ],
        followUpDate: addDays(queueDate, 30),
      }),
    });
    const createBody = await createRes.json();
    assert.equal(createRes.status, 201);
    assert.ok(createBody.data.recordCode.startsWith('MED-'));
    recordId = createBody.data.id;

    // Duplicate record for same appointment -> 409
    const dupRes = await fetch(`${baseUrl}/medical-records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ appointmentId: appointmentMongoId, diagnosis: 'Duplicate' }),
    });
    assert.equal(dupRes.status, 409);

    // Owning Patient 1 can read record & history; Patient 2 & Doctor 2 blocked (403)
    const p1Get = await fetch(`${baseUrl}/medical-records/${recordId}`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    assert.equal(p1Get.status, 200);

    const p2Get = await fetch(`${baseUrl}/medical-records/${recordId}`, {
      headers: { Authorization: `Bearer ${p2Token}` },
    });
    assert.equal(p2Get.status, 403);

    const doc2Get = await fetch(`${baseUrl}/medical-records/patient/${p1Id}`, {
      headers: { Authorization: `Bearer ${doc2Token}` },
    });
    assert.equal(doc2Get.status, 403);

    // Doctor 1 updates notes
    const patchRes = await fetch(`${baseUrl}/medical-records/${recordId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${doc1Token}` },
      body: JSON.stringify({ notes: 'Monitor BP twice daily' }),
    });
    assert.equal(patchRes.status, 200);
    assert.equal((await patchRes.json()).data.notes, 'Monitor BP twice daily');
  });

  it('Upload validation: accepts valid PDF/PNG/JPEG, rejects spoofed/unsupported/oversized files with ZERO orphans', async () => {
    const beforeFiles = new Set(await fs.readdir(UPLOAD_DIR));

    // 1. Spoofed PDF (fake text pretending to be application/pdf) -> 415
    const spoofForm = new FormData();
    spoofForm.append('document', new Blob([SPOOFED_PDF_BUFFER], { type: 'application/pdf' }), 'fake.pdf');
    const spoofRes = await fetch(`${baseUrl}/medical-records/${recordId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${doc1Token}` },
      body: spoofForm,
    });
    assert.equal(spoofRes.status, 415);

    // 2. Unsupported file type (.txt) -> 415
    const txtForm = new FormData();
    txtForm.append('document', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
    const txtRes = await fetch(`${baseUrl}/medical-records/${recordId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${doc1Token}` },
      body: txtForm,
    });
    assert.equal(txtRes.status, 415);

    // 3. Oversized file (> MAX_UPLOAD_SIZE_MB) -> 413
    const bigBuffer = Buffer.alloc((env.MAX_UPLOAD_SIZE_MB + 1) * 1024 * 1024);
    VALID_PDF_BUFFER.copy(bigBuffer, 0);
    const bigForm = new FormData();
    bigForm.append('document', new Blob([bigBuffer], { type: 'application/pdf' }), 'huge.pdf');
    const bigRes = await fetch(`${baseUrl}/medical-records/${recordId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${doc1Token}` },
      body: bigForm,
    });
    assert.equal(bigRes.status, 413);

    // Confirm zero orphaned files left after all 3 failed uploads
    const afterFailed = new Set(await fs.readdir(UPLOAD_DIR));
    assert.equal(afterFailed.size, beforeFiles.size);

    // 4. Valid PDF upload -> 201
    const pdfForm = new FormData();
    pdfForm.append('document', new Blob([VALID_PDF_BUFFER], { type: 'application/pdf' }), 'ecg-report.pdf');
    const pdfRes = await fetch(`${baseUrl}/medical-records/${recordId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${doc1Token}` },
      body: pdfForm,
    });
    const pdfBody = await pdfRes.json();
    assert.equal(pdfRes.status, 201);
    uploadedPdfDocId = pdfBody.data.docId;

    // 5. Unauthorized Doctor 2 tries uploading valid PNG -> 403 and NO orphan left
    const beforeDoc2 = new Set(await fs.readdir(UPLOAD_DIR));
    const pngForm = new FormData();
    pngForm.append('document', new Blob([VALID_PNG_BUFFER], { type: 'image/png' }), 'xray.png');
    const doc2Upload = await fetch(`${baseUrl}/medical-records/${recordId}/documents`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${doc2Token}` },
      body: pngForm,
    });
    assert.equal(doc2Upload.status, 403);
    assert.equal((await fs.readdir(UPLOAD_DIR)).length, beforeDoc2.size);

    // Confirm MongoDB stores metadata ONLY (never raw binary file bytes)
    const rawRecord = await models.MedicalRecord.findById(recordId).lean();
    assert.equal(rawRecord.documents.length, 1);
    assert.equal(rawRecord.documents[0].content, undefined);
    assert.equal(rawRecord.documents[0].buffer, undefined);
  });

  it('Streams medical document download via Readable stream, handles missing disk file (404), and deletes cleanly', async () => {
    // Patient 2 blocked from downloading Patient 1's PDF -> 403
    const idorDl = await fetch(
      `${baseUrl}/medical-records/${recordId}/documents/${uploadedPdfDocId}/download`,
      { headers: { Authorization: `Bearer ${p2Token}` } }
    );
    assert.equal(idorDl.status, 403);

    // Owning Patient 1 downloads exact streamed bytes
    const dlRes = await fetch(
      `${baseUrl}/medical-records/${recordId}/documents/${uploadedPdfDocId}/download`,
      { headers: { Authorization: `Bearer ${p1Token}` } }
    );
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(dlRes.headers.get('content-disposition'), /attachment; filename="ecg-report\.pdf"/);
    const downloadedBuf = Buffer.from(await dlRes.arrayBuffer());
    assert.deepEqual(downloadedBuf, VALID_PDF_BUFFER);

    // Simulate missing file on disk -> 404 clean JSON error
    const rec = await models.MedicalRecord.findById(recordId).lean();
    const diskPath = resolveSafeUploadPath(rec.documents[0].storedName);
    await safeDeleteFile(diskPath);

    const missingRes = await fetch(
      `${baseUrl}/medical-records/${recordId}/documents/${uploadedPdfDocId}/download`,
      { headers: { Authorization: `Bearer ${p1Token}` } }
    );
    assert.equal(missingRes.status, 404);

    // Delete document metadata -> 204
    const delRes = await fetch(
      `${baseUrl}/medical-records/${recordId}/documents/${uploadedPdfDocId}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${doc1Token}` } }
    );
    assert.equal(delRes.status, 204);
  });

  it('Streams CSV export via custom CsvTransformStream (HTTP response & Writable file stream)', async () => {
    // Patient 2 blocked from exporting Patient 1's history -> 403
    const idorCsv = await fetch(`${baseUrl}/medical-records/patient/${p1Id}/export`, {
      headers: { Authorization: `Bearer ${p2Token}` },
    });
    assert.equal(idorCsv.status, 403);

    // Patient 1 streams own history CSV -> 200
    const csvRes = await fetch(`${baseUrl}/medical-records/patient/${p1Id}/export`, {
      headers: { Authorization: `Bearer ${p1Token}` },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type'), /text\/csv/);
    const csvText = await csvRes.text();
    assert.match(csvText, /Record Code,Appointment ID,Date/);
    // RFC-4180 quoting verified on diagnosis containing a comma
    assert.match(csvText, /"Mild Hypertension, advice low-sodium diet"/);

    // Writable file stream + Transform stream test
    const exportPath = path.join(EXPORT_DIR, `p7_test_${runId}.csv`);
    tempExportFiles.push(exportPath);
    await writeCsvToFile(
      [{ code: 'MED-001', note: 'Line 1, test' }],
      [
        { key: 'code', label: 'Code' },
        { key: 'note', label: 'Note' },
      ],
      exportPath
    );
    const written = await fs.readFile(exportPath, 'utf8');
    assert.equal(written, 'Code,Note\nMED-001,"Line 1, test"\n');
  });
});
