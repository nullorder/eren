import { describe, expect, it } from "vitest";
import {
  addYears,
  daysBetween,
  dayOfWeek,
  formatCivil,
  membershipYearStart,
  parseCivil,
  statementCycleEnd,
} from "../src/core/civil.js";

const on = (iso: string) => parseCivil(iso);

describe("civil dates", () => {
  it("rejects malformed and impossible dates", () => {
    expect(() => parseCivil("2026-8-9")).toThrow();
    expect(() => parseCivil("2026-13-01")).toThrow();
    expect(() => parseCivil("2026-02-29")).toThrow();
    expect(() => parseCivil("2024-02-29")).not.toThrow();
  });

  it("reads the weekday without depending on the host timezone", () => {
    expect(dayOfWeek(on("2026-08-09"))).toBe(0); // Sunday
    expect(dayOfWeek(on("2026-08-08"))).toBe(6); // Saturday
    expect(dayOfWeek(on("2026-08-05"))).toBe(3); // Wednesday
  });

  it("clamps February when shifting by years", () => {
    expect(formatCivil(addYears(on("2024-02-29"), 1))).toBe("2025-02-28");
    expect(formatCivil(addYears(on("2024-02-29"), 4))).toBe("2028-02-29");
  });

  it("counts whole days in both directions", () => {
    expect(daysBetween(on("2026-08-01"), on("2026-08-09"))).toBe(8);
    expect(daysBetween(on("2026-08-09"), on("2026-08-01"))).toBe(-8);
    expect(daysBetween(on("2026-02-28"), on("2026-03-01"))).toBe(1);
    expect(daysBetween(on("2024-02-28"), on("2024-03-01"))).toBe(2);
  });

  describe("statement cycles", () => {
    it("puts a transaction on the statement day in the closing cycle", () => {
      expect(formatCivil(statementCycleEnd(on("2026-08-15"), 15))).toBe("2026-08-15");
      expect(formatCivil(statementCycleEnd(on("2026-08-09"), 15))).toBe("2026-08-15");
    });

    it("rolls into the next cycle after the statement day", () => {
      expect(formatCivil(statementCycleEnd(on("2026-08-16"), 15))).toBe("2026-09-15");
      expect(formatCivil(statementCycleEnd(on("2026-12-20"), 15))).toBe("2027-01-15");
    });

    it("clamps a 31st statement day into short months", () => {
      expect(formatCivil(statementCycleEnd(on("2026-02-10"), 31))).toBe("2026-02-28");
      expect(formatCivil(statementCycleEnd(on("2026-02-28"), 31))).toBe("2026-02-28");
      expect(formatCivil(statementCycleEnd(on("2026-04-30"), 31))).toBe("2026-04-30");
    });
  });

  describe("membership years", () => {
    it("finds the anniversary year containing the date", () => {
      const opened = on("2023-03-15");
      expect(formatCivil(membershipYearStart(on("2026-08-09"), opened))).toBe("2026-03-15");
      expect(formatCivil(membershipYearStart(on("2026-02-01"), opened))).toBe("2025-03-15");
      expect(formatCivil(membershipYearStart(on("2023-03-15"), opened))).toBe("2023-03-15");
    });
  });
});
