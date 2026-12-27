import { describe, expect, it } from "vitest";
import { parseRichText } from "./richText";

const outline = (html: string) => parseRichText(html).map((b) => [b.kind, b.spans.map((s) => s.text).join("")]);

describe("parseRichText lists", () => {
  it("makes each item its own block", () => {
    expect(outline("Inside:<ul><li>One</li><li><b>Two</b> parts</li></ul>After")).toEqual([
      ["paragraph", "Inside:"], ["item", "One"], ["item", "Two parts"], ["paragraph", "After"],
    ]);
  });

  it("ends unclosed items with their list", () => {
    expect(outline("<ol><li>One<li>Two</ol>After")).toEqual([["item", "One"], ["item", "Two"], ["paragraph", "After"]]);
  });
});
