import { describe, expect, it } from "vitest";

import {
  createEmptyPatch,
  selectionFingerprintForImport,
  serializeChromeDesignDraftFingerprint,
  suggestedPromptForIntent,
} from "./state.ts";

describe("chrome extension shared state", () => {
  it("creates an empty patch without optional alignment state", () => {
    expect(createEmptyPatch()).toEqual({
      backgroundColor: "",
      borderRadius: "",
      color: "",
      fontSize: "",
      fontWeight: "",
      gap: "",
      lineHeight: "",
      margin: "",
      maxWidth: "",
      padding: "",
      width: "",
    });
  });

  it("returns stable prompt presets for each intent", () => {
    expect(suggestedPromptForIntent("implement")).toContain("Implement");
    expect(suggestedPromptForIntent("refine")).toContain("Refine");
    expect(suggestedPromptForIntent("variants")).toContain("three visual variants");
    expect(suggestedPromptForIntent("match-reference")).toContain("reference");
  });

  it("changes draft fingerprint when prompt changes", () => {
    const base = serializeChromeDesignDraftFingerprint({
      intent: "implement",
      patch: createEmptyPatch(),
      prompt: "one",
      referenceUrl: "",
      selectionKey: "selection-a",
    });
    const changed = serializeChromeDesignDraftFingerprint({
      intent: "implement",
      patch: createEmptyPatch(),
      prompt: "two",
      referenceUrl: "",
      selectionKey: "selection-a",
    });

    expect(base).not.toEqual(changed);
  });

  it("builds a selection fingerprint from selector context", () => {
    expect(
      selectionFingerprintForImport({
        pageUrl: "http://localhost:3000",
        selectedElement: {
          childTagNames: ["h1"],
          classList: ["hero"],
          rect: { height: 100, left: 12, top: 24, width: 300 },
          selectors: [{ type: "css", value: ".hero" }],
          tagName: "section",
          textSnippet: "Hero heading",
        },
      }),
    ).toContain("Hero heading");
  });
});
