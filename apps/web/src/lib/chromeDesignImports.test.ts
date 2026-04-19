import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vitest";

import {
  buildChromeDesignImportPrompt,
  interactionModeForChromeDesignIntent,
  summarizeChromeDesignImport,
} from "./chromeDesignImports.ts";

const payload = {
  createdAt: "2026-04-19T16:00:00.000Z",
  intent: "variants" as const,
  pageTitle: "Landing Page",
  pageUrl: "http://localhost:3000",
  patch: {
    color: "#111827",
    fontSize: "18px",
    maxWidth: "48rem",
  },
  prompt: "Make hierarchy calmer.",
  referenceUrl: "https://www.figma.com/file/demo",
  selectedElement: {
    childTagNames: ["h1", "p"],
    classList: ["hero"],
    parentSummary: "main · Marketing shell",
    rect: { height: 120, left: 12, top: 24, width: 320 },
    selectors: [{ type: "css", value: ".hero" }] as const,
    tagName: "section",
    textSnippet: "Hero heading",
  },
  target: {
    environmentId: EnvironmentId.make("env-1"),
    projectId: ProjectId.make("project-1"),
    projectTitle: "Project One",
    threadId: ThreadId.make("thread-1"),
    threadTitle: "Thread One",
    updatedAt: "2026-04-19T16:00:00.000Z",
  },
  viewport: { height: 900, scrollX: 0, scrollY: 0, width: 1440 },
};

describe("chromeDesignImports", () => {
  it("summarizes selected element and patch entries", () => {
    const summary = summarizeChromeDesignImport(payload);
    expect(summary.description).toContain("section");
    expect(summary.patchEntries).toContain("fontSize: 18px");
  });

  it("builds a variants scaffold with reference context", () => {
    const prompt = buildChromeDesignImportPrompt(payload);
    expect(prompt).toContain("Generate three visual variants");
    expect(prompt).toContain("Reference URL: https://www.figma.com/file/demo");
    expect(prompt).toContain("Design note: Make hierarchy calmer.");
  });

  it("routes variants through plan mode", () => {
    expect(interactionModeForChromeDesignIntent("variants")).toBe("plan");
    expect(interactionModeForChromeDesignIntent("implement")).toBe("default");
    expect(interactionModeForChromeDesignIntent(undefined)).toBe("default");
  });
});
