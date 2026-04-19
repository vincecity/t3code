import type {
  ChromeDesignExtensionIntent,
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionVisualPatch,
} from "@t3tools/contracts";

export function createEmptyPatch(): ChromeDesignExtensionVisualPatch {
  return {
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
  };
}

export function suggestedPromptForIntent(intent: ChromeDesignExtensionIntent): string {
  switch (intent) {
    case "refine":
      return "Refine this selected section while preserving surrounding layout and keeping mobile behavior intact.";
    case "variants":
      return "Generate three visual variants for this selected section before implementing code changes.";
    case "match-reference":
      return "Align this selected area to the reference while preserving responsive behavior and surrounding layout.";
    case "implement":
    default:
      return "Implement the selected browser tweaks in code for this project.";
  }
}

export function serializeChromeDesignDraftFingerprint(input: {
  intent: ChromeDesignExtensionIntent;
  patch: ChromeDesignExtensionVisualPatch;
  prompt: string;
  referenceUrl: string;
  selectionKey: string | null;
}) {
  return JSON.stringify({
    intent: input.intent,
    patch: input.patch,
    prompt: input.prompt.trim(),
    referenceUrl: input.referenceUrl.trim(),
    selectionKey: input.selectionKey,
  });
}

export function selectionFingerprintForImport(
  input: Pick<ChromeDesignExtensionSelectionImport, "pageUrl" | "selectedElement">,
) {
  return JSON.stringify({
    pageUrl: input.pageUrl,
    selectors: input.selectedElement.selectors.map((selector) => selector.value),
    tagName: input.selectedElement.tagName,
    textSnippet: input.selectedElement.textSnippet ?? "",
  });
}
