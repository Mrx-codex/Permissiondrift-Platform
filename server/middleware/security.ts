import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebaseAdmin.ts';
import { logStructured } from '../lib/logger.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'sassigasmi8@gmail.com';

export function isPlatformAdminToken(user: DecodedIdToken | undefined): boolean {
  if (!user || !user.email_verified) return false;
  const envAdmin = process.env['ADMIN_EMAIL']?.trim().toLowerCase();
  const email = user.email?.toLowerCase();
  if (!email) return false;
  return email === BOOTSTRAPPED_ADMIN_EMAIL || (Boolean(envAdmin) && email === envAdmin);
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing bearer token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty bearer token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Forbidden: Verified email address is required.' });
      return;
    }
    req.user = decoded;
    next();
  } catch (err) {
    logStructured('warn', 'Firebase ID token verification failed', {
      path: req.path,
      reason: err instanceof Error ? err.message : 'invalid_token',
    });
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token.' });
  }
}

export function requirePlatformAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!isPlatformAdminToken(req.user)) {
    res.status(403).json({ error: 'Forbidden: Platform administrator privileges required.' });
    return;
  }
  next();
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const globalRateStore = globalThis as typeof globalThis & {
  __pdRateBuckets?: Map<string, RateBucket>;
};
const rateBuckets = (globalRateStore.__pdRateBuckets ??= new Map());

export function createRateLimiter(options: { windowMs: number; max: number; prefix: string }) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.prefix}:${clientIp}`;
    const existing = rateBuckets.get(key);
    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }
    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfter = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    next();
  };
}
