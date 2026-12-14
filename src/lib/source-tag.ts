import type { SourceDoc } from "./engine/types";

/** The small tag above a source: a split part is only part of the client's message, not all of it unedited. */
export function sourceTag(source: Pick<SourceDoc, "id" | "kind">): string {
  if (source.kind === "audio") return "transcript · checked by you";
  // A split part's text is a cut-down copy, its id marked "~1", "~2".
  return source.id.includes("~") ? "this part of your message" : "original · unedited";
}
