import type {
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionSelectionReceipt,
  ChromeDesignExtensionSessionBootstrapResult,
  ChromeDesignExtensionState,
} from "@t3tools/contracts";
import { Context } from "effect";
import type { Effect } from "effect";

export interface DesignExtensionBridgeShape {
  readonly authenticateSessionToken: (token: string) => Effect.Effect<void, Error>;
  readonly getState: () => Effect.Effect<ChromeDesignExtensionState, Error>;
  readonly importSelection: (
    payload: ChromeDesignExtensionSelectionImport,
  ) => Effect.Effect<ChromeDesignExtensionSelectionReceipt, Error>;
  readonly issueSession: () => Effect.Effect<ChromeDesignExtensionSessionBootstrapResult>;
}

export class DesignExtensionBridge extends Context.Service<
  DesignExtensionBridge,
  DesignExtensionBridgeShape
>()("t3/designExtension/Services/DesignExtensionBridge") {}
