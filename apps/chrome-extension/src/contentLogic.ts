import type {
  ChromeDesignExtensionElementSelector,
  ChromeDesignExtensionVisualPatch,
} from "@t3tools/contracts";

const SUPPORTED_PATCH_KEYS = [
  "backgroundColor",
  "borderRadius",
  "color",
  "fontSize",
  "fontWeight",
  "gap",
  "lineHeight",
  "margin",
  "marginBottom",
  "marginLeft",
  "marginRight",
  "marginTop",
  "maxWidth",
  "padding",
  "paddingBottom",
  "paddingLeft",
  "paddingRight",
  "paddingTop",
  "textAlign",
  "width",
] as const;

export function buildManagedPatchCss(
  selectedAttr: string,
  patch: ChromeDesignExtensionVisualPatch,
) {
  const entries = SUPPORTED_PATCH_KEYS.flatMap((key) => {
    const value = patch[key];
    if (!value) {
      return [];
    }
    const cssName = key.replace(/[A-Z]/g, (char) => `-${char.toLowerCase()}`);
    return [`  ${cssName}: ${value} !important;`];
  });
  if (entries.length === 0) {
    return "";
  }
  return `[${selectedAttr}="true"] {\n${entries.join("\n")}\n}`;
}

export function selectorQueriesForRebind(
  selectors: ReadonlyArray<ChromeDesignExtensionElementSelector>,
) {
  return selectors.flatMap((selector) => (selector.type === "text" ? [] : [selector.value]));
}
