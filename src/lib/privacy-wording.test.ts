/** The privacy pages say exactly what the server keeps: nothing on disk or in a database, and the AI's answer in memory for up to an hour. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const page = (p: string) => readFileSync(join(__dirname, "../app", p, "page.tsx"), "utf8").replace(/\s+/g, " ");

describe("privacy wording", () => {
  for (const p of ["trust", "how"]) {
    it(`${p}: no database, nothing on disk, the AI's answer in server memory for up to an hour`, () => {
      const text = page(p);
      expect(text).toMatch(/no database/i);
      expect(text).toMatch(/nothing is (?:stored|saved|written) on disk or in a database/i);
      expect(text).toMatch(/server memory for up to an hour/i);
      expect(text).not.toMatch(/does not store your client’s messages on any server|does not log or store request text/i);
    });
  }
});
