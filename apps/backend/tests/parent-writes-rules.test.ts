import { describe, expect, it } from "vitest";
import { answerProblem, homeworkLocked, leaveDatesProblem, paymentAmountProblem } from "../src/modules/parent/child-writes";
import { remindOpen } from "../src/modules/parent/child-reads";

/** Pure rules behind the parent write routes (CLAUDE.md sections 5.4, 5.5, 5.7, 5.8). No database. */
describe("parent write rules", () => {
  describe("leave dates", () => {
    it("accepts a leave from today and one ending on its start day", () => {
      expect(leaveDatesProblem("2026-11-19", "2026-11-19", "2026-11-19")).toBeNull();
    });
    it("refuses a start before today", () => {
      expect(leaveDatesProblem("2026-11-18", "2026-11-20", "2026-11-19")).toEqual({ from: "Pick today or a later day." });
    });
    it("refuses an end before the start", () => {
      expect(leaveDatesProblem("2026-11-22", "2026-11-21", "2026-11-19")).toEqual({ to: "The end date is before the start date." });
    });
  });

  describe("payment amount", () => {
    it("allows up to the balance due", () => {
      expect(paymentAmountProblem(1800, 1800, 0)).toBeNull();
    });
    it("refuses more than the balance due", () => {
      expect(paymentAmountProblem(1801, 1800, 0)).toContain("₹1,800");
    });
    it("counts reports still waiting for the office", () => {
      expect(paymentAmountProblem(1000, 1800, 1000)).toContain("₹800");
      expect(paymentAmountProblem(800, 1800, 1000)).toBeNull();
    });
    it("refuses anything when nothing is left", () => {
      expect(paymentAmountProblem(1, 1800, 1800)).toBe("Nothing is left to report for this month.");
      expect(paymentAmountProblem(1, 0, 0)).toBe("Nothing is left to report for this month.");
    });
  });

  describe("homework lock", () => {
    it("locks a checked answer only", () => {
      expect(homeworkLocked("CHECKED")).toBe(true);
      expect(homeworkLocked("SUBMITTED")).toBe(false);
      expect(homeworkLocked("REDO")).toBe(false);
      expect(homeworkLocked(undefined)).toBe(false);
    });
  });

  describe("answer shape", () => {
    it("accepts exactly one of typed or photo", () => {
      expect(answerProblem("Done", undefined)).toBeNull();
      expect(answerProblem(undefined, "file-id")).toBeNull();
    });
    it("refuses neither, both, and a blank typed answer with no photo", () => {
      expect(answerProblem(undefined, undefined)).not.toBeNull();
      expect(answerProblem("Done", "file-id")).not.toBeNull();
      expect(answerProblem("   ", undefined)).not.toBeNull();
    });
  });

  describe("remind teacher", () => {
    it("opens after more than two days without an update", () => {
      expect(remindOpen("2026-11-16", "2026-11-19")).toBe(true);
    });
    it("stays shut at two days or fewer", () => {
      expect(remindOpen("2026-11-17", "2026-11-19")).toBe(false);
      expect(remindOpen("2026-11-18", "2026-11-19")).toBe(false);
    });
  });
});
