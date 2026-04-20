import {
  ChromeDesignExtensionConsumeImportRequest,
  type ChromeDesignExtensionConsumeImportReceipt,
  type ChromeDesignExtensionImportedSelection,
  type ChromeDesignExtensionPendingImportResponse,
  ChromeDesignExtensionSetTargetRequest,
  ChromeDesignExtensionSelectionImport,
  type ChromeDesignExtensionSelectionReceipt,
  type ChromeDesignExtensionSessionBootstrapResult,
  type ChromeDesignExtensionState,
  type ChromeDesignExtensionThreadTarget,
} from "@t3tools/contracts";
import { Data, Effect, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/unstable/http";

import { ServerConfig } from "../config.ts";
import { ServerEnvironment } from "../environment/Services/ServerEnvironment.ts";
import { isLoopbackHostname } from "../http.ts";
import { ProjectionSnapshotQuery } from "../orchestration/Services/ProjectionSnapshotQuery.ts";

const AUTHORIZATION_PREFIX = "Bearer ";
const SESSION_TTL_MS = 1000 * 60 * 30;
const ACTIVE_TARGET_TTL_MS = 1000 * 8;

interface DesignExtensionSessionRecord {
  readonly expiresAtMs: number;
}

const designExtensionSessions = new Map<string, DesignExtensionSessionRecord>();
let latestImportAt: string | null = null;
let latestImportSequence = 0;
const importsByTargetKey = new Map<string, ChromeDesignExtensionImportedSelection>();
const consumedSequenceByTargetKey = new Map<string, number>();
let activeTargetRecord: { target: ChromeDesignExtensionThreadTarget; expiresAtMs: number } | null =
  null;

class DesignExtensionHttpError extends Data.TaggedError("DesignExtensionHttpError")<{
  readonly message: string;
  readonly status: number;
}> {}

function nowIso() {
  return new Date().toISOString();
}

export function parseDesignExtensionBearerToken(
  request: HttpServerRequest.HttpServerRequest,
): string | null {
  const header = request.headers["authorization"];
  if (typeof header !== "string" || !header.startsWith(AUTHORIZATION_PREFIX)) {
    return null;
  }
  const token = header.slice(AUTHORIZATION_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

export function isAllowedDesignExtensionOrigin(origin: string | null | undefined) {
  if (!origin) {
    return true;
  }
  try {
    const url = new URL(origin);
    if (url.protocol === "chrome-extension:") {
      return true;
    }
    return (
      (url.protocol === "http:" || url.protocol === "https:") && isLoopbackHostname(url.hostname)
    );
  } catch {
    return false;
  }
}

function cleanupExpiredSessions(nowMs: number) {
  for (const [token, session] of designExtensionSessions) {
    if (session.expiresAtMs <= nowMs) {
      designExtensionSessions.delete(token);
    }
  }
}

function targetKey(input: { environmentId: string; threadId: string }) {
  return `${input.environmentId}::${input.threadId}`;
}

export function __resetDesignExtensionRouteStateForTests() {
  designExtensionSessions.clear();
  latestImportAt = null;
  latestImportSequence = 0;
  importsByTargetKey.clear();
  consumedSequenceByTargetKey.clear();
  activeTargetRecord = null;
}

export function __recordDesignExtensionImportForTests(input: {
  importedAt: string;
  payload: ChromeDesignExtensionSelectionImport;
  sequence: number;
}) {
  latestImportAt = input.importedAt;
  latestImportSequence = input.sequence;
  importsByTargetKey.set(targetKey(input.payload.target), {
    importedAt: input.importedAt,
    payload: input.payload,
    sequence: input.sequence,
  });
}

export function __peekDesignExtensionImportForTests(input: {
  environmentId: string;
  threadId: string;
}) {
  const nextTargetKey = targetKey(input);
  const latestImport = importsByTargetKey.get(nextTargetKey) ?? null;
  const consumedSequence = consumedSequenceByTargetKey.get(nextTargetKey) ?? 0;
  return latestImport && latestImport.sequence > consumedSequence ? latestImport : null;
}

export function __consumeDesignExtensionImportForTests(input: {
  environmentId: string;
  threadId: string;
  sequence: number;
}) {
  const nextTargetKey = targetKey(input);
  const latestTargetImport = importsByTargetKey.get(nextTargetKey);
  const nextConsumedSequence = Math.max(
    consumedSequenceByTargetKey.get(nextTargetKey) ?? 0,
    Math.min(input.sequence, latestTargetImport?.sequence ?? input.sequence),
  );
  consumedSequenceByTargetKey.set(nextTargetKey, nextConsumedSequence);
  return nextConsumedSequence;
}

function cleanupExpiredActiveTarget(nowMs: number) {
  if (activeTargetRecord && activeTargetRecord.expiresAtMs <= nowMs) {
    activeTargetRecord = null;
  }
}

function currentActiveTarget() {
  cleanupExpiredActiveTarget(Date.now());
  return activeTargetRecord?.target ?? null;
}

function parseImportLookupRequest(request: HttpServerRequest.HttpServerRequest) {
  const requestUrl = HttpServerRequest.toURL(request);
  if (Option.isNone(requestUrl)) {
    return null;
  }
  const environmentId = requestUrl.value.searchParams.get("environmentId")?.trim();
  const threadId = requestUrl.value.searchParams.get("threadId")?.trim();
  if (!environmentId || !threadId) {
    return null;
  }
  return { environmentId, threadId };
}

function issueSessionToken() {
  const issuedAt = nowIso();
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  const token = `ext_${crypto.randomUUID()}`;
  cleanupExpiredSessions(Date.now());
  designExtensionSessions.set(token, { expiresAtMs });
  return {
    expiresAt: new Date(expiresAtMs).toISOString(),
    issuedAt,
    token,
  } satisfies ChromeDesignExtensionSessionBootstrapResult;
}

const requireLoopbackRequest = Effect.fn("requireLoopbackRequest")(function* () {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const requestUrl = HttpServerRequest.toURL(request);
  if (Option.isNone(requestUrl) || !isLoopbackHostname(requestUrl.value.hostname)) {
    return yield* new DesignExtensionHttpError({
      message: "Chrome design extension endpoints only accept loopback requests.",
      status: 403,
    });
  }
  if (!isAllowedDesignExtensionOrigin(request.headers["origin"])) {
    return yield* new DesignExtensionHttpError({
      message: "Chrome design extension endpoints require a loopback or chrome-extension origin.",
      status: 403,
    });
  }
  return request;
});

const authenticateExtensionRequest = Effect.fn("authenticateExtensionRequest")(function* () {
  const request = yield* requireLoopbackRequest();
  const token = parseDesignExtensionBearerToken(request);
  if (!token) {
    return yield* new DesignExtensionHttpError({
      message: "Extension bearer token required.",
      status: 401,
    });
  }

  cleanupExpiredSessions(Date.now());
  const session = designExtensionSessions.get(token);
  if (!session || session.expiresAtMs <= Date.now()) {
    return yield* new DesignExtensionHttpError({
      message: "Invalid or expired extension session token.",
      status: 401,
    });
  }
});

const respondToDesignExtensionHttpError = (error: DesignExtensionHttpError) =>
  Effect.succeed(HttpServerResponse.jsonUnsafe({ error: error.message }, { status: error.status }));

export const designExtensionSessionRouteLayer = HttpRouter.add(
  "POST",
  "/api/extension/session",
  Effect.gen(function* () {
    yield* requireLoopbackRequest();
    const result = issueSessionToken();
    return HttpServerResponse.jsonUnsafe(
      result satisfies ChromeDesignExtensionSessionBootstrapResult,
      {
        status: 200,
      },
    );
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);

export const designExtensionStateRouteLayer = HttpRouter.add(
  "GET",
  "/api/extension/state",
  Effect.gen(function* () {
    yield* authenticateExtensionRequest();
    const serverConfig = yield* ServerConfig;
    const serverEnvironment = yield* ServerEnvironment;
    const projectionSnapshotQuery = yield* ProjectionSnapshotQuery;
    const descriptor = yield* serverEnvironment.getDescriptor;
    const shellSnapshot = yield* projectionSnapshotQuery.getShellSnapshot().pipe(
      Effect.mapError(
        () =>
          new DesignExtensionHttpError({
            message: "Failed to load extension projects and threads.",
            status: 500,
          }),
      ),
    );
    const activeTarget = currentActiveTarget();
    const result = {
      ...(activeTarget ? { activeTarget } : {}),
      cwd: serverConfig.cwd,
      environment: descriptor,
      ...(latestImportAt ? { latestImportAt } : {}),
      latestImportSequence,
      projects: shellSnapshot.projects.map((project) => ({
        projectId: project.id,
        title: project.title,
        workspaceRoot: project.workspaceRoot,
      })),
      threads: shellSnapshot.threads.map((thread) => ({
        interactionMode: thread.interactionMode,
        projectId: thread.projectId,
        runtimeMode: thread.runtimeMode,
        threadId: thread.id,
        title: thread.title,
        updatedAt: thread.updatedAt,
      })),
    } satisfies ChromeDesignExtensionState;
    return HttpServerResponse.jsonUnsafe(result satisfies ChromeDesignExtensionState, {
      status: 200,
    });
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);

export const designExtensionTargetRouteLayer = HttpRouter.add(
  "POST",
  "/api/extension/target",
  Effect.gen(function* () {
    yield* requireLoopbackRequest();
    const payload = yield* HttpServerRequest.schemaBodyJson(
      ChromeDesignExtensionSetTargetRequest,
    ).pipe(
      Effect.mapError(
        () =>
          new DesignExtensionHttpError({
            message: "Invalid extension target payload.",
            status: 400,
          }),
      ),
    );

    activeTargetRecord = {
      target: payload.target,
      expiresAtMs: Date.now() + ACTIVE_TARGET_TTL_MS,
    };
    yield* Effect.logDebug("designExtension.target.updated", {
      environmentId: payload.target.environmentId,
      threadId: payload.target.threadId,
    });
    return HttpServerResponse.jsonUnsafe({ ok: true }, { status: 200 });
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);

export const designExtensionLatestImportRouteLayer = HttpRouter.add(
  "GET",
  "/api/extension/imports/latest",
  Effect.gen(function* () {
    const request = yield* requireLoopbackRequest();
    const lookup = parseImportLookupRequest(request);
    if (!lookup) {
      return yield* new DesignExtensionHttpError({
        message: "environmentId and threadId are required for import lookup.",
        status: 400,
      });
    }
    const nextTargetKey = targetKey(lookup);
    const latestImport = importsByTargetKey.get(nextTargetKey) ?? null;
    const consumedSequence = consumedSequenceByTargetKey.get(nextTargetKey) ?? 0;
    const pendingImport =
      latestImport && latestImport.sequence > consumedSequence ? latestImport : null;
    const result = {
      latestImportSequence,
      ...(pendingImport ? { pendingImport } : {}),
    } satisfies ChromeDesignExtensionPendingImportResponse;
    return HttpServerResponse.jsonUnsafe(
      result satisfies ChromeDesignExtensionPendingImportResponse,
      {
        status: 200,
      },
    );
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);

export const designExtensionConsumeImportRouteLayer = HttpRouter.add(
  "POST",
  "/api/extension/imports/consume",
  Effect.gen(function* () {
    yield* requireLoopbackRequest();
    const payload = yield* HttpServerRequest.schemaBodyJson(
      ChromeDesignExtensionConsumeImportRequest,
    ).pipe(
      Effect.mapError(
        () =>
          new DesignExtensionHttpError({
            message: "Invalid extension consume payload.",
            status: 400,
          }),
      ),
    );

    const nextTargetKey = targetKey(payload.target);
    const latestTargetImport = importsByTargetKey.get(nextTargetKey);
    const nextConsumedSequence = Math.max(
      consumedSequenceByTargetKey.get(nextTargetKey) ?? 0,
      Math.min(payload.sequence, latestTargetImport?.sequence ?? payload.sequence),
    );
    consumedSequenceByTargetKey.set(nextTargetKey, nextConsumedSequence);
    yield* Effect.logDebug("designExtension.import.consumed", {
      environmentId: payload.target.environmentId,
      threadId: payload.target.threadId,
      sequence: nextConsumedSequence,
    });
    const result = {
      consumedSequence: nextConsumedSequence,
    } satisfies ChromeDesignExtensionConsumeImportReceipt;
    return HttpServerResponse.jsonUnsafe(
      result satisfies ChromeDesignExtensionConsumeImportReceipt,
      {
        status: 200,
      },
    );
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);

export const designExtensionSelectionRouteLayer = HttpRouter.add(
  "POST",
  "/api/extension/selection",
  Effect.gen(function* () {
    yield* authenticateExtensionRequest();
    const payload = yield* HttpServerRequest.schemaBodyJson(
      ChromeDesignExtensionSelectionImport,
    ).pipe(
      Effect.mapError(
        () =>
          new DesignExtensionHttpError({
            message: "Invalid extension selection payload.",
            status: 400,
          }),
      ),
    );

    latestImportSequence += 1;
    latestImportAt = nowIso();
    importsByTargetKey.set(targetKey(payload.target), {
      importedAt: latestImportAt,
      payload,
      sequence: latestImportSequence,
    });
    yield* Effect.logDebug("designExtension.import.received", {
      environmentId: payload.target.environmentId,
      threadId: payload.target.threadId,
      sequence: latestImportSequence,
      intent: payload.intent ?? "implement",
    });
    const result = {
      importedAt: latestImportAt,
      sequence: latestImportSequence,
    } satisfies ChromeDesignExtensionSelectionReceipt;

    return HttpServerResponse.jsonUnsafe(result satisfies ChromeDesignExtensionSelectionReceipt, {
      status: 200,
    });
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);
