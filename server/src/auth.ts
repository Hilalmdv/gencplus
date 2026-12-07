import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { query } from "./db.js";

const isProd = process.env.NODE_ENV === "production";
const SECRET = process.env.JWT_SECRET || (isProd ? "" : "dev-only-secret-change-me");
if (!SECRET) throw new Error("JWT_SECRET must be set in production");

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

declare global {
  namespace Express {
    interface Request {
      userId?: number;
      userRole?: string;
      tokenIssuedAt?: number;
      /** Session generation from the token; undefined for tokens issued before versions existed. */
      tokenVersion?: number;
    }
  }
}

/** `version` is the account's token_version: a password change raises it and voids older sessions. */
export function signToken(userId: number, version = 0) {
  return jwt.sign({ sub: String(userId), v: version }, SECRET, { expiresIn: "30d" });
}

/** Reads the Bearer token if present; never rejects. */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    try {
      const payload = jwt.verify(header.slice(7), SECRET) as jwt.JwtPayload;
      req.userId = Number(payload.sub);
      req.tokenIssuedAt = payload.iat;
      req.tokenVersion = typeof payload.v === "number" ? payload.v : undefined;
    } catch {
      // invalid/expired token → treat as anonymous
    }
  }
  next();
}

/** Signed-in, existing and not blocked. A blocked or deleted account gets 401 so the client signs out. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  optionalAuth(req, res, async () => {
    if (!req.userId) return next(new HttpError(401, "Bu əməliyyat üçün daxil olun"));
    try {
      const [u] = await query("SELECT role, blocked_at, password_changed_at, token_version FROM users WHERE id = $1", [req.userId]);
      if (!u) return next(new HttpError(401, "Hesab tapılmadı, yenidən daxil olun"));
      if (u.blocked_at) return next(new HttpError(401, "Hesabınız bloklanıb"));
      // A password change signs out every session issued before it. Tokens carry the account's
      // session version; older tokens without one fall back to the time of the change.
      const stale =
        req.tokenVersion !== undefined
          ? req.tokenVersion !== u.token_version
          : Boolean(u.password_changed_at) && (req.tokenIssuedAt ?? 0) < Math.floor(new Date(u.password_changed_at).getTime() / 1000);
      if (stale) return next(new HttpError(401, "Şifrə dəyişdirilib, yenidən daxil olun"));
      req.userRole = u.role;
      next();
    } catch (e) {
      next(e);
    }
  });
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  requireAuth(req, res, (err?: unknown) => {
    if (err) return next(err);
    if (req.userRole !== "admin") return next(new HttpError(403, "Bu bölmə yalnız adminlər üçündür"));
    next();
  });
}
