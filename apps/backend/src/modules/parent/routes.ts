import type { Prisma } from "@dd/db";
import type { ParentChild, ParentNotification } from "@dd/shared/parent";
import { Router } from "express";
import { notFound } from "../../lib/errors";
import { db } from "../../lib/db";
import { actor, authenticate, requireRole } from "../../middleware/auth";
import { parseQuery, zId } from "../../middleware/validate";
import * as z from "zod";
import { childReadRouter } from "./child-reads";
import { childWriteRouter } from "./child-writes";

/**
 * /v1/parent: what the Dynamic Donalds parent app reads. Only PARENT accounts reach these routes, and
 * each route returns only the children linked to the signed-in parent (StudentParent).
 */
const childProfileSelect = { id: true, code: true, name: true, grade: true, status: true, fatherName: true, motherName: true, parentName: true, mobile: true, email: true, address: true, sessionType: true, learningMode: true } as const;

/** A child as the parent app shows it (the profile fields the app reads). */
function childView(s: Prisma.StudentGetPayload<{ select: typeof childProfileSelect }>): ParentChild {
  return { id: s.id, code: s.code, name: s.name, grade: s.grade, status: s.status, fatherName: s.fatherName, motherName: s.motherName, parentName: s.parentName, mobile: s.mobile, email: s.email, address: s.address, sessionType: s.sessionType, learningMode: s.learningMode };
}

export const parentRouter = Router();
parentRouter.use(authenticate, requireRole("PARENT"));

/** The children linked to this parent account. */
parentRouter.get("/children", async (req, res) => {
  const links = await db().studentParent.findMany({
    where: { userId: actor(req).id },
    orderBy: { createdAt: "asc" },
    select: { student: { select: childProfileSelect } },
  });
  const children: ParentChild[] = links.map(({ student: s }) => childView(s));
  res.json({ children });
});

/**
 * One child linked to the signed-in parent. A student who is not linked gets 404 (not 403), so the
 * response never shows whether another student exists.
 */
parentRouter.get("/children/:studentId", async (req, res) => {
  const parsed = zId.safeParse(req.params.studentId);
  if (!parsed.success) throw notFound("This child");
  const studentId = parsed.data;
  const link = await db().studentParent.findUnique({
    where: { userId_studentId: { userId: actor(req).id, studentId } },
    select: { student: { select: childProfileSelect } },
  });
  if (!link) throw notFound("This child");
  const s = link.student;
  const child = childView(s);
  res.json({ child });
});

/**
 * In-app notifications for the children, newest first. Optional filters: one child, one category.
 * Written by the portal when an admin or teacher acts. Also returns how many are unread.
 */
parentRouter.get("/notifications", async (req, res) => {
  const q = parseQuery(
    z.object({
      studentId: zId.optional(),
      category: z.enum(["ATTENDANCE", "HOMEWORK", "FEES", "PAYMENTS", "MARKS", "CLASSES", "ANNOUNCEMENT"]).optional(),
    }),
    req.query,
  );
  const links = await db().studentParent.findMany({ where: { userId: actor(req).id }, select: { studentId: true } });
  const linked = links.map((l) => l.studentId);
  const studentIds = q.studentId ? linked.filter((id) => id === q.studentId) : linked;
  const scope = { recipientType: "PARENT" as const, studentId: { in: studentIds } };
  const [rows, unreadCount] = await Promise.all([
    db().notification.findMany({
      where: { ...scope, ...(q.category ? { category: q.category } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db().notification.count({ where: { ...scope, readAt: null } }),
  ]);
  const notifications: ParentNotification[] = rows.map((n) => ({
    id: n.id,
    studentId: n.studentId ?? "",
    category: n.category,
    title: n.title,
    body: n.body,
    actionLabel: n.actionLabel,
    href: n.href,
    urgent: n.urgent,
    readAt: n.readAt?.toISOString() ?? null,
    createdAt: n.createdAt.toISOString(),
  }));
  res.json({ notifications, unreadCount });
});

/** Per-child reads (homework, class updates, attendance, leave, fees, marks, papers, assignments, files). */
parentRouter.use(childReadRouter);

/** Parent writes (homework answers, leave, course changes, payments, remind, enquiries). */
parentRouter.use(childWriteRouter);
