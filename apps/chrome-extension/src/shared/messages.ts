import type {
  ChromeDesignExtensionSelectedElement,
  ChromeDesignExtensionViewport,
  ChromeDesignExtensionVisualPatch,
} from "@t3tools/contracts";

export interface BrowserSelectionSnapshot {
  readonly pageTitle: string | null;
  readonly pageUrl: string;
  readonly selectedElement: ChromeDesignExtensionSelectedElement;
  readonly stale?: boolean;
  readonly viewport: ChromeDesignExtensionViewport;
}

export type ExtensionRuntimeMessage =
  | {
      readonly type: "design-extension/apply-patch";
      readonly patch: ChromeDesignExtensionVisualPatch;
    }
  | {
      readonly type: "design-extension/clear-patch";
    }
  | {
      readonly type: "design-extension/clear-session";
    }
  | {
      readonly type: "design-extension/selection-updated";
      readonly selection: BrowserSelectionSnapshot;
    }
  | {
      readonly type: "design-extension/set-select-mode";
      readonly enabled: boolean;
    };
