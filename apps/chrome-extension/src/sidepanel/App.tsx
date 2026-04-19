import type {
  ChromeDesignExtensionSelectionImport,
  ChromeDesignExtensionSelectionReceipt,
  ChromeDesignExtensionSessionBootstrapResult,
  ChromeDesignExtensionState,
  ChromeDesignExtensionVisualPatch,
} from "@t3tools/contracts";
import {
  Layers2Icon,
  MousePointerClickIcon,
  Paintbrush2Icon,
  SendHorizonalIcon,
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
import { Textarea } from "../../../web/src/components/ui/textarea.tsx";
import type { BrowserSelectionSnapshot, ExtensionRuntimeMessage } from "../shared/messages.ts";
import { cn } from "../lib/utils.ts";

const DEFAULT_SERVER_URL = "http://localhost:3773";
const STORAGE_SERVER_URL_KEY = "t3.chromeDesign.serverUrl";

type ConnectionState = "idle" | "connecting" | "connected" | "error";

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

export function App() {
  const [serverUrl, setServerUrl] = useState(readStoredServerUrl);
  const [connectionState, setConnectionState] = useState<ConnectionState>("idle");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [session, setSession] = useState<ChromeDesignExtensionSessionBootstrapResult | null>(null);
  const [serverState, setServerState] = useState<ChromeDesignExtensionState | null>(null);
  const [selection, setSelection] = useState<BrowserSelectionSnapshot | null>(null);
  const [prompt, setPrompt] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [sendReceipt, setSendReceipt] = useState<ChromeDesignExtensionSelectionReceipt | null>(
    null,
  );
  const [patch, setPatch] = useState<ChromeDesignExtensionVisualPatch>({
    backgroundColor: "",
    borderRadius: "",
    color: "",
    fontSize: "",
    padding: "",
  });

  useEffect(() => {
    window.localStorage.setItem(STORAGE_SERVER_URL_KEY, serverUrl);
  }, [serverUrl]);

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
    return `${serverState.projects.length} projects, ${serverState.threads.length} threads`;
  }, [serverState]);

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

  const clearPatch = async () => {
    setPatch({
      backgroundColor: "",
      borderRadius: "",
      color: "",
      fontSize: "",
      padding: "",
    });
    try {
      await sendMessageToActiveTab({ type: "design-extension/clear-patch" });
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Could not clear browser patch.");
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

    const payload: ChromeDesignExtensionSelectionImport = {
      createdAt: new Date().toISOString(),
      ...(selection.pageTitle ? { pageTitle: selection.pageTitle } : {}),
      pageUrl: selection.pageUrl,
      patch: trimPatch(patch),
      ...(prompt.trim().length > 0 ? { prompt: prompt.trim() } : {}),
      selectedElement: selection.selectedElement,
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
    } catch (error) {
      setConnectionError(
        error instanceof Error ? error.message : "Could not send selection to T3.",
      );
    }
  };

  return (
    <div className="min-h-screen overflow-y-auto bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Paintbrush2Icon className="size-4" />
              Chrome Design Mode
            </CardTitle>
            <CardDescription>
              Reuse T3 styling, pick localhost elements, tweak them live, then send structured
              intent back to T3.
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
                Use `http://localhost:3773` for the backend, or the T3 web URL when running `bun
                dev` and ports shift.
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
            </div>
            {connectionError ? (
              <p className="rounded-lg border border-destructive/24 bg-destructive/6 px-3 py-2 text-destructive-foreground text-sm">
                {connectionError}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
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
            </div>
            <div className="rounded-2xl border bg-card/72 p-4">
              {selection ? (
                <div className="grid gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{selection.selectedElement.tagName}</Badge>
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
            <CardTitle>Live patch</CardTitle>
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
              label="Text color"
              placeholder="#111827"
              value={patch.color ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, color: value }))}
            />
            <Field
              label="Background"
              placeholder="#ffffff"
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
              label="Radius"
              placeholder="16px"
              value={patch.borderRadius ?? ""}
              onChange={(value) => setPatch((current) => ({ ...current, borderRadius: value }))}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Prompt</CardTitle>
            <CardDescription>
              Keep prompt in context. T3 will receive element snapshot, tested visual patch, and
              your design note together.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Design note</Label>
              <Textarea
                value={prompt}
                onChange={(event) => setPrompt(event.currentTarget.value)}
                placeholder="Make hierarchy calmer, preserve surrounding layout, and keep mobile behavior intact."
              />
            </div>
            <Button
              className={cn("w-full", !selection && "opacity-80")}
              onClick={() => void sendSelectionToT3()}
            >
              <SendHorizonalIcon className="size-4" />
              Send to T3
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
