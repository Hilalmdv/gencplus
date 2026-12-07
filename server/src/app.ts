import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import { z, ZodError } from "zod";
import { HttpError } from "./auth.js";
import { authRouter } from "./routes/auth.js";
import { activitiesRouter } from "./routes/activities.js";
import { adminRouter } from "./routes/admin.js";
import { siteRouter } from "./routes/site.js";

// Default validation messages in Azerbaijani (schema-specific messages still win).
z.config({
  customError: (iss) => `Məlumat düzgün deyil${iss.path?.length ? ` (${iss.path.join(".")})` : ""}`,
});

/** The HTTP API, without starting a server or touching the database (index.ts does that; tests use it directly). */
export function createApp() {
  const app = express();
  // Behind Render's proxy: take the client IP from X-Forwarded-For (used by the login limiter).
  app.set("trust proxy", 1);

  // CLIENT_ORIGIN: comma-separated list of allowed frontend URLs, or empty = allow all.
  // Auth uses a Bearer token (no cookies), so allowing all origins is safe.
  const origins = (process.env.CLIENT_ORIGIN || "").split(",").map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origins.length ? origins : true }));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.use("/api", authRouter);
  app.use("/api", activitiesRouter);
  app.use("/api", siteRouter);
  app.use("/api", adminRouter);

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Tapılmadı")));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: err.issues[0]?.message ?? "Məlumat düzgün deyil" });
    }
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    // Malformed JSON body and similar client errors from express itself.
    if (typeof err === "object" && err && "status" in err && typeof err.status === "number" && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: "Sorğu düzgün deyil" });
    }
    console.error(err);
    res.status(500).json({ error: "Serverdə xəta baş verdi" });
  });

  return app;
}
