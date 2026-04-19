import type {
  ChromeDesignExtensionConsumeImportReceipt,
  ChromeDesignExtensionIntent,
  ChromeDesignExtensionImportedSelection,
  ChromeDesignExtensionPendingImportResponse,
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionThreadTarget,
  ChromeDesignExtensionVisualPatch,
  ProviderInteractionMode,
} from "@t3tools/contracts";

function joinList(items: ReadonlyArray<string>) {
  return items.filter((item) => item.length > 0).join(", ");
}

function trimPatchEntries(patch: ChromeDesignExtensionVisualPatch) {
  return Object.entries(patch).flatMap(([key, value]) => {
    const normalizedValue = typeof value === "string" ? value.trim() : value;
    return normalizedValue ? [`${key}: ${normalizedValue}`] : [];
  });
}

function formatSelectedElementLabel(payload: ChromeDesignExtensionSelectionImport) {
  const parts = [payload.selectedElement.tagName];
  if (payload.selectedElement.id) {
    parts.push(`#${payload.selectedElement.id}`);
  }
  if (payload.selectedElement.role) {
    parts.push(`role=${payload.selectedElement.role}`);
  }
  return joinList(parts);
}

export function summarizeChromeDesignImport(payload: ChromeDesignExtensionSelectionImport) {
  const patchEntries = trimPatchEntries(payload.patch);
  const descriptionParts = [formatSelectedElementLabel(payload)];
  if (payload.pageTitle) {
    descriptionParts.push(payload.pageTitle);
  }
  if (payload.selectedElement.textSnippet) {
    descriptionParts.push(payload.selectedElement.textSnippet);
  }

  return {
    description: joinList(descriptionParts),
    patchEntries,
    selectorSummary: payload.selectedElement.selectors
      .slice(0, 2)
      .map((selector) => selector.value),
  };
}

export function buildChromeDesignImportPrompt(payload: ChromeDesignExtensionSelectionImport) {
  const summary = summarizeChromeDesignImport(payload);
  const lines = [
    "[Browser design context]",
    `Page URL: ${payload.pageUrl}`,
    `Selected element: ${formatSelectedElementLabel(payload)}`,
  ];

  if (payload.pageTitle) {
    lines.push(`Page title: ${payload.pageTitle}`);
  }
  if (payload.selectedElement.textSnippet) {
    lines.push(`Visible text: ${payload.selectedElement.textSnippet}`);
  }
  if (summary.selectorSummary.length > 0) {
    lines.push(`Selectors: ${summary.selectorSummary.join(" | ")}`);
  }
  if (summary.patchEntries.length > 0) {
    lines.push("Tested browser tweaks:");
    for (const entry of summary.patchEntries) {
      lines.push(`- ${entry}`);
    }
  }
  if (payload.prompt?.trim()) {
    lines.push(`Design note: ${payload.prompt.trim()}`);
  }
  if (payload.referenceUrl?.trim()) {
    lines.push(`Reference URL: ${payload.referenceUrl.trim()}`);
  }

  switch (payload.intent) {
    case "refine":
      lines.push("Refine this selected section in code while preserving surrounding layout.");
      break;
    case "variants":
      lines.push(
        "Generate three visual variants for this selected section before implementing code changes.",
      );
      break;
    case "match-reference":
      lines.push("Match this selected area to the provided reference in code.");
      break;
    case "implement":
    default:
      lines.push("Implement this in code for current project.");
      break;
  }
  lines.push("Preserve surrounding layout and keep mobile behavior intact.");
  lines.push("If this T3 thread has image attachments, use them as additional visual reference.");

  return lines.join("\n");
}

export function interactionModeForChromeDesignIntent(
  intent: ChromeDesignExtensionIntent | undefined,
): ProviderInteractionMode {
  return intent === "variants" ? "plan" : "default";
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed with status ${response.status}.`);
  }
  return (await response.json()) as T;
}

export async function fetchPendingChromeDesignImport(target: {
  environmentId: string;
  threadId: string;
}) {
  const search = new URLSearchParams({
    environmentId: target.environmentId,
    threadId: target.threadId,
  });
  return fetchJson<ChromeDesignExtensionPendingImportResponse>(
    `/api/extension/imports/latest?${search.toString()}`,
  );
}

export async function consumeChromeDesignImport(
  target: ChromeDesignExtensionThreadTarget,
  sequence: number,
) {
  return fetchJson<ChromeDesignExtensionConsumeImportReceipt>("/api/extension/imports/consume", {
    body: JSON.stringify({ sequence, target }),
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
  });
}

export function importedSelectionMatches(
  left: ChromeDesignExtensionImportedSelection | null,
  right: ChromeDesignExtensionImportedSelection | null,
) {
  return left?.sequence === right?.sequence;
}
