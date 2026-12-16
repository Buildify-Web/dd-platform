import { PARENT_ROLE, type ParentAccountOutcome } from "@dd/shared/parent";
import type { Request } from "express";
import { db } from "../../lib/db";
import { actor } from "../../middleware/auth";
import { issueTemporaryPassword } from "../auth/service";

/**
 * Links a registration's parent to the child on approval. With no account for the email, creates the
 * parent's app login (a temporary password is emailed). With a parent login already, adds the child to
 * it. An email that belongs to an admin or staff account is never reused for a parent.
 */
export async function attachParentAccount(req: Request, studentId: string, parent: { email: string; name: string }): Promise<ParentAccountOutcome> {
  const email = parent.email.trim().toLowerCase();
  if (!email) return "NO_EMAIL";

  const existing = await db().user.findUnique({ where: { email } });
  if (existing && existing.role !== PARENT_ROLE) return "EMAIL_IN_USE";
  if (existing) {
    await db().studentParent.upsert({
      where: { userId_studentId: { userId: existing.id, studentId } },
      create: { userId: existing.id, studentId },
      update: {},
    });
    return "LINKED";
  }

  const a = actor(req);
  const user = await db().user.create({
    data: {
      email,
      name: parent.name.trim().slice(0, 100) || "Parent",
      role: "PARENT",
      status: "PENDING_APPROVAL",
      approvedAt: new Date(),
      approvedById: a.id,
      childLinks: { create: { studentId } },
    },
  });
  const sent = await issueTemporaryPassword(user, req.ctx).then((r) => r.sent);
  return sent ? "CREATED" : "EMAIL_FAILED";
}
