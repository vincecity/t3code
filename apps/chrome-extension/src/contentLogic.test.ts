import { describe, expect, it } from "vitest";

import { buildManagedPatchCss, selectorQueriesForRebind } from "./contentLogic.ts";

describe("contentLogic", () => {
  it("builds managed patch CSS from visual patch values", () => {
    expect(
      buildManagedPatchCss("data-t3-design-selected", {
        color: "#111827",
        fontSize: "18px",
        lineHeight: "1.3",
      }),
    ).toContain("font-size: 18px !important;");
  });

  it("prefers css and dom-path selectors for rebinding", () => {
    expect(
      selectorQueriesForRebind([
        { type: "text", value: "Hero title" },
        { type: "css", value: ".hero" },
        { type: "dom-path", value: "main > section:nth-of-type(1)" },
      ]),
    ).toEqual([".hero", "main > section:nth-of-type(1)"]);
  });
});
