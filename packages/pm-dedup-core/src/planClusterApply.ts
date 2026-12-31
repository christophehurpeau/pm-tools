import { posix } from "node:path";
import type {
  ClusterFix,
  ClusterHeldMember,
  ClusterHoldAlignment,
  ClusterMajorChange,
} from "./identifyLockstepClusterFixes.ts";
import { nextSelector } from "./workspaceManifest.ts";
import type { WorkspaceRangeEdit } from "./workspaceManifest.ts";

export interface PlannedManifestEdit extends WorkspaceRangeEdit {
  importerPath: string;
}

export interface PlannedOverride {
  packageName: string;
  version: string;
  // why it is proposed, for the log and for the diagnostic on a failed verify
  reason: "converge" | "reuse";
}

export interface ClusterApplyPlan {
  manifestEdits: PlannedManifestEdit[];
  overrides: PlannedOverride[];
  // a package two clusters want at different versions: the first one wins and
  // the loser is reported rather than silently dropped
  conflicts: { packageName: string; kept: string; dropped: string }[];
  // workspace changes carrying no importer reference, which cannot be applied
  unresolvableChanges: string[];
  majorChanges: ClusterMajorChange[];
  heldMembers: ClusterHeldMember[];
}

export const majorChangeWording = (
  direction: ClusterMajorChange["direction"],
): { verb: string; outcome: string } =>
  direction === "down"
    ? { verb: "downgrade", outcome: "left as is" }
    : {
        verb: "upgrade",
        outcome: "pass --dedupe-by-direct-major-bump to apply it",
      };

export const describeMajorChange = (change: ClusterMajorChange): string => {
  const { verb, outcome } = majorChangeWording(change.direction);
  return `${change.packageName} in ${change.requester}: "${change.range}" -> "${change.to}" would ${verb} a major — ${outcome}`;
};

const describeAlignment = (change: ClusterHoldAlignment): string => {
  const manifest = change.workspace
    ? posix.join(change.workspace.path, "package.json")
    : change.requester;
  return `To dedupe, set "${change.packageName}": "${change.range}" -> "${nextSelector(change.range, change.to)}" in ${manifest} (${change.direction}grade)`;
};

// One line for what the hold keeps, then one per edit only the user can decide.
export const describeHeldMember = (
  { hold, to, alignments }: ClusterHeldMember,
  indent = "    ",
): string =>
  [
    `${hold.packageName}: ${hold.source} holds it at ${hold.version}${to === null ? "" : ` — not moved to ${to}`}`,
    ...alignments.map((change) => `${indent}${describeAlignment(change)}`),
  ].join("\n");

/**
 * Turn the detector's records into the two edits every package manager
 * understands:
 *
 * - a `workspaceChanges` entry is a range the user declares, so it is edited in
 *   place in the importer's `package.json`;
 * - everything else is a transitive edge, which only an override can repoint.
 *
 * The overrides are per package name and carry no scoping: a package manager
 * whose overrides apply unconditionally (bun) has to drop the ones a third-party
 * range would reject, where one with conditional overrides (pnpm's convergence
 * overrides) can write them all and let the resolver spare the members
 * `excludedMembers` lists.
 *
 * `reuseFixes` come first: they converge on `anchor`, the version the user
 * pinned, and a pin outranks a version the detector merely computed. A package
 * manager that cannot hold a reuse without an override passes `reuse: false`,
 * so they are left out before they can outrank a convergence.
 */
export const planClusterApply = (
  fixes: ClusterFix[],
  { reuse = true }: { reuse?: boolean } = {},
): ClusterApplyPlan => {
  const manifestEdits: PlannedManifestEdit[] = [];
  const unresolvableChanges: string[] = [];
  const conflicts: ClusterApplyPlan["conflicts"] = [];
  const majorChanges: ClusterMajorChange[] = [];
  const heldMembers: ClusterHeldMember[] = [];
  const overrides = new Map<string, PlannedOverride>();

  const addOverride = (
    packageName: string,
    version: string,
    reason: PlannedOverride["reason"],
  ): void => {
    const existing = overrides.get(packageName);
    if (existing) {
      if (existing.version !== version) {
        conflicts.push({
          packageName,
          kept: existing.version,
          dropped: version,
        });
      }
      return;
    }
    overrides.set(packageName, { packageName, version, reason });
  };

  for (const fix of reuse ? fixes : []) {
    for (const reuseFix of fix.reuseFixes) {
      addOverride(reuseFix.packageName, reuseFix.to, "reuse");
    }
  }

  for (const fix of fixes) {
    majorChanges.push(...fix.majorChanges);
    heldMembers.push(...fix.heldMembers);
    if (!fix.applicable || fix.target === null) continue;

    for (const change of fix.workspaceChanges) {
      if (!change.workspace) {
        unresolvableChanges.push(
          `${change.packageName} in ${change.requester}`,
        );
        continue;
      }
      manifestEdits.push({
        importerPath: change.workspace.path,
        depType: change.workspace.depType,
        packageName: change.packageName,
        range: change.range,
        to: change.to,
      });
    }

    for (const member of [...fix.convergentMembers, ...fix.reResolutionSet]) {
      addOverride(member, fix.target, "converge");
    }
  }

  return {
    manifestEdits,
    overrides: [...overrides.values()].toSorted((a, b) =>
      a.packageName.localeCompare(b.packageName),
    ),
    conflicts,
    unresolvableChanges,
    majorChanges,
    heldMembers,
  };
};
