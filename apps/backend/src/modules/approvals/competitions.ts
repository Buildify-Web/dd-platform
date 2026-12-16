import type { Request } from "express";
import { ymd } from "../../lib/dates";
import { db } from "../../lib/db";
import { conflict, notFound } from "../../lib/errors";
import { actor } from "../../middleware/auth";
import { audit } from "../../services/audit";
import { ensureRecord, recalc } from "../../services/fees";
import { notifyParents } from "../../services/notify";

/**
 * Competition sign-ups are PENDING until the office approves them. Approval adds the sign-up's total to
 * the fee record for the month the competition falls in, as a COMPETITION charge named "Competition".
 */

export async function getCompetitionSignup(id: string) {
  const r = await db().competitionRegistration.findUnique({
    where: { id },
    include: {
      student: { select: { id: true, name: true, grade: true } },
      competition: { select: { name: true, date: true, transportFee: true, subCompetitions: { select: { id: true, name: true, fee: true } } } },
    },
  });
  if (!r) throw notFound("That competition sign-up");
  const names = new Map(r.competition.subCompetitions.map((s) => [s.id, s.name]));
  return {
    id: r.id,
    status: r.status,
    decisionNote: r.decisionNote,
    requestedAt: r.createdAt,
    student: { id: r.student.id, name: r.student.name },
    competition: { name: r.competition.name, date: ymd(r.competition.date) },
    events: r.subCompetitionIds.map((sid) => names.get(sid) ?? "Event"),
    transport: r.transport,
    transportFee: r.competition.transportFee,
    total: r.total,
  };
}

export async function decideCompetitionSignup(req: Request, id: string, approve: boolean, note?: string) {
  const a = actor(req);
  const reg = await db().competitionRegistration.findUnique({
    where: { id },
    include: {
      student: { select: { id: true, name: true } },
      competition: { select: { name: true, date: true, transportFee: true, subCompetitions: { select: { id: true, name: true } } } },
    },
  });
  if (!reg) throw notFound("That competition sign-up");
  if (reg.status !== "PENDING") throw conflict("This sign-up has already been decided.");

  const eventNames = new Map(reg.competition.subCompetitions.map((s) => [s.id, s.name]));
  const events = reg.subCompetitionIds.map((sid) => eventNames.get(sid) ?? "Event");
  const detail = [events.length ? events.join(", ") : null, reg.transport ? "Transport" : null].filter(Boolean).join(" · ") || null;
  const month = ymd(reg.competition.date).slice(0, 7);

  await db().$transaction(async (tx) => {
    if (approve) {
      const record = await ensureRecord(reg.studentId, month, tx);
      await tx.feeCharge.create({
        data: {
          recordId: record.id,
          type: "COMPETITION",
          label: "Competition",
          detail: `${reg.competition.name}${detail ? ` (${detail})` : ""}`.slice(0, 200),
          amount: reg.total,
        },
      });
      await recalc(record.id, tx);
    }
    await tx.competitionRegistration.update({
      where: { id },
      data: { status: approve ? "APPROVED" : "DECLINED", decisionNote: note ?? null, reviewedAt: new Date(), reviewedById: a.id },
    });
  });

  await notifyParents([reg.studentId], {
    category: "APPROVALS",
    title: approve ? "Competition sign-up approved" : "Competition sign-up not approved",
    body: approve
      ? `${reg.student.name} is registered for ${reg.competition.name}. The fee is added to the ${month} fee.`
      : `${reg.student.name}'s sign-up for ${reg.competition.name} was not approved.${note ? ` ${note}` : ""}`,
  });
  await audit(req, {
    area: "APPROVALS",
    action: approve ? "competition.approve" : "competition.decline",
    summary: `${approve ? "approved" : "declined"} ${reg.student.name}'s sign-up for ${reg.competition.name}`,
    entityType: "CompetitionRegistration",
    entityId: id,
    fromLabel: "Pending",
    toLabel: approve ? "Approved" : "Declined",
    after: approve ? { total: reg.total, month, events, transport: reg.transport } : undefined,
  });
  return { status: approve ? "APPROVED" : "DECLINED" };
}
