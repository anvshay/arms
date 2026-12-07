// Express 4 does not catch errors thrown in async handlers, so wrap them.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Only allow redirects back to pages inside the staff area.
const safeBack = (back) => (typeof back === 'string' && back.startsWith('/staff') ? back : '/staff');

// One-shot message shown on the next page (success or error).
const setFlash = (req, type, msg) => {
  req.session.flash = { type, msg };
};

// Reads :id from the URL; returns null when it is not a positive integer.
const idParam = (req, name = 'id') => {
  const n = Number.parseInt(req.params[name], 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

module.exports = { wrap, safeBack, setFlash, idParam };
