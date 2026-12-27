import { describe, expect, it } from "vitest";
import { starParts } from "./format";

describe("starParts", () => {
  it.each([
    [2.5, { full: 2, half: 1, empty: 2 }],
    [3.5, { full: 3, half: 1, empty: 1 }],
    [5, { full: 5, half: 0, empty: 0 }],
  ])("splits %s stars", (rating, parts) => {
    expect(starParts(rating)).toEqual(parts);
  });
});
