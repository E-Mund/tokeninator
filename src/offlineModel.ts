/**
 * Deterministic offline responder. Lets the whole project run with zero keys,
 * accounts, or Copilot: when no vscode.lm model is available, this answers
 * instead (clearly labeled). The optimizer and metrics pipeline are fully
 * real either way — only the reply is canned. The demo script uses the same
 * brain, so its transcript matches what a keyless install actually shows.
 *
 * No vscode imports on purpose — the demo runs this in plain node.
 */
export function offlineReply(prompt: string): string {
  const p = prompt.toLowerCase();

  if (/\b(write|add|create|implement|build|make|refactor|fix)\b/.test(p)) {
    return [
      'Here is the shape of what you asked for:',
      '',
      '```ts',
      '// [offline demo model] deterministic stub — a real model replaces this',
      '// when Copilot (vscode.lm) is available. Structure follows your ask:',
      'export async function handler(req: Request): Promise<Response> {',
      '  // 1. validate the input against the schema',
      '  // 2. check ownership / permissions (403 on mismatch)',
      '  // 3. perform the change inside a transaction',
      '  // 4. return the updated resource',
      '}',
      '```',
    ].join('\n');
  }

  if (/\b(why|error|fail|reject|broken|bug|wrong|doesn'?t|isn'?t|not working)\b/.test(p)) {
    return (
      'Most likely a contract mismatch at the boundary: what the caller sends ' +
      'is not what the validator expects. Check the parse/validate step first, ' +
      'then the assumption baked into the failing line — in string-vs-date cases, ' +
      'coerce at the schema (e.g. z.coerce.date()) rather than at every call site. ' +
      '[offline demo model — deterministic diagnosis]'
    );
  }

  const gist = prompt.split(/\s+/).slice(0, 12).join(' ');
  return (
    `Understood: “${gist}…” — this is the offline demo model (no vscode.lm ` +
    'model installed). Replies are canned; the optimizer, token counts, and ' +
    'savings metrics you see around this message are fully real.'
  );
}
