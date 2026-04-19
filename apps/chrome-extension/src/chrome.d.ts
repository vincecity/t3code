declare const chrome: {
  action?: {
    onClicked?: {
      addListener: (callback: () => void) => void;
    };
  };
  runtime: {
    onInstalled?: {
      addListener: (callback: () => void) => void;
    };
    onMessage: {
      addListener: (
        callback: (
          message: unknown,
          sender: { tab?: { id?: number } },
          sendResponse: (response?: unknown) => void,
        ) => void | boolean,
      ) => void;
      removeListener: (
        callback: (
          message: unknown,
          sender: { tab?: { id?: number } },
          sendResponse: (response?: unknown) => void,
        ) => void | boolean,
      ) => void;
    };
    sendMessage: (message: unknown) => void;
  };
  sidePanel?: {
    setPanelBehavior?: (options: { openPanelOnActionClick: boolean }) => Promise<void>;
  };
  tabs: {
    create: (createProperties: { url: string }) => void;
    query: (
      queryInfo: { active: boolean; currentWindow: boolean },
      callback: (tabs: Array<{ id?: number; url?: string }>) => void,
    ) => void;
    sendMessage: (tabId: number, message: unknown, callback?: (response?: unknown) => void) => void;
  };
};
