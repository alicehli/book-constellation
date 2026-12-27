import { describe, expect, it } from "vitest";
import { extractCompleteObjects } from "./extractJson";

describe("extractCompleteObjects", () => {
  it("keeps the complete pairs of a cut-off answer", () => {
    const pairs = Array.from({ length: 40 }, (_, i) => ({ a: `Book ${i}`, b: "Other", themes: ['a } brace and a \\" quote'] }));
    const text = JSON.stringify({ edges: pairs }).slice(0, -2) + ',{"a":"Book 40","b":"Ot';
    expect(extractCompleteObjects(text)).toEqual(pairs);
  });

  it("finds nothing when no list was started", () => {
    expect(extractCompleteObjects('{ "edges": ')).toEqual([]);
  });
});
