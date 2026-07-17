import * as vscode from 'vscode';
import { DEMO_STEPS, fenceIntact, optimizeStep, stepModeLabel } from '../demoScript';
import { buildParts } from '../engine/promptEngine';
import { countTokens } from '../engine/tokenizer';
import { getScaffold, OFFLINE_MODEL_ID } from '../lm';
import { MetricsStore } from '../metrics/metricsStore';
import { offlineReply } from '../offlineModel';

/**
 * The seamless surface: `@tok` in VSCode's NATIVE chat panel.
 * Native markdown, stop button, history, and model picker — the optimizer
 * and token metrics ride invisibly on every prompt. Zero custom UI.
 */
export function registerChatParticipant(
  context: vscode.ExtensionContext,
  metrics: MetricsStore
): void {
  let demoIndex = 0; // presentation mode: each `/demo` advances one step

  const handler: vscode.ChatRequestHandler = async (request, chatContext, stream, token) => {
    if (request.command === 'demo') {
      await runDemoStep(request, stream, token);
      return;
    }
    const scaffold = getScaffold();
    const parts = buildParts({
      context: scaffold.context,
      format: scaffold.format,
      prompt: request.prompt,
      concise: scaffold.concise,
      stripComments: scaffold.stripComments,
      caveman: scaffold.caveman,
    });

    if (request.command === 'stats') {
      const t = metrics.totals();
      const pct = t.tokensBefore > 0 ? ((t.saved / t.tokensBefore) * 100).toFixed(1) : '0';
      stream.markdown(
        `🗜️ **${t.saved.toLocaleString()} tokens saved** across ${t.prompts} prompts (${pct}% avg cut)\n\n` +
          `| Input before | Input after | Output tokens |\n|---:|---:|---:|\n` +
          `| ${t.tokensBefore.toLocaleString()} | ${t.tokensAfter.toLocaleString()} | ${t.tokensOut.toLocaleString()} |\n\n` +
          `Full log: run **Tokeninator: Export Savings Report**.`
      );
      return;
    }

    if (request.command === 'preview') {
      const composed = parts.system ? `${parts.system}\n\n${parts.userPrompt}` : parts.userPrompt;
      // 4-backtick fence so a prompt containing ``` can't break out of it
      stream.markdown('What would be sent:\n````text\n' + composed + '\n````\n');
      stream.markdown(
        `\n${parts.tokensBefore} → ${parts.tokensAfter} tokens` +
          (parts.saved > 0 ? ` **(−${parts.saved})**` : ' (no reduction)')
      );
      return;
    }

    // Rebuild conversation from native history (scaffold rides up front once)
    const messages: vscode.LanguageModelChatMessage[] = [];
    if (parts.system) {
      messages.push(vscode.LanguageModelChatMessage.User(`Instructions:\n${parts.system}`));
    }
    for (const turn of chatContext.history) {
      if (turn instanceof vscode.ChatRequestTurn) {
        messages.push(vscode.LanguageModelChatMessage.User(turn.prompt));
      } else if (turn instanceof vscode.ChatResponseTurn) {
        const text = turn.response
          .filter((p): p is vscode.ChatResponseMarkdownPart => p instanceof vscode.ChatResponseMarkdownPart)
          .map((p) => p.value.value)
          .join('');
        if (text) messages.push(vscode.LanguageModelChatMessage.Assistant(text));
      }
    }
    messages.push(vscode.LanguageModelChatMessage.User(parts.userPrompt));

    // request.model = whatever the user picked in the native model dropdown.
    // Keyless fallback: no model / request rejected → offline demo reply.
    let text = '';
    let modelName: string;
    try {
      const response = await request.model.sendRequest(messages, {}, token);
      for await (const fragment of response.text) {
        text += fragment;
        stream.markdown(fragment);
      }
      modelName = `${request.model.vendor}/${request.model.family}`;
    } catch (e) {
      if (token.isCancellationRequested) return;
      text = offlineReply(parts.userPrompt);
      stream.markdown(text);
      stream.markdown('\n\n_⚠ no chat model available — offline demo reply_');
      modelName = OFFLINE_MODEL_ID;
    }

    let outputTokens: number;
    try {
      outputTokens = await request.model.countTokens(text);
    } catch {
      outputTokens = countTokens(text);
    }
    const totals = await metrics.record({
      ts: new Date().toISOString(),
      surface: 'native-chat',
      model: modelName,
      tokensBefore: parts.tokensBefore,
      tokensAfter: parts.tokensAfter,
      saved: parts.saved,
      tokensOut: outputTokens,
    });

    if (parts.saved > 0) {
      stream.markdown(
        `\n\n---\n_🗜️ −${parts.saved} tokens on this prompt · ${totals.saved.toLocaleString()} saved all-time_`
      );
    }
  };

  /** One live presentation step: messy prompt → optimized → real model call
   *  (offline fallback) → real metrics. Repeat `@tok /demo` to advance. */
  async function runDemoStep(
    request: vscode.ChatRequest,
    stream: vscode.ChatResponseStream,
    token: vscode.CancellationToken
  ): Promise<void> {
    if (/\breset\b/i.test(request.prompt)) {
      demoIndex = 0;
      stream.markdown('Demo reset — `@tok /demo` to start from step 1.');
      return;
    }
    const step = DEMO_STEPS[demoIndex];
    const n = demoIndex + 1;
    demoIndex = (demoIndex + 1) % DEMO_STEPS.length;

    const parts = optimizeStep(step);
    const pct = ((parts.saved / parts.tokensBefore) * 100).toFixed(0);

    stream.markdown(`### 🗜️ Demo ${n}/${DEMO_STEPS.length} — ${step.title}\n\n`);
    stream.markdown(`**As typed** (${parts.tokensBefore} tokens):\n\n\`\`\`\`text\n${step.prompt}\n\`\`\`\`\n\n`);
    stream.markdown(
      `**Sent instead** (${parts.tokensAfter} tokens · **−${parts.saved}, ${pct}%**` +
        `${stepModeLabel(step)}):\n\n\`\`\`\`text\n${parts.userPrompt}\n\`\`\`\`\n\n`
    );
    const intact = fenceIntact(step, parts);
    if (intact !== undefined) {
      stream.markdown(intact ? '✓ code fence passed through byte-identical\n\n' : '✗ fence altered (bug!)\n\n');
    }

    stream.markdown('**Live reply:**\n\n');
    let text = '';
    let modelName: string;
    try {
      const messages = [
        vscode.LanguageModelChatMessage.User(`Instructions:\n${parts.system}`),
        vscode.LanguageModelChatMessage.User(parts.userPrompt),
      ];
      const response = await request.model.sendRequest(messages, {}, token);
      for await (const fragment of response.text) {
        text += fragment;
        stream.markdown(fragment);
      }
      modelName = `${request.model.vendor}/${request.model.family}`;
    } catch {
      if (token.isCancellationRequested) return;
      text = offlineReply(parts.userPrompt);
      stream.markdown(text);
      stream.markdown('\n\n_⚠ no chat model available — offline demo reply_');
      modelName = OFFLINE_MODEL_ID;
    }

    const totals = await metrics.record({
      ts: new Date().toISOString(),
      surface: 'native-chat',
      model: modelName,
      tokensBefore: parts.tokensBefore,
      tokensAfter: parts.tokensAfter,
      saved: parts.saved,
      tokensOut: countTokens(text),
    });
    stream.markdown(
      `\n\n---\n_−${parts.saved} tokens recorded · ⚡ ${totals.saved.toLocaleString()} all-time · ` +
        (n < DEMO_STEPS.length ? `next: \`@tok /demo\` (step ${n + 1})_` : 'that was the last step — `@tok /demo` restarts_')
    );
  }

  const participant = vscode.chat.createChatParticipant('tokeninator.chat', handler);
  participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'icon.svg');
  context.subscriptions.push(participant);
}
