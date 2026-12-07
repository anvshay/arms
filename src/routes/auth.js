const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { wrap, setFlash } = require('../util');

const router = express.Router();

// Send each role to its own home page.
router.get('/', (req, res) => {
  const user = req.session.user;
  if (!user) return res.redirect('/login');
  if (user.role === 'staff') return res.redirect('/staff');
  res.render('coming_soon');
});

router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('login');
});

router.post(
  '/login',
  wrap(async (req, res) => {
    const { username, password } = req.body;

    // Q1: find the account by username
    const { rows } = await db.query(
      `SELECT user_id, username, password_hash, first_name, last_name, user_role, is_active
         FROM user_account
        WHERE username = $1`,
      [username || '']
    );
    const account = rows[0];
    const passwordOk = account && (await bcrypt.compare(password || '', account.password_hash));

    // BR2: inactive accounts cannot log in
    if (!passwordOk || !account.is_active) {
      setFlash(req, 'error', 'Invalid username or password, or the account is inactive.');
      return res.redirect('/login');
    }

    const user = {
      id: account.user_id,
      username: account.username,
      name: `${account.first_name} ${account.last_name}`,
      role: account.user_role,
    };

    // Q2: staff are tied to one airport
    if (user.role === 'staff') {
      const staff = await db.query(
        `SELECT s.airport_id, a.iata_code, a.city
           FROM staff s
           JOIN airport a ON a.airport_id = s.airport_id
          WHERE s.user_id = $1`,
        [user.id]
      );
      user.airportId = staff.rows[0].airport_id;
      user.airportCode = staff.rows[0].iata_code;
      user.airportCity = staff.rows[0].city;
    }

    // Q3: record the login time
    await db.query('UPDATE user_account SET last_login = now() WHERE user_id = $1', [user.id]);

    req.session.user = user;
    res.redirect('/');
  })
);

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

module.exports = router;
