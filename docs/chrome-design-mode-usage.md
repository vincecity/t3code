# Chrome Design Mode Usage

## What It Does

Chrome Design Mode lets you:

- open any supported `localhost` app in Chrome
- select an element in the page
- apply temporary visual tweaks in the browser
- send structured browser context into the active T3 thread composer

T3 remains source of truth for prompts, history, and agent execution.

## Load Extension Locally

1. Build the extension:

   ```bash
   bun x turbo run build --filter=@t3tools/chrome-extension
   ```

2. Open Chrome at `chrome://extensions`.

3. Enable `Developer mode`.

4. Click `Load unpacked`.

5. Select `apps/chrome-extension/dist`.

6. Rebuild and click `Reload` after code changes.

## Pairing And Targeting

- Start T3 locally.
- Open a real T3 chat thread in the web app.
- Open the Chrome extension side panel.
- Connect the side panel to the T3 app or backend URL.
- The extension polls T3 for the current active thread target.
- Browser imports go to that active thread only.

If no active T3 thread is open, the extension will refuse to send browser context.

## Current Constraints

- Chrome only
- `localhost` / `127.0.0.1` preview tabs only
- active-thread targeting is best-effort heartbeat based
- browser tweaks are preview-only until T3 sends a real agent turn

## Temporary Browser Tweaks Vs Real Code Changes

Browser-side visual edits are not source edits.

- Browser patch = temporary preview intent
- T3 composer draft = structured request
- Agent execution = actual repo code change

Always send the browser context to T3 if you want the change implemented in code.

## Prompt Shortcuts

The side panel has shortcut intents for:

- implement tweak
- refine section
- 3 variants
- match reference

These shape the imported scaffold and choose the default T3 interaction mode:

- `implement`, `refine`, `match-reference` -> `default`
- `variants` -> `plan`

## Reference URLs And Figma

- You can paste a reference URL into the extension.
- Figma URLs are carried into the imported scaffold.
- If the selected provider exposes `$frontend-design` or `$figma`, T3 will suggest them automatically in the imported prompt when useful.

This is intentionally additive. The flow does not depend on Figma APIs.

## Screenshots

Use T3 image attachments for screenshot-based work.

Recommended flow:

1. attach screenshot in T3
2. select target area in Chrome extension
3. add matching note or reference URL
4. send browser context to T3

The imported draft preserves normal T3 image-attachment behavior.

## Manual Smoke Coverage

Current decision: keep Chrome Design Mode on focused unit/integration coverage plus manual smoke checks for the browser loop. Defer Playwright end-to-end automation until the extension workflow stabilizes further.

## V2 Ideas

- embedded preview inside T3
- remote environment support
- source mapping from DOM node to file/component
- richer screenshot and crop attachments from browser
- design artifact history per thread
- explicit thread picker in the extension
