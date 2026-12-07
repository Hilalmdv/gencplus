/**
 * Runs before every test file, before the app is imported.
 * - The database lives in memory and starts empty for each file.
 * - SMTP looks configured, but nodemailer is replaced by an outbox in memory:
 *   letters are rendered and recorded exactly as in production, nothing leaves the machine.
 * - server/.env is never read (only index.ts and seed.ts import dotenv; tests import neither).
 */
import { vi } from "vitest";

Object.assign(process.env, {
  NODE_ENV: "test",
  PGLITE_DIR: "memory://",
  DATABASE_URL: "",
  JWT_SECRET: "test-secret",
  SMTP_HOST: "smtp.test.invalid",
  SMTP_PORT: "465",
  SMTP_USER: "team@test.invalid",
  SMTP_PASS: "not-a-real-password",
  MAIL_FROM: "Gənc+ <team@test.invalid>",
  CONTACT_TO: "team@test.invalid",
  CONTACT_EMAIL: "hello@test.invalid",
  SITE_URL: "https://genc.test",
  ADMIN_EMAIL: "admin@test.invalid",
  ADMIN_PASSWORD: "admin-pass-123",
  ADMIN_NAME: "Test Admin",
  CLIENT_ORIGIN: "",
});

export type SentMail = { from: string; to: string; replyTo?: string; subject: string; text: string; html: string };

const outbox: SentMail[] = [];
(globalThis as any).__outbox = outbox;
// Flip to make the next sends fail, to test how failures are recorded.
(globalThis as any).__smtpFail = false;

vi.mock("nodemailer", () => {
  const createTransport = () => ({
    sendMail: async (m: SentMail) => {
      if ((globalThis as any).__smtpFail) throw new Error("SMTP down (test)");
      (globalThis as any).__outbox.push(m);
      return { messageId: `test-${Date.now()}` };
    },
  });
  return { default: { createTransport }, createTransport };
});

// Quiet logs from the app itself; failures still print.
vi.spyOn(console, "log").mockImplementation(() => {});
