import { clockLabel } from "@dd/shared/domain";
import { describe, expect, it } from "vitest";
import { HttpError } from "../src/lib/errors";
import { assertSlotTimes, slotsOverlap, slotText } from "../src/services/timetable";

describe("timetable blocks", () => {
  it("reads 24-hour times as 12-hour clock labels", () => {
    expect(clockLabel("16:30")).toBe("4:30 PM");
    expect(clockLabel("00:05")).toBe("12:05 AM");
    expect(clockLabel("12:00")).toBe("12:00 PM");
    expect(clockLabel("09:15")).toBe("9:15 AM");
  });

  it("treats blocks that touch at the end as not clashing", () => {
    const four = { startTime: "16:00", endTime: "17:00" };
    expect(slotsOverlap(four, { startTime: "17:00", endTime: "18:00" })).toBe(false);
    expect(slotsOverlap(four, { startTime: "16:30", endTime: "17:30" })).toBe(true);
    expect(slotsOverlap(four, { startTime: "15:00", endTime: "16:01" })).toBe(true);
    expect(slotsOverlap(four, { startTime: "10:00", endTime: "11:00" })).toBe(false);
  });

  it("refuses a block that ends at or before its start", () => {
    expect(() => assertSlotTimes({ startTime: "17:00", endTime: "17:00" })).toThrow(HttpError);
    expect(() => assertSlotTimes({ startTime: "17:00", endTime: "16:30" })).toThrow(HttpError);
    expect(() => assertSlotTimes({ startTime: "16:30", endTime: "17:30" })).not.toThrow();
  });

  it("names the day and both times", () => {
    expect(slotText(1, { startTime: "16:30", endTime: "17:30" })).toBe("Monday 4:30 PM–5:30 PM");
    expect(slotText(0, { startTime: "09:00", endTime: "10:00" })).toBe("Sunday 9:00 AM–10:00 AM");
  });
});
