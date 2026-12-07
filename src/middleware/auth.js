function requireRole(...roles) {
  return (req, res, next) => {
    const user = req.session.user;
    if (!user) return res.redirect('/login');
    if (!roles.includes(user.role)) {
      return res.status(403).render('error', { message: 'You do not have access to this page.' });
    }
    next();
  };
}

module.exports = { requireRole };
