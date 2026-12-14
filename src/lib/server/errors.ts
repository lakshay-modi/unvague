/**
 * What may be logged about a failed AI call: the error's name and its HTTP status, never its
 * message (the AI SDK puts the model's text, and so the client's words, in some messages).
 */
export function errorInfo(e: unknown): string {
  const name = e instanceof Error ? e.name : typeof e;
  const x = e as { statusCode?: unknown; status?: unknown; response?: { status?: unknown } } | null;
  const status = [x?.statusCode, x?.status, x?.response?.status].find((s) => typeof s === "number");
  return status ? `${name} (HTTP ${status})` : name;
}
