require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const db = require('./db');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev-only-secret',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true },
  })
);

// Make the logged-in user and any one-shot flash message available to every view.
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
});

// View helpers: dates in Pakistan time, money with two decimals.
app.locals.fmt = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', dateStyle: 'medium', timeStyle: 'short' }) : '-';
app.locals.money = (n) =>
  n === null || n === undefined
    ? '-'
    : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

app.use('/', require('./routes/auth'));
app.use('/staff', require('./routes/staff'));

app.use((req, res) => {
  res.status(404).render('error', { message: 'Page not found.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).render('error', { message: err.message || 'Something went wrong.' });
});

const port = process.env.PORT || 3000;
app.listen(port, async () => {
  console.log(`ARMS running at http://localhost:${port}`);
  try {
    await db.query('SELECT 1');
    console.log('Connected to PostgreSQL');
  } catch (e) {
    console.error('Could not connect to PostgreSQL:', e.message);
    console.error('Check the PG* values in your .env file.');
  }
});
