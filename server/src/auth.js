import crypto from 'node:crypto';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { User, Profile } from './models.js';

export const oauthConfigured = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const adminEmails = new Set(String(process.env.ADMIN_EMAILS || '').split(',').map(email => email.trim().toLowerCase()).filter(Boolean));
const clientUrl = process.env.CLIENT_URL || 'http://localhost:5173';
const callbackUrl = process.env.GOOGLE_CALLBACK_URL || 'http://localhost:5000/api/auth/google/callback';

export function configureAuth(app, { googleStrategy } = {}) {
  if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is required in production');
  // Vercel terminates TLS at its edge proxy. Trust that hop so Express can
  // recognize HTTPS and emit the secure session cookie used by OAuth state.
  if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
  const sessionStore = MongoStore.create({ mongoUrl: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/dev_hire' });
  app.locals.sessionStore = sessionStore;
  app.use(session({
    name: 'devhire.sid', secret: process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex'),
    store: sessionStore,
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 }
  }));
  app.use(passport.initialize());
  app.use(passport.session());

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id, done) => {
    try { done(null, await User.findById(id)); } catch (error) { done(error); }
  });

  if (googleStrategy) passport.use(googleStrategy);
  else if (oauthConfigured) passport.use(new GoogleStrategy({
    clientID: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: callbackUrl, state: true
  }, async (_accessToken, _refreshToken, google, done) => {
    try { done(null, await findOrCreateGoogleUser(google)); }
    catch (error) { done(error); }
  }));

  app.get('/api/auth/google', oauthConfigured || googleStrategy ? passport.authenticate('google', { scope: ['profile', 'email'] }) : (_req, res) => res.status(503).json({ error: { code: 'OAUTH_NOT_CONFIGURED', message: 'Google sign-in is not configured yet' } }));
  if (oauthConfigured || googleStrategy) app.get('/api/auth/google/callback', passport.authenticate('google', { failureRedirect: `${clientUrl}/?auth=failed` }), (_req, res) => res.redirect(`${clientUrl}/?auth=success`));
  app.get('/api/auth/me', async (req, res, next) => {
    try {
      if (!req.user) return res.json({ data: null, oauthConfigured });
      const profile = await Profile.findOne({ userId: req.user.id }).lean();
      res.json({ data: { user: publicUser(req.user), profile }, oauthConfigured });
    } catch (error) { next(error); }
  });
  app.post('/api/auth/logout', (req, res, next) => {
    req.logout(error => {
      if (error) return next(error);
      req.session.destroy(error => {
        if (error) return next(error);
        res.clearCookie('devhire.sid'); res.json({ data: { loggedOut: true } });
      });
    });
  });
  app.patch('/api/profile', requireUser, async (req, res, next) => {
    try {
      const allowed = ['bio', 'location', 'skills', 'resumeUrl', 'portfolioUrl', 'theme'];
      const changes = Object.fromEntries(Object.entries(req.body).filter(([key]) => allowed.includes(key)));
      if (changes.theme && !['SYSTEM', 'LIGHT', 'DARK'].includes(changes.theme)) return res.status(400).json({ error: { code: 'INVALID_THEME', message: 'Invalid theme' } });
      if (changes.skills && (!Array.isArray(changes.skills) || changes.skills.length > 30)) return res.status(400).json({ error: { code: 'INVALID_SKILLS', message: 'Skills must be a short list' } });
      const profile = await Profile.findOneAndUpdate({ userId: req.user.id }, { $set: changes }, { new: true, upsert: true, runValidators: true });
      res.json({ data: profile });
    } catch (error) { next(error); }
  });
}

export async function findOrCreateGoogleUser(google) {
  const email = google.emails?.[0]?.value?.toLowerCase();
  if (!email || google._json?.email_verified !== true || !google.id) return false;
  let user = await User.findOne({ googleSubject: google.id });
  const isConfiguredAdmin = adminEmails.has(email);
  if (!user) {
    user = await User.create({ googleSubject: google.id, email, displayName: google.displayName || email, avatarUrl: google.photos?.[0]?.value, accountRole: isConfiguredAdmin ? 'ADMIN' : 'USER' });
    await Profile.create({ userId: user.id });
  } else if (isConfiguredAdmin && user.accountRole !== 'ADMIN') {
    user.accountRole = 'ADMIN'; await user.save();
  }
  return user.accountStatus === 'ACTIVE' ? user : false;
}

function publicUser(user) { return { id: user.id, displayName: user.displayName, email: user.email, avatarUrl: user.avatarUrl, accountRole: user.accountRole, isHirer: user.isHirer }; }
export function requireUser(req, res, next) {
  if (!req.user || req.user.accountStatus !== 'ACTIVE') return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to continue' } });
  next();
}
export function requireAdmin(req, res, next) {
  if (!req.user || req.user.accountStatus !== 'ACTIVE') return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to continue' } });
  if (req.user.accountRole !== 'ADMIN') return res.status(403).json({ error: { code: 'ADMIN_REQUIRED', message: 'Administrator access is required' } });
  next();
}
