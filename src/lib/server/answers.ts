import { createHash } from "node:crypto";

/**
 * The AI's last answers, by what was asked. The same request read twice gets the same answer (and
 * the same score), not a second roll of the dice; it also saves the free AI quota. Held in memory
 * only, per server instance, for an hour; the key is a hash, so no request text is kept as a key.
 */
const HOUR = 60 * 60 * 1000;
const MAX = 300;

export function answerCache<T>(ttl = HOUR, max = MAX) {
  const store = new Map<string, { at: number; value: T }>();
  const key = (asked: string) => createHash("sha256").update(asked).digest("hex");
  return {
    get(asked: string): T | undefined {
      const k = key(asked);
      const hit = store.get(k);
      if (!hit) return undefined;
      if (Date.now() - hit.at > ttl) {
        store.delete(k);
        return undefined;
      }
      return hit.value;
    },
    set(asked: string, value: T) {
      const k = key(asked);
      store.delete(k);
      store.set(k, { at: Date.now(), value });
      // Oldest first: Map keeps insertion order.
      while (store.size > max) store.delete(store.keys().next().value!);
    },
  };
}
