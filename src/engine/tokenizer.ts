import { countTokens as gptCount } from 'gpt-tokenizer';

/**
 * Token counting via gpt-tokenizer (o200k/cl100k-family BPE, pure JS).
 * Counts are exact for GPT models and a close approximation for
 * Claude/Gemini — good enough for savings deltas, and we say so in the UI.
 */
export function countTokens(text: string): number {
  if (!text) return 0;
  try {
    return gptCount(text);
  } catch {
    // Fallback heuristic: ~4 chars/token
    return Math.ceil(text.length / 4);
  }
}
