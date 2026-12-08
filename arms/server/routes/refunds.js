import express from 'express';
import { q } from '../db.js';
import { verifyJWT, requireRole } from '../middleware/auth.js';
import { handleRouteError } from '../middleware/errors.js';

const router = express.Router();
const customerOnly = [verifyJWT, requireRole('customer')];

// S7: Preview refund quote via fn_refund_quote
router.get('/refunds/quote/:ticketId', ...customerOnly, async (req, res) => {
  const ticketId = Number(req.params.ticketId);
  try {
    const check = await q(
      `SELECT t.ticket_id
         FROM ticket t
         JOIN booking b ON b.booking_id = t.booking_id
        WHERE t.ticket_id = $1 AND b.booked_by = $2`,
      [ticketId, req.user.userId]
    );
    if (check.rowCount === 0) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    const result = await q('SELECT * FROM fn_refund_quote($1)', [ticketId]);
    return res.json({ quote: result.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S7: Request refund via sp_request_refund
router.post('/refunds', ...customerOnly, async (req, res) => {
  const { ticketId, paymentId, refundType, reason } = req.body;
  try {
    let resolvedPaymentId = paymentId ? Number(paymentId) : null;
    if (!resolvedPaymentId) {
      const payRes = await q(
        `SELECT p.payment_id
           FROM payment p
           JOIN ticket t ON t.booking_id = p.booking_id
          WHERE t.ticket_id = $1 AND p.payment_status = 'completed'
          ORDER BY p.payment_date DESC, p.payment_id DESC
          LIMIT 1`,
        [Number(ticketId)]
      );
      if (payRes.rowCount === 0) {
        return res.status(400).json({ error: 'No completed payment exists for this ticket to refund against' });
      }
      resolvedPaymentId = payRes.rows[0].payment_id;
    }

    const r = await q(
      'CALL sp_request_refund($1, $2, $3, $4, $5, NULL)',
      [Number(ticketId), resolvedPaymentId, req.user.userId, refundType || 'voluntary', reason?.trim() || null]
    );
    const refundRes = await q('SELECT * FROM refund WHERE refund_id = $1', [r.rows[0].p_refund_id]);
    return res.status(201).json({ refund: refundRes.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S9: Customer loyalty accounts & miles ledger
router.get('/loyalty', ...customerOnly, async (req, res) => {
  try {
    const accountsRes = await q(
      `SELECT la.*, p.first_name, p.last_name, p.passport_number
         FROM loyalty_account la
         JOIN passenger p ON p.passenger_id = la.passenger_id
        WHERE p.saved_by_customer_id = $1 OR p.linked_user_id = $1
        ORDER BY la.loyalty_id`,
      [req.user.userId]
    );
    const loyaltyIds = accountsRes.rows.map((a) => a.loyalty_id);
    let transactions = [];
    if (loyaltyIds.length > 0) {
      const txRes = await q(
        `SELECT lt.*, f.flight_number
           FROM loyalty_transaction lt
           LEFT JOIN ticket t ON t.ticket_id = lt.ticket_id
           LEFT JOIN flight f ON f.flight_id = t.flight_id
          WHERE lt.loyalty_id = ANY($1::int[])
          ORDER BY lt.transaction_date DESC, lt.transaction_id DESC`,
        [loyaltyIds]
      );
      transactions = txRes.rows;
    }
    return res.json({ accounts: accountsRes.rows, transactions });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

// S9: Enroll passenger in loyalty via sp_enroll_loyalty
router.post('/loyalty/enroll', ...customerOnly, async (req, res) => {
  const { passengerId } = req.body;
  try {
    const check = await q(
      `SELECT passenger_id FROM passenger
        WHERE passenger_id = $1 AND (saved_by_customer_id = $2 OR linked_user_id = $2)`,
      [Number(passengerId), req.user.userId]
    );
    if (check.rowCount === 0) {
      return res.status(404).json({ error: 'Passenger not found in your saved passengers' });
    }
    const r = await q('CALL sp_enroll_loyalty($1, NULL)', [Number(passengerId)]);
    const acc = await q('SELECT * FROM loyalty_account WHERE loyalty_id = $1', [r.rows[0].p_loyalty_id]);
    return res.status(201).json({ account: acc.rows[0] });
  } catch (err) {
    return handleRouteError(res, err);
  }
});

export default router;
