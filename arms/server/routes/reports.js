import express from 'express';
import { q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();
router.use(verifyJWT, requireRole('admin'));

// S16: Load factor report
router.get('/load-factor', async (_req, res) => {
  try {
    const result = await q('SELECT * FROM v_flight_load_factor ORDER BY scheduled_departure DESC');
    return res.json({ rows: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S16: Advance vs realised revenue report
router.get('/revenue', async (_req, res) => {
  try {
    const result = await q('SELECT * FROM v_revenue_summary ORDER BY scheduled_departure DESC');
    return res.json({ rows: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S16: Crew staffing report (supports ?shortfallOnly=true)
router.get('/staffing', async (req, res) => {
  try {
    const onlyShortfall = req.query.shortfallOnly === 'true';
    const sql = onlyShortfall
      ? 'SELECT * FROM v_crew_staffing WHERE shortfall > 0 ORDER BY scheduled_departure ASC'
      : 'SELECT * FROM v_crew_staffing ORDER BY shortfall DESC, scheduled_departure ASC';
    const result = await q(sql);
    return res.json({ rows: result.rows });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
