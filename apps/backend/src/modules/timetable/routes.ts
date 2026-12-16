import { gradeLabel } from "@dd/shared/domain";
import { Router } from "express";
import { istWeekday } from "../../lib/dates";
import { actor, authenticate, requireRole } from "../../middleware/auth";
import { db } from "../../lib/db";
import { classStudentsWhere, teacherClasses } from "../../services/scope";

/**
 * /v1/me/timetable (staff): the teacher's own weekly timetable, one entry per time block, with the
 * class it belongs to. Admin sets it on the staff page; the teacher only reads it here.
 */
export const myTimetableRouter = Router();
myTimetableRouter.use(authenticate, requireRole("STAFF"));

myTimetableRouter.get("/", async (req, res) => {
  const a = actor(req);
  const classes = await teacherClasses(a.id);
  // Each class's session type: the one most of its students have (Offline on a tie).
  const modes = new Map<string, "ONLINE" | "OFFLINE">();
  for (const c of classes) {
    const rows = await db().student.groupBy({ by: ["sessionType"], where: classStudentsWhere(c, a.id), _count: { _all: true } });
    const online = rows.find((r) => r.sessionType === "ONLINE")?._count._all ?? 0;
    const offline = rows.find((r) => r.sessionType === "OFFLINE")?._count._all ?? 0;
    modes.set(c.key, online > offline ? "ONLINE" : "OFFLINE");
  }
  res.json({
    today: istWeekday(),
    slots: classes.flatMap((c) =>
      c.slots.map((s) => ({
        id: s.id,
        day: s.day,
        startTime: s.startTime,
        endTime: s.endTime,
        room: s.room,
        classKey: c.key,
        grade: c.grade,
        sessionType: modes.get(c.key) ?? "OFFLINE",
        title: c.subject || c.courseName,
        gradeLabel: gradeLabel(c.grade),
        studentCount: c.studentCount,
      })),
    ),
  });
});
