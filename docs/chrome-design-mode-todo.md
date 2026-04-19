# Chrome Design Mode Todo

## Goal

Ship a V1 Chrome-only design workflow for `localhost` previews where the browser handles live selection and temporary tweaks, and T3 receives a structured draft for agent execution.

## Mandatory Skill Rules

- [x] Use `frontend-design` for all UI and UX implementation work in this project area.
- [x] For each task, explicitly choose either `caveman` or `grug-brain-development` based on task type.
- [ ] Use `caveman` for terse execution, prompt compression, and low-noise communication tasks.
- [x] Use `grug-brain-development` for simplification, anti-complexity review, and architecture decisions.
- [x] Treat these skill requirements as mandatory before implementation starts, not as optional polish.

## Phase 1: Contracts And Shape

- [x] Define browser-extension payload schemas in `packages/contracts`.
- [x] Confirm whether this phase needs `grug-brain-development` for schema simplification and boundary control.
- [x] Add types for extension session metadata, selected element snapshot, visual patch operations, and browser-to-T3 draft payload.
- [x] Keep schema names narrow and V1-focused to avoid over-generalizing the first release.
- [ ] Add schema tests covering valid payloads, invalid payloads, and future-proof defaults.
- [ ] Decide whether visual patch operations should allow partial updates or require a full snapshot per send.

## Phase 2: Chrome Extension Skeleton

- [x] Create `apps/chrome-extension` with Manifest V3 setup.
- [x] Start this phase with `frontend-design` active and pick either `caveman` or `grug-brain-development` before coding.
- [x] Add build wiring so the extension can be developed from the monorepo without custom manual steps.
- [x] Add a background service worker for cross-context coordination.
- [x] Add a content script entrypoint for page interaction.
- [x] Add a side panel entrypoint for controls and prompt UI.
- [ ] Add a shared extension state module for current tab, selection state, patch state, and T3 session state.
- [ ] Document local extension loading steps for developers.

## Phase 3: Localhost Pairing With T3

- [x] Add a localhost-only bridge in `apps/server` for extension communication.
- [x] Add a session bootstrap endpoint that returns a short-lived extension token.
- [x] Add request validation using shared contracts.
- [ ] Restrict accepted requests to loopback URLs and the Chrome extension origin.
- [ ] Decide how the extension learns the active T3 thread: polling state endpoint, explicit user pairing action, or both.
- [ ] Add clear error states when there is no active thread or the thread target is ambiguous.
- [ ] Add tests for authentication, origin checks, and payload validation failures.

## Phase 4: In-Page Selection Overlay

- [x] Inject a hover outline that tracks the element under the cursor.
- [x] Keep `frontend-design` active for overlay behavior and visual polish decisions.
- [x] Add an explicit selection mode toggle so normal browsing is unaffected when the tool is idle.
- [x] Ignore overlay-owned UI during hit testing.
- [x] On click, freeze the selection and compute the initial element snapshot.
- [x] Capture multiple selector candidates for the chosen node.
- [ ] Capture tag, id, classes, role, aria labels, text summary, rect, and parent/child context.
- [x] Handle scroll and resize so the overlay stays aligned.
- [ ] Add empty-state and stale-selection states for elements that disappear.

## Phase 5: Temporary Visual Patch Layer

- [ ] Inject a managed `<style>` tag for ephemeral browser-only overrides.
- [ ] Bind the active patch to the selected element using selector fallback logic.
- [x] Implement live controls for font size.
- [ ] Implement live controls for font weight.
- [ ] Implement live controls for line height.
- [x] Implement live controls for text color.
- [x] Implement live controls for background color.
- [x] Implement live controls for padding.
- [ ] Implement live controls for margin.
- [ ] Implement live controls for gap.
- [x] Implement live controls for border radius.
- [ ] Implement live controls for width and max-width.
- [ ] Implement live controls for text alignment.
- [x] Add reset for the active element patch.
- [ ] Add reset for the entire page patch session.
- [ ] Rebind and replay the patch after DOM rerenders where possible.

## Phase 6: Side Panel UX

- [ ] Show active page URL, page title, and viewport summary.
- [x] Use `frontend-design` throughout this phase and prefer `grug-brain-development` when simplifying controls or panel structure.
- [x] Show a selected element summary card.
- [x] Surface the editable visual controls in a compact, stable layout.
- [x] Add a freeform prompt field for context such as “make this more editorial” or “tighten hierarchy”.
- [ ] Add action shortcuts for common tasks such as implement current tweak, generate three variants, improve mobile, and match screenshot/Figma.
- [ ] Add clear indicators for unsent local changes.
- [ ] Add a button to open or focus the linked T3 thread.
- [ ] Add loading, sent, and failed states for extension-to-T3 communication.

## Phase 7: T3 Draft Ingestion

- [x] Decide where browser-originated draft state should live in the web app.
- [x] Add a path from the server bridge into the active thread composer draft.
- [x] Render the imported selection context in a compact, reviewable form.
- [x] Render the visual patch summary so users can confirm what will be sent.
- [x] Preserve the browser prompt text without losing normal chat editing behavior.
- [x] Keep submission explicit; do not auto-run the agent in V1.
- [ ] Handle race conditions when the active thread changes during import.

## Phase 8: Prompt Scaffolding

- [x] Build prompt templates that convert browser payloads into implementation-friendly instructions.
- [x] Include selected element summary, URL, intended visual changes, and user notes.
- [x] Add a scaffold for “implement current visual patch in code”.
- [ ] Add a scaffold for “refine this selected section”.
- [ ] Add a scaffold for “generate three design variants”.
- [ ] Add a scaffold for “align selected area to attached screenshot or Figma reference”.
- [ ] Route variant-generation actions through `plan` mode and implementation actions through `default` mode.

## Phase 9: Figma And Screenshot Awareness

- [ ] Let users attach or reference screenshots from T3 alongside browser-originated context.
- [ ] Add support for carrying pasted Figma URLs through the prompt scaffold.
- [ ] Detect whether provider skills such as `$frontend-design` or `$figma` are available and suggest them where useful.
- [ ] Keep this additive; do not block the initial shipping path on Figma-specific APIs.

## Phase 10: Reliability And Guardrails

- [x] Ensure all browser payloads are schema-validated server-side.
- [x] Handle the case where the extension targets a non-`localhost` tab and show a clear unsupported-state message.
- [ ] Handle pages without stable selectors gracefully.
- [ ] Prevent overlay state from leaking between tabs.
- [ ] Prevent stale patch rules from surviving tab navigation.
- [ ] Add clear warnings that browser tweaks are temporary until implemented in code through T3.
- [ ] Add logging and observability for extension session setup, payload import, and validation failures.

## Phase 11: Testing

- [ ] Add unit tests for contract encoding and decoding.
- [ ] Add unit tests for selector generation and rebinding heuristics.
- [ ] Add unit tests for patch-to-CSS rule generation.
- [ ] Add unit tests for prompt scaffolding.
- [ ] Add server tests for bridge auth, origin filtering, and draft import.
- [ ] Add web tests for composer draft ingestion and rendering.
- [ ] Add browser-side tests for side panel state and patch reset logic where feasible.
- [ ] Decide whether Playwright-based manual smoke coverage is useful for the extension flow.

## Phase 12: Documentation And Rollout

- [x] Add a short architecture note explaining why V1 uses Chrome instead of an embedded T3 preview.
- [x] Document mandatory use of `frontend-design` plus either `caveman` or `grug-brain-development` for this workstream.
- [ ] Document how to load the unpacked extension locally.
- [ ] Document extension-to-T3 pairing and expected localhost constraints.
- [ ] Add a brief product note describing the difference between temporary browser tweaks and implemented code changes.
- [ ] Collect follow-up ideas for V2 such as embedded preview, remote environments, source mapping, and richer design artifact history.

## Suggested Implementation Order

- [x] Contracts first.
- [x] Extension skeleton.
- [x] Server bridge.
- [x] Selection overlay.
- [x] Temporary patching.
- [x] Side panel UX.
- [x] T3 draft ingestion.
- [x] Prompt scaffolding.
- [ ] Figma and screenshot polish.
- [ ] Docs and cleanup.
