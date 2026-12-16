import type { Prisma } from "@dd/db";
import { Router } from "express";
import * as z from "zod";
import { dbDate, todayIst, ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { actor, portalUser } from "../../middleware/auth";
import { parseQuery } from "../../middleware/validate";
import { classStudentIds, staffClasses } from "../../services/scope";

/**
 * /v1/leave/students: parents' leave requests for the students a teacher teaches. Read-only for
 * teachers; the office approves or declines each one (CLAUDE.md 6.4).
 */
export const studentLeaveRouter = Router();
studentLeaveRouter.use(portalUser);

studentLeaveRouter.get("/", async (req, res) => {
  const a = actor(req);
  const { filter } = parseQuery(z.object({ filter: z.enum(["all", "today", "upcoming"]).default("all") }), req.query);
  const today = todayIst();
  const where: Prisma.LeaveRequestWhereInput = { kind: "STUDENT" };
  if (!a.isAdmin) {
    const ids = new Set<string>();
    for (const c of await staffClasses(a.id)) for (const id of await classStudentIds(c, a.id)) ids.add(id);
    where.studentId = { in: [...ids] };
  }
  if (filter === "today") where.AND = [{ fromDate: { lte: dbDate(today) } }, { toDate: { gte: dbDate(today) } }];
  if (filter === "upcoming") where.fromDate = { gt: dbDate(today) };
  const rows = await db().leaveRequest.findMany({
    where,
    orderBy: [{ fromDate: "asc" }],
    take: 200,
    include: { student: { select: { name: true, grade: true } } },
  });
  res.json({
    rows: rows.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: r.student?.name ?? "",
      grade: r.student?.grade ?? null,
      fromDate: ymd(r.fromDate),
      toDate: ymd(r.toDate),
      sessions: r.sessions,
      reason: r.reason,
      status: r.status,
      decisionNote: r.decisionNote,
      requestedAt: r.requestedAt,
    })),
  });
});
