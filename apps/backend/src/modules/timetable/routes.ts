import { gradeLabel } from "@dd/shared/domain";
import { Router } from "express";
import { istWeekday } from "../../lib/dates";
import { actor, authenticate, requireRole } from "../../middleware/auth";
import { teacherClasses } from "../../services/scope";

/**
 * /v1/me/timetable (staff): the teacher's own weekly timetable, one entry per time block, with the
 * class it belongs to. Admin sets it on the staff page; the teacher only reads it here.
 */
export const myTimetableRouter = Router();
myTimetableRouter.use(authenticate, requireRole("STAFF"));

myTimetableRouter.get("/", async (req, res) => {
  const a = actor(req);
  const classes = await teacherClasses(a.id);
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
        title: c.subject || c.courseName,
        gradeLabel: gradeLabel(c.grade),
        studentCount: c.studentCount,
      })),
    ),
  });
});
