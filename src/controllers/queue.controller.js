'use strict';

const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const queueService = require('../services/queue.service');

const metaOf = (req) => ({ requestId: req.requestId, ipAddress: req.ip });

const getDoctorQueue = asyncHandler(async (req, res) => {
  const queue = await queueService.getDoctorQueue(
    req.validated.params.doctorId,
    req.validated.query.date,
    req.user
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Doctor daily queue retrieved',
    data: queue,
  });
});

const getMyQueueStatus = asyncHandler(async (req, res) => {
  const status = await queueService.getMyQueueStatus(
    req.validated.params.appointmentId,
    req.user
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: 'Queue status retrieved',
    data: status,
  });
});

const callNext = asyncHandler(async (req, res) => {
  const called = await queueService.callNextPatient(
    req.validated.params.doctorId,
    req.validated.body ? req.validated.body.date : undefined,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: `Called next patient: ${called.tokenCode}`,
    data: called,
  });
});

const updateStatus = asyncHandler(async (req, res) => {
  const updated = await queueService.updateQueueStatus(
    req.validated.params.queueId,
    req.validated.body,
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: `Queue entry updated to "${updated.status}"`,
    data: updated,
  });
});

const requeue = asyncHandler(async (req, res) => {
  const requeued = await queueService.requeueMissedPatient(
    req.validated.params.queueId,
    req.validated.body || {},
    req.user,
    metaOf(req)
  );
  return sendSuccess(res, {
    statusCode: 200,
    message: `Missed token ${requeued.tokenCode} re-queued`,
    data: requeued,
  });
});

module.exports = {
  getDoctorQueue,
  getMyQueueStatus,
  callNext,
  updateStatus,
  requeue,
};
