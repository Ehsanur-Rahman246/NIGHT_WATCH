const express = require('express');
const { decide } = require('../controllers/decide.controller');

const router = express.Router();

router.post('/', decide);

module.exports = router;
