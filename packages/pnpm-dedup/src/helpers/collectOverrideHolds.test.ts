import { deepStrictEqual } from "node:assert/strict";
import { describe, it } from "node:test";
import { collectOverrideHolds } from "./collectOverrideHolds.ts";

const holdsOf = (overrides: Record<string, string>): string[] =>
  collectOverrideHolds({ lockfileVersion: "9.0", overrides }).map(
    (hold) => `${hold.packageName}@${hold.version}`,
  );

describe("collectOverrideHolds", () => {
  it("reads the package an override key targets, whatever its form", () => {
    for (const [key, packageName] of [
      ["leaf", "leaf"],
      ["@scope/leaf", "@scope/leaf"],
      ["leaf@", "leaf"],
      ["leaf@^1", "leaf"],
      ["leaf@>=1.0.0 <2.0.0", "leaf"],
      ["leaf@<1.2.3 || >2", "leaf"],
      ["@scope/leaf@~1.2.0", "@scope/leaf"],
      ["parent>leaf", "leaf"],
      ["@scope/parent>@scope/leaf", "@scope/leaf"],
      ["parent@1>leaf@^1", "leaf"],
      ["@scope/parent@>=1 <3>@scope/leaf@>1", "@scope/leaf"],
    ] as const) {
      deepStrictEqual(holdsOf({ [key]: "1.2.3" }), [`${packageName}@1.2.3`]);
    }
  });

  it("names the override it comes from", () => {
    deepStrictEqual(
      collectOverrideHolds({
        lockfileVersion: "9.0",
        overrides: { "parent>leaf": "1.2.3" },
      }),
      [
        {
          packageName: "leaf",
          version: "1.2.3",
          source: 'override "parent>leaf"',
        },
      ],
    );
  });

  it("holds the package an npm: value installs", () => {
    deepStrictEqual(
      holdsOf({ leaf: "npm:leaf@1.2.3", other: "npm:@scope/fork@2.0.0" }),
      ["leaf@1.2.3", "@scope/fork@2.0.0"],
    );
  });

  it("ignores a value that is not a version", () => {
    deepStrictEqual(
      holdsOf({
        range: "^1.2.3",
        floor: ">=1.2.3",
        removed: "-",
        linked: "link:../linked",
        git: "github:user/repo",
        tag: "latest",
      }),
      [],
    );
    deepStrictEqual(collectOverrideHolds({ lockfileVersion: "9.0" }), []);
  });
});
