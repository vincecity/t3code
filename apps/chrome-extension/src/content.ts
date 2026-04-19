import type {
  ChromeDesignExtensionElementSelector,
  ChromeDesignExtensionSelectedElement,
  ChromeDesignExtensionVisualPatch,
  ChromeDesignExtensionViewport,
} from "@t3tools/contracts";

import { buildManagedPatchCss, selectorQueriesForRebind } from "./contentLogic.ts";
import type { BrowserSelectionSnapshot, ExtensionRuntimeMessage } from "./shared/messages.ts";

const OVERLAY_ID = "t3-design-extension-overlay";
const PATCH_STYLE_ID = "t3-design-extension-patch-style";
const SELECTED_ATTR = "data-t3-design-selected";

let selecting = false;
let hoveredElement: HTMLElement | null = null;
let selectedElement: HTMLElement | null = null;
let selectedSnapshot: BrowserSelectionSnapshot | null = null;
let currentPatch: ChromeDesignExtensionVisualPatch = {};

function isElementNode(value: unknown): value is HTMLElement {
  return value instanceof HTMLElement;
}

function escapeCssIdentifier(value: string) {
  if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, (char) => `\\${char}`);
}

function resolveOverlay() {
  let overlay = document.getElementById(OVERLAY_ID) as HTMLDivElement | null;
  if (overlay) {
    return overlay;
  }
  overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  Object.assign(overlay.style, {
    border: "2px solid oklch(0.488 0.217 264)",
    borderRadius: "12px",
    boxShadow: "0 0 0 1px rgba(255,255,255,0.55), 0 16px 40px rgba(74, 58, 255, 0.18)",
    left: "0",
    pointerEvents: "none",
    position: "fixed",
    top: "0",
    transform: "translate3d(0, 0, 0)",
    transition: "opacity 120ms ease-out",
    zIndex: "2147483647",
  });
  document.documentElement.append(overlay);
  return overlay;
}

function resolvePatchStyleTag() {
  let styleTag = document.getElementById(PATCH_STYLE_ID) as HTMLStyleElement | null;
  if (styleTag) {
    return styleTag;
  }
  styleTag = document.createElement("style");
  styleTag.id = PATCH_STYLE_ID;
  document.head.append(styleTag);
  return styleTag;
}

function hideOverlay() {
  const overlay = document.getElementById(OVERLAY_ID) as HTMLDivElement | null;
  if (!overlay) {
    return;
  }
  overlay.style.opacity = "0";
  overlay.style.width = "0";
  overlay.style.height = "0";
}

function showOverlayForElement(element: HTMLElement | null) {
  const overlay = resolveOverlay();
  if (!element) {
    hideOverlay();
    return;
  }

  const rect = element.getBoundingClientRect();
  overlay.style.opacity = "1";
  overlay.style.width = `${Math.max(0, Math.round(rect.width))}px`;
  overlay.style.height = `${Math.max(0, Math.round(rect.height))}px`;
  overlay.style.transform = `translate3d(${Math.round(rect.left)}px, ${Math.round(rect.top)}px, 0)`;
}

function buildViewport(): ChromeDesignExtensionViewport {
  return {
    height: Math.max(0, Math.round(window.innerHeight)),
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    width: Math.max(0, Math.round(window.innerWidth)),
  };
}

function getTextSnippet(element: HTMLElement) {
  const normalized = element.innerText.replace(/\s+/g, " ").trim();
  if (normalized.length === 0) {
    return undefined;
  }
  return normalized.slice(0, 140);
}

function buildDomPathSelector(element: HTMLElement) {
  const segments: string[] = [];
  let current: HTMLElement | null = element;
  while (current && segments.length < 5) {
    const tagName = current.tagName.toLowerCase();
    if (current.id) {
      segments.unshift(`#${escapeCssIdentifier(current.id)}`);
      break;
    }
    const parentElement: HTMLElement | null = current.parentElement;
    if (!parentElement) {
      segments.unshift(tagName);
      break;
    }
    const siblings = Array.from(parentElement.children as HTMLCollectionOf<Element>).filter(
      (child) => child.tagName.toLowerCase() === tagName,
    );
    const index = Math.max(1, siblings.indexOf(current) + 1);
    segments.unshift(`${tagName}:nth-of-type(${index})`);
    current = parentElement;
  }
  return segments.join(" > ");
}

function buildSelectors(element: HTMLElement): ChromeDesignExtensionElementSelector[] {
  const selectors: ChromeDesignExtensionElementSelector[] = [];
  if (element.id) {
    selectors.push({
      type: "css",
      value: `#${escapeCssIdentifier(element.id)}`,
    });
  }

  const classNames = Array.from(element.classList).filter(
    (className) => className.trim().length > 0,
  );
  if (classNames.length > 0) {
    selectors.push({
      type: "css",
      value: `${element.tagName.toLowerCase()}.${classNames
        .slice(0, 3)
        .map((className) => escapeCssIdentifier(className))
        .join(".")}`,
    });
  }

  const domPath = buildDomPathSelector(element);
  if (domPath.length > 0) {
    selectors.push({ type: "dom-path", value: domPath });
  }

  const textSnippet = getTextSnippet(element);
  if (textSnippet) {
    selectors.push({ type: "text", value: textSnippet });
  }

  return selectors;
}

function buildComputedStylePatch(element: HTMLElement): ChromeDesignExtensionVisualPatch {
  const style = window.getComputedStyle(element);
  return {
    backgroundColor: style.backgroundColor,
    borderRadius: style.borderRadius,
    color: style.color,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    lineHeight: style.lineHeight,
    margin: style.margin,
    maxWidth: style.maxWidth,
    padding: style.padding,
    width: style.width,
  };
}

function buildParentSummary(element: HTMLElement) {
  const parent = element.parentElement;
  if (!parent) {
    return undefined;
  }
  const parts = [parent.tagName.toLowerCase()];
  const textSnippet = getTextSnippet(parent);
  if (textSnippet) {
    parts.push(textSnippet);
  }
  return parts.join(" · ");
}

function buildChildTagNames(element: HTMLElement) {
  return Array.from(
    new Set(Array.from(element.children).map((child) => child.tagName.toLowerCase())),
  ).slice(0, 6);
}

function buildSelectionSnapshot(element: HTMLElement, stale = false): BrowserSelectionSnapshot {
  const rect = element.getBoundingClientRect();
  const ariaLabel = element.ariaLabel?.trim();
  const role = element.getAttribute("role")?.trim();
  const parentSummary = buildParentSummary(element);
  const textSnippet = getTextSnippet(element);
  const snapshot: ChromeDesignExtensionSelectedElement = {
    ...(ariaLabel ? { ariaLabel } : {}),
    childTagNames: buildChildTagNames(element),
    classList: Array.from(element.classList).filter((className) => className.trim().length > 0),
    computedStyle: buildComputedStylePatch(element),
    ...(element.id.trim() ? { id: element.id.trim() } : {}),
    ...(parentSummary ? { parentSummary } : {}),
    rect: {
      height: Math.max(0, Math.round(rect.height)),
      left: rect.left,
      top: rect.top,
      width: Math.max(0, Math.round(rect.width)),
    },
    ...(role ? { role } : {}),
    selectors: buildSelectors(element),
    tagName: element.tagName.toLowerCase(),
    ...(textSnippet ? { textSnippet } : {}),
  };

  return {
    pageTitle: document.title.trim().length > 0 ? document.title.trim() : null,
    pageUrl: window.location.href,
    selectedElement: snapshot,
    ...(stale ? { stale } : {}),
    viewport: buildViewport(),
  };
}

function clearSelectedMarker(element: HTMLElement | null) {
  element?.removeAttribute(SELECTED_ATTR);
}

function markSelectedElement(element: HTMLElement | null) {
  if (!element) {
    return;
  }
  element.setAttribute(SELECTED_ATTR, "true");
}

function setSelectedElement(nextElement: HTMLElement | null) {
  if (selectedElement === nextElement) {
    return;
  }
  clearSelectedMarker(selectedElement);
  selectedElement = nextElement;
  markSelectedElement(selectedElement);
}

function applyManagedPatch(patch: ChromeDesignExtensionVisualPatch) {
  currentPatch = patch;
  resolvePatchStyleTag().textContent = buildManagedPatchCss(SELECTED_ATTR, patch);
}

function clearManagedPatch() {
  currentPatch = {};
  resolvePatchStyleTag().textContent = "";
}

function publishCurrentSelection(stale = false) {
  if (!selectedElement) {
    if (selectedSnapshot) {
      chrome.runtime.sendMessage({
        type: "design-extension/selection-updated",
        selection: {
          ...selectedSnapshot,
          stale: true,
        },
      } satisfies ExtensionRuntimeMessage);
    }
    return;
  }
  selectedSnapshot = buildSelectionSnapshot(selectedElement, stale);
  chrome.runtime.sendMessage({
    type: "design-extension/selection-updated",
    selection: selectedSnapshot,
  } satisfies ExtensionRuntimeMessage);
}

function tryRebindSelectedElement() {
  if (!selectedSnapshot) {
    return false;
  }
  for (const query of selectorQueriesForRebind(selectedSnapshot.selectedElement.selectors)) {
    const candidate = document.querySelector(query);
    if (isElementNode(candidate)) {
      setSelectedElement(candidate);
      applyManagedPatch(currentPatch);
      showOverlayForElement(candidate);
      publishCurrentSelection(false);
      return true;
    }
  }
  return false;
}

function resetPageSession() {
  selecting = false;
  hoveredElement = null;
  clearManagedPatch();
  clearSelectedMarker(selectedElement);
  selectedElement = null;
  selectedSnapshot = null;
  hideOverlay();
}

function handleSelectionInvalidated() {
  if (tryRebindSelectedElement()) {
    return;
  }
  clearSelectedMarker(selectedElement);
  selectedElement = null;
  hideOverlay();
  publishCurrentSelection(true);
}

function handlePointerMove(event: MouseEvent) {
  if (!selecting) {
    return;
  }
  const nextTarget = document.elementFromPoint(event.clientX, event.clientY);
  if (!isElementNode(nextTarget) || nextTarget.id === OVERLAY_ID) {
    hoveredElement = null;
    showOverlayForElement(null);
    return;
  }
  hoveredElement = nextTarget;
  showOverlayForElement(nextTarget);
}

function handlePointerClick(event: MouseEvent) {
  if (!selecting || !hoveredElement) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  setSelectedElement(hoveredElement);
  selecting = false;
  applyManagedPatch(currentPatch);
  showOverlayForElement(selectedElement);
  publishCurrentSelection(false);
}

function setSelectMode(enabled: boolean) {
  selecting = enabled;
  if (!enabled && selectedElement) {
    showOverlayForElement(selectedElement);
    return;
  }
  if (!enabled) {
    hideOverlay();
  }
}

function handleSelectionLiveness() {
  if (selectedElement && !selectedElement.isConnected) {
    handleSelectionInvalidated();
  }
}

function installNavigationReset() {
  const originalPushState = window.history.pushState.bind(window.history);
  const originalReplaceState = window.history.replaceState.bind(window.history);

  window.history.pushState = (...args) => {
    resetPageSession();
    return originalPushState(...args);
  };
  window.history.replaceState = (...args) => {
    resetPageSession();
    return originalReplaceState(...args);
  };

  window.addEventListener("hashchange", resetPageSession);
  window.addEventListener("pagehide", resetPageSession);
  window.addEventListener("popstate", resetPageSession);
}

const mutationObserver = new MutationObserver(() => {
  handleSelectionLiveness();
});

window.addEventListener("mousemove", handlePointerMove, true);
window.addEventListener("click", handlePointerClick, true);
window.addEventListener(
  "scroll",
  () => showOverlayForElement(selecting ? hoveredElement : selectedElement),
  true,
);
window.addEventListener("resize", () =>
  showOverlayForElement(selecting ? hoveredElement : selectedElement),
);
mutationObserver.observe(document.documentElement, { childList: true, subtree: true });
installNavigationReset();

chrome.runtime.onMessage.addListener((message: unknown) => {
  const runtimeMessage = message as ExtensionRuntimeMessage;
  if (runtimeMessage.type === "design-extension/set-select-mode") {
    setSelectMode(runtimeMessage.enabled);
    return;
  }
  if (runtimeMessage.type === "design-extension/apply-patch") {
    applyManagedPatch(runtimeMessage.patch);
    if (selectedElement) {
      publishCurrentSelection(false);
    }
    return;
  }
  if (runtimeMessage.type === "design-extension/clear-patch") {
    clearManagedPatch();
    if (selectedElement) {
      publishCurrentSelection(false);
    }
    return;
  }
  if (runtimeMessage.type === "design-extension/clear-session") {
    resetPageSession();
  }
});
