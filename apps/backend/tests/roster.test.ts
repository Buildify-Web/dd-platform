import { describe, expect, it } from "vitest";
import { xlsxBuffer } from "../src/lib/xlsx";
import { readXlsx } from "../src/lib/xlsx-read";
import { coursesForStudent, PRICE_LIST } from "../src/modules/roster/catalogue";
import { normaliseMobile, parseBoard, parseClassType, parseGrade, parseRoster, parseTeachingMode } from "../src/modules/roster/parse";

describe("xlsx reader", () => {
  it("reads back what the xlsx writer wrote, sheet by sheet", () => {
    const buf = xlsxBuffer("Stud_Details", ["Students Name", "Standard", "Mobile"], [
      ["D. Hanvi Sri", "LKG", 9884723115],
      ["Ezhilan & Co <test>", "1", null],
    ]);
    const sheets = readXlsx(buf);
    expect(sheets).toHaveLength(1);
    expect(sheets[0]!.name).toBe("Stud_Details");
    expect(sheets[0]!.rows[0]).toEqual(["Students Name", "Standard", "Mobile"]);
    expect(sheets[0]!.rows[1]![0]).toBe("D. Hanvi Sri");
    expect(sheets[0]!.rows[1]![2]).toBe("9884723115");
    expect(sheets[0]!.rows[2]![0]).toBe("Ezhilan & Co <test>");
  });

  it("rejects a file that isn't an xlsx", () => {
    expect(() => readXlsx(Buffer.from("not a spreadsheet"))).toThrow(/valid \.xlsx/);
  });
});

describe("roster field rules", () => {
  it("reads grades, boards, class types and teaching modes as written in the sheet", () => {
    expect(parseGrade("PKG")).toBe("PRE_KG");
    expect(parseGrade("LKG")).toBe("LKG");
    expect(parseGrade("1")).toBe("GRADE_1");
    expect(parseGrade("12")).toBe("GRADE_12");
    expect(parseGrade("13")).toBeNull();
    expect(parseBoard("StateBoard")).toBe("STATE_BOARD");
    expect(parseBoard("CBSE")).toBe("CBSE");
    expect(parseBoard("NIOS")).toBe("NIOS");
    expect(parseBoard("Matric")).toBeNull();
    expect(parseClassType("Group")).toBe("GROUP");
    expect(parseClassType("1to1")).toBe("ONE_ON_ONE");
    expect(parseTeachingMode("Online")).toBe("ONLINE");
    expect(parseTeachingMode("Hybrid")).toBeNull();
  });

  it("keeps overseas numbers with their plus sign and drops spaces", () => {
    expect(normaliseMobile("+1315449592")).toBe("+1315449592");
    expect(normaliseMobile("98847 23115")).toBe("9884723115");
  });
});

describe("course rules for a student", () => {
  const keys = (r: ReturnType<typeof coursesForStudent>) => r.enrolments.map((e) => `${e.key}×${e.units}`);

  it("bills tuition once, plus the olympiad course, for a flat-fee group student", () => {
    const r = coursesForStudent({ grade: "LKG", board: "CBSE", learningMode: "GROUP", subjects: ["English", "Tamil", "Maths", "Olympiad & Spell Bee"] });
    expect(keys(r)).toEqual(["PL-03×1", "PL-01×1"]);
    expect(r.issues).toEqual([]);
  });

  it("bills one unit per academic subject on a per-subject course (olympiad subjects don't count)", () => {
    const r = coursesForStudent({ grade: "GRADE_8", board: "STATE_BOARD", learningMode: "GROUP", subjects: ["English", "Maths", "Science", "Maths Olympiad"] });
    expect(keys(r)).toEqual(["PL-15×3", "PL-02×1"]);
  });

  it("uses the per-subject Grade 9 CBSE course for a CBSE Grade 9 group student", () => {
    const r = coursesForStudent({ grade: "GRADE_9", board: "CBSE", learningMode: "GROUP", subjects: ["English", "Maths"] });
    expect(keys(r)).toEqual(["PL-11×2"]);
  });

  it("enrols 1-to-1 students on the hourly course with 0 hours, since the sheet has no hours", () => {
    const r = coursesForStudent({ grade: "GRADE_7", board: "IB", learningMode: "ONE_ON_ONE", subjects: ["English", "Maths"] });
    expect(keys(r)).toEqual(["PL-22×0"]);
    expect(r.issues.some((m) => m.includes("hours per subject"))).toBe(true);
  });

  it("prices NIOS as CBSE and says so", () => {
    const r = coursesForStudent({ grade: "GRADE_4", board: "NIOS", learningMode: "GROUP", subjects: ["English", "Maths"] });
    expect(keys(r)).toEqual(["PL-06×1"]);
    expect(r.issues.some((m) => m.includes("NIOS") && m.includes("Priced as CBSE"))).toBe(true);
  });

  it("flags a board the price list doesn't cover for a school board with no price row", () => {
    const r = coursesForStudent({ grade: "GRADE_4", board: "IGCSE", learningMode: "GROUP", subjects: ["English", "Maths"] });
    expect(r.enrolments).toEqual([]);
    expect(r.issues.some((m) => m.includes("No price-list course"))).toBe(true);
  });

  it("flags a tuition student taking more than the four subjects the flat fee covers", () => {
    const r = coursesForStudent({ grade: "GRADE_1", board: "CBSE", learningMode: "GROUP", subjects: ["English", "Tamil", "Hindi", "EVS", "Computer Science", "Maths"] });
    expect(keys(r)).toEqual(["PL-03×1"]);
    expect(r.issues.some((m) => m.includes("covers any 4"))).toBe(true);
  });

  it("flags a 1-to-1 student on olympiad, which has no 1-to-1 price", () => {
    const r = coursesForStudent({ grade: "GRADE_6", board: "CBSE", learningMode: "ONE_ON_ONE", subjects: ["Maths Olympiad"] });
    expect(keys(r)).toEqual(["PL-02×1"]);
    expect(r.issues.some((m) => m.includes("1-to-1 student taking Olympiad"))).toBe(true);
  });

  it("the price list has 23 rows with unique keys and sensible fees", () => {
    expect(PRICE_LIST).toHaveLength(23);
    expect(new Set(PRICE_LIST.map((r) => r.key)).size).toBe(23);
    expect(PRICE_LIST.every((r) => r.monthlyFee > 0 && r.grades.length > 0 && r.name.length <= 100)).toBe(true);
  });
});

describe("roster sheet parsing", () => {
  // A small sheet laid out like the client's: two header rows, then one row per student.
  const header = ["", "S.No.", "Students Name", "Standard", "Board", "Class Type", "Teaching Mode", "Parents Name", "Communication Number", "English", "Assigned Teacher", "Tamil", "Assigned Teacher", "Olmpiad & Spell Bee", "Assigned Teacher", "Maths", "Assigned Teacher"];
  const subjectRow = ["", "", "", "", "", "", "", "", "", "English", "Assigned Teacher", "Tamil", "Assigned Teacher", "Olmpiad & Spell Bee", "Assigned Teacher", "Maths", "Assigned Teacher"];
  const rows = [
    ["", "1", "D. Hanvi Sri", "LKG", "CBSE", "Group", "Offline", "Priya", "9884723115", "Yes", "Dharani", "Yes", "Dharani", "Yes", "Nithyasri", "Yes", "Dharani"],
    ["", "2", "Seyon  Saravanan", "6", "CBSE", "1to1", "Online", "", "+1315449592", "Yes", "Kuzhali", "", "", "", "", "", ""],
    ["", "3", "Bad Mobile", "7", "CBSE", "Group", "Offline", "", "98765", "Yes", "Dharani", "", "", "", "", "", ""],
    ["", "4", "No Teacher", "8", "StateBoard", "Group", "Offline", "", "9876543210", "", "", "Yes", "", "", "", "", ""],
  ];

  it("reads students, subjects and tutors, merges spellings and reports problems", () => {
    const parsed = parseRoster([{ name: "Stud_Details (Test)", rows: [["Students List"], header, subjectRow, ...rows] }]);

    expect(parsed.rows.map((r) => r.name)).toEqual(["D. Hanvi Sri", "Seyon Saravanan", "No Teacher"]);
    const hanvi = parsed.rows[0]!;
    expect(hanvi.importRef).toBe("stud-details-test/1");
    expect(hanvi.subjects).toEqual([
      { subject: "English", tutorName: "Dharani" },
      { subject: "Tamil", tutorName: "Dharani" },
      { subject: "Olympiad & Spell Bee", tutorName: "Nithyashri" },
      { subject: "Maths", tutorName: "Dharani" },
    ]);
    expect(parsed.rows[1]!.sessionType).toBe("ONLINE");
    expect(parsed.tutorNames.get("Nithyasri")).toBe("Nithyashri");

    // Row 3 has a bad mobile and is skipped; row 4 is kept, with its unassigned Yes flagged.
    expect(parsed.issues.some((i) => i.message.includes("Bad Mobile"))).toBe(true);
    expect(parsed.issues.some((i) => i.message.includes("No Teacher") && i.message.includes("no teacher"))).toBe(true);
    expect(parsed.rows[2]!.subjects).toEqual([{ subject: "Tamil", tutorName: null }]);
  });
});
