import type {
  ChromeDesignExtensionIntent,
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionSelectionReceipt,
  ChromeDesignExtensionSessionBootstrapResult,
  ChromeDesignExtensionState,
  ChromeDesignExtensionThreadSummary,
  ChromeDesignExtensionThreadTarget,
  ChromeDesignExtensionVisualPatch,
} from "@t3tools/contracts";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  Layers2Icon,
  LinkIcon,
  MoonIcon,
  MousePointer2Icon,
  MousePointerClickIcon,
  RefreshCwIcon,
  SendHorizonalIcon,
  SunIcon,
  Trash2Icon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Badge } from "../../../web/src/components/ui/badge.tsx";
import { Button } from "../../../web/src/components/ui/button.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../../web/src/components/ui/collapsible.tsx";
import { Input } from "../../../web/src/components/ui/input.tsx";
import { Label } from "../../../web/src/components/ui/label.tsx";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../../../web/src/components/ui/select.tsx";
import { Textarea } from "../../../web/src/components/ui/textarea.tsx";
import { Toggle } from "../../../web/src/components/ui/toggle.tsx";
import { useTheme } from "../hooks/useTheme.ts";
import type { BrowserSelectionSnapshot, ExtensionRuntimeMessage } from "../shared/messages.ts";
import {
  createEmptyPatch,
  selectionFingerprintForImport,
  serializeChromeDesignDraftFingerprint,
  suggestedPromptForIntent,
} from "../shared/state.ts";
import { cn } from "../lib/utils.ts";

const DEFAULT_SERVER_URL = "http://localhost:3773";
const STORAGE_SERVER_URL_KEY = "t3.chromeDesign.serverUrl";
const STORAGE_COLLAPSED_KEY = "t3.chromeDesign.collapsed";

const INTENT_LABELS: Record<ChromeDesignExtensionIntent, string> = {
  implement: "Tweak",
  refine: "Refine",
  variants: "Variants",
  "match-reference": "Match",
};

type ConnectionState = "idle" | "connecting" | "connected" | "error";
type SendState = "idle" | "sending" | "sent" | "error";

function isSupportedPreviewUrl(url: string | undefined) {
  if (!url) return false;
  return (
    url.startsWith("http://localhost/") ||
    url.startsWith("http://localhost:") ||
    url.startsWith("http://127.0.0.1/") ||
    url.startsWith("http://127.0.0.1:")
  );
}

function readStoredServerUrl() {
  if (typeof window === "undefined") return DEFAULT_SERVER_URL;
  return window.localStorage.getItem(STORAGE_SERVER_URL_KEY) ?? DEFAULT_SERVER_URL;
}

function readStoredCollapsed(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_COLLAPSED_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeStoredCollapsed(collapsed: Record<string, boolean>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_COLLAPSED_KEY, JSON.stringify(collapsed));
}

function trimPatch(patch: ChromeDesignExtensionVisualPatch): ChromeDesignExtensionVisualPatch {
  const nextPatch: ChromeDesignExtensionVisualPatch = {};
  for (const [key, rawValue] of Object.entries(patch)) {
    const value = typeof rawValue === "string" ? rawValue.trim() : rawValue;
    if (!value) continue;
    (nextPatch as Record<string, string>)[key] = value;
  }
  return nextPatch;
}

function patchFromComputedStyle(
  computedStyle: BrowserSelectionSnapshot["selectedElement"]["computedStyle"] | undefined,
): ChromeDesignExtensionVisualPatch {
  return {
    ...createEmptyPatch(),
    ...computedStyle,
  };
}

function compareIsoDateDesc(left: string, right: string) {
  return right.localeCompare(left);
}

function sortThreadsByRecent<T extends { updatedAt: string }>(threads: readonly T[]) {
  return threads.toSorted((left, right) => compareIsoDateDesc(left.updatedAt, right.updatedAt));
}

function buildReceiptLabel(receipt: ChromeDesignExtensionSelectionReceipt | null) {
  if (!receipt) return null;
  return `#${receipt.sequence}`;
}

function summarizeTarget(target: ChromeDesignExtensionThreadTarget | null | undefined) {
  if (!target) return null;
  return `${target.projectTitle} · ${target.threadTitle}`;
}

function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  return fetch(url, init).then(async (response) => {
    if (!response.ok) {
      const failureBody = (await response.json().catch(() => null)) as { error?: string } | null;
      throw new Error(failureBody?.error ?? `Request failed with status ${response.status}.`);
    }
    return (await response.json()) as T;
  });
}

function formatConnectionError(error: unknown, serverUrl: string) {
  if (error instanceof TypeError) {
    return `Could not reach T3 server at ${serverUrl}`;
  }
  return error instanceof Error ? error.message : "Failed to connect";
}

function queryActiveTab(): Promise<{ id?: number; url?: string } | null> {
  return new Promise((resolve) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      resolve(tabs[0] ?? null);
    });
  });
}

function sendMessageToActiveTab(message: ExtensionRuntimeMessage) {
  return queryActiveTab().then((tab) => {
    if (!tab?.id) throw new Error("No active localhost tab");
    if (!isSupportedPreviewUrl(tab.url)) throw new Error("Open a localhost preview tab");
    chrome.tabs.sendMessage(tab.id, message);
  });
}

function ThemeToggle() {
  const { resolvedTheme, theme, setTheme } = useTheme();

  const cycleTheme = () => {
    if (theme === "system") {
      setTheme(resolvedTheme === "dark" ? "light" : "dark");
    } else if (theme === "light") {
      setTheme("dark");
    } else {
      setTheme("system");
    }
  };

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={cycleTheme}
      aria-label={theme === "system" ? `System (${resolvedTheme})` : theme}
    >
      {resolvedTheme === "dark" ? <MoonIcon className="size-4" /> : <SunIcon className="size-4" />}
    </Button>
  );
}

function Section({
  id,
  title,
  children,
  action,
  badge,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  badge?: React.ReactNode;
}) {
  const [open, setOpen] = useState(() => {
    const stored = readStoredCollapsed();
    return !(stored[id] ?? false);
  });

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    const stored = readStoredCollapsed();
    stored[id] = !nextOpen;
    writeStoredCollapsed(stored);
  };

  return (
    <Collapsible open={open} onOpenChange={handleOpenChange}>
      <div className="flex items-center justify-between border-b border-border/50 px-3 py-2">
        <CollapsibleTrigger className="flex items-center gap-2 font-semibold text-sm">
          {open ? (
            <ChevronDownIcon className="size-3.5 text-muted-foreground" />
          ) : (
            <ChevronRightIcon className="size-3.5 text-muted-foreground" />
          )}
          {title}
          {badge}
        </CollapsibleTrigger>
        {open && action}
      </div>
      <CollapsibleContent className="px-3 pb-3 pt-1">{children}</CollapsibleContent>
    </Collapsible>
  );
}

function FieldRow({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid grid-cols-[72px_1fr] items-center gap-2", className)}>
      <Label className="text-muted-foreground text-xs">{label}</Label>
      {children}
    </div>
  );
}

function FieldGroup({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-2 gap-2">{children}</div>;
}

function MiniInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  return (
    <Input
      nativeInput
      size="sm"
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      placeholder={placeholder}
      className="text-sm"
    />
  );
}

function MiniSelect<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <Select
      value={value || "__empty__"}
      onValueChange={(v) => onChange(v === "__empty__" ? ("" as T) : (v as T))}
    >
      <SelectTrigger size="sm" className="text-sm">
        <SelectValue>{options.find((o) => o.value === value)?.label || "—"}</SelectValue>
      </SelectTrigger>
      <SelectPopup>
        {options.map((opt) => (
          <SelectItem
            key={opt.value}
            value={opt.value || "__empty__"}
            hideIndicator
            className="text-sm"
          >
            {opt.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );
}

export function App() {
  const { resolvedTheme } = useTheme();
  const [serverUrl, setServerUrl] = useState(readStoredServerUrl);
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [session, setSession] = useState<ChromeDesignExtensionSessionBootstrapResult | null>(null);
  const [serverState, setServerState] = useState<ChromeDesignExtensionState | null>(null);
  const [selection, setSelection] = useState<BrowserSelectionSnapshot | null>(null);
  const [intent, setIntent] = useState<ChromeDesignExtensionIntent>("implement");
  const [prompt, setPrompt] = useState("");
  const [referenceUrl, setReferenceUrl] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [sendState, setSendState] = useState<SendState>("idle");
  const [sendReceipt, setSendReceipt] = useState<ChromeDesignExtensionSelectionReceipt | null>(
    null,
  );
  const [patch, setPatch] = useState<ChromeDesignExtensionVisualPatch>(createEmptyPatch);
  const [lastSentFingerprint, setLastSentFingerprint] = useState<string | null>(null);
  const [lastHydratedSelectionKey, setLastHydratedSelectionKey] = useState<string | null>(null);
  const [hasAttemptedAutoTarget, setHasAttemptedAutoTarget] = useState(false);
  const [showServerUrl, setShowServerUrl] = useState(false);

  const selectionKey = useMemo(
    () =>
      selection
        ? selectionFingerprintForImport({
            pageUrl: selection.pageUrl,
            selectedElement: selection.selectedElement,
          })
        : null,
    [selection],
  );

  const sortedThreads = useMemo(
    () => sortThreadsByRecent(serverState?.threads ?? []),
    [serverState?.threads],
  );

  const projectOptions = useMemo(() => {
    const projects = serverState?.projects ?? [];
    return [...projects]
      .map((project) => {
        const threads = sortedThreads.filter((thread) => thread.projectId === project.projectId);
        const latestUpdatedAt = threads[0]?.updatedAt ?? "";
        return {
          label: threads.length > 0 ? `${project.title} (${threads.length})` : project.title,
          latestUpdatedAt,
          value: project.projectId,
        } satisfies { label: string; latestUpdatedAt: string; value: string };
      })
      .toSorted((left, right) => {
        if (left.latestUpdatedAt && right.latestUpdatedAt) {
          return compareIsoDateDesc(left.latestUpdatedAt, right.latestUpdatedAt);
        }
        if (left.latestUpdatedAt) return -1;
        if (right.latestUpdatedAt) return 1;
        return left.label.localeCompare(right.label);
      });
  }, [serverState?.projects, sortedThreads]);

  const selectedProjectId = serverState?.activeTarget?.projectId ?? projectOptions[0]?.value ?? "";

  const availableThreads = useMemo(
    () =>
      selectedProjectId
        ? sortedThreads.filter((thread) => thread.projectId === selectedProjectId)
        : sortedThreads,
    [selectedProjectId, sortedThreads],
  );

  useEffect(() => {
    window.localStorage.setItem(STORAGE_SERVER_URL_KEY, serverUrl);
  }, [serverUrl]);

  useEffect(() => {
    if (!session || connectionState !== "connected") return;

    let cancelled = false;
    let timer: number | null = null;

    const refreshState = async () => {
      try {
        const nextState = await fetchJson<ChromeDesignExtensionState>(
          new URL("/api/extension/state", serverUrl).toString(),
          { headers: { Authorization: `Bearer ${session.token}` } },
        );
        if (!cancelled) {
          setServerState(nextState);
          setConnectionState("connected");
        }
      } catch (error) {
        if (!cancelled) {
          setConnectionError(formatConnectionError(error, serverUrl));
          setConnectionState("error");
        }
      } finally {
        if (!cancelled) {
          timer = window.setTimeout(() => void refreshState(), 2000);
        }
      }
    };

    void refreshState();
    return () => {
      cancelled = true;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [connectionState, serverUrl, session]);

  useEffect(() => {
    const listener = (message: unknown) => {
      const runtimeMessage = message as ExtensionRuntimeMessage;
      if (runtimeMessage.type !== "design-extension/selection-updated") return;
      setSelection(runtimeMessage.selection);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, []);

  useEffect(() => {
    if (!selectionKey || selectionKey === lastHydratedSelectionKey) {
      return;
    }
    setPatch(patchFromComputedStyle(selection?.selectedElement.computedStyle));
    setLastHydratedSelectionKey(selectionKey);
    setSendState("idle");
  }, [lastHydratedSelectionKey, selection?.selectedElement.computedStyle, selectionKey]);

  useEffect(() => {
    if (!selection) return;
    void sendMessageToActiveTab({ type: "design-extension/apply-patch", patch: trimPatch(patch) });
  }, [patch, selection]);

  const threadSummary = useMemo(() => {
    if (!serverState) return null;
    return summarizeTarget(serverState.activeTarget);
  }, [serverState]);

  const currentDraftFingerprint = useMemo(
    () =>
      serializeChromeDesignDraftFingerprint({
        intent,
        patch: trimPatch(patch),
        prompt,
        referenceUrl,
        selectionKey,
      }),
    [intent, patch, prompt, referenceUrl, selectionKey],
  );

  const hasLocalChanges = useMemo(() => {
    const hasContent =
      selection !== null ||
      prompt.trim().length > 0 ||
      referenceUrl.trim().length > 0 ||
      Object.keys(trimPatch(patch)).length > 0;
    return hasContent && currentDraftFingerprint !== lastSentFingerprint;
  }, [currentDraftFingerprint, lastSentFingerprint, patch, prompt, referenceUrl, selection]);

  const hasActivePatch = useMemo(() => Object.keys(trimPatch(patch)).length > 0, [patch]);

  const connectToServer = useCallback(async () => {
    setConnectionState("connecting");
    setConnectionError(null);
    try {
      const bootstrap = await fetchJson<ChromeDesignExtensionSessionBootstrapResult>(
        new URL("/api/extension/session", serverUrl).toString(),
        { method: "POST" },
      );
      const nextState = await fetchJson<ChromeDesignExtensionState>(
        new URL("/api/extension/state", serverUrl).toString(),
        { headers: { Authorization: `Bearer ${bootstrap.token}` } },
      );
      setSession(bootstrap);
      setServerState(nextState);
      setConnectionState("connected");
    } catch (error) {
      setConnectionState("error");
      setConnectionError(formatConnectionError(error, serverUrl));
    }
  }, [serverUrl]);

  const setActiveTarget = useCallback(
    async (target: ChromeDesignExtensionThreadTarget) => {
      try {
        await fetchJson<{ ok: true }>(new URL("/api/extension/target", serverUrl).toString(), {
          body: JSON.stringify({ target }),
          headers: {
            "Content-Type": "application/json",
          },
          method: "POST",
        });
        setServerState((current) => (current ? { ...current, activeTarget: target } : current));
        setConnectionError(null);
      } catch (error) {
        setConnectionError(error instanceof Error ? error.message : "Could not update target");
      }
    },
    [serverUrl],
  );

  const selectThread = useCallback(
    async (threadId: string) => {
      if (!serverState || !threadId) {
        return;
      }

      const thread = serverState.threads.find((candidate) => candidate.threadId === threadId);
      if (!thread) {
        return;
      }

      const project = serverState.projects.find(
        (candidate) => candidate.projectId === thread.projectId,
      );
      if (!project) {
        return;
      }

      await setActiveTarget({
        environmentId: serverState.environment.environmentId,
        projectId: project.projectId,
        projectTitle: project.title,
        threadId: thread.threadId,
        threadTitle: thread.title,
        updatedAt: thread.updatedAt,
      });
    },
    [serverState, setActiveTarget],
  );

  useEffect(() => {
    if (connectionState !== "idle" || session) {
      return;
    }

    void connectToServer();
  }, [connectToServer, connectionState, session]);

  useEffect(() => {
    if (!serverState) {
      setHasAttemptedAutoTarget(false);
      return;
    }
    if (serverState.activeTarget || hasAttemptedAutoTarget) {
      return;
    }

    const mostRecentThread = sortThreadsByRecent(serverState.threads)[0];
    if (!mostRecentThread) {
      setHasAttemptedAutoTarget(true);
      return;
    }

    setHasAttemptedAutoTarget(true);
    void selectThread(mostRecentThread.threadId);
  }, [hasAttemptedAutoTarget, selectThread, serverState]);

  const toggleSelectMode = async () => {
    const nextMode = !selectMode;
    try {
      await sendMessageToActiveTab({ type: "design-extension/set-select-mode", enabled: nextMode });
      setSelectMode(nextMode);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Toggle failed");
    }
  };

  const applyIntentShortcut = (nextIntent: ChromeDesignExtensionIntent) => {
    setIntent(nextIntent);
    setPrompt((current) => {
      const trimmed = current.trim();
      return trimmed.length > 0 ? trimmed : suggestedPromptForIntent(nextIntent);
    });
  };

  const openLinkedThread = () => {
    if (!serverState?.activeTarget) {
      setConnectionError("No active thread");
      return;
    }
    const targetUrl = new URL(
      `/${serverState.activeTarget.environmentId}/${serverState.activeTarget.threadId}`,
      serverUrl,
    ).toString();
    chrome.tabs.create({ url: targetUrl });
  };

  const clearPatch = async () => {
    setPatch(createEmptyPatch());
    try {
      await sendMessageToActiveTab({ type: "design-extension/clear-patch" });
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Clear failed");
    }
  };

  const clearPageSession = async () => {
    setPatch(createEmptyPatch());
    setLastHydratedSelectionKey(null);
    setPrompt("");
    setReferenceUrl("");
    setIntent("implement");
    setSendState("idle");
    try {
      await sendMessageToActiveTab({ type: "design-extension/clear-session" });
      setSelection(null);
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Clear failed");
    }
  };

  const sendSelectionToT3 = async () => {
    if (!selection) {
      setConnectionError("Select an element first");
      return;
    }
    if (!session) {
      setConnectionError("Connect to server first");
      return;
    }
    if (!serverState?.activeTarget) {
      setConnectionError("Open a T3 thread first");
      return;
    }

    setSendState("sending");
    const payload: ChromeDesignExtensionSelectionImport = {
      createdAt: new Date().toISOString(),
      intent,
      ...(selection.pageTitle ? { pageTitle: selection.pageTitle } : {}),
      pageUrl: selection.pageUrl,
      patch: trimPatch(patch),
      ...(prompt.trim().length > 0 ? { prompt: prompt.trim() } : {}),
      ...(referenceUrl.trim().length > 0 ? { referenceUrl: referenceUrl.trim() } : {}),
      selectedElement: selection.selectedElement,
      target: serverState.activeTarget,
      viewport: selection.viewport,
    };

    try {
      const receipt = await fetchJson<ChromeDesignExtensionSelectionReceipt>(
        new URL("/api/extension/selection", serverUrl).toString(),
        {
          body: JSON.stringify(payload),
          headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json" },
          method: "POST",
        },
      );
      setSendReceipt(receipt);
      setConnectionError(null);
      setLastSentFingerprint(currentDraftFingerprint);
      setSendState("sent");
    } catch (error) {
      setSendState("error");
      setConnectionError(error instanceof Error ? error.message : "Send failed");
    }
  };

  const connectionBadge =
    connectionState === "connected" ? (
      <Badge variant="success" size="sm" className="ml-1">
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
      </Badge>
    ) : connectionState === "error" ? (
      <Badge variant="error" size="sm" className="ml-1">
        <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
      </Badge>
    ) : null;

  return (
    <div className="flex h-screen flex-col bg-background text-foreground overflow-hidden">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between border-b px-3 py-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-primary text-primary-foreground">
            <MousePointer2Icon className="size-3.5" />
          </div>
          <span className="font-semibold text-sm">T3 Design</span>
          {hasLocalChanges && (
            <Badge variant="warning" size="sm">
              unsaved
            </Badge>
          )}
        </div>
        <ThemeToggle />
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        {/* Connection */}
        <Section
          id="connection"
          title="Connection"
          badge={connectionBadge}
          action={
            connectionState !== "connected" ? (
              <Button
                size="sm"
                className="text-sm"
                onClick={() => void connectToServer()}
                disabled={connectionState === "connecting"}
              >
                {connectionState === "connecting" ? "Connecting..." : "Connect"}
              </Button>
            ) : undefined
          }
        >
          <div className="space-y-2">
            {connectionState === "connected" ? (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 overflow-hidden">
                    {threadSummary ? (
                      <span className="truncate text-muted-foreground text-xs">
                        {threadSummary}
                      </span>
                    ) : (
                      <span className="text-muted-foreground text-xs">
                        Select a project and thread
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {serverState?.activeTarget && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={openLinkedThread}
                        title="Open thread"
                      >
                        <LinkIcon className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-sm"
                      onClick={() => setShowServerUrl(!showServerUrl)}
                    >
                      {showServerUrl ? "Hide" : "Edit"}
                    </Button>
                  </div>
                </div>
                {serverState && serverState.projects.length > 0 ? (
                  <div className="grid gap-2">
                    <FieldRow label="Project">
                      <MiniSelect
                        value={selectedProjectId}
                        onChange={(projectId) => {
                          const nextThread = sortThreadsByRecent(serverState.threads).find(
                            (thread) => thread.projectId === projectId,
                          );
                          if (nextThread) {
                            void selectThread(nextThread.threadId);
                          }
                        }}
                        options={projectOptions}
                      />
                    </FieldRow>
                    <FieldRow label="Thread">
                      <MiniSelect
                        value={serverState.activeTarget?.threadId ?? ""}
                        onChange={(threadId) => {
                          if (threadId) {
                            void selectThread(threadId);
                          }
                        }}
                        options={availableThreads.map(
                          (thread: ChromeDesignExtensionThreadSummary) => ({
                            value: thread.threadId,
                            label: thread.title,
                          }),
                        )}
                      />
                    </FieldRow>
                  </div>
                ) : null}
              </>
            ) : null}

            {(showServerUrl || connectionState !== "connected") && (
              <div className="flex gap-2">
                <Input
                  nativeInput
                  size="sm"
                  className="text-sm"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.currentTarget.value)}
                  placeholder="localhost:3773"
                />
                {connectionState !== "connected" && (
                  <Button
                    size="sm"
                    className="text-sm"
                    onClick={() => void connectToServer()}
                    disabled={connectionState === "connecting"}
                  >
                    {connectionState === "connecting" ? "..." : "Go"}
                  </Button>
                )}
              </div>
            )}

            {connectionError && (
              <Badge variant="error" className="w-full justify-start gap-1.5">
                {connectionError}
              </Badge>
            )}
          </div>
        </Section>

        {/* Selection */}
        <Section
          id="selection"
          title="Selection"
          badge={
            selection ? (
              <Badge variant="outline" size="sm" className="ml-1">
                {selection.selectedElement.tagName.toLowerCase()}
              </Badge>
            ) : undefined
          }
          action={
            <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
              <Button
                variant={selectMode ? "default" : "ghost"}
                size="icon-sm"
                onClick={() => void toggleSelectMode()}
                title={selectMode ? "Stop" : "Select"}
              >
                <MousePointerClickIcon className="size-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void clearPatch()}
                title="Reset"
              >
                <RefreshCwIcon className="size-3" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => void clearPageSession()}
                title="Clear"
              >
                <Trash2Icon className="size-3" />
              </Button>
            </div>
          }
        >
          {selection ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1">
                {selection.selectedElement.id && (
                  <Badge variant="secondary" size="sm">
                    #{selection.selectedElement.id}
                  </Badge>
                )}
                {selection.stale && (
                  <Badge variant="warning" size="sm">
                    stale
                  </Badge>
                )}
                {sendReceipt && (
                  <Badge variant="info" size="sm">
                    {buildReceiptLabel(sendReceipt)}
                  </Badge>
                )}
              </div>
              <p className="line-clamp-2 text-muted-foreground text-xs">
                {selection.selectedElement.textSnippet || "No text"}
              </p>
              <div className="flex items-center gap-3 text-muted-foreground text-[10px]">
                <span>
                  {selection.viewport.width}×{selection.viewport.height}
                </span>
                {selection.selectedElement.childTagNames.length > 0 && (
                  <span>{selection.selectedElement.childTagNames.length} children</span>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 py-2 text-muted-foreground">
              <Layers2Icon className="size-4" />
              <span className="text-xs">Select an element</span>
            </div>
          )}
        </Section>

        {/* Layout */}
        <Section
          id="layout"
          title="Layout"
          badge={
            hasActivePatch ? <Badge variant="success" size="sm" className="ml-1" /> : undefined
          }
        >
          <div className="space-y-1.5">
            <FieldGroup>
              <FieldRow label="Width">
                <MiniInput
                  value={patch.width ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, width: v }))}
                  placeholder="100%"
                />
              </FieldRow>
              <FieldRow label="Max W">
                <MiniInput
                  value={patch.maxWidth ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, maxWidth: v }))}
                  placeholder="48rem"
                />
              </FieldRow>
            </FieldGroup>
            <FieldGroup>
              <FieldRow label="Padding">
                <MiniInput
                  value={patch.padding ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, padding: v }))}
                  placeholder="16px"
                />
              </FieldRow>
              <FieldRow label="Margin">
                <MiniInput
                  value={patch.margin ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, margin: v }))}
                  placeholder="0"
                />
              </FieldRow>
            </FieldGroup>
            <FieldGroup>
              <FieldRow label="Gap">
                <MiniInput
                  value={patch.gap ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, gap: v }))}
                  placeholder="16px"
                />
              </FieldRow>
              <FieldRow label="Radius">
                <MiniInput
                  value={patch.borderRadius ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, borderRadius: v }))}
                  placeholder="8px"
                />
              </FieldRow>
            </FieldGroup>
            <FieldRow label="Align">
              <MiniSelect
                value={patch.textAlign ?? ""}
                onChange={(v) =>
                  setPatch((p) => {
                    if (!v) {
                      const { textAlign: _, ...rest } = p;
                      return rest;
                    }
                    return { ...p, textAlign: v };
                  })
                }
                options={[
                  { value: "", label: "Inherit" },
                  { value: "left", label: "Left" },
                  { value: "center", label: "Center" },
                  { value: "right", label: "Right" },
                  { value: "justify", label: "Justify" },
                ]}
              />
            </FieldRow>
          </div>
        </Section>

        {/* Typography */}
        <Section id="typography" title="Typography">
          <div className="space-y-1.5">
            <FieldGroup>
              <FieldRow label="Size">
                <MiniInput
                  value={patch.fontSize ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, fontSize: v }))}
                  placeholder="16px"
                />
              </FieldRow>
              <FieldRow label="Weight">
                <MiniInput
                  value={patch.fontWeight ?? ""}
                  onChange={(v) => setPatch((p) => ({ ...p, fontWeight: v }))}
                  placeholder="400"
                />
              </FieldRow>
            </FieldGroup>
            <FieldRow label="Line H">
              <MiniInput
                value={patch.lineHeight ?? ""}
                onChange={(v) => setPatch((p) => ({ ...p, lineHeight: v }))}
                placeholder="1.5"
              />
            </FieldRow>
          </div>
        </Section>

        {/* Colors */}
        <Section id="colors" title="Colors">
          <div className="space-y-1.5">
            <FieldRow label="Text">
              <MiniInput
                value={patch.color ?? ""}
                onChange={(v) => setPatch((p) => ({ ...p, color: v }))}
                placeholder={resolvedTheme === "dark" ? "#e5e7eb" : "#111827"}
              />
            </FieldRow>
            <FieldRow label="Bg">
              <MiniInput
                value={patch.backgroundColor ?? ""}
                onChange={(v) => setPatch((p) => ({ ...p, backgroundColor: v }))}
                placeholder={resolvedTheme === "dark" ? "#1a1a2e" : "#ffffff"}
              />
            </FieldRow>
          </div>
        </Section>

        {/* Prompt */}
        <Section
          id="prompt"
          title="Prompt"
          badge={prompt ? <Badge variant="success" size="sm" className="ml-1" /> : undefined}
        >
          <div className="space-y-2">
            <div className="flex flex-wrap gap-0.5" data-slot="toggle-group">
              {(["implement", "refine", "variants", "match-reference"] as const).map((i) => (
                <Toggle
                  key={i}
                  variant="outline"
                  size="sm"
                  className="text-sm"
                  pressed={intent === i}
                  onPressedChange={() => applyIntentShortcut(i)}
                >
                  {INTENT_LABELS[i]}
                </Toggle>
              ))}
            </div>
            <Textarea
              size="sm"
              className="text-sm"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Design note..."
            />
            <Input
              nativeInput
              size="sm"
              className="text-sm"
              value={referenceUrl}
              onChange={(e) => setReferenceUrl(e.currentTarget.value)}
              placeholder="Reference URL"
            />
            <Button
              className="w-full text-sm"
              size="sm"
              disabled={sendState === "sending" || !selection}
              onClick={() => void sendSelectionToT3()}
            >
              <SendHorizonalIcon className="mr-1 size-3" />
              {sendState === "sending" ? "Sending..." : "Send to T3"}
            </Button>
          </div>
        </Section>
      </div>
    </div>
  );
}
