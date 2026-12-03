import { FLAT_SUBJECT_LIMIT, type Grade, hasSubjectChoice, type SubjectPicks } from "@dd/shared/domain";
import type { Course } from "@dd/db";
import { badRequest } from "../../lib/errors";

/**
 * Checks the subjects a student picks in each course. Every subject must be on the course's list
 * for the grade, a subject is taken once, and a flat "Any 4 subjects" course takes at most four.
 * A mandatory course with no picks takes its whole list. Courses with no list take no subjects.
 * Returns the checked picks, for the courses that have a list.
 */
export function checkSubjectPicks(grade: Grade, courseIds: string[], picks: SubjectPicks, courses: Course[]): SubjectPicks {
  const byId = new Map(courses.map((c) => [c.id, c]));
  for (const id of Object.keys(picks)) {
    if (!courseIds.includes(id)) throw badRequest("Subjects are chosen for a course that isn't selected.", { subjectsByCourse: "Choose the courses again." });
  }

  const out: SubjectPicks = {};
  const taken = new Set<string>();
  for (const id of courseIds) {
    const c = byId.get(id);
    if (!c) throw badRequest("One of the courses no longer exists.", { courseIds: "Choose the courses again." });
    const list = ((c.gradeSubjects ?? {}) as Record<string, string[]>)[grade] ?? [];
    const chosen = [...new Set((picks[id] ?? []).map((s) => s.trim()).filter(Boolean))];

    if (!hasSubjectChoice({ pricing: c.pricing, subjects: list })) {
      if (chosen.length) throw badRequest(`${c.name} doesn't take subjects.`, { subjectsByCourse: `${c.name} doesn't take subjects.` });
      continue;
    }
    if (chosen.length === 0 && c.isMandatory) chosen.push(...list);
    if (chosen.length === 0) throw badRequest(`Choose the subjects for ${c.name}.`, { subjectsByCourse: `Choose at least one subject for ${c.name}.` });
    for (const s of chosen) {
      if (!list.includes(s)) throw badRequest(`${s} isn't offered in ${c.name}.`, { subjectsByCourse: "Choose the subjects again." });
      if (taken.has(s)) throw badRequest(`${s} is chosen twice.`, { subjectsByCourse: `${s} can be chosen once.` });
      taken.add(s);
    }
    if (c.pricing === "FLAT" && chosen.length > FLAT_SUBJECT_LIMIT)
      throw badRequest(`Choose up to ${FLAT_SUBJECT_LIMIT} subjects for ${c.name}.`, { subjectsByCourse: `Choose up to ${FLAT_SUBJECT_LIMIT} subjects.` });
    out[id] = chosen;
  }
  return out;
}
