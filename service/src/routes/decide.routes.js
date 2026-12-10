import express from 'express';
import { decide } from '../controllers/decide.controller.js';

const router = express.Router();

router.post('/', decide);

export default router;
