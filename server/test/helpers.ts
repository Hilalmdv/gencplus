import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../src/app.js";
import { migrate, query } from "../src/db.js";
import { ensureCategories } from "../src/categories.js";
import { ensureAdmin } from "../src/routes/admin.js";
import type { SentMail } from "./setup.js";

export { query };

export const outbox = (): SentMail[] => (globalThis as any).__outbox;
export const ADMIN = { email: process.env.ADMIN_EMAIL!, password: process.env.ADMIN_PASSWORD! };
export const TEAM = process.env.CONTACT_TO!;

let counter = 0;
/** A fresh, unique address for each test user. */
export const email = (name = "user") => `${name}.${++counter}.${Date.now().toString(36)}@test.invalid`;

/** One day from now at a round hour, or `hours` from now. */
export const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

export async function boot() {
  await migrate();
  await ensureCategories();
  await ensureAdmin();
  const app = createApp();
  const http = () => request(app);

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function register(name = "Test User", address = email(), password = "secret123") {
    const res = await http().post("/api/auth/register").send({ name, email: address, password });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return { token: res.body.token as string, user: res.body.user, email: address, password };
  }

  async function login(address: string, password: string) {
    return http().post("/api/auth/login").send({ email: address, password });
  }

  async function adminToken() {
    const res = await login(ADMIN.email, ADMIN.password);
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  const activityBody = (over: Record<string, unknown> = {}) => ({
    category: "sport",
    title: "Axşam futbolu",
    description: "Dostluq oyunu, hamı qoşula bilər.",
    startsAt: inHours(26),
    district: "Yasamal",
    place: "Stadion",
    groupSize: 2,
    spots: 3,
    costAzn: 0,
    phone: "050 123 45 67",
    ...over,
  });

  async function createActivity(token: string, over: Record<string, unknown> = {}) {
    const res = await http().post("/api/activities").set(auth(token)).send(activityBody(over));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body;
  }

  return { app, http, auth, register, login, adminToken, activityBody, createActivity };
}

/** Background letters (sendLater) arrive a moment after the response: wait for them. */
export async function waitForMail(match: (m: SentMail) => boolean, timeout = 3000): Promise<SentMail> {
  const end = Date.now() + timeout;
  for (;;) {
    const found = outbox().find(match);
    if (found) return found;
    if (Date.now() > end) throw new Error(`No letter matched within ${timeout}ms. Sent: ${outbox().map((m) => `${m.to}: ${m.subject}`).join(" | ")}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

/** Lets pending background sends finish, then returns letters to an address. */
export async function mailsTo(address: string, settle = 300) {
  await new Promise((r) => setTimeout(r, settle));
  return outbox().filter((m) => m.to === address);
}
