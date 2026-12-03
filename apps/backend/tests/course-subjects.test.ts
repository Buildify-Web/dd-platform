import { isOfferedSubject } from "@dd/shared/domain";
import { describe, expect, it } from "vitest";
import { HttpError } from "../src/lib/errors";
import { cleanGradeSubjects } from "../src/modules/courses/routes";
import { GRADE_SUBJECTS, gradeSubjectsFor, PRICE_LIST, subjectsOf } from "../src/modules/roster/catalogue";
import { checkSubjectPicks } from "../src/modules/courses/subject-picks";

describe("per-grade subjects on courses", () => {
  it("keeps lists for the grades a course is offered for, trimmed and without duplicates", () => {
    expect(cleanGradeSubjects(["LKG", "UKG"], { LKG: [" English ", "Maths", "English", ""], UKG: [] })).toEqual({ LKG: ["English", "Maths"] });
  });

  it("rejects a list for a grade the course isn't offered for", () => {
    expect(() => cleanGradeSubjects(["LKG"], { GRADE_9: ["Maths"] })).toThrow(HttpError);
  });

  it("gives the price-list tuition rows their grade lists and leaves olympiad and 1-to-1 rows without one", () => {
    const pl03 = PRICE_LIST.find((r) => r.key === "PL-03")!;
    expect(gradeSubjectsFor(pl03)).toEqual({ LKG: GRADE_SUBJECTS.LKG, UKG: GRADE_SUBJECTS.UKG, GRADE_1: GRADE_SUBJECTS.GRADE_1 });
    expect(gradeSubjectsFor(PRICE_LIST.find((r) => r.key === "PL-01")!)).toEqual({});
    expect(gradeSubjectsFor(PRICE_LIST.find((r) => r.key === "PL-22")!)).toEqual({});
  });

  it("matches the institute's grade list: Grade 8 has Physics and Chemistry, Grade 10 no Physics, Grades 11-12 no Biology", () => {
    expect(GRADE_SUBJECTS.GRADE_8).toEqual(expect.arrayContaining(["Physics", "Chemistry"]));
    expect(GRADE_SUBJECTS.GRADE_10).not.toContain("Physics");
    expect(GRADE_SUBJECTS.GRADE_11).not.toContain("Biology");
    expect(GRADE_SUBJECTS.GRADE_12).not.toContain("Biology");
    expect(GRADE_SUBJECTS.GRADE_6).not.toContain("Maths Olympiad");
  });

  it("offers only the institute's subjects: nothing outside the grade list", () => {
    expect(isOfferedSubject("GRADE_11", "Biology")).toBe(false);
    expect(isOfferedSubject("GRADE_8", "Chemistry")).toBe(true);
    expect(isOfferedSubject("GRADE_4", "Maths Olympiad")).toBe(true);
    expect(isOfferedSubject("GRADE_8", "Accounts")).toBe(false);
  });

  it("derives the flat subject names from the grade lists", () => {
    expect(subjectsOf({ LKG: ["English", "Maths"], UKG: ["Maths", "EVS"] })).toEqual(["English", "Maths", "EVS"]);
  });
});

describe("subject picks", () => {
  const perSubject = { id: "ps", name: "Grade 11 · CBSE subjects", pricing: "PER_SUBJECT", isMandatory: false, gradeSubjects: { GRADE_11: ["Physics", "Chemistry", "Biology", "Maths"] } };
  const any4 = { id: "any4", name: "Grade 1 · Group tuition", pricing: "FLAT", isMandatory: false, gradeSubjects: { LKG: ["English", "Tamil", "Maths", "EVS", "Hindi"] } };
  const olympiad = { id: "ol", name: "Olympiad & Spell Bee", pricing: "FLAT", isMandatory: false, gradeSubjects: {} };
  const mandatory = { id: "mm", name: "Maths & Science", pricing: "PER_SUBJECT", isMandatory: true, gradeSubjects: { GRADE_9: ["Maths", "Science"] } };
  const courses = [perSubject, any4, olympiad, mandatory] as never[];

  it("keeps the subjects picked for a per-subject course", () => {
    expect(checkSubjectPicks("GRADE_11", ["ps"], { ps: ["Physics", "Maths"] }, courses)).toEqual({ ps: ["Physics", "Maths"] });
  });

  it("rejects a subject that isn't on the course's list for the grade", () => {
    expect(() => checkSubjectPicks("GRADE_11", ["ps"], { ps: ["Hindi"] }, courses)).toThrow(HttpError);
  });

  it("rejects a subject chosen twice across courses", () => {
    expect(() => checkSubjectPicks("GRADE_11", ["ps", "mm"], { ps: ["Maths"], mm: ["Maths"] }, courses)).toThrow(HttpError);
  });

  it("allows at most four subjects on a flat any-4 course", () => {
    expect(checkSubjectPicks("LKG", ["any4"], { any4: ["English", "Tamil", "Maths", "EVS"] }, courses)).toEqual({ any4: ["English", "Tamil", "Maths", "EVS"] });
    expect(() => checkSubjectPicks("LKG", ["any4"], { any4: ["English", "Tamil", "Maths", "EVS", "Hindi"] }, courses)).toThrow(HttpError);
  });

  it("requires at least one subject for a course that has a list", () => {
    expect(() => checkSubjectPicks("GRADE_11", ["ps"], {}, courses)).toThrow(HttpError);
  });

  it("gives a mandatory course its whole list when nothing is picked", () => {
    expect(checkSubjectPicks("GRADE_9", ["mm"], {}, courses)).toEqual({ mm: ["Maths", "Science"] });
  });

  it("refuses subjects for a course that is not selected, or that takes none", () => {
    expect(() => checkSubjectPicks("GRADE_11", [], { ps: ["Maths"] }, courses)).toThrow(HttpError);
    expect(() => checkSubjectPicks("GRADE_11", ["ol"], { ol: ["Maths"] }, courses)).toThrow(HttpError);
  });
});
