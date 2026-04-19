import type {
  ChromeDesignExtensionIntent,
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionSelectionReceipt,
  ChromeDesignExtensionSessionBootstrapResult,
  ChromeDesignExtensionState,
  ChromeDesignExtensionThreadTarget,
  ChromeDesignExtensionVisualPatch,
} from "@t3tools/contracts";
import {
  Layers2Icon,
  MoonIcon,
  MousePointerClickIcon,
  Paintbrush2Icon,
  SendHorizonalIcon,
  SunIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "../../../web/src/components/ui/badge.tsx";
import { Button } from "../../../web/src/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../../web/src/components/ui/card.tsx";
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

type ConnectionState = "idle" | "connecting" | "connected" | "error";
type SendState = "idle" | "sending" | "sent" | "error";

function isSupportedPreviewUrl(url: string | undefined) {
  if (!url) {
    return false;
  }
  return (
    url.startsWith("http://localhost/") ||
    url.startsWith("http://localhost:") ||
    url.startsWith("http://127.0.0.1/") ||
    url.startsWith("http://127.0.0.1:")
  );
}

function readStoredServerUrl() {
  if (typeof window === "undefined") {
    return DEFAULT_SERVER_URL;
  }
  return window.localStorage.getItem(STORAGE_SERVER_URL_KEY) ?? DEFAULT_SERVER_URL;
}

function trimPatch(patch: ChromeDesignExtensionVisualPatch): ChromeDesignExtensionVisualPatch {
  const nextPatch: ChromeDesignExtensionVisualPatch = {};
  for (const [key, rawValue] of Object.entries(patch)) {
    const value = typeof rawValue === "string" ? rawValue.trim() : rawValue;
    if (!value) {
      continue;
    }
    (nextPatch as Record<string, string>)[key] = value;
  }
  return nextPatch;
}

function buildReceiptLabel(receipt: ChromeDesignExtensionSelectionReceipt | null) {
  if (!receipt) {
    return null;
  }
  return `Imported #${receipt.sequence}`;
}

function summarizeTarget(target: ChromeDesignExtensionThreadTarget | null | undefined) {
  if (!target) {
    return null;
  }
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
    return `Could not reach T3 server at ${serverUrl}. Start T3 with bun dev or bun dev:server, then try again.`;
  }
  return error instanceof Error ? error.message : "Failed to connect to T3 server.";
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
    if (!tab?.id) {
      throw new Error("No active localhost tab found.");
    }
    if (!isSupportedPreviewUrl(tab.url)) {
      throw new Error("Open a localhost preview tab before using design mode.");
    }
    chrome.tabs.sendMessage(tab.id, message);
  });
}

function Field(props: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label>{props.label}</Label>
      <Input
        nativeInput
        placeholder={props.placeholder}
        value={props.value}
        onChange={(event) => props.onChange(event.currentTarget.value)}
      />
    </div>
  );
}

function AlignmentField(props: {
  value: NonNullable<ChromeDesignExtensionVisualPatch["textAlign"]> | "";
  onChange: (value: NonNullable<ChromeDesignExtensionVisualPatch["textAlign"]> | "") => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label>Text alignment</Label>
      <Select
        value={props.value || "__inherit__"}
        onValueChange={(value) => props.onChange(value === "__inherit__" ? "" : (value as never))}
      >
        <SelectTrigger className="w-full" aria-label="Text alignment">
          <SelectValue>{props.value ? props.value : "Inherit"}</SelectValue>
        </SelectTrigger>
        <SelectPopup>
          <SelectItem hideIndicator value="__inherit__">
            Inherit
          </SelectItem>
          <SelectItem hideIndicator value="left">
            Left
          </SelectItem>
          <SelectItem hideIndicator value="center">
            Center
          </SelectItem>
          <SelectItem hideIndicator value="right">
            Right
          </SelectItem>
          <SelectItem hideIndicator value="justify">
            Justify
          </SelectItem>
        </SelectPopup>
      </Select>
    </div>
  );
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
      aria-label={
        theme === "system"
          ? `System theme (${resolvedTheme})`
          : theme === "dark"
            ? "Dark theme"
            : "Light theme"
      }
    >
      {resolvedTheme === "dark" ? <MoonIcon className="size-4" /> : <SunIcon className="size-4" />}
    </Button>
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

  useEffect(() => {
    window.localStorage.setItem(STORAGE_SERVER_URL_KEY, serverUrl);
  }, [serverUrl]);

  useEffect(() => {
    if (!session || connectionState !== "connected") {
      return;
    }

    let cancelled = false;
    let timer: number | null = null;

    const refreshState = async () => {
      try {
        const nextState = await fetchJson<ChromeDesignExtensionState>(
          new URL("/api/extension/state", serverUrl).toString(),
          {
            headers: {
              Authorization: `Bearer ${session.token}`,
            },
          },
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
          timer = window.setTimeout(() => {
            void refreshState();
          }, 2000);
        }
      }
    };

    void refreshState();
    return () => {
      cancelled = true;
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [connectionState, serverUrl, session]);

  useEffect(() => {
    const listener = (message: unknown) => {
      const runtimeMessage = message as ExtensionRuntimeMessage;
      if (runtimeMessage.type !== "design-extension/selection-updated") {
        return;
      }
      setSelection(runtimeMessage.selection);
    };

    chrome.runtime.onMessage.addListener(listener);
    return () => {
      chrome.runtime.onMessage.removeListener(listener);
    };
  }, []);

  useEffect(() => {
    if (!selection) {
      return;
    }
    void sendMessageToActiveTab({
      type: "design-extension/apply-patch",
      patch: trimPatch(patch),
    });
  }, [patch, selection]);

  const threadSummary = useMemo(() => {
    if (!serverState) {
      return null;
    }
    return summarizeTarget(serverState.activeTarget);
  }, [serverState]);

  const currentDraftFingerprint = useMemo(
    () =>
      serializeChromeDesignDraftFingerprint({
        intent,
        patch: trimPatch(patch),
        prompt,
        referenceUrl,
        selectionKey: selection
          ? selectionFingerprintForImport({
              pageUrl: selection.pageUrl,
              selectedElement: selection.selectedElement,
            })
          : null,
      }),
    [intent, patch, prompt, referenceUrl, selection],
  );
  const hasLocalChanges = useMemo(() => {
    const hasContent =
      selection !== null ||
      prompt.trim().length > 0 ||
      referenceUrl.trim().length > 0 ||
      Object.keys(trimPatch(patch)).length > 0;
    return hasContent && currentDraftFingerprint !== lastSentFingerprint;
  }, [currentDraftFingerprint, lastSentFingerprint, patch, prompt, referenceUrl, selection]);

  const connectToServer = async () => {
    setConnectionState("connecting");
    setConnectionError(null);
    try {
      const bootstrap = await fetchJson<ChromeDesignExtensionSessionBootstrapResult>(
        new URL("/api/extension/session", serverUrl).toString(),
        { method: "POST" },
      );
      const nextState = await fetchJson<ChromeDesignExtensionState>(
        new URL("/api/extension/state", serverUrl).toString(),
        {
          headers: {
            Authorization: `Bearer ${bootstrap.token}`,
          },
        },
      );
      setSession(bootstrap);
      setServerState(nextState);
      setConnectionState("connected");
    } catch (error) {
      setConnectionState("error");
      setConnectionError(formatConnectionError(error, serverUrl));
    }
  };

  const toggleSelectMode = async () => {
    const nextMode = !selectMode;
    try {
      await sendMessageToActiveTab({
        type: "design-extension/set-select-mode",
        enabled: nextMode,
      });
      setSelectMode(nextMode);
    } catch (error) {
      setConnectionError(
        error instanceof Error ? error.message : "Could not toggle selection mode.",
      );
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
      setConnectionError("No active T3 thread to open yet.");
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
      setConnectionError(error instanceof Error ? error.message : "Could not clear browser patch.");
    }
  };

  const clearPageSession = async () => {
    setPatch(createEmptyPatch());
    setPrompt("");
    setReferenceUrl("");
    setIntent("implement");
    setSendState("idle");
    try {
      await sendMessageToActiveTab({ type: "design-extension/clear-session" });
      setSelection(null);
    } catch (error) {
      setConnectionError(
        error instanceof Error ? error.message : "Could not clear browser session.",
      );
    }
  };

  const sendSelectionToT3 = async () => {
    if (!selection) {
      setConnectionError("Select an element first.");
      return;
    }
    if (!session) {
      setConnectionError("Connect to the T3 server first.");
      return;
    }
    if (!serverState?.activeTarget) {
      setConnectionError("Open the target T3 thread first so imports know where to go.");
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
          headers: {
            Authorization: `Bearer ${session.token}`,
            "Content-Type": "application/json",
          },
          method: "POST",
        },
      );
      setSendReceipt(receipt);
      setConnectionError(null);
      setLastSentFingerprint(currentDraftFingerprint);
      setSendState("sent");
    } catch (error) {
      setSendState("error");
      setConnectionError(
        error instanceof Error ? error.message : "Could not send selection to T3.",
      );
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background/80 px-4 py-2 backdrop-blur-md">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Paintbrush2Icon className="size-4 text-primary" />
          T3 Design Mode
        </div>
        <ThemeToggle />
      </div>

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 p-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">Connection</CardTitle>
            <CardDescription>
              Connect to a running T3 server to import browser tweaks into agent sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-1.5">
              <Label>T3 app or server URL</Label>
              <div className="flex gap-2">
                <Input
                  nativeInput
                  value={serverUrl}
                  onChange={(event) => setServerUrl(event.currentTarget.value)}
                />
                <Button
                  onClick={() => void connectToServer()}
                  disabled={connectionState === "connecting"}
                >
                  {connectionState === "connecting" ? "Connecting" : "Connect"}
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                Use{" "}
                <code className="rounded bg-muted px-1 py-0.5 text-xs">http://localhost:3773</code>{" "}
                for the backend, or the T3 web URL when running{" "}
                <code className="rounded bg-muted px-1 py-0.5 text-xs">bun dev</code>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  connectionState === "connected"
                    ? "success"
                    : connectionState === "error"
                      ? "error"
                      : "outline"
                }
              >
                {connectionState === "connected"
                  ? "Connected"
                  : connectionState === "error"
                    ? "Connection error"
                    : "Not connected"}
              </Badge>
              {threadSummary ? <Badge variant="outline">{threadSummary}</Badge> : null}
              {sendReceipt ? <Badge variant="info">{buildReceiptLabel(sendReceipt)}</Badge> : null}
              {hasLocalChanges ? <Badge variant="warning">Unsent changes</Badge> : null}
              {sendState === "sending" ? <Badge variant="secondary">Sending</Badge> : null}
            </div>
            {connectionError ? (
              <div className="rounded-xl border border-destructive/24 bg-destructive/6 px-3 py-2 text-destructive-foreground text-sm">
                {connectionError}
              </div>
            ) : null}
            <div className="rounded-2xl border bg-card/72 p-4">
              <div className="grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={serverState?.activeTarget ? "secondary" : "outline"}>
                    {serverState?.activeTarget ? "Target ready" : "No active T3 thread"}
                  </Badge>
                  {serverState?.activeTarget ? (
                    <Badge variant="outline">{serverState.activeTarget.projectTitle}</Badge>
                  ) : null}
                </div>
                <p className="text-muted-foreground text-sm leading-5">
                  {serverState?.activeTarget
                    ? `Browser imports will go to ${serverState.activeTarget.threadTitle}.`
                    : "Open a T3 chat thread in the app so browser tweaks have a target composer draft."}
                </p>
                {serverState?.activeTarget ? (
                  <div>
                    <Button variant="outline" size="sm" onClick={openLinkedThread}>
                      Open linked T3 thread
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <MousePointerClickIcon className="size-4" />
              Selection
            </CardTitle>
            <CardDescription>
              Pick an element in a localhost preview tab, then refine visual intent from this panel.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              <Button
                variant={selectMode ? "secondary" : "default"}
                onClick={() => void toggleSelectMode()}
              >
                {selectMode ? "Stop selecting" : "Select element"}
              </Button>
              <Button variant="outline" onClick={() => void clearPatch()}>
                Reset patch
              </Button>
              <Button variant="outline" onClick={() => void clearPageSession()}>
                Clear session
              </Button>
            </div>
            <div className="rounded-2xl border bg-card/72 p-4">
              {selection ? (
                <div className="grid gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{selection.selectedElement.tagName}</Badge>
                    {selection.stale ? <Badge variant="warning">Stale</Badge> : null}
                    {selection.selectedElement.role ? (
                      <Badge variant="secondary">{selection.selectedElement.role}</Badge>
                    ) : null}
                    {selection.selectedElement.id ? (
                      <Badge variant="outline">#{selection.selectedElement.id}</Badge>
                    ) : null}
                  </div>
                  <p className="text-muted-foreground">
                    {selection.selectedElement.textSnippet ??
                      "No visible text captured for this element."}
                  </p>
                  {selection.pageTitle ? (
                    <p className="text-muted-foreground text-xs">{selection.pageTitle}</p>
                  ) : null}
                  <p className="text-muted-foreground text-xs">
                    Viewport {selection.viewport.width}x{selection.viewport.height}
                  </p>
                  {selection.selectedElement.parentSummary ? (
                    <p className="text-muted-foreground text-xs">
                      Parent: {selection.selectedElement.parentSummary}
                    </p>
                  ) : null}
                  {selection.selectedElement.childTagNames.length > 0 ? (
                    <p className="text-muted-foreground text-xs">
                      Children: {selection.selectedElement.childTagNames.join(", ")}
                    </p>
                  ) : null}
                  <p className="truncate text-muted-foreground text-xs">{selection.pageUrl}</p>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <Layers2Icon className="size-4" />
                  No element selected yet.
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Live patch</CardTitle>
            <CardDescription>
              First round uses browser-only temporary CSS so you can test visual direction before
              asking T3 to implement code.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Font size"
              placeholder="18px"
              value={patch.fontSize ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, fontSize: value }))}
            />
            <Field
              label="Font weight"
              placeholder="600"
              value={patch.fontWeight ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, fontWeight: value }))}
            />
            <Field
              label="Line height"
              placeholder="1.3"
              value={patch.lineHeight ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, lineHeight: value }))}
            />
            <Field
              label="Text color"
              placeholder={resolvedTheme === "dark" ? "#e5e7eb" : "#111827"}
              value={patch.color ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, color: value }))}
            />
            <Field
              label="Background"
              placeholder={resolvedTheme === "dark" ? "#1a1a2e" : "#ffffff"}
              value={patch.backgroundColor ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, backgroundColor: value }))}
            />
            <Field
              label="Padding"
              placeholder="20px"
              value={patch.padding ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, padding: value }))}
            />
            <Field
              label="Margin"
              placeholder="12px"
              value={patch.margin ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, margin: value }))}
            />
            <Field
              label="Gap"
              placeholder="16px"
              value={patch.gap ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, gap: value }))}
            />
            <Field
              label="Radius"
              placeholder="16px"
              value={patch.borderRadius ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, borderRadius: value }))}
            />
            <Field
              label="Width"
              placeholder="100%"
              value={patch.width ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, width: value }))}
            />
            <Field
              label="Max width"
              placeholder="48rem"
              value={patch.maxWidth ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, maxWidth: value }))}
            />
            <AlignmentField
              value={patch.textAlign ?? ""}
              onChange={(value) =>
                setPatch((current) => {
                  if (!value) {
                    const { textAlign: _textAlign, ...rest } = current;
                    return rest;
                  }
                  return {
                    ...current,
                    textAlign: value,
                  };
                })
              }
            />
            <div className="sm:col-span-2 rounded-xl border border-border/60 bg-muted/25 px-3 py-2 text-muted-foreground text-xs leading-5">
              Browser tweaks are temporary preview-only changes until you send them to T3 and the
              agent implements them in code.
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Prompt</CardTitle>
            <CardDescription>
              Keep prompt in context. T3 will receive element snapshot, tested visual patch, and
              your design note together.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="flex flex-wrap gap-2">
              <Button
                variant={intent === "implement" ? "secondary" : "outline"}
                size="sm"
                onClick={() => applyIntentShortcut("implement")}
              >
                Implement tweak
              </Button>
              <Button
                variant={intent === "refine" ? "secondary" : "outline"}
                size="sm"
                onClick={() => applyIntentShortcut("refine")}
              >
                Refine section
              </Button>
              <Button
                variant={intent === "variants" ? "secondary" : "outline"}
                size="sm"
                onClick={() => applyIntentShortcut("variants")}
              >
                3 variants
              </Button>
              <Button
                variant={intent === "match-reference" ? "secondary" : "outline"}
                size="sm"
                onClick={() => applyIntentShortcut("match-reference")}
              >
                Match reference
              </Button>
            </div>
            <div className="grid gap-1.5">
              <Label>Design note</Label>
              <Textarea
                value={prompt}
                onChange={(event) => setPrompt(event.currentTarget.value)}
                placeholder="Make hierarchy calmer, preserve surrounding layout, and keep mobile behavior intact."
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Reference URL</Label>
              <Input
                nativeInput
                value={referenceUrl}
                onChange={(event) => setReferenceUrl(event.currentTarget.value)}
                placeholder="https://www.figma.com/file/... or another reference URL"
              />
            </div>
            <Button
              className={cn("w-full", (!selection || !serverState?.activeTarget) && "opacity-80")}
              disabled={sendState === "sending"}
              onClick={() => void sendSelectionToT3()}
            >
              <SendHorizonalIcon className="size-4" />
              {sendState === "sending" ? "Sending to T3" : "Send to T3"}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
