'use strict';

const express = require('express');
const { authenticate, authorizeRoles } = require('../middleware/auth.middleware');
const { ROLES } = require('../config/constants');
const { getDbStats } = require('../controllers/diagnostics.controller');

const router = express.Router();

router.get('/db-stats', authenticate, authorizeRoles(ROLES.ADMIN), getDbStats);

module.exports = router;
