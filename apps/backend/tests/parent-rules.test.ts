import { describe, expect, it } from "vitest";
import { addMonths } from "../src/lib/dates";

/**
 * Pure rules behind the parent read routes (CLAUDE.md section 5). No database needed.
 */
describe("parent rules", () => {
  describe("addMonths (homework leaves the list one month after it was submitted)", () => {
    it("moves a day into the next month", () => {
      expect(addMonths("2026-11-12", 1)).toBe("2026-12-12");
    });

    it("clamps a day that does not exist in the next month to its last day", () => {
      expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
      expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    });

    it("moves backwards too (class updates go back three months)", () => {
      expect(addMonths("2026-12-15", -3)).toBe("2026-09-15");
      expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    });

    it("rolls the year over", () => {
      expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
    });
  });

});
