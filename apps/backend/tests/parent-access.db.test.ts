import request from "supertest";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { db, disconnectDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/crypto";
import { resetAllLimits } from "../src/modules/auth/limits";
import { TEST_INTERNAL_KEY, useTestEnv } from "./helpers";

/**
 * Phase 1 (parent identity): a parent signs in, sees only their own children, and cannot reach any
 * staff or admin route. Runs only when TEST_DATABASE_URL is set (the tables are wiped):
 *   TEST_DATABASE_URL=postgresql://…/dd_auth_test pnpm --filter @dd/backend test
 */
const enabled = !!process.env.TEST_DATABASE_URL;
const PASSWORD = "ParentPass1";

describe.skipIf(!enabled)("parent access (database)", () => {
  let app: ReturnType<typeof createApp>;
  let parentToken = "";
  let otherParentToken = "";
  let staffToken = "";
  let adminToken = "";
  let childA = "";
  let childB = "";

  const withAuth = (method: "get" | "post", path: string, token: string) =>
    request(app)[method](path).set("x-internal-key", TEST_INTERNAL_KEY).set("x-client-ip", "203.0.113.30").set("Authorization", `Bearer ${token}`);

  async function signIn(email: string, portal: "parent" | "staff" | "admin"): Promise<string> {
    const res = await request(app)
      .post("/v1/auth/login")
      .set("x-internal-key", TEST_INTERNAL_KEY)
      .set("x-client-ip", "203.0.113.30")
      .send({ email, password: PASSWORD, portal, rememberMe: true });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  beforeAll(() => {
    useTestEnv();
    app = createApp();
  });

  beforeEach(async () => {
    resetAllLimits();
    // The test database is throwaway. Static statement, no input.
    await db().$executeRawUnsafe(
      `TRUNCATE "Notification", "StudentParent", "Session", "AuthToken", "PasswordHistory", "AuthEvent", "User", "Student" CASCADE`,
    );
    const passwordHash = await hashPassword(PASSWORD);

    const parent = await db().user.create({ data: { email: "ishani@parent.test", name: "Ishani", role: "PARENT", status: "ACTIVE", passwordHash } });
    const other = await db().user.create({ data: { email: "other@parent.test", name: "Other", role: "PARENT", status: "ACTIVE", passwordHash } });
    await db().user.create({ data: { email: "staff@school.test", name: "Staff", role: "STAFF", status: "ACTIVE", passwordHash } });
    await db().user.create({ data: { email: "admin@school.test", name: "Admin", role: "ADMIN", status: "ACTIVE", passwordHash, isMainAdmin: true } });

    const a = await db().student.create({ data: { code: "DD-T101", name: "Child A", grade: "GRADE_9", mobile: "9000000101" } });
    const b = await db().student.create({ data: { code: "DD-T102", name: "Child B", grade: "GRADE_9", mobile: "9000000102" } });
    childA = a.id;
    childB = b.id;
    await db().studentParent.create({ data: { userId: parent.id, studentId: a.id } });
    await db().studentParent.create({ data: { userId: other.id, studentId: b.id } });

    await db().notification.create({ data: { recipientType: "PARENT", studentId: a.id, category: "ATTENDANCE", title: "Absent", body: "Child A was absent." } });
    await db().notification.create({ data: { recipientType: "PARENT", studentId: b.id, category: "ATTENDANCE", title: "Absent", body: "Child B was absent." } });

    parentToken = await signIn("ishani@parent.test", "parent");
    otherParentToken = await signIn("other@parent.test", "parent");
    staffToken = await signIn("staff@school.test", "staff");
    adminToken = await signIn("admin@school.test", "admin");
  });

  afterAll(async () => {
    await disconnectDb();
  });

  it("a parent signs in to the parent portal and the session says so", async () => {
    const me = await withAuth("get", "/v1/auth/me", parentToken);
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe("PARENT");
    expect(me.body.session.portal).toBe("parent");
  });

  it("lists only the parent's own children", async () => {
    const res = await withAuth("get", "/v1/parent/children", parentToken);
    expect(res.status).toBe(200);
    expect(res.body.children.map((c: { id: string }) => c.id)).toEqual([childA]);
    expect(JSON.stringify(res.body)).not.toContain("Child B");
  });

  it("opens one of their own children, and answers 404 for anyone else's child", async () => {
    const own = await withAuth("get", `/v1/parent/children/${childA}`, parentToken);
    expect(own.status).toBe(200);
    expect(own.body.child).toMatchObject({ id: childA, name: "Child A", code: "DD-T101" });

    // Child B exists, but it is not this parent's: same answer as a student that does not exist.
    const other = await withAuth("get", `/v1/parent/children/${childB}`, parentToken);
    expect(other.status).toBe(404);
    const missing = await withAuth("get", `/v1/parent/children/${randomUUID()}`, parentToken);
    expect(missing.status).toBe(404);
    const malformed = await withAuth("get", "/v1/parent/children/not-an-id", parentToken);
    expect(malformed.status).toBe(404);
  });

  it("sees only the notifications of their own children", async () => {
    const res = await withAuth("get", "/v1/parent/notifications", parentToken);
    expect(res.status).toBe(200);
    expect(res.body.notifications.map((n: { body: string }) => n.body)).toEqual(["Child A was absent."]);
  });

  it("a second parent sees only their own child, never the first parent's", async () => {
    const res = await withAuth("get", "/v1/parent/children", otherParentToken);
    expect(res.body.children.map((c: { id: string }) => c.id)).toEqual([childB]);
  });

  it("cannot reach any staff or admin route", async () => {
    // Each of these is a real portal route, guarded for ADMIN or STAFF only.
    const staffOrAdminRoutes = [
      "/v1/students",
      `/v1/students/${childA}`,
      "/v1/students/mine",
      `/v1/students/${childA}/attendance`,
      "/v1/attendance",
      "/v1/homework",
      "/v1/class-updates",
      "/v1/tests",
      "/v1/fees",
      "/v1/payments",
      "/v1/approvals",
      "/v1/staff",
      "/v1/courses",
      "/v1/reports",
      "/v1/audit",
      "/v1/settings",
      "/v1/dashboard/admin",
      "/v1/dashboard/staff",
      "/v1/me/teaching",
      "/v1/me/timetable",
      "/v1/meta",
      `/v1/files/${randomUUID()}`,
    ];
    for (const path of staffOrAdminRoutes) {
      const res = await withAuth("get", path, parentToken);
      expect({ path, status: res.status }).toEqual({ path, status: 403 });
    }
  });

  it("a staff or admin account cannot reach the parent routes", async () => {
    for (const token of [staffToken, adminToken]) {
      expect((await withAuth("get", "/v1/parent/children", token)).status).toBe(403);
      expect((await withAuth("get", "/v1/parent/notifications", token)).status).toBe(403);
    }
  });

  it("a request with no session is refused with 401 on both sides", async () => {
    const none = await request(app).get("/v1/parent/children").set("x-internal-key", TEST_INTERNAL_KEY);
    expect(none.status).toBe(401);
    const staffRoute = await request(app).get("/v1/students").set("x-internal-key", TEST_INTERNAL_KEY);
    expect(staffRoute.status).toBe(401);
  });

  it("every refused staff-route attempt by a parent is written to the access log", async () => {
    await withAuth("get", "/v1/students", parentToken);
    await withAuth("get", "/v1/fees", parentToken);
    const denied = await db().authEvent.findMany({ where: { type: "ACCESS_DENIED" } });
    expect(denied.length).toBeGreaterThanOrEqual(2);
    expect(denied.every((d) => d.userId !== null)).toBe(true);
  });
});
