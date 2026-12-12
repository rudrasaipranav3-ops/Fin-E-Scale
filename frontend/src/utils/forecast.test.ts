import { describe, expect, it } from "vitest";

import {
  formatCurrency,
  formatDate,
  formatPercent,
  formatShortDate,
  getModelDisplayName,
  getPriorityClass,
  getRiskClass,
  getTrendLabel,
  getTrendSymbol,
  getTrendTextClass,
} from "./forecast";

describe("formatCurrency", () => {
  it("renders an en-IN rupee amount without decimals", () => {
    expect(formatCurrency(1234567)).toBe("₹12,34,567");
  });

  it("returns a dash for missing or non-finite values", () => {
    expect(formatCurrency(null)).toBe("—");
    expect(formatCurrency(undefined)).toBe("—");
    expect(formatCurrency(Number.NaN)).toBe("—");
    expect(formatCurrency(Number.POSITIVE_INFINITY)).toBe("—");
  });

  it("formats zero", () => {
    expect(formatCurrency(0)).toBe("₹0");
  });
});

describe("formatPercent", () => {
  it("prefixes positive values with a plus sign", () => {
    expect(formatPercent(12.345)).toBe("+12.35%");
  });

  it("keeps negative values signed", () => {
    expect(formatPercent(-3.5)).toBe("-3.50%");
  });

  it("returns a dash for missing or non-finite values", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(undefined)).toBe("—");
    expect(formatPercent(Number.NaN)).toBe("—");
  });
});

describe("formatDate", () => {
  it("formats a valid ISO date", () => {
    expect(formatDate("2026-08-30T00:00:00.000Z")).toBe("30 Aug 2026");
  });

  it("returns a dash for empty or invalid dates", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("")).toBe("—");
    expect(formatDate("not-a-date")).toBe("—");
  });
});

describe("formatShortDate", () => {
  it("formats a valid ISO date without the year", () => {
    expect(formatShortDate("2026-08-30T00:00:00.000Z")).toBe("30 Aug");
  });

  it("returns a dash for empty or invalid dates", () => {
    expect(formatShortDate(undefined)).toBe("—");
    expect(formatShortDate("nope")).toBe("—");
  });
});

describe("trend helpers", () => {
  it("maps each direction to a symbol", () => {
    expect(getTrendSymbol("increasing")).toBe("↑");
    expect(getTrendSymbol("decreasing")).toBe("↓");
    expect(getTrendSymbol("stable")).toBe("→");
    expect(getTrendSymbol(null)).toBe("—");
  });

  it("maps each direction to a label", () => {
    expect(getTrendLabel("increasing")).toBe("Increasing");
    expect(getTrendLabel("decreasing")).toBe("Decreasing");
    expect(getTrendLabel("stable")).toBe("Stable");
    expect(getTrendLabel("insufficient-data")).toBe("Insufficient data");
    expect(getTrendLabel("other")).toBe("Unknown");
  });

  it("maps each direction to a colour class", () => {
    expect(getTrendTextClass("increasing")).toContain("emerald");
    expect(getTrendTextClass("decreasing")).toContain("red");
    expect(getTrendTextClass("stable")).toContain("amber");
    expect(getTrendTextClass(undefined)).toBe("text-muted-foreground");
  });
});

describe("badge helpers", () => {
  it("maps priority levels to classes", () => {
    expect(getPriorityClass("high")).toContain("red");
    expect(getPriorityClass("medium")).toContain("amber");
    expect(getPriorityClass("low")).toContain("blue");
    expect(getPriorityClass(null)).toBe("border-border bg-muted text-muted-foreground");
  });

  it("maps risk levels to classes", () => {
    expect(getRiskClass("high")).toContain("red");
    expect(getRiskClass("medium")).toContain("amber");
    expect(getRiskClass("low")).toContain("blue");
    expect(getRiskClass("unknown")).toBe("border-border bg-muted text-muted-foreground");
  });
});

describe("getModelDisplayName", () => {
  it("returns the friendly name for known models", () => {
    expect(getModelDisplayName("baseline")).toBe("Baseline");
    expect(getModelDisplayName("v4")).toBe("V4");
    expect(getModelDisplayName("v4_1")).toBe("V4.1");
  });

  it("falls back to the raw value or Unknown", () => {
    expect(getModelDisplayName("custom")).toBe("custom");
    expect(getModelDisplayName(null)).toBe("Unknown");
    expect(getModelDisplayName("")).toBe("Unknown");
  });
});
