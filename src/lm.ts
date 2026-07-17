import * as vscode from 'vscode';
import { countTokens } from './engine/tokenizer';
import { offlineReply } from './offlineModel';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LmResult {
  text: string;
  model: string;
  outputTokens: number;
  latencyMs: number;
}

export interface Scaffold {
  context: string;
  format: string;
  concise: boolean;
  stripComments: boolean;
  caveman: boolean;
}

/** The scaffold lives in native settings — workspace settings = per-project profile. */
export function getScaffold(): Scaffold {
  const cfg = vscode.workspace.getConfiguration('tokeninator');
  return {
    context: cfg.get('context', ''),
    format: cfg.get('format', ''),
    concise: cfg.get('concise', true),
    stripComments: cfg.get('stripComments', false),
    caveman: cfg.get('caveman', false),
  };
}

/**
 * Stream a conversation through vscode.lm (Copilot). Used by the REPL.
 * Keyless fallback: with no lm models installed, the offline demo model
 * answers instead — the project runs end-to-end with zero accounts.
 */
export async function streamLm(
  messages: ChatMessage[],
  system: string | undefined,
  onDelta: (text: string) => void,
  token?: vscode.CancellationToken
): Promise<LmResult> {
  let models: vscode.LanguageModelChat[] = [];
  try {
    models = await vscode.lm.selectChatModels();
  } catch {
    /* lm API unavailable → offline path below */
  }
  if (models.length === 0) {
    return streamOffline(messages, onDelta);
  }
  const model = models.find((m) => /claude|gpt-4|gpt-5|o\d/i.test(m.family)) ?? models[0];

  const lmMessages: vscode.LanguageModelChatMessage[] = [];
  if (system) lmMessages.push(vscode.LanguageModelChatMessage.User(`Instructions:\n${system}`));
  for (const m of messages) {
    lmMessages.push(
      m.role === 'user'
        ? vscode.LanguageModelChatMessage.User(m.content)
        : vscode.LanguageModelChatMessage.Assistant(m.content)
    );
  }

  const start = Date.now();
  const response = await model.sendRequest(
    lmMessages,
    {},
    token ?? new vscode.CancellationTokenSource().token
  );
  let text = '';
  for await (const fragment of response.text) {
    text += fragment;
    onDelta(fragment);
  }

  let outputTokens: number;
  try {
    outputTokens = await model.countTokens(text);
  } catch {
    outputTokens = countTokens(text);
  }
  return {
    text,
    model: `${model.vendor}/${model.family}`,
    outputTokens,
    latencyMs: Date.now() - start,
  };
}

export const OFFLINE_MODEL_ID = 'local/offline-demo';

/** Simulated streaming so the offline path feels like the real one. */
async function streamOffline(
  messages: ChatMessage[],
  onDelta: (text: string) => void
): Promise<LmResult> {
  const start = Date.now();
  const text = offlineReply(messages[messages.length - 1]?.content ?? '');
  for (const chunk of text.match(/.{1,24}/gs) ?? []) {
    onDelta(chunk);
    await new Promise((r) => setTimeout(r, 12));
  }
  return {
    text,
    model: OFFLINE_MODEL_ID,
    outputTokens: countTokens(text),
    latencyMs: Date.now() - start,
  };
}
