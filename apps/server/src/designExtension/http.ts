import {
  ChromeDesignExtensionConsumeImportRequest,
  type ChromeDesignExtensionConsumeImportReceipt,
  type ChromeDesignExtensionImportedSelection,
  type ChromeDesignExtensionPendingImportResponse,
  ChromeDesignExtensionSelectionImport,
  type ChromeDesignExtensionSelectionReceipt,
  type ChromeDesignExtensionSessionBootstrapResult,
  type ChromeDesignExtensionState,
} from "@t3tools/contracts";
import { Data, Effect, Option } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/unstable/http";

import { ServerConfig } from "../config.ts";
import { ServerEnvironment } from "../environment/Services/ServerEnvironment.ts";
import { isLoopbackHostname } from "../http.ts";

const AUTHORIZATION_PREFIX = "Bearer ";
const SESSION_TTL_MS = 1000 * 60 * 30;

interface DesignExtensionSessionRecord {
  readonly expiresAtMs: number;
}

const designExtensionSessions = new Map<string, DesignExtensionSessionRecord>();
let latestImportAt: string | null = null;
let latestImportPayload: ChromeDesignExtensionSelectionImport | null = null;
let latestImportSequence = 0;
let latestConsumedSequence = 0;

class DesignExtensionHttpError extends Data.TaggedError("DesignExtensionHttpError")<{
  readonly message: string;
  readonly status: number;
}> {}

function nowIso() {
  return new Date().toISOString();
}

function parseBearerToken(request: HttpServerRequest.HttpServerRequest): string | null {
  const header = request.headers["authorization"];
  if (typeof header !== "string" || !header.startsWith(AUTHORIZATION_PREFIX)) {
    return null;
  }
  const token = header.slice(AUTHORIZATION_PREFIX.length).trim();
  return token.length > 0 ? token : null;
}

function cleanupExpiredSessions(nowMs: number) {
  for (const [token, session] of designExtensionSessions) {
    if (session.expiresAtMs <= nowMs) {
      designExtensionSessions.delete(token);
    }
  }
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
  return request;
});

const authenticateExtensionRequest = Effect.fn("authenticateExtensionRequest")(function* () {
  const request = yield* requireLoopbackRequest();
  const token = parseBearerToken(request);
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
    const descriptor = yield* serverEnvironment.getDescriptor;
    const result = {
      cwd: serverConfig.cwd,
      environment: descriptor,
      ...(latestImportAt ? { latestImportAt } : {}),
      latestImportSequence,
      projects: [],
      threads: [],
    } satisfies ChromeDesignExtensionState;
    return HttpServerResponse.jsonUnsafe(result satisfies ChromeDesignExtensionState, {
      status: 200,
    });
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);

export const designExtensionLatestImportRouteLayer = HttpRouter.add(
  "GET",
  "/api/extension/imports/latest",
  Effect.gen(function* () {
    yield* requireLoopbackRequest();
    const pendingImport =
      latestImportPayload && latestImportAt && latestImportSequence > latestConsumedSequence
        ? ({
            importedAt: latestImportAt,
            payload: latestImportPayload,
            sequence: latestImportSequence,
          } satisfies ChromeDesignExtensionImportedSelection)
        : null;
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

    latestConsumedSequence = Math.max(
      latestConsumedSequence,
      Math.min(payload.sequence, latestImportSequence),
    );
    const result = {
      consumedSequence: latestConsumedSequence,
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
    latestImportPayload = payload;
    const result = {
      importedAt: latestImportAt,
      sequence: latestImportSequence,
    } satisfies ChromeDesignExtensionSelectionReceipt;

    return HttpServerResponse.jsonUnsafe(result satisfies ChromeDesignExtensionSelectionReceipt, {
      status: 200,
    });
  }).pipe(Effect.catchTag("DesignExtensionHttpError", respondToDesignExtensionHttpError)),
);
