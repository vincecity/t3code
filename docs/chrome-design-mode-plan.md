# Chrome Design Mode Plan

## Summary

Build a Chrome-only design workflow for `localhost` previews where T3 remains the general chat and orchestration surface, while the browser becomes the live preview and direct manipulation surface.

V1 user flow:

1. User runs project locally and opens the app in Chrome.
2. User enables the T3 design overlay.
3. User selects an element in the page.
4. User tweaks visual properties live in Chrome.
5. User optionally writes an in-context prompt in the browser side panel.
6. User sends the accumulated selection, visual patch, and prompt to T3.
7. T3 creates a ready-to-send draft in the active thread.
8. User reviews and sends the draft.
9. Agent updates code, and the Chrome preview refreshes through the local dev server.

## Product Goals

- Make visual iteration faster than chat-only prompting.
- Keep T3 as the source of truth for chat history, agent execution, and thread state.
- Let users experiment visually in the browser without mutating source code directly.
- Support both direct tweaks and open-ended prompting from the selected element context.
- Keep the first release narrow: Chrome only, `localhost` only, current repo app only, Codex first.

## Mandatory Skill Usage

All implementation work under this plan must follow these rules:

- Always use the `frontend-design` skill for UI and UX work.
- For every task, also choose either `caveman` or `grug-brain-development` depending on the nature of the work.
- Use `caveman` when terse communication, reduced token usage, or compressed execution context is the main need.
- Use `grug-brain-development` when shaping architecture, reducing complexity, resisting over-abstraction, or simplifying implementation decisions.
- Treat this as a required delivery constraint, not a nice-to-have guideline.

## Non-Goals For V1

- No embedded preview pane inside T3.
- No new provider interaction mode such as `design`.
- No remote environment support.
- No direct browser-to-source editing.
- No exact source mapping from DOM node to component/file.
- No Figma MCP deep integration; only Figma-aware context capture and prompting.

## Core Decision

Do not add a new provider-side interaction mode.

Keep provider orchestration on the existing `default` and `plan` modes:

- `default`: implement and refine visual changes.
- `plan`: generate design directions, variants, and decision-complete implementation plans.

The new capability should be modeled as a workflow spanning:

- browser extension UI
- T3 server bridge
- T3 web draft ingestion and rendering

This keeps protocol churn low and avoids widening the current provider-mode assumptions that already exist across contracts, orchestration, and adapters.

## Why Chrome Is Easier Than Embedded T3 Preview

An embedded T3 preview would require:

- a preview pane inside the web app
- a same-origin dev-server proxy
- HTML/script injection for selection overlays
- websocket/HMR passthrough
- preview lifecycle management inside T3

The Chrome-based approach avoids those pieces.

V1 can instead use:

- the real local app running in Chrome
- a content script for overlay and selection
- a side panel for controls and prompting
- a localhost bridge back to T3

## Target Experience

### Browser Surface

Use two browser surfaces:

- in-page overlay for hover and selection
- Chrome side panel for controls, prompt input, history, and actions

The side panel should show:

- selected element summary
- current page URL and viewport summary
- live tweak controls
- freeform prompt box
- action buttons for reset, send to T3, and common design flows

### T3 Surface

T3 remains responsible for:

- active thread selection
- rendering the imported browser context
- creating a draft instead of auto-executing by default
- sending the final prompt to the provider
- preserving all history and agent outputs

## V1 Architecture

### 1. Chrome Extension App

Add a new app, likely `apps/chrome-extension`, containing:

- Manifest V3 config
- content script
- background service worker
- side panel UI
- shared extension state and messaging helpers

Responsibilities:

- inject overlay behavior into allowed pages
- detect and capture selected DOM nodes
- apply temporary visual patches in the page
- collect prompt text and action intent
- send a batch payload to T3

### 2. Selection Overlay

The content script should:

- highlight hovered elements
- allow click-to-select
- show a precise bounding box
- expose a small affordance for entering or leaving selection mode

The overlay must ignore its own UI when hit-testing the page.

### 3. Temporary Style Patch Layer

Browser tweaks should update the live page immediately without changing repo files.

Recommended implementation:

- maintain selected element identity in extension state
- inject or update a managed `<style>` tag
- generate scoped CSS declarations for current overrides
- use high-specificity rules and `!important` only where necessary
- support reset and undo for the active patch session

Initial tweak controls should cover:

- font size
- font weight
- line height
- text color
- background color
- padding
- margin
- gap
- border radius
- width and max-width
- alignment

### 4. Element Context Capture

When the user selects an element, capture enough context for both T3 UI and downstream prompting.

Payload should include:

- page URL and title
- viewport size
- tag name
- id
- class list
- role and aria labels
- visible text snippet
- bounding rect
- selector candidates
- DOM path fallback
- parent and child summary
- relevant computed-style subset

Selector generation should produce multiple candidates in priority order so the extension can attempt to rebind after rerenders.

### 5. Localhost Bridge To T3

Add a small localhost-only server bridge inside T3.

Suggested endpoints:

- `POST /extension/session` to establish a local authenticated session
- `GET /extension/state` to fetch active thread/project metadata
- `POST /extension/selection` to send selected element context, visual patch, prompt, and action type
- optional screenshot endpoint later if images become part of the batch payload

Constraints:

- allow Chrome extension origin only
- allow loopback preview URLs only in V1
- require a short-lived token or paired session secret

### 6. T3 Draft Ingestion

The bridge should not auto-run the agent by default.

Instead, it should:

- resolve the active thread
- create or update a composer draft
- render the imported selection summary and style patch cleanly
- preserve the freeform prompt from the browser

This keeps execution explicit and preserves T3 as the final send surface.

### 7. Prompt Scaffolding

T3 should turn the browser payload into a structured prompt scaffold.

Scaffold should include:

- selected element summary
- current page URL
- tweak summary expressed in implementation-friendly terms
- user freeform prompt
- nearby constraints such as preserving layout around sibling content
- a reminder to update desktop and mobile when relevant

Examples:

- implement the current visual patch in code
- refine the selected element while preserving surrounding layout
- generate three variants for the selected section
- align the selected section to an attached screenshot or Figma reference

### 8. Figma-Aware Flow

V1 should be Figma-aware, not Figma-native.

Support:

- pasted Figma URLs in T3 or browser prompt context
- screenshot attachments
- prompt helpers that suggest `$frontend-design` or `$figma` when available

Do not block the initial release on Figma MCP or source-level node mapping.

### 9. Variants Flow

Use existing provider interaction modes for variants:

- use `plan` when user asks for multiple directions or a design spec
- use `default` when user wants implementation of the chosen path

Do not add new persistence or protocol types for design artifacts in V1.

## Data Model

Add shared schemas for browser-originated design payloads in `packages/contracts`.

Recommended top-level objects:

- extension session metadata
- selected element snapshot
- visual patch operations
- browser-to-T3 draft payload

Visual patch operations should be structured, not freeform only.

Example fields:

- `fontSize`
- `fontWeight`
- `lineHeight`
- `color`
- `backgroundColor`
- `paddingTop`, `paddingRight`, `paddingBottom`, `paddingLeft`
- `marginTop`, `marginRight`, `marginBottom`, `marginLeft`
- `gap`
- `borderRadius`
- `width`
- `maxWidth`
- `textAlign`

Structured patch data will let T3:

- render the intended change clearly
- edit or replay the patch later
- build cleaner prompts
- support future history and comparison workflows

## Security And Reliability

### Security

- restrict the bridge to localhost-only usage for V1
- authenticate extension requests
- reject unsupported page origins
- treat browser payloads as untrusted input and validate with shared schemas

### Reliability

- handle stale selections when DOM nodes disappear
- rebind selectors after rerenders where possible
- make reset fully remove all temporary browser patches
- keep the browser patch session independent from actual repo state
- degrade gracefully when no active T3 thread is available

## Rough Effort

Estimated V1 effort: 5 to 9 engineer days.

Rough split:

- extension shell, overlay, side panel: 2 to 3 days
- patching system and selection rebinding: 1 to 2 days
- T3 server bridge and auth: 1 to 2 days
- T3 draft ingestion and prompt scaffolding: 1 to 2 days
- polish, reliability work, tests: 1 to 2 days

## Main Risks

- selectors may become unstable across rerenders or CSS-in-JS output
- HMR may briefly replace nodes and invalidate active selection
- browser-side visual patches may not translate cleanly to token-based design systems
- direct style adjustments can imply structural changes the patch layer cannot represent
- extension-to-T3 linking must stay obvious so users know which thread will receive the payload

## Acceptance Criteria

- Chrome-only and `localhost`-only workflow works end-to-end
- user can enter selection mode and select visible elements
- user can tweak core visual properties live in Chrome
- user can add an in-context prompt in the side panel
- user can batch-send selection, patch, and prompt to T3
- T3 creates a ready-to-send draft in the active thread
- user can send the draft and have the agent implement the change
- resetting the browser session removes all temporary visual overrides
- all implementation work uses `frontend-design` and also explicitly uses either `caveman` or `grug-brain-development` depending on the task

## Suggested Delivery Order

1. Create extension shell and localhost pairing flow.
2. Build hover/select overlay.
3. Implement temporary style patching for a single selected element.
4. Add side panel controls and prompt box.
5. Add localhost bridge endpoints in T3.
6. Ingest the payload into a T3 composer draft.
7. Add prompt scaffolding and action shortcuts.
8. Add screenshots, variants, and Figma-aware polish.
