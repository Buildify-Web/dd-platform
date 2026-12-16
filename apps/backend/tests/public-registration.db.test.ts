import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { db, disconnectDb } from "../src/lib/db";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Sign-up intake: POST /v1/public/registrations (the parent and teacher apps, no sign-in).
 * Runs only when TEST_DATABASE_URL is set (use a throwaway database: tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;

const studentBody = () => ({
  type: "STUDENT",
  data: {
    studentName: "Test Child",
    grade: "GRADE_6",
    fatherName: "Test Father",
    motherName: "Test Mother",
    mobile: "9000000001",
    email: `parent-${randomUUID()}@example.test`,
    address: "12 Test Street, Chennai",
    courseIds: [randomUUID()],
    learningMode: "GROUP",
    sessionType: "OFFLINE",
  },
});

const staffBody = () => ({
  type: "STAFF",
  data: {
    name: "Test Teacher",
    mobile: "9000000002",
    email: `teacher-${randomUUID()}@example.test`,
    address: "4 Test Avenue, Chennai",
    subject: "Maths",
  },
});

describe.skipIf(!enabled)("public registration intake (database)", () => {
  let app: ReturnType<typeof createApp>;
  let hits = 0;

  beforeAll(() => {
    useTestEnv();
    app = createApp();
  });
  beforeEach(async () => {
    await db().registration.deleteMany();
  });
  afterAll(async () => {
    await disconnectDb();
  });

  const post = (body: object) =>
    request(app).post("/v1/public/registrations").set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.20").send(body);

  it("a parent registration is stored as PENDING with a code, and creates no login", async () => {
    const body = studentBody();
    const res = await post(body);
    hits++;
    expect(res.status).toBe(201);
    expect(res.body.status).toBe("PENDING");
    expect(res.body.code).toMatch(/^REG-\d{4}$/);

    const row = await db().registration.findUniqueOrThrow({ where: { code: res.body.code } });
    expect(row.type).toBe("STUDENT");
    expect(row.status).toBe("PENDING");
    expect((row.data as Record<string, unknown>).email).toBe(body.data.email);

    // Nothing can sign in until the office approves the registration.
    expect(await db().user.count({ where: { email: body.data.email } })).toBe(0);
  });

  it("a teacher registration is stored as a STAFF registration", async () => {
    const res = await post(staffBody());
    hits++;
    expect(res.status).toBe(201);
    const row = await db().registration.findUniqueOrThrow({ where: { code: res.body.code } });
    expect(row.type).toBe("STAFF");
    expect(row.status).toBe("PENDING");
  });

  it("refuses an invalid body with a field-level error, and stores nothing", async () => {
    const bad = studentBody();
    bad.data.mobile = "12345"; // not 10 digits
    bad.data.courseIds = [];   // at least one course
    const res = await post(bad);
    hits++;
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBeTruthy();
    expect(await db().registration.count()).toBe(0);
  });

  it("refuses an unknown registration type", async () => {
    const res = await post({ type: "ADMIN", data: {} });
    hits++;
    expect(res.status).toBe(400);
  });

  it("limits intake to 10 submissions per hour per IP, then answers 429", async () => {
    // The limiter counts every request, valid or not, so send until the 429 arrives.
    let limited = 0;
    for (let i = 0; i < 12 && limited === 0; i++) {
      const res = await post(studentBody());
      hits++;
      if (res.status === 429) {
        limited = hits;
        expect(res.headers["retry-after"]).toBeTruthy();
      }
    }
    expect(limited).toBe(11);
  });
});
