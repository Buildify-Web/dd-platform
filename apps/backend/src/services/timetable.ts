import { clockLabel, courseClassName } from "@dd/shared/domain";
import { db } from "../lib/db";
import { badRequest, conflict } from "../lib/errors";
import { classLabel } from "./scope";

/**
 * The timetable: each teacher class has time blocks on weekdays (IST). One block is one slot row
 * per weekday it is set on. Admin sets a class's blocks in one go; the teacher's dashboard, the
 * timetable page and the attendance reminder read them. A teacher can't be in two classes at once,
 * so blocks of one class can't overlap each other, or any other class the teacher teaches.
 */

/** Weekday names by number (0 = Sunday), as the timetable stores them. */
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type SlotTimes = { startTime: string; endTime: string };
export type PlannedSlot = SlotTimes & { day: number; room: string | null };

/** Two blocks on one day clash when each starts before the other ends. "HH:MM" text compares in time order. */
export const slotsOverlap = (a: SlotTimes, b: SlotTimes) => a.startTime < b.endTime && b.startTime < a.endTime;

/** Throws unless the block ends after it starts. */
export function assertSlotTimes(t: SlotTimes) {
  if (t.endTime <= t.startTime) throw badRequest("A class must end after it starts.", { endTime: "Pick an end time after the start time." });
}

/** "Monday 4:30 PM–5:30 PM", for messages and the audit log. */
export const slotText = (day: number, t: SlotTimes) => `${DAY_NAMES[day]} ${clockLabel(t.startTime)}–${clockLabel(t.endTime)}`;

/** The class a teaching row is: "Grade 11 · Chemistry", or the course name for a course class. */
export function rowLabel(row: { grade: Parameters<typeof classLabel>[0]; subject: string; course: { name: string; category: string; pricing: Parameters<typeof courseClassName>[0]["pricing"] } }) {
  return classLabel(row.grade, row.subject ? row.course.name : courseClassName(row.course), row.subject);
}

/**
 * Refuses a class's new blocks when two of them overlap on a day, or when one overlaps a block of
 * another class the teacher teaches. The class's own current blocks are not checked: they are replaced.
 */
export async function assertNoClashes(staffId: string, assignmentId: string, planned: PlannedSlot[]) {
  for (let i = 0; i < planned.length; i++)
    for (let j = i + 1; j < planned.length; j++) {
      const a = planned[i]!;
      const b = planned[j]!;
      if (a.day === b.day && slotsOverlap(a, b)) throw conflict(`Two of these timings overlap on ${DAY_NAMES[a.day]}. Change one of them.`);
    }

  const days = [...new Set(planned.map((p) => p.day))];
  if (!days.length) return;
  const others = await db().timetableSlot.findMany({
    where: { day: { in: days }, teachingAssignment: { staffId, id: { not: assignmentId } } },
    include: { teachingAssignment: { select: { grade: true, subject: true, course: { select: { name: true, category: true, pricing: true } } } } },
  });
  for (const p of planned) {
    const clash = others.find((o) => o.day === p.day && slotsOverlap(o, p));
    if (clash)
      throw conflict(`${slotText(p.day, p)} clashes with ${rowLabel(clash.teachingAssignment)} (${clockLabel(clash.startTime)}–${clockLabel(clash.endTime)}). Choose another time.`);
  }
}
