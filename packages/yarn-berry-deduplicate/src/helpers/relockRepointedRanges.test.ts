import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { describe, it } from "node:test";
import { relockRepointedRanges } from "./relockRepointedRanges.ts";
import { packageEntries, parseYarnLock } from "./syml.ts";

// what yarn writes for the `e2e-locked-family` fixture once both packages are
// resolved to 8.40.0: `b` still declares `^8.40.0`, which no key lists
const lockedWithResolutions = parseYarnLock(`__metadata:
  version: 8
  cacheKey: 10c0

"@typescript-eslint/types@npm:8.40.0":
  version: 8.40.0
  resolution: "@typescript-eslint/types@npm:8.40.0"
  languageName: node
  linkType: hard

"@typescript-eslint/visitor-keys@npm:8.40.0":
  version: 8.40.0
  resolution: "@typescript-eslint/visitor-keys@npm:8.40.0"
  dependencies:
    "@typescript-eslint/types": "npm:8.40.0"
    eslint-visitor-keys: "npm:^4.2.1"
  languageName: node
  linkType: hard

"a@workspace:packages/a":
  version: 0.0.0-use.local
  resolution: "a@workspace:packages/a"
  dependencies:
    "@typescript-eslint/visitor-keys": "npm:8.40.0"
  languageName: unknown
  linkType: soft

"b@workspace:packages/b":
  version: 0.0.0-use.local
  resolution: "b@workspace:packages/b"
  dependencies:
    "@typescript-eslint/types": "npm:^8.40.0"
    "@typescript-eslint/visitor-keys": "npm:^8.40.0"
    eslint-visitor-keys: "npm:^5.0.0"
  languageName: unknown
  linkType: soft

"eslint-visitor-keys@npm:^4.2.1":
  version: 4.2.1
  resolution: "eslint-visitor-keys@npm:4.2.1"
  languageName: node
  linkType: hard
`);

const keysOf = (
  entries: ReturnType<typeof relockRepointedRanges>["entries"],
): string[] => packageEntries(entries).map(([entryKey]) => entryKey);

describe("relockRepointedRanges", () => {
  it("locks the declared ranges on the version the resolutions chose", () => {
    const { entries, relocked } = relockRepointedRanges(lockedWithResolutions, [
      { packageName: "@typescript-eslint/types", version: "8.40.0" },
      { packageName: "@typescript-eslint/visitor-keys", version: "8.40.0" },
    ]);

    deepStrictEqual(relocked.toSorted(), [
      "@typescript-eslint/types@npm:^8.40.0",
      "@typescript-eslint/visitor-keys@npm:^8.40.0",
    ]);
    deepStrictEqual(keysOf(entries), [
      "@typescript-eslint/types@npm:8.40.0, @typescript-eslint/types@npm:^8.40.0",
      "@typescript-eslint/visitor-keys@npm:8.40.0, @typescript-eslint/visitor-keys@npm:^8.40.0",
      "a@workspace:packages/a",
      "b@workspace:packages/b",
      "eslint-visitor-keys@npm:^4.2.1",
    ]);
  });

  it("leaves a range that rejects the version for yarn to resolve again", () => {
    const { entries, relocked } = relockRepointedRanges(lockedWithResolutions, [
      { packageName: "eslint-visitor-keys", version: "4.2.1" },
    ]);

    deepStrictEqual(relocked, []);
    strictEqual(entries, lockedWithResolutions);
  });

  it("touches nothing for a package no resolution named", () => {
    const { entries, relocked } = relockRepointedRanges(lockedWithResolutions, [
      { packageName: "@typescript-eslint/types", version: "8.41.0" },
    ]);

    deepStrictEqual(relocked, []);
    strictEqual(entries, lockedWithResolutions);
  });
});
