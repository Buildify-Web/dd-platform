import type { Grade } from "@dd/db";
import { dbDate } from "../lib/dates";
import { db } from "../lib/db";
import { badRequest } from "../lib/errors";
import { classKey, type ClassRef } from "./scope";

/**
 * Attendance is recorded per class: one mark per student, per class (grade · course · subject), per class start
 * time, per date. Whole-day records (an RFID gate tap, an approved leave) have no class and use the empty key.
 */
export const WHOLE_DAY = { classKey: "", classStart: "" } as const;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isClassTime = (v: string) => TIME.test(v);

/** The class's start times (HH:mm, ascending) on the weekday of `date`. Empty when the class is not timetabled that day. */
export async function classStartsOn(c: ClassRef, date: string): Promise<string[]> {
  const weekday = dbDate(date).getUTCDay();
  const rows = await db().timetableSlot.findMany({
    where: { day: weekday, teachingAssignment: { grade: c.grade, courseId: c.courseId, subject: c.subject } },
    select: { startTime: true },
    orderBy: { startTime: "asc" },
  });
  return [...new Set(rows.map((r) => r.startTime))];
}

/**
 * The start time a mark is saved against. `requested` must be one of the class's start times that day. With no
 * request, the first start time is used. A class with no timetable that day uses "" (the class itself).
 */
export function chooseStart(starts: string[], requested: string | undefined): string {
  if (requested === undefined || requested === "") {
    if (requested === "" && starts.length) throw badRequest("Pick the class time for this class.");
    return starts[0] ?? "";
  }
  if (!starts.includes(requested)) throw badRequest("That class isn't timetabled at that time on this day.");
  return requested;
}

export const keyOf = (c: ClassRef) => classKey(c);

/**
 * A whole day's summary by student: a student counts as Present if any class mark (or the gate tap) says Present,
 * Leave if approved leave is the only thing, otherwise Absent when any class marked them Absent.
 */
export async function daySummary(date: Date, studentIds?: string[]) {
  const rows = await db().attendanceRecord.findMany({
    where: { date, ...(studentIds ? { studentId: { in: studentIds } } : {}) },
    select: { studentId: true, status: true, classKey: true },
  });
  const byStudent = new Map<string, Set<string>>();
  for (const r of rows) byStudent.set(r.studentId, new Set([...(byStudent.get(r.studentId) ?? []), r.status]));
  let present = 0;
  let absent = 0;
  let leave = 0;
  for (const set of byStudent.values()) {
    if (set.has("PRESENT")) present++;
    else if (set.has("ABSENT")) absent++;
    else if (set.has("LEAVE")) leave++;
  }
  return { present, absent, leave, marked: byStudent.size, classMarks: rows.filter((r) => r.classKey !== "").length };
}

/** Whether any mark exists for this class on the date (any start time). */
export async function classMarkedOn(c: ClassRef, date: Date) {
  return (await db().attendanceRecord.count({ where: { date, classKey: classKey(c) } })) > 0;
}

/** Splits a class key back into its parts (the subject can contain dots, so only the first two are separators). */
export function parseClassKey(key: string): { grade: Grade; courseId: string; subject: string } | null {
  const first = key.indexOf(".");
  const second = first < 0 ? -1 : key.indexOf(".", first + 1);
  if (first < 0 || second < 0) return null;
  return { grade: key.slice(0, first) as Grade, courseId: key.slice(first + 1, second), subject: key.slice(second + 1) };
}
