import { countTokens } from './tokenizer';

export interface PromptInput {
  /** What the user is working on — task/idea description. */
  context: string;
  /** Optional: how input/output should be shaped, e.g. "fn(): title / small desc". */
  format: string;
  /** The actual request. */
  prompt: string;
  /** Append a terse-output directive — output tokens cost 5× input. */
  concise?: boolean;
  /** Strip full-line comments inside code fences (opt-in). */
  stripComments?: boolean;
  /** Caveman mode (opt-in): also drop articles (the/a/an) outside code.
   *  ~5–10% extra on prose; risky when the/a specificity carries meaning. */
  caveman?: boolean;
}

export interface PromptResult {
  formatted: string;
  /** Tokens of the naive send: context + format + prompt concatenated raw. */
  tokensBefore: number;
  tokensAfter: number;
  saved: number;
  /** Which transforms actually fired, for the UI. */
  applied: string[];
}

export interface PromptParts extends PromptResult {
  /** Cleaned scaffold (context + format + style) — sent as the system prompt, cached. */
  system: string;
  /** Cleaned per-turn ask — the only thing that varies between turns. */
  userPrompt: string;
}

const CONCISE_DIRECTIVE =
  'Style: concise — answer directly, no preamble, no recap; minimal prose, complete code.';

/** Whole sentences that carry no content — removed outright. */
const SENTENCE_FILLERS: RegExp[] = [
  /(?:^|(?<=[.!?]\s))(?:i was wondering if[^.!?]*|i hope (?:this|that|you)[^.!?]*|hope (?:this|you)[^.!?]*|(?:can|could) you (?:possibly )?help me(?: out)?(?: here| with (?:this|something))?|(?:possibly )?help me(?: out)?(?: here| with something))[.!?]\s*/gi,
];

/** Leading greetings — safe to drop, never content. */
const GREETINGS = /^(?:hi|hey|hello|yo|greetings)(?: there| team| everyone| all)?[!,.]\s*/i;

/** Verbose phrases → tight equivalents. */
const PHRASE_REWRITES: Array<[RegExp, string]> = [
  [/\bin order to\b/gi, 'to'],
  [/\bdue to the fact that\b/gi, 'because'],
  [/\bat this point in time\b/gi, 'now'],
  [/\bthe way in which\b/gi, 'how'],
  [/\bis it possible to\s+/gi, ''],
  [/\bwhether or not\b/gi, 'whether'],
];

/** Politeness / hedging / intensifiers — removed. */
const FILLER_PATTERNS: Array<[RegExp, string]> = [
  [/\b(?:please could you|could you please|can you please|would you kindly|would you mind|i was wondering if you could|i would like you to|i'd like you to|i want you to|i need you to|please)\s+/gi, ''],
  [/\b(?:basically|actually|just|really|very|quite|simply|possibly|essentially|honestly|sort of|kind of)\s+/gi, ''],
  [/\b(?:i think|i guess|i believe|i feel like|maybe you can|maybe you could|perhaps you could)\s+/gi, ''],
  [/\b(?:thanks in advance|thank you so much|thanks so much|thank you|many thanks|cheers)[.!]?\s*/gi, ''],
];

/** Split text into segments, leaving fenced code blocks untouched. */
function mapOutsideCodeFences(text: string, fn: (s: string) => string): string {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts.map((p) => (p.startsWith('```') ? p : fn(p))).join('');
}

/** Transform ONLY inside fenced code blocks. */
function mapInsideCodeFences(text: string, fn: (s: string) => string): string {
  const parts = text.split(/(```[\s\S]*?```)/g);
  return parts.map((p) => (p.startsWith('```') ? fn(p) : p)).join('');
}

function stripFiller(text: string): string {
  return mapOutsideCodeFences(text, (seg) => {
    let out = seg;
    for (const re of SENTENCE_FILLERS) out = out.replace(re, '');
    out = out.replace(GREETINGS, '');
    for (const [re, rep] of PHRASE_REWRITES) out = out.replace(re, rep);
    for (const [re, rep] of FILLER_PATTERNS) out = out.replace(re, rep);
    // Re-capitalize sentence starts mangled by removals
    out = out.replace(/(^|[.!?]\s+)([a-z])/g, (_m, pre, ch) => pre + ch.toUpperCase());
    return out;
  });
}

function collapseWhitespace(text: string): string {
  return mapOutsideCodeFences(text, (seg) =>
    seg
      .replace(/[ \t]+$/gm, '') // trailing spaces
      .replace(/[ \t]{2,}/g, ' ') // runs of spaces
      .replace(/\n{3,}/g, '\n\n') // 3+ blank lines → 1
  );
}

function dedupeLines(text: string): string {
  const lines = text.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    if (line.trim() !== '' && out.length > 0 && out[out.length - 1] === line) continue;
    out.push(line);
  }
  return out.join('\n');
}

/**
 * Caveman mode: drop articles (the/a/an) outside code. Articles are ~7% of
 * English words and models parse fine without them — but "the file" vs
 * "a file" can carry meaning, hence opt-in. Fences AND inline `code` spans
 * are protected; the article must precede a letter so `a = 5` survives.
 */
function stripArticles(text: string): string {
  return mapOutsideCodeFences(text, (seg) =>
    seg
      .split(/(`[^`\n]*`)/g)
      .map((part) =>
        part.startsWith('`')
          ? part
          : part
              .replace(/\b(?:the|an|a)\s+(?=[a-zA-Z])/g, '')
              .replace(/\b(?:The|An|A)\s+(?=[a-zA-Z])/g, '')
              .replace(/(^|[.!?]\s+)([a-z])/g, (_m, pre, ch) => pre + ch.toUpperCase())
      )
      .join('')
  );
}

/** Remove full-line comments inside code fences. Keeps shebangs and inline comments. */
function stripCodeComments(text: string): string {
  return mapInsideCodeFences(text, (block) =>
    block
      .split('\n')
      .filter((l) => !/^\s*(?:\/\/|#(?!!))(?:\s|$)/.test(l))
      .join('\n')
  );
}

function makeCleaner(input: PromptInput, applied: string[]) {
  return (s: string, label: string, rewrite: boolean): string => {
    if (!s || !s.trim()) return '';
    let out = s.trim();
    if (rewrite) {
      const before = out;
      out = stripFiller(out);
      if (out !== before && !applied.includes(`filler:${label}`)) applied.push(`filler:${label}`);
      if (input.caveman) {
        const beforeA = out;
        out = stripArticles(out);
        if (out !== beforeA && !applied.includes(`caveman:${label}`)) applied.push(`caveman:${label}`);
      }
      if (input.stripComments) {
        const beforeC = out;
        out = stripCodeComments(out);
        if (out !== beforeC && !applied.includes(`comments:${label}`)) applied.push(`comments:${label}`);
      }
    }
    const beforeWs = out;
    out = dedupeLines(collapseWhitespace(out));
    if (out !== beforeWs && !applied.includes(`whitespace:${label}`)) applied.push(`whitespace:${label}`);
    return out.trim();
  };
}

/**
 * Deterministic optimizer: composes context/format/prompt into a lean,
 * structured prompt. No LLM call — instant, free, predictable.
 */
export function buildPrompt(input: PromptInput): PromptResult {
  const rawConcat = [input.context, input.format, input.prompt]
    .filter((s) => s && s.trim())
    .join('\n\n');
  const tokensBefore = countTokens(rawConcat);

  const applied: string[] = [];
  const clean = makeCleaner(input, applied);

  const context = clean(input.context, 'context', true);
  // format is a literal spec (e.g. "fn(): title / small desc") — never reword it
  const format = clean(input.format, 'format', false);
  const prompt = clean(input.prompt, 'prompt', true);

  const sections: string[] = [];
  if (context) sections.push(`Task: ${context}`);
  if (format) sections.push(`Output format: ${format}`);
  if (input.concise) sections.push(CONCISE_DIRECTIVE);
  if (prompt) sections.push(prompt);
  const formatted = sections.join('\n\n');

  const tokensAfter = countTokens(formatted);
  return {
    formatted,
    tokensBefore,
    tokensAfter,
    saved: Math.max(0, tokensBefore - tokensAfter),
    applied,
  };
}

/**
 * Split composition for native mode: scaffold goes into the (cacheable)
 * system prompt once; only the bare prompt travels per turn.
 */
export function buildParts(input: PromptInput): PromptParts {
  const base = buildPrompt(input);
  const clean = makeCleaner(input, base.applied);

  const context = clean(input.context, 'context', true);
  const format = clean(input.format, 'format', false);
  const sections: string[] = [];
  if (context) sections.push(`Task: ${context}`);
  if (format) sections.push(`Output format: ${format}`);
  if (input.concise) sections.push(CONCISE_DIRECTIVE);

  return {
    ...base,
    system: sections.join('\n\n'),
    userPrompt: clean(input.prompt, 'prompt', true) || base.formatted,
  };
}
