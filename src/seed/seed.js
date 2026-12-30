'use strict';

const bcrypt = require('bcrypt');
const { env } = require('../config/env');
const { ROLES, DEFAULT_CONSULTATION_SESSIONS } = require('../config/constants');
const { connectMongo, syncModelIndexes, closeMongo } = require('../db/mongo');
const { connectSqlite, runMigrations, closeSqlite } = require('../db/sqlite');
const reportingRepo = require('../repositories/reporting.repository');
const models = require('../models');

/**
 * Idempotent bootstrap & dummy hospital seed script for academic demos.
 * Creates:
 *  - 1 Admin account (reads SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD from env if set)
 *  - 3 Departments (CARD, PED, ORTH) + matching SQLite SLA targets
 *  - 2 Doctors with weekly schedules
 *  - 1 Dummy Patient account
 *
 * Run with: node src/seed/seed.js
 */
async function seedDatabase() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@mediqueue.local').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD || 'AdminPass123';
  const demoPassword = process.env.SEED_DEMO_PASSWORD || 'DemoPass123';

  const saltRounds = env.BCRYPT_SALT_ROUNDS || 10;

  await connectMongo();
  await syncModelIndexes(models);
  await connectSqlite();
  await runMigrations();

  // 1. Admin bootstrap
  let adminUser = await models.User.findOne({ email: adminEmail });
  if (!adminUser) {
    const passwordHash = await bcrypt.hash(adminPassword, saltRounds);
    adminUser = await models.User.create({
      fullName: 'MediQueue Administrator',
      email: adminEmail,
      phone: '9000000001',
      passwordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
    console.log(`[SEED] Created Admin user: ${adminEmail}`);
  } else {
    console.log(`[SEED] Admin user already exists: ${adminEmail}`);
  }

  // 2. Departments (MongoDB + SQLite SLA targets)
  const departmentsToSeed = [
    {
      code: 'CARD',
      name: 'Cardiology',
      description: 'Heart and cardiovascular care',
      floor: '2nd Floor',
      contactExtension: '201',
      sla: { maxWaitMinutes: 25, maxDailyLoad: 30, escalationNoShowRatePct: 15 },
    },
    {
      code: 'PED',
      name: 'Pediatrics',
      description: 'Child and adolescent healthcare',
      floor: '1st Floor',
      contactExtension: '101',
      sla: { maxWaitMinutes: 20, maxDailyLoad: 40, escalationNoShowRatePct: 20 },
    },
    {
      code: 'ORTH',
      name: 'Orthopedics',
      description: 'Bone, joint, and sports injury care',
      floor: '3rd Floor',
      contactExtension: '301',
      sla: { maxWaitMinutes: 30, maxDailyLoad: 25, escalationNoShowRatePct: 20 },
    },
  ];

  const deptByCode = {};
  for (const d of departmentsToSeed) {
    let dept = await models.Department.findOne({ code: d.code });
    if (!dept) {
      dept = await models.Department.create({
        code: d.code,
        name: d.name,
        description: d.description,
        floor: d.floor,
        contactExtension: d.contactExtension,
        isActive: true,
      });
      console.log(`[SEED] Created Department: ${d.code}`);
    }
    deptByCode[d.code] = dept;

    const existingSla = await reportingRepo.getSlaTargetByCode(d.code);
    if (!existingSla) {
      await reportingRepo.createSlaTarget({
        departmentCode: d.code,
        departmentName: d.name,
        ...d.sla,
      });
      console.log(`[SEED] Created SQLite SLA target: ${d.code}`);
    }
  }

  // 3. Dummy Doctors (Mon–Sat: Morning 09:00–13:00 + Evening 16:00–22:30, 15-min slots)
  const standardWeekSchedule = [1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) =>
    DEFAULT_CONSULTATION_SESSIONS.map((session) => ({
      dayOfWeek,
      startTime: session.startTime,
      endTime: session.endTime,
      slotDurationMinutes: 15,
    }))
  );

  const doctorsToSeed = [
    {
      fullName: 'Dr. Aarav Sharma',
      email: 'dr.sharma@mediqueue.local',
      phone: '9000000101',
      doctorCode: 'DOC-CARD01',
      departmentCode: 'CARD',
      specialization: 'Interventional Cardiology',
      qualifications: ['MBBS', 'MD', 'DM'],
      experienceYears: 12,
      consultationFee: 800,
      avgConsultationMinutes: 15,
      maxDailyPatients: 20,
    },
    {
      fullName: 'Dr. Meera Iyer',
      email: 'dr.iyer@mediqueue.local',
      phone: '9000000102',
      doctorCode: 'DOC-PED001',
      departmentCode: 'PED',
      specialization: 'General Pediatrics',
      qualifications: ['MBBS', 'MD'],
      experienceYears: 8,
      consultationFee: 500,
      avgConsultationMinutes: 15,
      maxDailyPatients: 25,
    },
  ];

  for (const docInfo of doctorsToSeed) {
    let user = await models.User.findOne({ email: docInfo.email });
    if (!user) {
      const passwordHash = await bcrypt.hash(demoPassword, saltRounds);
      user = await models.User.create({
        fullName: docInfo.fullName,
        email: docInfo.email,
        phone: docInfo.phone,
        passwordHash,
        role: ROLES.DOCTOR,
        isActive: true,
      });
      console.log(`[SEED] Created Doctor user: ${docInfo.email}`);
    }

    const existingDoc = await models.Doctor.findOne({ userId: user._id });
    if (!existingDoc) {
      await models.Doctor.create({
        userId: user._id,
        doctorCode: docInfo.doctorCode,
        departmentId: deptByCode[docInfo.departmentCode]._id,
        specialization: docInfo.specialization,
        qualifications: docInfo.qualifications,
        experienceYears: docInfo.experienceYears,
        consultationFee: docInfo.consultationFee,
        avgConsultationMinutes: docInfo.avgConsultationMinutes,
        maxDailyPatients: docInfo.maxDailyPatients,
        weeklySchedule: standardWeekSchedule,
        isAvailable: true,
        isActive: true,
      });
      console.log(`[SEED] Created Doctor profile: ${docInfo.doctorCode}`);
    }
  }

  // 4. Dummy Patient
  const patientEmail = 'patient.demo@mediqueue.local';
  let patientUser = await models.User.findOne({ email: patientEmail });
  if (!patientUser) {
    const passwordHash = await bcrypt.hash(demoPassword, saltRounds);
    patientUser = await models.User.create({
      fullName: 'Rohan Verma',
      email: patientEmail,
      phone: '9000000201',
      passwordHash,
      role: ROLES.PATIENT,
      isActive: true,
    });
    console.log(`[SEED] Created Patient user: ${patientEmail}`);
  }

  const existingPatient = await models.Patient.findOne({ userId: patientUser._id });
  if (!existingPatient) {
    await models.Patient.create({
      userId: patientUser._id,
      patientCode: 'PAT-DEMO01',
      gender: 'male',
      bloodGroup: 'O+',
      allergies: ['Penicillin'],
      address: 'Bengaluru, Karnataka',
    });
    console.log('[SEED] Created Patient profile: PAT-DEMO01');
  }

  console.log('[SEED] Completed successfully.');
}

if (require.main === module) {
  seedDatabase()
    .catch((err) => {
      console.error('[SEED ERROR]', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeMongo().catch(() => {});
      await closeSqlite().catch(() => {});
    });
}

module.exports = { seedDatabase };
