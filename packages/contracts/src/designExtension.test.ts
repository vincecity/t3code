import { Schema } from "effect";
import { describe, expect, it } from "vitest";

import {
  ChromeDesignExtensionConsumeImportRequest,
  ChromeDesignExtensionSelectionImport,
} from "./designExtension.ts";

const decodeSelectionImport = Schema.decodeUnknownSync(ChromeDesignExtensionSelectionImport);
const decodeConsumeImport = Schema.decodeUnknownSync(ChromeDesignExtensionConsumeImportRequest);

describe("designExtension contracts", () => {
  it("decodes selection imports with new target and context defaults", () => {
    const parsed = decodeSelectionImport({
      createdAt: "2026-04-19T16:00:00.000Z",
      intent: "implement",
      pageUrl: "http://localhost:3000",
      patch: { fontSize: "18px" },
      selectedElement: {
        rect: { height: 100, left: 12, top: 24, width: 320 },
        selectors: [{ type: "css", value: ".hero" }],
        tagName: "section",
      },
      target: {
        environmentId: "env-1",
        projectId: "project-1",
        projectTitle: "Project One",
        threadId: "thread-1",
        threadTitle: "Thread One",
        updatedAt: "2026-04-19T16:00:00.000Z",
      },
      viewport: { height: 900, scrollX: 0, scrollY: 0, width: 1440 },
    });

    expect(parsed.selectedElement.classList).toEqual([]);
    expect(parsed.selectedElement.childTagNames).toEqual([]);
    expect(parsed.target.threadId).toBe("thread-1");
  });

  it("requires a target when consuming imports", () => {
    expect(() =>
      decodeConsumeImport({
        sequence: 1,
      }),
    ).toThrow();
  });
});
