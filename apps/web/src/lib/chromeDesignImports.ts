import type {
  ChromeDesignExtensionConsumeImportReceipt,
  ChromeDesignExtensionImportedSelection,
  ChromeDesignExtensionPendingImportResponse,
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionVisualPatch,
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

  lines.push("Implement this in code for current project.");
  lines.push("Preserve surrounding layout and keep mobile behavior intact.");

  return lines.join("\n");
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed with status ${response.status}.`);
  }
  return (await response.json()) as T;
}

export async function fetchPendingChromeDesignImport() {
  return fetchJson<ChromeDesignExtensionPendingImportResponse>("/api/extension/imports/latest");
}

export async function consumeChromeDesignImport(sequence: number) {
  return fetchJson<ChromeDesignExtensionConsumeImportReceipt>("/api/extension/imports/consume", {
    body: JSON.stringify({ sequence }),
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
