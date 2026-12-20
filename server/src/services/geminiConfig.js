/** Models to try when GEMINI_MODEL is unset or returns 404. */
const GEMINI_MODEL_FALLBACKS = [
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-2.5-flash',
];

export function resolveGeminiModel() {
  return process.env.GEMINI_MODEL || GEMINI_MODEL_FALLBACKS[0];
}

export function geminiModelCandidates() {
  const primary = (process.env.GEMINI_MODEL || '').trim();
  const list = primary ? [primary, ...GEMINI_MODEL_FALLBACKS] : [...GEMINI_MODEL_FALLBACKS];
  return [...new Set(list.filter(Boolean))];
}