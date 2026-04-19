import type {
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionSelectionReceipt,
  ChromeDesignExtensionSessionBootstrapResult,
  ChromeDesignExtensionState,
} from "@t3tools/contracts";
import { Effect, Layer, Random, Ref } from "effect";

import { ServerConfig } from "../../config.ts";
import { ServerEnvironment } from "../../environment/Services/ServerEnvironment.ts";
import { DesignExtensionBridge } from "../Services/DesignExtensionBridge.ts";

const SESSION_TTL_MS = 1000 * 60 * 30;

interface DesignExtensionSessionRecord {
  readonly expiresAtMs: number;
}

interface DesignExtensionBridgeState {
  readonly latestImportAt: string | null;
  readonly latestImportSequence: number;
  readonly latestSelection: ChromeDesignExtensionSelectionImport | null;
  readonly sessions: ReadonlyMap<string, DesignExtensionSessionRecord>;
}

const emptyState = (): DesignExtensionBridgeState => ({
  latestImportAt: null,
  latestImportSequence: 0,
  latestSelection: null,
  sessions: new Map(),
});

function nowIso(): string {
  return new Date().toISOString();
}

function cleanupExpiredSessions(state: DesignExtensionBridgeState, nowMs: number) {
  let changed = false;
  const nextSessions = new Map<string, DesignExtensionSessionRecord>();
  for (const [token, session] of state.sessions) {
    if (session.expiresAtMs <= nowMs) {
      changed = true;
      continue;
    }
    nextSessions.set(token, session);
  }
  return changed ? { ...state, sessions: nextSessions } : state;
}

export const makeDesignExtensionBridge = Effect.fn("makeDesignExtensionBridge")(function* () {
  const stateRef = yield* Ref.make(emptyState());
  const serverEnvironment = yield* ServerEnvironment;
  const serverConfig = yield* ServerConfig;

  const issueSession = Effect.fn("designExtension.issueSession")(function* () {
    const token = `ext_${yield* Random.nextUUIDv4}`;
    const issuedAt = nowIso();
    const expiresAtMs = Date.now() + SESSION_TTL_MS;
    const expiresAt = new Date(expiresAtMs).toISOString();

    yield* Ref.update(stateRef, (state) => {
      const normalizedState = cleanupExpiredSessions(state, Date.now());
      const nextSessions = new Map(normalizedState.sessions);
      nextSessions.set(token, { expiresAtMs });
      return { ...normalizedState, sessions: nextSessions };
    });

    return {
      expiresAt,
      issuedAt,
      token,
    } satisfies ChromeDesignExtensionSessionBootstrapResult;
  });

  const authenticateSessionToken = Effect.fn("designExtension.authenticateSessionToken")(function* (
    token: string,
  ) {
    const nowMs = Date.now();
    const state = yield* Ref.modify(stateRef, (current) => {
      const normalized = cleanupExpiredSessions(current, nowMs);
      return [normalized, normalized] as const;
    });
    const session = state.sessions.get(token);
    if (!session || session.expiresAtMs <= nowMs) {
      return yield* Effect.fail(new Error("Invalid or expired extension session token."));
    }
  });

  const getState = Effect.fn("designExtension.getState")(function* () {
    const descriptor = yield* serverEnvironment.getDescriptor;
    const bridgeState = yield* Ref.get(stateRef);

    return {
      cwd: serverConfig.cwd,
      environment: descriptor,
      ...(bridgeState.latestImportAt ? { latestImportAt: bridgeState.latestImportAt } : {}),
      latestImportSequence: bridgeState.latestImportSequence,
      projects: [],
      threads: [],
    } satisfies ChromeDesignExtensionState;
  });

  const importSelection = Effect.fn("designExtension.importSelection")(function* (
    payload: ChromeDesignExtensionSelectionImport,
  ) {
    const importedAt = nowIso();
    const nextState = yield* Ref.modify(stateRef, (state) => {
      const normalizedState = cleanupExpiredSessions(state, Date.now());
      const nextSequence = normalizedState.latestImportSequence + 1;
      const nextBridgeState: DesignExtensionBridgeState = {
        ...normalizedState,
        latestImportAt: importedAt,
        latestImportSequence: nextSequence,
        latestSelection: payload,
      };
      return [nextBridgeState, nextBridgeState] as const;
    });

    return {
      importedAt,
      sequence: nextState.latestImportSequence,
    } satisfies ChromeDesignExtensionSelectionReceipt;
  });

  return {
    authenticateSessionToken,
    getState,
    importSelection,
    issueSession,
  };
});

export const DesignExtensionBridgeLive = Layer.effect(
  DesignExtensionBridge,
  makeDesignExtensionBridge(),
);
