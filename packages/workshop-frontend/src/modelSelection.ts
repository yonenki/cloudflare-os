import type { AiChatAuthorInfo } from "@gadgets/workshop-shared/api";

const LAST_SELECTED_MODEL_KEY = "lastSelectedModel";
const REASONING_EFFORT_KEY_PREFIX = "lastSelectedReasoningEffort:";
const REASONING_EFFORT_SEPARATOR = "::effort=";

export const DEFAULT_REASONING_EFFORT = "default";

// Sentinel used for UI values and localStorage so an explicit null choice can persist.
export const NO_AGENT_OPTION_VALUE = "__gadgets_no_agent__";

export function getStoredSelectedModel(
  models: AiChatAuthorInfo[],
): string | null {
  const storedModel = localStorage.getItem(LAST_SELECTED_MODEL_KEY);

  if (storedModel === NO_AGENT_OPTION_VALUE) {
    return null;
  }

  if (storedModel && models.some((model) => model.id === storedModel)) {
    return storedModel;
  }

  // Default: Return the first configured model, or null if none are configured.
  return models[0]?.id ?? null;
}

export function persistSelectedModel(modelId: string | null): void {
  localStorage.setItem(
    LAST_SELECTED_MODEL_KEY,
    modelId ?? NO_AGENT_OPTION_VALUE,
  );
}

export function getStoredReasoningEffort(model: AiChatAuthorInfo | undefined): string {
  if (!model?.reasoningEfforts?.length) return DEFAULT_REASONING_EFFORT;
  const stored = localStorage.getItem(`${REASONING_EFFORT_KEY_PREFIX}${model.id}`);
  return stored && model.reasoningEfforts.includes(stored)
    ? stored
    : DEFAULT_REASONING_EFFORT;
}

export function persistReasoningEffort(modelId: string, effort: string): void {
  localStorage.setItem(`${REASONING_EFFORT_KEY_PREFIX}${modelId}`, effort);
}

export function withReasoningEffort(modelId: string | null, effort: string): string | null {
  if (!modelId || effort === DEFAULT_REASONING_EFFORT) return modelId;
  return `${modelId}${REASONING_EFFORT_SEPARATOR}${effort}`;
}

export function toModelSelectValue(modelId: string | null): string {
  return modelId ?? NO_AGENT_OPTION_VALUE;
}

export function fromModelSelectValue(value: string): string | null {
  return value === NO_AGENT_OPTION_VALUE ? null : value;
}
