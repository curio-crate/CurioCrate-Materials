import { describe, expect, it } from "vitest";
import { priceOrder, servesLabel, unitsFor } from "@/lib/pricing";

describe("what one unit serves", () => {
  it("labels and counts per student, per group and per class set", () => {
    expect(servesLabel("student", null)).toBe("One kit = one student");
    expect(servesLabel("group", 4)).toBe("One kit = one lab group of 4");
    expect(servesLabel("class_set", 35, "refill")).toBe("One refill = one class set (35 students)");
    expect(unitsFor(32, "student", null)).toBe(32);
    expect(unitsFor(32, "group", 4)).toBe(8);
    expect(unitsFor(33, "group", 4)).toBe(9);
    expect(unitsFor(70, "class_set", 35)).toBe(2);
  });
  it("prices the same in the browser as in the quote", () => {
    expect(priceOrder({ quantity: 50, unitCents: 450, freeLeft: 33, paidCapLeft: 67 }).totalCents).toBe(17 * 450);
  });
});
