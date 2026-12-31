import { describe, expect, it } from "bun:test";
import type {
  ClusterDependentsMap,
  ClusterFix,
  ClusterMembersMap,
  ClusterWorkspaceRef,
  IdentifyLockstepClusterFixesOptions,
} from "./identifyLockstepClusterFixes.ts";
import { identifyLockstepClusterFixes } from "./identifyLockstepClusterFixes.ts";

// A family published in lockstep: `root` is requested from outside and resolved
// high, `leaf` is duplicated because of it.
const members: ClusterMembersMap = {
  root: { npmVersions: ["2.0.0"], resolutionCount: 1 },
  leaf: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
};

const dependents = (
  entries: [
    string,
    {
      requester: string;
      requesterName?: string;
      range: string;
      isAlias?: boolean;
      resolvedVersion?: string;
      workspace?: ClusterWorkspaceRef;
    }[],
  ][],
): ClusterDependentsMap =>
  new Map(
    entries.map(([name, list]) => [
      name,
      list.map((dependent) => ({
        requester: dependent.requester,
        requesterName: dependent.requesterName,
        range: dependent.range,
        isAlias: dependent.isAlias,
        resolvedVersion: dependent.resolvedVersion,
        workspace: dependent.workspace,
      })),
    ]),
  );

const fixFor = (dependentsMap: ClusterDependentsMap, map = members) =>
  identifyLockstepClusterFixes([["leaf", "root"]], map, dependentsMap)[0]!;

describe("identifyLockstepClusterFixes", () => {
  it("collapses the duplicate onto the version its external range still accepts", () => {
    const fix = fixFor(
      dependents([
        [
          "root",
          [
            {
              requester: "outside@1",
              requesterName: "outside",
              range: "^1.0.0",
            },
          ],
        ],
        [
          "leaf",
          [
            // derived internal pin: discarded, it only exists because
            // root@2.0.0 did
            { requester: "root@2.0.0", requesterName: "root", range: "2.0.0" },
            // the real reason leaf@1.0.0 is installed
            { requester: "old@1", requesterName: "old", range: "^1.0.0" },
          ],
        ],
      ]),
    );

    expect(fix.target).toBe("1.0.0");
    expect(fix.direction).toBe("down");
    expect(fix.duplicatedMembers).toEqual(["leaf"]);
    expect(fix.convergentMembers).toEqual(["leaf"]);
    expect(fix.excludedMembers).toEqual([]);
    expect(fix.externalConstraints).toEqual([
      {
        requester: "old@1",
        requesterName: "old",
        packageName: "leaf",
        range: "^1.0.0",
      },
      {
        requester: "outside@1",
        requesterName: "outside",
        packageName: "root",
        range: "^1.0.0",
      },
    ]);
    // root carries the external dependent and has no 1.0.0 installed
    expect(fix.reResolutionSet).toEqual(["root"]);
    expect(fix.needsRoundTrip).toBe(true);
    expect(fix.applicable).toBe(true);
  });

  it("treats an exact workspace pin as binding, never as an edit to propose", () => {
    const fix = fixFor(
      dependents([
        [
          "leaf",
          [
            {
              requester: "package.json",
              range: "1.0.0",
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
          ],
        ],
      ]),
    );

    // the pin is a decision: 2.0.0 is off the table for leaf, and 1.0.0 cannot
    // collapse either because root@2.0.0 is not asked to move by anyone
    expect(fix.workspaceChanges).toEqual([]);
    expect(fix.target).toBe("1.0.0");
    expect(fix.convergentMembers).toEqual(["leaf"]);
  });

  it("repoints an open range that ignored the pinned version", () => {
    const fix = fixFor(
      dependents([
        [
          "leaf",
          [
            {
              requester: "package.json",
              range: "1.0.0",
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
            {
              requester: "plugin@1",
              requesterName: "plugin",
              range: "*",
              resolvedVersion: "2.0.0",
            },
          ],
        ],
      ]),
    );

    expect(fix.anchor).toBe("1.0.0");
    expect(fix.reuseFixes).toEqual([
      {
        requester: "plugin@1",
        requesterName: "plugin",
        packageName: "leaf",
        range: "*",
        from: "2.0.0",
        to: "1.0.0",
      },
    ]);
  });

  it("excludes the member a third-party range rejects, keeping the rest", () => {
    const fix = identifyLockstepClusterFixes(
      [["other", "leaf", "root"]],
      {
        ...members,
        other: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
      },
      dependents([
        [
          "leaf",
          [{ requester: "user@1", requesterName: "user", range: "^2.0.0" }],
        ],
        [
          "other",
          [{ requester: "pinner@1", requesterName: "pinner", range: "~1.0.0" }],
        ],
      ]),
    )[0]!;

    expect(fix.target).toBe("2.0.0");
    expect(fix.convergentMembers).toEqual(["leaf"]);
    expect(fix.excludedMembers).toEqual([
      {
        packageName: "other",
        blockedBy: [
          {
            requester: "pinner@1",
            requesterName: "pinner",
            packageName: "other",
            range: "~1.0.0",
          },
        ],
      },
    ]);
    expect(fix.applicable).toBe(true);
  });

  it("does not collapse a member an unmovable sibling pins elsewhere", () => {
    // `root` cannot leave 2.0.0 (exact third-party pin), and it requests leaf at
    // 2.0.0, so leaf's 1.0.0 copy cannot be collapsed onto 2.0.0 either.
    const fix = fixFor(
      dependents([
        [
          "root",
          [
            {
              requester: "outside@1",
              requesterName: "outside",
              range: "2.0.0",
            },
          ],
        ],
        [
          "leaf",
          [
            { requester: "root@2.0.0", requesterName: "root", range: "2.0.0" },
            { requester: "old@1", requesterName: "old", range: "1.0.0" },
          ],
        ],
      ]),
    );

    expect(fix.applicable).toBe(false);
    expect(fix.target).toBeNull();
    expect(fix.direction).toBe("none");
    expect(fix.convergentMembers).toEqual([]);
  });

  it("never targets a version the duplicated member does not carry", () => {
    const fix = fixFor(dependents([["leaf", []]]), {
      root: { npmVersions: ["3.0.0"], resolutionCount: 1 },
      leaf: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
    });

    // 3.0.0 is installed for root only: copying it over leaf is impossible
    expect(fix.target).toBe("2.0.0");
    expect(fix.direction).toBe("up");
  });

  // `other` is exactly pinned at 2.0.0 by a third party and requests leaf at
  // 2.0.0, so 1.0.0 collapses nothing; the workspace's own `~1.0.0` on leaf is
  // the only thing standing between the family and 2.0.0.
  const pinChangeFix = (options?: IdentifyLockstepClusterFixesOptions) =>
    identifyLockstepClusterFixes(
      [["leaf", "other"]],
      {
        leaf: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
        other: { npmVersions: ["2.0.0"], resolutionCount: 1 },
      },
      dependents([
        [
          "leaf",
          [
            {
              requester: "package.json",
              range: "~1.0.0",
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
            {
              requester: "other@2.0.0",
              requesterName: "other",
              range: "2.0.0",
            },
          ],
        ],
        [
          "other",
          [{ requester: "app@1", requesterName: "app", range: "2.0.0" }],
        ],
      ]),
      options,
    )[0]!;

  it("proposes the pin change only when nothing else deduplicates", () => {
    const fix = pinChangeFix({ dedupeByDirectMajorBump: true });

    expect(fix.target).toBe("2.0.0");
    expect(fix.convergentMembers).toEqual(["leaf"]);
    expect(
      fix.workspaceChanges.map((change) => `${change.range} -> ${change.to}`),
    ).toEqual(["~1.0.0 -> 2.0.0"]);
    expect(fix.majorChanges).toEqual([]);
  });

  it("holds back a pin change that upgrades the user's major", () => {
    const fix = pinChangeFix();

    expect(fix.applicable).toBe(false);
    expect(fix.workspaceChanges).toEqual([]);
    expect(
      fix.majorChanges.map(
        (change) => `${change.range} -> ${change.to} ${change.direction}`,
      ),
    ).toEqual(["~1.0.0 -> 2.0.0 up"]);
  });

  // `b` converges on 0.9.0 untouched. With no policy, 1.1.0 would win (`a`'s
  // pin needs an edit either way, and it is the higher), but `a`'s pin is held
  // back from 0.9.0 as a downgrade, which `--dedupe-by-direct-major-bump` does not lift:
  // the flag keeps 0.9.0, so no upgrade is offered.
  it("reports only the upgrades the flag would apply", () => {
    const fixFor = (options?: IdentifyLockstepClusterFixesOptions) =>
      identifyLockstepClusterFixes(
        [["a", "b"]],
        {
          a: { npmVersions: ["2.1.0"], resolutionCount: 1 },
          b: { npmVersions: ["0.9.0", "1.1.0"], resolutionCount: 2 },
        },
        dependents([
          [
            "a",
            [
              {
                requester: "package.json",
                range: "2.1.0",
                resolvedVersion: "2.1.0",
                workspace: { path: "", depType: "dependencies" },
              },
            ],
          ],
          [
            "b",
            [
              {
                requester: "package.json",
                range: "^0.9.0",
                resolvedVersion: "0.9.0",
                workspace: { path: "", depType: "dependencies" },
              },
            ],
          ],
        ]),
        options,
      )[0]!;

    for (const fix of [fixFor(), fixFor({ dedupeByDirectMajorBump: true })]) {
      expect(fix.target).toBe("0.9.0");
      expect(fix.workspaceChanges).toEqual([]);
      expect(fix.majorChanges).toEqual([]);
    }
  });

  it("never proposes editing a workspace range declared under an alias key", () => {
    // Same shape as above, with the workspace declaring leaf through a key of
    // its own (`"leaf-1": "npm:leaf@~1.0.0"`). Moving that range to 2.0.0 would
    // not converge the family, it would repoint the alias at the copy it was
    // created to sit beside — so the range blocks 2.0.0 like a third party's,
    // and the cluster is reported as not dedupable.
    const fix = identifyLockstepClusterFixes(
      [["leaf", "other"]],
      {
        leaf: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
        other: { npmVersions: ["2.0.0"], resolutionCount: 1 },
      },
      dependents([
        [
          "leaf",
          [
            {
              requester: "package.json",
              range: "~1.0.0",
              isAlias: true,
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
            {
              requester: "other@2.0.0",
              requesterName: "other",
              range: "2.0.0",
            },
          ],
        ],
        [
          "other",
          [{ requester: "app@1", requesterName: "app", range: "2.0.0" }],
        ],
      ]),
    )[0]!;

    expect(fix.target).toBe(null);
    expect(fix.applicable).toBe(false);
    expect(fix.workspaceChanges).toEqual([]);
  });

  it("prefers a target that respects the workspace range over one that edits it", () => {
    // 1.0.0 collapses leaf without touching the workspace range, so the 2.0.0
    // candidate — which would need it widened — must not win.
    const fix = identifyLockstepClusterFixes(
      [["leaf", "other"]],
      {
        leaf: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
        other: { npmVersions: ["1.0.0"], resolutionCount: 1 },
      },
      dependents([
        [
          "leaf",
          [
            {
              requester: "package.json",
              range: "~1.0.0",
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
            { requester: "old@1", requesterName: "old", range: "^1.0.0" },
          ],
        ],
      ]),
    )[0]!;

    expect(fix.target).toBe("1.0.0");
    expect(fix.workspaceChanges).toEqual([]);
  });

  it("never counts on the resolver moving a member nothing pins", () => {
    // `holder` sits at 2.0.0 and pins leaf there. Its only requester asks
    // through `*`, which 2.0.0 satisfies, so the resolver keeps it: leaf cannot
    // collapse onto 1.0.0, and old's exact pin rules out 2.0.0.
    const fix = identifyLockstepClusterFixes(
      [["holder", "leaf"]],
      {
        holder: { npmVersions: ["2.0.0"], resolutionCount: 1 },
        leaf: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
      },
      dependents([
        ["holder", [{ requester: "app@1", requesterName: "app", range: "*" }]],
        [
          "leaf",
          [
            {
              requester: "holder@2.0.0",
              requesterName: "holder",
              range: "2.0.0",
            },
            { requester: "old@1", requesterName: "old", range: "1.0.0" },
          ],
        ],
      ]),
    )[0]!;

    expect(fix.applicable).toBe(false);
    expect(fix.target).toBeNull();
    expect(fix.convergentMembers).toEqual([]);
  });

  it("never repoints an open range at the pin the same fix moves", () => {
    // The metro shape: the workspace pins family at 1.0.0, a third party pulls
    // it to 2.0.0, and a plugin's `*` resolved family-config at 2.0.0 too.
    // Nothing collapses on 1.0.0, so the fix moves the pin to 2.0.0.
    const fix = identifyLockstepClusterFixes(
      [["family", "family-config"]],
      {
        family: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
        "family-config": {
          npmVersions: ["1.0.0", "2.0.0"],
          resolutionCount: 2,
        },
      },
      dependents([
        [
          "family",
          [
            {
              requester: "package.json",
              range: "1.0.0",
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
            { requester: "cli@2.0.0", requesterName: "cli", range: "^2.0.0" },
            {
              requester: "family-config@1.0.0",
              requesterName: "family-config",
              range: "1.0.0",
            },
            {
              requester: "family-config@2.0.0",
              requesterName: "family-config",
              range: "2.0.0",
            },
          ],
        ],
        [
          "family-config",
          [
            {
              requester: "plugin@1",
              requesterName: "plugin",
              range: "*",
              resolvedVersion: "2.0.0",
            },
            {
              requester: "family@1.0.0",
              requesterName: "family",
              range: "1.0.0",
            },
            {
              requester: "family@2.0.0",
              requesterName: "family",
              range: "2.0.0",
            },
          ],
        ],
      ]),
      { dedupeByDirectMajorBump: true },
    )[0]!;

    expect(fix.target).toBe("2.0.0");
    expect(
      fix.workspaceChanges.map(
        (change) => `${change.packageName} ${change.range} -> ${change.to}`,
      ),
    ).toEqual(["family 1.0.0 -> 2.0.0"]);
    // plugin already sits on the 2.0.0 the pin moves to: sending it back to
    // 1.0.0 would split the family again
    expect(fix.reuseFixes).toEqual([]);
  });

  it("proposes the pin upgrade when the family is only pulled forward", () => {
    // The shape of a metro family under a pinned metro: a third party outside
    // the cluster requires `^2.0.0`, the workspace pins 1.0.0, and every member
    // carries both. Nothing collapses on 1.0.0 (the third party rules it out),
    // so the only solution left edits the pin.
    const fix = identifyLockstepClusterFixes(
      [["family", "family-config"]],
      {
        family: { npmVersions: ["1.0.0", "2.0.0"], resolutionCount: 2 },
        "family-config": {
          npmVersions: ["1.0.0", "2.0.0"],
          resolutionCount: 2,
        },
      },
      dependents([
        [
          "family",
          [
            {
              requester: "package.json",
              range: "1.0.0",
              resolvedVersion: "1.0.0",
              workspace: { path: ".", depType: "devDependencies" },
            },
            { requester: "cli@2.0.0", requesterName: "cli", range: "^2.0.0" },
            {
              requester: "family-config@1.0.0",
              requesterName: "family-config",
              range: "1.0.0",
            },
            {
              requester: "family-config@2.0.0",
              requesterName: "family-config",
              range: "2.0.0",
            },
          ],
        ],
        [
          "family-config",
          [
            { requester: "plugin@1", requesterName: "plugin", range: "*" },
            {
              requester: "family@1.0.0",
              requesterName: "family",
              range: "1.0.0",
            },
            {
              requester: "family@2.0.0",
              requesterName: "family",
              range: "2.0.0",
            },
          ],
        ],
      ]),
      { dedupeByDirectMajorBump: true },
    )[0]!;

    expect(fix.target).toBe("2.0.0");
    expect(fix.direction).toBe("up");
    expect(fix.convergentMembers).toEqual(["family", "family-config"]);
    expect(fix.driverMembers).toEqual(["family"]);
    expect(
      fix.workspaceChanges.map(
        (change) => `${change.packageName} ${change.range} -> ${change.to}`,
      ),
    ).toEqual(["family 1.0.0 -> 2.0.0"]);
  });

  it("plans no commitlint downgrade the family's own ranges reject", () => {
    // alouette: @pob/root pins @commitlint/types at 21.0.1 while
    // @commitlint/lint's `^21.0.2` ranges resolved is-ignored, parse and rules
    // at 21.1.0, which require `^21.1.0` of it
    const [fix] = identifyLockstepClusterFixes(
      [
        [
          "@commitlint/ensure",
          "@commitlint/is-ignored",
          "@commitlint/parse",
          "@commitlint/rules",
          "@commitlint/types",
        ],
      ],
      {
        "@commitlint/ensure": { npmVersions: ["21.1.0"], resolutionCount: 1 },
        "@commitlint/is-ignored": {
          npmVersions: ["21.1.0"],
          resolutionCount: 1,
        },
        "@commitlint/parse": { npmVersions: ["21.1.0"], resolutionCount: 1 },
        "@commitlint/rules": { npmVersions: ["21.1.0"], resolutionCount: 1 },
        "@commitlint/types": {
          npmVersions: ["21.0.1", "21.1.0"],
          resolutionCount: 2,
        },
      },
      dependents([
        [
          "@commitlint/types",
          [
            {
              requester: "@commitlint/ensure@21.1.0",
              requesterName: "@commitlint/ensure",
              range: "^21.1.0",
            },
            {
              requester: "@commitlint/is-ignored@21.1.0",
              requesterName: "@commitlint/is-ignored",
              range: "^21.1.0",
            },
            {
              requester: "@commitlint/parse@21.1.0",
              requesterName: "@commitlint/parse",
              range: "^21.1.0",
            },
            {
              requester: "@commitlint/rules@21.1.0",
              requesterName: "@commitlint/rules",
              range: "^21.1.0",
            },
            {
              requester: "@commitlint/format@21.0.1",
              requesterName: "@commitlint/format",
              range: "^21.0.1",
            },
            {
              requester: "@commitlint/lint@21.0.2",
              requesterName: "@commitlint/lint",
              range: "^21.0.1",
            },
            {
              requester: "@pob/root@27.11.0",
              requesterName: "@pob/root",
              range: "21.0.1",
            },
          ],
        ],
        [
          "@commitlint/ensure",
          [
            {
              requester: "@commitlint/rules@21.1.0",
              requesterName: "@commitlint/rules",
              range: "^21.1.0",
            },
          ],
        ],
        ...(
          [
            "@commitlint/is-ignored",
            "@commitlint/parse",
            "@commitlint/rules",
          ] as const
        ).map(
          (member) =>
            [
              member,
              [
                {
                  requester: "@commitlint/lint@21.0.2",
                  requesterName: "@commitlint/lint",
                  range: "^21.0.2",
                },
              ],
            ] as [
              string,
              { requester: string; requesterName: string; range: string }[],
            ],
        ),
      ]),
    );

    // the resolver keeps the three 21.1.0 members, whose `^21.1.0` rules out
    // 21.0.1, and @pob/root's exact pin rules out 21.1.0: nothing to plan
    expect(fix!.applicable).toBe(false);
    expect(fix!.target).toBeNull();
    expect(fix!.convergentMembers).toEqual([]);
  });

  it("never re-resolves a member an excluded sibling still pins elsewhere", () => {
    const familyMembers: ClusterMembersMap = {
      a: { npmVersions: ["8.63.0", "8.65.0"], resolutionCount: 2 },
      b: { npmVersions: ["8.63.0", "8.65.0"], resolutionCount: 2 },
      e: { npmVersions: ["8.63.0", "8.65.0"], resolutionCount: 2 },
      x: { npmVersions: ["8.65.0"], resolutionCount: 1 },
    };
    const [fix] = identifyLockstepClusterFixes(
      [["a", "b", "e", "x"]],
      familyMembers,
      dependents([
        [
          "a",
          [
            { requester: "old@1", requesterName: "old", range: "^8.63.0" },
            { requester: "x@8.65.0", requesterName: "x", range: "^8.63.0" },
          ],
        ],
        [
          "b",
          [
            { requester: "bpin@1", requesterName: "bpin", range: "8.63.0" },
            { requester: "bnew@1", requesterName: "bnew", range: "^8.63.0" },
          ],
        ],
        [
          "e",
          [
            {
              requester: "pinner@1",
              requesterName: "pinner",
              range: "^8.65.0",
            },
            { requester: "old2@1", requesterName: "old2", range: "8.63.0" },
          ],
        ],
        [
          "x",
          [
            { requester: "e@8.65.0", requesterName: "e", range: "8.65.0" },
            { requester: "app@1", requesterName: "app", range: "^8.63.0" },
          ],
        ],
      ]),
    );

    expect(fix!.target).toBe("8.63.0");
    expect(fix!.convergentMembers).toEqual(["a", "b"]);
    expect(
      fix!.excludedMembers.map((excluded) => excluded.packageName),
    ).toEqual(["e"]);
    // e stays on 8.65.0 and keeps pinning x there: moving x's other edges to
    // 8.63.0 would only add a second x
    expect(fix!.reResolutionSet).toEqual([]);
  });

  // 1stG/configs (#182): the workspace asks markuplint, @markuplint/vue-spec at
  // `^5.0.0`; eslint-plugin-markup's `^4.12.0` keeps markuplint@4, whose exact
  // pins keep the 4.x internals. Nothing converges on 5.x, so 4.x wins as the
  // last resort. Spec carries no 4.x and npm publishes no
  // @markuplint/vue-spec@4.18.3: editing its range fails the install.
  const markuplintShapeFix = (
    {
      low,
      high,
      userRange,
      pluginRange,
    }: {
      low: string;
      high: string;
      userRange: string;
      pluginRange: string;
    },
    options?: IdentifyLockstepClusterFixesOptions,
  ) =>
    identifyLockstepClusterFixes(
      [["family", "family-core", "family-spec"]],
      {
        family: { npmVersions: [low, high], resolutionCount: 2 },
        "family-core": { npmVersions: [low, high], resolutionCount: 2 },
        "family-spec": { npmVersions: [high], resolutionCount: 1 },
      },
      dependents([
        [
          "family",
          [
            {
              requester: "package.json",
              range: userRange,
              resolvedVersion: high,
              workspace: { path: "", depType: "devDependencies" },
            },
            {
              requester: `plugin@${low}`,
              requesterName: "plugin",
              range: pluginRange,
              resolvedVersion: low,
            },
          ],
        ],
        [
          "family-core",
          [
            {
              requester: `family@${low}`,
              requesterName: "family",
              range: low,
            },
            {
              requester: `family@${high}`,
              requesterName: "family",
              range: high,
            },
          ],
        ],
        [
          "family-spec",
          [
            {
              requester: "packages/config",
              range: userRange,
              resolvedVersion: high,
              workspace: { path: "packages/config", depType: "dependencies" },
            },
          ],
        ],
      ]),
      options,
    )[0]!;

  it("never edits the workspace range of a member the fix does not converge", () => {
    const fix = markuplintShapeFix({
      low: "2.0.0",
      high: "2.1.0",
      userRange: "^2.1.0",
      pluginRange: "~2.0.0",
    });

    expect(fix.target).toBe("2.0.0");
    expect(fix.direction).toBe("down");
    expect(fix.convergentMembers).toEqual(["family", "family-core"]);
    expect(
      fix.workspaceChanges.map(
        (change) => `${change.packageName} ${change.range} -> ${change.to}`,
      ),
    ).toEqual(["family ^2.1.0 -> 2.0.0"]);
    expect(fix.majorChanges).toEqual([]);
  });

  it("holds back a downgrade of the user's major, reporting it", () => {
    const fix = markuplintShapeFix({
      low: "1.0.0",
      high: "2.0.0",
      userRange: "^2.0.0",
      pluginRange: "^1.0.0",
    });

    expect(fix.applicable).toBe(false);
    expect(fix.workspaceChanges).toEqual([]);
    expect(
      fix.majorChanges.map(
        (change) =>
          `${change.packageName} ${change.range} -> ${change.to} ${change.direction}`,
      ),
    ).toEqual(["family ^2.0.0 -> 1.0.0 down"]);
  });

  it("holds back a downgrade even when upgrades are allowed", () => {
    const fix = markuplintShapeFix(
      {
        low: "1.0.0",
        high: "2.0.0",
        userRange: "^2.0.0",
        pluginRange: "^1.0.0",
      },
      { dedupeByDirectMajorBump: true },
    );

    expect(fix.applicable).toBe(false);
    expect(fix.majorChanges.map((change) => change.direction)).toEqual([
      "down",
    ]);
  });

  it("treats a 0.x minor as a major, as a caret range does", () => {
    // the metro shape: the workspace pins 0.84.5, a third party pulls 0.87.0
    const fix = identifyLockstepClusterFixes(
      [["metro", "metro-config"]],
      {
        metro: { npmVersions: ["0.84.5", "0.87.0"], resolutionCount: 2 },
        "metro-config": {
          npmVersions: ["0.84.5", "0.87.0"],
          resolutionCount: 2,
        },
      },
      dependents([
        [
          "metro",
          [
            {
              requester: "package.json",
              range: "0.84.5",
              resolvedVersion: "0.84.5",
              workspace: { path: "", depType: "devDependencies" },
            },
            { requester: "rn@1", requesterName: "rn", range: "^0.87.0" },
          ],
        ],
        [
          "metro-config",
          [
            {
              requester: "metro@0.84.5",
              requesterName: "metro",
              range: "0.84.5",
            },
            {
              requester: "metro@0.87.0",
              requesterName: "metro",
              range: "0.87.0",
            },
          ],
        ],
      ]),
    )[0]!;

    expect(fix.applicable).toBe(false);
    expect(
      fix.majorChanges.map(
        (change) => `${change.range} -> ${change.to} ${change.direction}`,
      ),
    ).toEqual(["0.84.5 -> 0.87.0 up"]);
  });

  // `app` pins native 1.30.1 and `tool` holds 1.33.0: the family only converges
  // by editing the pin
  const nativeFix = (options?: IdentifyLockstepClusterFixesOptions) =>
    identifyLockstepClusterFixes(
      [["native", "native-darwin", "native-types"]],
      {
        native: { npmVersions: ["1.30.1", "1.33.0"], resolutionCount: 2 },
        "native-darwin": {
          npmVersions: ["1.30.1", "1.33.0"],
          resolutionCount: 2,
        },
        "native-types": {
          npmVersions: ["1.30.1", "1.33.0"],
          resolutionCount: 2,
        },
      },
      dependents([
        [
          "native",
          [
            {
              requester: "app in dependencies",
              range: "1.30.1",
              resolvedVersion: "1.30.1",
              workspace: { path: "app", depType: "dependencies" },
            },
            {
              requester: "bundler@1.0.0",
              requesterName: "bundler",
              range: "^1.30.1",
              resolvedVersion: "1.30.1",
            },
            {
              requester: "tool@1.0.0",
              requesterName: "tool",
              range: "^1.33.0",
              resolvedVersion: "1.33.0",
            },
          ],
        ],
        [
          "native-darwin",
          [
            {
              requester: "native@1.30.1",
              requesterName: "native",
              range: "1.30.1",
            },
            {
              requester: "native@1.33.0",
              requesterName: "native",
              range: "1.33.0",
            },
          ],
        ],
        [
          "native-types",
          [
            {
              requester: "bundler@1.0.0",
              requesterName: "bundler",
              range: "^1.30.1",
              resolvedVersion: "1.30.1",
            },
            {
              requester: "tool@1.0.0",
              requesterName: "tool",
              range: "^1.33.0",
              resolvedVersion: "1.33.0",
            },
          ],
        ],
      ]),
      options,
    )[0]!;
  const nativeHold = {
    packageName: "native",
    version: "1.30.1",
    source: 'override "bundler>native"',
  };

  it("proposes editing an exact pin nothing holds", () => {
    const fix = nativeFix();

    expect(fix.target).toBe("1.33.0");
    expect(fix.convergentMembers).toEqual([
      "native",
      "native-darwin",
      "native-types",
    ]);
    expect(
      fix.workspaceChanges.map((change) => `${change.range} -> ${change.to}`),
    ).toEqual(["1.30.1 -> 1.33.0"]);
    expect(fix.heldMembers).toEqual([]);
  });

  it("keeps a held version, and the siblings it pins, out of the convergence", () => {
    const fix = nativeFix({ holds: [nativeHold] });

    expect(fix.workspaceChanges).toEqual([]);
    // nothing pins native-types to the held copy: it still converges
    expect(fix.target).toBe("1.33.0");
    expect(fix.convergentMembers).toEqual(["native-types"]);
    expect(fix.reResolutionSet).toEqual([]);
    expect(fix.excludedMembers.map((member) => member.packageName)).toEqual([
      "native",
      "native-darwin",
    ]);
    expect(
      fix.heldMembers.map(({ hold, to, workspaceChanges }) => ({
        hold,
        to,
        edits: workspaceChanges.map((change) => change.requester),
      })),
    ).toEqual([
      { hold: nativeHold, to: "1.33.0", edits: ["app in dependencies"] },
    ]);
  });

  it("ignores a hold on a version that is not installed", () => {
    const fix = nativeFix({ holds: [{ ...nativeHold, version: "1.29.0" }] });

    expect(fix.convergentMembers).toHaveLength(3);
    expect(fix.workspaceChanges).toHaveLength(1);
    expect(fix.heldMembers).toEqual([]);
  });

  const alignmentsOf = (fix: ClusterFix): string[] =>
    fix.heldMembers.flatMap(({ alignments }) =>
      alignments.map(
        (change) => `${change.range} -> ${change.to} ${change.direction}`,
      ),
    );

  it("suggests, without planning it, raising a pin to the held version", () => {
    const fix = nativeFix({ holds: [{ ...nativeHold, version: "1.33.0" }] });

    expect(fix.workspaceChanges).toEqual([]);
    expect(fix.convergentMembers).toEqual(["native-types"]);
    expect(fix.heldMembers.map(({ to }) => to)).toEqual([null]);
    expect(alignmentsOf(fix)).toEqual(["1.30.1 -> 1.33.0 up"]);
  });

  // the hold is there for `bundler`; `app` is on 1.33.0 by its own choice
  const nativeAppFix = (range: string, resolvedVersion = "1.33.0") =>
    identifyLockstepClusterFixes(
      [["native", "native-darwin"]],
      {
        native: {
          npmVersions: ["1.30.1", resolvedVersion],
          resolutionCount: 2,
        },
        "native-darwin": {
          npmVersions: ["1.30.1", resolvedVersion],
          resolutionCount: 2,
        },
      },
      dependents([
        [
          "native",
          [
            {
              requester: "app in dependencies",
              range,
              resolvedVersion,
              workspace: { path: "app", depType: "dependencies" },
            },
            {
              requester: "bundler@1.0.0",
              requesterName: "bundler",
              range: "^1.30.1",
              resolvedVersion: "1.30.1",
            },
          ],
        ],
        [
          "native-darwin",
          ["1.30.1", resolvedVersion].map((version) => ({
            requester: `native@${version}`,
            requesterName: "native",
            range: version,
          })),
        ],
      ]),
      { holds: [nativeHold] },
    )[0]!;

  it("never lowers the user's own range to a version held for another requester", () => {
    for (const range of ["1.33.0", "^1.33.0"]) {
      const fix = nativeAppFix(range);

      expect(fix.applicable).toBe(false);
      expect(fix.workspaceChanges).toEqual([]);
      expect(fix.heldMembers.map(({ to }) => to)).toEqual(["1.33.0"]);
      expect(alignmentsOf(fix)).toEqual([`${range} -> 1.30.1 down`]);
    }
  });

  it("suggests an alignment across a major once, and not as a major change", () => {
    const fix = nativeAppFix("2.0.0", "2.0.0");

    expect(fix.workspaceChanges).toEqual([]);
    expect(fix.majorChanges).toEqual([]);
    expect(alignmentsOf(fix)).toEqual(["2.0.0 -> 1.30.1 down"]);
  });

  it("still merges onto the held version when the user's range accepts it", () => {
    const fix = nativeAppFix("^1.30.0");

    expect(fix.target).toBe("1.30.1");
    expect(fix.convergentMembers).toEqual(["native", "native-darwin"]);
    expect(fix.workspaceChanges).toEqual([]);
    expect(alignmentsOf(fix)).toEqual([]);
  });

  it("does not offer the major upgrade of a held version", () => {
    const hold = { packageName: "leaf", version: "1.0.0", source: "override" };

    expect(pinChangeFix({ holds: [hold] }).majorChanges).toEqual([]);
    const allowed = pinChangeFix({
      holds: [hold],
      dedupeByDirectMajorBump: true,
    });
    expect(allowed.workspaceChanges).toEqual([]);
    expect(allowed.heldMembers.map(({ to }) => to)).toEqual(["2.0.0"]);
  });

  it("never repoints an open range away from a held version", () => {
    const fixWith = (holds: IdentifyLockstepClusterFixesOptions["holds"]) =>
      identifyLockstepClusterFixes(
        [["leaf"]],
        { leaf: { npmVersions: ["1.0.0", "1.1.0"], resolutionCount: 2 } },
        dependents([
          [
            "leaf",
            [
              {
                requester: "package.json",
                range: "1.1.0",
                resolvedVersion: "1.1.0",
              },
              {
                requester: "plugin@1",
                requesterName: "plugin",
                range: "*",
                resolvedVersion: "1.0.0",
              },
            ],
          ],
        ]),
        { holds },
      )[0]!;

    expect(fixWith([]).reuseFixes).toHaveLength(1);
    expect(
      fixWith([
        {
          packageName: "leaf",
          version: "1.0.0",
          source: 'override "plugin>leaf"',
        },
      ]).reuseFixes,
    ).toEqual([]);
  });

  it("skips a cluster with no duplicated member", () => {
    expect(
      identifyLockstepClusterFixes(
        [["a", "b"]],
        {
          a: { npmVersions: ["1.0.0"], resolutionCount: 1 },
          b: { npmVersions: ["1.0.0"], resolutionCount: 1 },
        },
        new Map(),
      ),
    ).toEqual([]);
  });
});
