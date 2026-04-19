import { Effect, Schema } from "effect";

import {
  EnvironmentId,
  IsoDateTime,
  NonNegativeInt,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";
import { ExecutionEnvironmentDescriptor } from "./environment.ts";
import { ProviderInteractionMode, RuntimeMode } from "./orchestration.ts";

const CssValue = TrimmedNonEmptyString;

export const ChromeDesignExtensionIntent = Schema.Literals([
  "implement",
  "refine",
  "variants",
  "match-reference",
]);
export type ChromeDesignExtensionIntent = typeof ChromeDesignExtensionIntent.Type;

export const ChromeDesignExtensionViewport = Schema.Struct({
  height: NonNegativeInt,
  scrollX: Schema.Number,
  scrollY: Schema.Number,
  width: NonNegativeInt,
});
export type ChromeDesignExtensionViewport = typeof ChromeDesignExtensionViewport.Type;

export const ChromeDesignExtensionElementRect = Schema.Struct({
  height: NonNegativeInt,
  left: Schema.Number,
  top: Schema.Number,
  width: NonNegativeInt,
});
export type ChromeDesignExtensionElementRect = typeof ChromeDesignExtensionElementRect.Type;

export const ChromeDesignExtensionElementSelector = Schema.Struct({
  type: Schema.Literals(["css", "dom-path", "text"]),
  value: TrimmedNonEmptyString,
});
export type ChromeDesignExtensionElementSelector = typeof ChromeDesignExtensionElementSelector.Type;

export const ChromeDesignExtensionVisualPatch = Schema.Struct({
  backgroundColor: Schema.optionalKey(CssValue),
  borderRadius: Schema.optionalKey(CssValue),
  color: Schema.optionalKey(CssValue),
  fontSize: Schema.optionalKey(CssValue),
  fontWeight: Schema.optionalKey(CssValue),
  gap: Schema.optionalKey(CssValue),
  lineHeight: Schema.optionalKey(CssValue),
  margin: Schema.optionalKey(CssValue),
  marginBottom: Schema.optionalKey(CssValue),
  marginLeft: Schema.optionalKey(CssValue),
  marginRight: Schema.optionalKey(CssValue),
  marginTop: Schema.optionalKey(CssValue),
  maxWidth: Schema.optionalKey(CssValue),
  padding: Schema.optionalKey(CssValue),
  paddingBottom: Schema.optionalKey(CssValue),
  paddingLeft: Schema.optionalKey(CssValue),
  paddingRight: Schema.optionalKey(CssValue),
  paddingTop: Schema.optionalKey(CssValue),
  textAlign: Schema.optionalKey(Schema.Literals(["left", "center", "right", "justify"])),
  width: Schema.optionalKey(CssValue),
});
export type ChromeDesignExtensionVisualPatch = typeof ChromeDesignExtensionVisualPatch.Type;

export const ChromeDesignExtensionSelectedElement = Schema.Struct({
  ariaLabel: Schema.optionalKey(TrimmedNonEmptyString),
  childTagNames: Schema.Array(TrimmedNonEmptyString).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  classList: Schema.Array(TrimmedNonEmptyString).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  computedStyle: Schema.optionalKey(ChromeDesignExtensionVisualPatch),
  id: Schema.optionalKey(TrimmedNonEmptyString),
  parentSummary: Schema.optionalKey(TrimmedNonEmptyString),
  rect: ChromeDesignExtensionElementRect,
  role: Schema.optionalKey(TrimmedNonEmptyString),
  selectors: Schema.Array(ChromeDesignExtensionElementSelector).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  tagName: TrimmedNonEmptyString,
  textSnippet: Schema.optionalKey(TrimmedNonEmptyString),
});
export type ChromeDesignExtensionSelectedElement = typeof ChromeDesignExtensionSelectedElement.Type;

export const ChromeDesignExtensionProjectSummary = Schema.Struct({
  projectId: ProjectId,
  title: TrimmedNonEmptyString,
  workspaceRoot: TrimmedNonEmptyString,
});
export type ChromeDesignExtensionProjectSummary = typeof ChromeDesignExtensionProjectSummary.Type;

export const ChromeDesignExtensionThreadSummary = Schema.Struct({
  interactionMode: ProviderInteractionMode,
  projectId: ProjectId,
  runtimeMode: RuntimeMode,
  threadId: ThreadId,
  title: TrimmedNonEmptyString,
  updatedAt: IsoDateTime,
});
export type ChromeDesignExtensionThreadSummary = typeof ChromeDesignExtensionThreadSummary.Type;

export const ChromeDesignExtensionSessionBootstrapResult = Schema.Struct({
  expiresAt: IsoDateTime,
  issuedAt: IsoDateTime,
  token: TrimmedNonEmptyString,
});
export type ChromeDesignExtensionSessionBootstrapResult =
  typeof ChromeDesignExtensionSessionBootstrapResult.Type;

export const ChromeDesignExtensionThreadTarget = Schema.Struct({
  environmentId: EnvironmentId,
  projectId: ProjectId,
  projectTitle: TrimmedNonEmptyString,
  threadId: ThreadId,
  threadTitle: TrimmedNonEmptyString,
  updatedAt: IsoDateTime,
});
export type ChromeDesignExtensionThreadTarget = typeof ChromeDesignExtensionThreadTarget.Type;

export const ChromeDesignExtensionSelectionImport = Schema.Struct({
  createdAt: IsoDateTime,
  intent: Schema.optionalKey(ChromeDesignExtensionIntent),
  pageTitle: Schema.optionalKey(TrimmedNonEmptyString),
  pageUrl: TrimmedNonEmptyString,
  patch: ChromeDesignExtensionVisualPatch,
  prompt: Schema.optionalKey(Schema.String),
  referenceUrl: Schema.optionalKey(TrimmedNonEmptyString),
  selectedElement: ChromeDesignExtensionSelectedElement,
  target: ChromeDesignExtensionThreadTarget,
  viewport: ChromeDesignExtensionViewport,
});
export type ChromeDesignExtensionSelectionImport = typeof ChromeDesignExtensionSelectionImport.Type;

export const ChromeDesignExtensionSelectionReceipt = Schema.Struct({
  importedAt: IsoDateTime,
  sequence: NonNegativeInt,
});
export type ChromeDesignExtensionSelectionReceipt =
  typeof ChromeDesignExtensionSelectionReceipt.Type;

export const ChromeDesignExtensionImportedSelection = Schema.Struct({
  importedAt: IsoDateTime,
  payload: ChromeDesignExtensionSelectionImport,
  sequence: NonNegativeInt,
});
export type ChromeDesignExtensionImportedSelection =
  typeof ChromeDesignExtensionImportedSelection.Type;

export const ChromeDesignExtensionPendingImportResponse = Schema.Struct({
  latestImportSequence: NonNegativeInt,
  pendingImport: Schema.optionalKey(ChromeDesignExtensionImportedSelection),
});
export type ChromeDesignExtensionPendingImportResponse =
  typeof ChromeDesignExtensionPendingImportResponse.Type;

export const ChromeDesignExtensionConsumeImportRequest = Schema.Struct({
  target: ChromeDesignExtensionThreadTarget,
  sequence: NonNegativeInt,
});
export type ChromeDesignExtensionConsumeImportRequest =
  typeof ChromeDesignExtensionConsumeImportRequest.Type;

export const ChromeDesignExtensionSetTargetRequest = Schema.Struct({
  target: ChromeDesignExtensionThreadTarget,
});
export type ChromeDesignExtensionSetTargetRequest =
  typeof ChromeDesignExtensionSetTargetRequest.Type;

export const ChromeDesignExtensionConsumeImportReceipt = Schema.Struct({
  consumedSequence: NonNegativeInt,
});
export type ChromeDesignExtensionConsumeImportReceipt =
  typeof ChromeDesignExtensionConsumeImportReceipt.Type;

export const ChromeDesignExtensionState = Schema.Struct({
  activeTarget: Schema.optionalKey(ChromeDesignExtensionThreadTarget),
  cwd: TrimmedNonEmptyString,
  environment: ExecutionEnvironmentDescriptor,
  latestImportAt: Schema.optionalKey(IsoDateTime),
  latestImportSequence: NonNegativeInt,
  projects: Schema.Array(ChromeDesignExtensionProjectSummary).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
  threads: Schema.Array(ChromeDesignExtensionThreadSummary).pipe(
    Schema.withDecodingDefault(Effect.succeed([])),
  ),
});
export type ChromeDesignExtensionState = typeof ChromeDesignExtensionState.Type;
