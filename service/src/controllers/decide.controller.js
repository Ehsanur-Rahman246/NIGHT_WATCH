const { handleEvent } = require('../services/event.service');

async function decide(req, res) {
  try {
    const raw = req.body === undefined || req.body === null ? '' : req.body;
    const [status, body] = await handleEvent(raw);
    return res.status(status).json(body);
  } catch (error) {
    console.error('[decide] controller failure:', error);
    return res.status(500).json({ error: 'INTERNAL_ERROR' });
  }
}

module.exports = {
  decide,
};
