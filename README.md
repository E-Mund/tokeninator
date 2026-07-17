<p align="center">
  <img src="media/logo.svg" width="480" alt="Tokeninator"/>
</p>

# Tokeninator

VSCode extension that applies deterministic text transforms to prompts before
they are sent to a language model, and records the token difference. No API
keys or accounts are required. If no `vscode.lm` model (e.g. Copilot) is
installed, a built-in offline model returns canned replies so the extension
still runs.

## Usage

**Chat:** type `@tok <prompt>` in the VSCode chat panel. The prompt is
optimized before sending. The reply streams back normally, followed by a
footer line with the token count difference.

- `@tok /preview` — show the optimized prompt without sending it
- `@tok /stats` — show savings totals
- `@tok /demo` — step through a fixed set of example prompts, one per
  invocation. `@tok /demo reset` restarts from step 1.

**REPL:** run `Tokeninator: Open REPL Terminal` from the command palette.
Prompts typed at `tokeninator>` go through the same pipeline.

- `/demo` — same stepped demo as above
- `/clear` — clear conversation history

**Status bar:** a counter shows total tokens saved. Clicking it exports
`SAVINGS.md` to the workspace root. `Tokeninator: Reset Metrics` clears
recorded data.

## Settings

| Setting | Default | Description |
|---|---|---|
| `tokeninator.context` | `""` | Project description. Optimized and prepended as instructions. Set in workspace settings for per-project use. |
| `tokeninator.format` | `""` | Output format specification. Passed through unmodified. |
| `tokeninator.concise` | `true` | Appends a directive asking for terse output. |
| `tokeninator.stripComments` | `false` | Removes full-line comments from code fences. Shebangs and inline comments are kept. |
| `tokeninator.caveman` | `false` | Also removes articles (the/a/an) outside code. Adds roughly 8% on already-optimized prose. Can change meaning in cases where article choice matters. |
| `tokeninator.historyTurns` | `8` | Number of REPL history messages kept per request. |

## Transforms

Applied in order, outside code fences only:

1. Sentences with no content are removed ("I was wondering if you could help me out here.")
2. Greetings and sign-offs are removed
3. Verbose phrases are shortened ("in order to" → "to", "due to the fact that" → "because")
4. Filler and hedging words are removed ("please", "basically", "I think")
5. Duplicate lines, blank-line runs, and trailing whitespace are collapsed
6. Optional: article removal (caveman), comment stripping

Fenced code blocks pass through unchanged. The `format` setting is never
rewritten. Both behaviors are covered by tests.

Token counts for input are BPE estimates. Output counts use the model's
tokenizer when available.

## Development

```
npm install
npm test        # unit tests (node --test)
npm run demo    # scripted terminal walkthrough of both surfaces
npm run watch   # rebuild on save
```

F5 launches the extension development host.

## Layout

```
src/extension.ts                 activation, status bar, commands
src/lm.ts                        vscode.lm streaming, settings, offline fallback
src/offlineModel.ts              deterministic offline responder
src/demoScript.ts                steps for the /demo command
src/engine/promptEngine.ts       the optimizer
src/engine/tokenizer.ts          token estimates
src/metrics/metricsStore.ts      JSONL log, totals, SAVINGS.md export
src/surfaces/chatParticipant.ts  @tok chat participant
src/surfaces/replTerminal.ts     REPL pseudoterminal
```

## Limitations

- Transforms are regex-based and English-only.
- `@tok` history is managed by the native chat panel; the context scaffold is
  re-sent with each request.
- Savings figures measure input reduction only, not answer quality.
