import { EnvironmentId, ProjectId, ThreadId } from "@t3tools/contracts";
import { beforeEach, describe, expect, it } from "vitest";

import {
  __consumeDesignExtensionImportForTests,
  __peekDesignExtensionImportForTests,
  __recordDesignExtensionImportForTests,
  __resetDesignExtensionRouteStateForTests,
  isAllowedDesignExtensionOrigin,
  parseDesignExtensionBearerToken,
} from "./http.ts";

const targetA = {
  environmentId: EnvironmentId.make("env-a"),
  projectId: ProjectId.make("project-a"),
  projectTitle: "Project A",
  threadId: ThreadId.make("thread-a"),
  threadTitle: "Thread A",
  updatedAt: "2026-04-19T16:00:00.000Z",
} as const;

const targetB = {
  environmentId: EnvironmentId.make("env-b"),
  projectId: ProjectId.make("project-b"),
  projectTitle: "Project B",
  threadId: ThreadId.make("thread-b"),
  threadTitle: "Thread B",
  updatedAt: "2026-04-19T16:00:00.000Z",
} as const;

describe("design extension http helpers", () => {
  beforeEach(() => {
    __resetDesignExtensionRouteStateForTests();
  });

  it("allows loopback and chrome-extension origins", () => {
    expect(isAllowedDesignExtensionOrigin(undefined)).toBe(true);
    expect(isAllowedDesignExtensionOrigin("chrome-extension://abc123")).toBe(true);
    expect(isAllowedDesignExtensionOrigin("http://localhost:5733")).toBe(true);
    expect(isAllowedDesignExtensionOrigin("https://127.0.0.1:3773")).toBe(true);
    expect(isAllowedDesignExtensionOrigin("https://example.com")).toBe(false);
  });

  it("parses extension bearer headers", () => {
    expect(
      parseDesignExtensionBearerToken({ headers: { authorization: "Bearer ext-token" } } as never),
    ).toBe("ext-token");
    expect(parseDesignExtensionBearerToken({ headers: {} } as never)).toBeNull();
  });

  it("keeps pending imports scoped by target thread", () => {
    __recordDesignExtensionImportForTests({
      importedAt: "2026-04-19T16:00:10.000Z",
      payload: {
        createdAt: "2026-04-19T16:00:00.000Z",
        intent: "implement",
        pageUrl: "http://localhost:3000",
        patch: { fontSize: "18px" },
        selectedElement: {
          childTagNames: [],
          classList: ["hero"],
          rect: { height: 100, left: 12, top: 24, width: 300 },
          selectors: [{ type: "css", value: ".hero" }],
          tagName: "section",
        },
        target: targetA,
        viewport: { height: 900, scrollX: 0, scrollY: 0, width: 1440 },
      },
      sequence: 1,
    });

    __recordDesignExtensionImportForTests({
      importedAt: "2026-04-19T16:00:11.000Z",
      payload: {
        createdAt: "2026-04-19T16:00:01.000Z",
        intent: "variants",
        pageUrl: "http://localhost:3001",
        patch: { color: "#111827" },
        selectedElement: {
          childTagNames: [],
          classList: ["card"],
          rect: { height: 120, left: 10, top: 20, width: 220 },
          selectors: [{ type: "css", value: ".card" }],
          tagName: "article",
        },
        target: targetB,
        viewport: { height: 800, scrollX: 0, scrollY: 0, width: 1280 },
      },
      sequence: 2,
    });

    expect(__peekDesignExtensionImportForTests(targetA)?.sequence).toBe(1);
    expect(__peekDesignExtensionImportForTests(targetB)?.sequence).toBe(2);
  });

  it("consumes imports per target without affecting other threads", () => {
    __recordDesignExtensionImportForTests({
      importedAt: "2026-04-19T16:00:10.000Z",
      payload: {
        createdAt: "2026-04-19T16:00:00.000Z",
        intent: "implement",
        pageUrl: "http://localhost:3000",
        patch: { fontSize: "18px" },
        selectedElement: {
          childTagNames: [],
          classList: ["hero"],
          rect: { height: 100, left: 12, top: 24, width: 300 },
          selectors: [{ type: "css", value: ".hero" }],
          tagName: "section",
        },
        target: targetA,
        viewport: { height: 900, scrollX: 0, scrollY: 0, width: 1440 },
      },
      sequence: 1,
    });

    expect(__consumeDesignExtensionImportForTests({ ...targetA, sequence: 1 })).toBe(1);
    expect(__peekDesignExtensionImportForTests(targetA)).toBeNull();
  });
});
