import semver from "semver";

// Where a workspace requester declares the range, for appliers that have to
// edit it back. Only set for importer (workspace) dependents.
export interface ClusterWorkspaceRef {
  path: string;
  depType: string;
}

export interface ClusterExternalConstraint {
  // display key of the requester
  requester: string;
  // npm name of the requester, or undefined for a workspace/importer requester
  requesterName: string | undefined;
  packageName: string;
  range: string;
  // the requester declares the package under a key naming another package, which
  // some package managers' overrides cannot repoint
  isAlias?: boolean;
  // version this requester actually got, when the lockfile records it
  resolvedVersion?: string;
  workspace?: ClusterWorkspaceRef;
}

// A workspace pin that has to be edited for the cluster to converge.
export interface ClusterWorkspaceChange extends ClusterExternalConstraint {
  to: string;
}

// A workspace edit that would move the user's own range to another major, held
// back from the fix: a dedupe does not get to undo, or make, a major upgrade.
export interface ClusterMajorChange extends ClusterWorkspaceChange {
  direction: "down" | "up";
}

// A version the user holds a package at by a decision of its own (an override),
// which a dedupe must not undo.
export interface ClusterVersionHold {
  packageName: string;
  version: string;
  // where the hold is written, as the reports name it
  source: string;
}

// An edit to the user's own range that would let a held member converge on the
// held version. Moving a declaration to a version chosen for another requester
// is the user's call, so it is only ever suggested.
export interface ClusterHoldAlignment extends ClusterWorkspaceChange {
  direction: "down" | "up";
}

export interface ClusterHeldMember {
  hold: ClusterVersionHold;
  // where the member would have moved without the hold, null if it would not
  to: string | null;
  // edits that would dedupe the member onto the held version
  alignments: ClusterHoldAlignment[];
  // the workspace ranges that move would have edited
  workspaceChanges: ClusterWorkspaceChange[];
}

export interface IdentifyLockstepClusterFixesOptions {
  // binds like a third-party range, as long as the held version is installed
  holds?: ClusterVersionHold[];
  // lets an upgrade of the user's major through; a downgrade never is
  dedupeByDirectMajorBump?: boolean;
}

// A member kept out of the convergence by one of its own third-party
// constraints; its duplicate survives the fix.
export interface ClusterExcludedMember {
  packageName: string;
  blockedBy: ClusterExternalConstraint[];
}

// One cluster member, reduced to what target selection needs.
export interface ClusterMember {
  npmVersions: string[];
  resolutionCount: number;
}

// name -> installed state. Package-manager packages adapt their own lockfile
// model into this neutral shape.
export type ClusterMembersMap = Record<string, ClusterMember>;

export interface ClusterDependent {
  requester: string;
  requesterName: string | undefined;
  range: string;
  // see `ClusterExternalConstraint.isAlias`
  isAlias?: boolean;
  workspace?: ClusterWorkspaceRef;
  // version this requester actually got, when the lockfile records it
  resolvedVersion?: string;
  // see `ResolutionDependent.nonSemver`: reported, never weighed
  nonSemver?: boolean;
}

export type ClusterDependentsMap = Map<string, ClusterDependent[]>;

// An open range that resolved away from the version the workspace pins the
// family at, although the range accepts it. Nothing to collapse — both copies
// have other dependents — but the requester is using a different copy than the
// workspace does, which for a plugin of the pinned package is a mismatch.
export interface ClusterReuseFix {
  requester: string;
  requesterName: string;
  packageName: string;
  range: string;
  from: string;
  to: string;
}

// What a member currently has installed. `nonNpmCount` is how many of its
// resolutions are not npm ones (git, file, …), which carry no comparable
// version but still exist in the tree.
export interface ClusterMemberVersions {
  versions: string[];
  nonNpmCount: number;
}

export interface ClusterFix {
  members: string[];
  duplicatedMembers: string[];
  // installed versions per member, for display
  memberVersions: Record<string, ClusterMemberVersions>;
  // null when no candidate version lets any duplicated member converge
  target: string | null;
  // how the members that move reach the target; "same" when nothing moves
  direction: "down" | "none" | "same" | "up";
  // duplicated members that do converge on the target
  convergentMembers: string[];
  // the convergent members a real constraint applies to. The rest are dragged
  // along by an open range (`*`) or by a sibling's pin: they carry no decision
  // of their own and follow whatever these resolve to
  driverMembers: string[];
  // members whose own third-party constraints reject the target: they keep
  // their resolutions, and their duplicates with them
  excludedMembers: ClusterExcludedMember[];
  // exact version a workspace pin fixes the family at, if any. It anchors
  // `reuseFixes`; it does not make the pin immutable — see `workspaceChanges`
  anchor: string | null;
  // open ranges that could have reused the anchored version and did not
  reuseFixes: ClusterReuseFix[];
  // workspace ranges to edit before installing, exact pins included: a pin is a
  // decision, so it is a last resort (see `betterCandidate`), not immutable. A
  // declaration made through an alias key is the exception — it binds
  workspaceChanges: ClusterWorkspaceChange[];
  // edits the fix needs and does not get, because they cross the user's major:
  // reported, never applied
  majorChanges: ClusterMajorChange[];
  // members a hold keeps out of the fix: reported, never moved
  heldMembers: ClusterHeldMember[];
  // members that must be re-resolved through an install round-trip because they
  // carry an external dependent and the target version is not installed
  reResolutionSet: string[];
  externalConstraints: ClusterExternalConstraint[];
  // true when the fix cannot be applied by a lockfile rewrite alone
  needsRoundTrip: boolean;
  // false when no duplicated member can converge. `reuseFixes` is independent:
  // a cluster can be unfixable as a whole and still have open ranges to repoint
  applicable: boolean;
}

// whether a workspace range may not be edited to reach `version`
type HoldsBack = (
  constraint: ClusterExternalConstraint,
  version: string,
) => boolean;

const accepts = (version: string, range: string): boolean =>
  semver.satisfies(version, range, { includePrerelease: true });

interface Candidate {
  version: string;
  // every member that lands on this version, duplicated or not
  converging: Set<string>;
  // duplicated members that collapse onto this version
  convergentMembers: string[];
  // duplicated members that do not, with the third-party ranges to blame
  excluded: Map<string, ClusterExternalConstraint[]>;
  // workspace pins that would have to be edited to reach this version
  pinsToEdit: ClusterExternalConstraint[];
  // members this version is installed for, among those free to move
  installedCount: number;
}

// Prefer a candidate that needs no edit to the user's own package.json — a pin
// is a decision, so changing it is a last resort, taken only when nothing else
// deduplicates anything. Then the candidate that deduplicates the most members,
// then the one already installed for the most of them (a version the lockfile
// never mentions for a member is a far weaker proposal), then the highest.
const betterCandidate = (a: Candidate, b: Candidate): Candidate => {
  const aRespectsPins =
    a.pinsToEdit.length === 0 && a.convergentMembers.length > 0;
  const bRespectsPins =
    b.pinsToEdit.length === 0 && b.convergentMembers.length > 0;
  if (aRespectsPins !== bRespectsPins) {
    return aRespectsPins ? a : b;
  }
  if (a.convergentMembers.length !== b.convergentMembers.length) {
    return a.convergentMembers.length > b.convergentMembers.length ? a : b;
  }
  if (a.installedCount !== b.installedCount) {
    return a.installedCount > b.installedCount ? a : b;
  }
  return semver.gt(a.version, b.version) ? a : b;
};

// The versions a caret range keeps together: 0.x versions break on the minor,
// 0.0.x on the patch, as `^0.84.0` and `^0.0.3` do.
const caretLine = (version: string): string => {
  const { major, minor, patch } = semver.parse(version)!;
  if (major > 0) return `${major}`;
  if (minor > 0) return `0.${minor}`;
  return `0.0.${patch}`;
};

const directionOf = (
  replacedVersions: string[],
  target: string,
): ClusterFix["direction"] => {
  if (replacedVersions.length === 0) return "same";
  return replacedVersions.some((version) => semver.gt(version, target))
    ? "down"
    : "up";
};

/**
 * Compute dedupe opportunities for lockstep clusters (see
 * `buildLockstepClusters`) that a per-package pass cannot: a family of
 * co-versioned packages whose duplicate is kept alive only because a few
 * externally-requested members resolve high. The fix converges the family onto
 * a single version; fetching absent manifests and cascading the internal pins
 * is left to the package manager, surfaced here as `reResolutionSet` /
 * `needsRoundTrip`.
 *
 * Two kinds of external constraint are treated differently:
 * - a third-party requester's range is immutable, so a member it rejects the
 *   target for is excluded from the convergence instead of sinking the whole
 *   cluster (clusters routinely span several publishers, and one unfixable
 *   member should not hide the rest);
 * - a workspace pin belongs to the user, so it is reported as a
 *   `workspaceChanges` edit rather than a blocker — unless reaching the target
 *   crosses its major (caret semantics, so `0.84` -> `0.87` does too): then it
 *   blocks like a third-party range and the edit is reported in
 *   `majorChanges`. `dedupeByDirectMajorBump` lets an upward crossing through.
 *
 * `holds` are the exception to the second: a version the user also holds by an
 * override is a decision, so it blocks like a third-party range. So does the
 * user's own range on that package: the hold may have been set for another
 * requester, so aligning the range on it is suggested in `heldMembers`, never
 * planned.
 *
 * Ranges in `dependents` must be the ranges the requesters declare. A package
 * manager that only stores resolved versions in its lockfile has to recover
 * them (pnpm reads the installed manifests) or the constraints read as exact
 * pins and no target is found.
 */
export const identifyLockstepClusterFixes = (
  clusters: string[][],
  members: ClusterMembersMap,
  dependents: ClusterDependentsMap,
  {
    dedupeByDirectMajorBump = false,
    holds = [],
  }: IdentifyLockstepClusterFixesOptions = {},
): ClusterFix[] => {
  const fixes: ClusterFix[] = [];

  for (const clusterMembers of clusters) {
    const memberSet = new Set(clusterMembers);
    const npmVersionsOf = (member: string): string[] =>
      members[member]?.npmVersions ?? [];

    const duplicatedMembers = clusterMembers.filter(
      (member) => (members[member]?.resolutionCount ?? 0) > 1,
    );
    // a cluster with no duplicated member has nothing to dedupe
    if (duplicatedMembers.length === 0) continue;

    const memberVersions = Object.fromEntries(
      clusterMembers.map((member) => {
        const versions = npmVersionsOf(member);
        return [
          member,
          {
            versions,
            nonNpmCount: Math.max(
              (members[member]?.resolutionCount ?? 0) - versions.length,
              0,
            ),
          },
        ];
      }),
    );

    const externalConstraints: ClusterExternalConstraint[] = [];
    // ranges that can rule a version out: a third-party one, and a workspace one
    // declared through an alias key. A workspace range under the package's own
    // name belongs to the user, so it never blocks — it is ranked against
    // instead (`pinsToEdit`), and proposed for editing only when nothing else
    // deduplicates anything.
    const bindingByMember = new Map<string, ClusterExternalConstraint[]>();
    const internalByMember = new Map<
      string,
      { requesterName: string; range: string }[]
    >();
    const workspaceConstraints: ClusterExternalConstraint[] = [];
    const exactWorkspacePins: ClusterExternalConstraint[] = [];
    const membersWithExternalDependent = new Set<string>();

    for (const member of clusterMembers) {
      for (const dependent of dependents.get(member) ?? []) {
        // a range semver cannot read rules no version in or out; counted as an
        // external constraint it would block every convergence it touches
        if (dependent.nonSemver) continue;

        const isInternal =
          dependent.requesterName !== undefined &&
          memberSet.has(dependent.requesterName);
        if (isInternal) {
          const forMember = internalByMember.get(member) ?? [];
          forMember.push({
            requesterName: dependent.requesterName!,
            range: dependent.range,
          });
          internalByMember.set(member, forMember);
          continue;
        }

        const constraint: ClusterExternalConstraint = {
          requester: dependent.requester,
          requesterName: dependent.requesterName,
          packageName: member,
          range: dependent.range,
          isAlias: dependent.isAlias,
          resolvedVersion: dependent.resolvedVersion,
          workspace: dependent.workspace,
        };
        externalConstraints.push(constraint);
        membersWithExternalDependent.add(member);

        // An exact workspace pin is as binding as a third-party range: the user
        // chose that version, so the family has to live with it.
        //
        // A workspace declaration made through an alias key is binding outright:
        // `"@typescript/native": "npm:typescript@7.0.2"` asks for a copy under a
        // name of its own, beside whatever the `typescript` key resolves to.
        // Moving its version is not a dedupe of the family, it is the undoing of
        // the alias — so the range blocks the candidate instead of being
        // proposed for editing. It only ever blocks a version the alias range
        // already rejects, which is exactly the case where the edit would
        // repoint the alias at another package version.
        if (
          constraint.requesterName === undefined &&
          constraint.isAlias !== true
        ) {
          workspaceConstraints.push(constraint);
          if (semver.valid(constraint.range) !== null) {
            exactWorkspacePins.push(constraint);
          }
        } else {
          const forMember = bindingByMember.get(member);
          if (forMember) {
            forMember.push(constraint);
          } else {
            bindingByMember.set(member, [constraint]);
          }
        }
      }
    }

    const isInstalled = (member: string, version: string): boolean =>
      npmVersionsOf(member).some((installed) => semver.eq(installed, version));

    // a hold on a version nothing resolves to has no copy to keep
    const installedHolds = holds.filter(
      (hold) =>
        memberSet.has(hold.packageName) &&
        isInstalled(hold.packageName, hold.version),
    );
    for (const { packageName, version, source } of installedHolds) {
      bindingByMember.set(packageName, [
        ...(bindingByMember.get(packageName) ?? []),
        {
          requester: source,
          requesterName: undefined,
          packageName,
          range: version,
        },
      ]);
    }

    const candidateVersions = [
      ...new Set(clusterMembers.flatMap(npmVersionsOf)),
    ];

    const rangeFloor = (range: string): string | null => {
      try {
        return semver.minVersion(range)?.version ?? null;
      } catch {
        return null;
      }
    };

    // where moving the user's range to `version` lands relative to the major it
    // resolved in, or null when the move stays within it
    const majorCrossing = (
      constraint: ClusterExternalConstraint,
      version: string,
    ): ClusterMajorChange["direction"] | null => {
      if (accepts(version, constraint.range)) return null;
      const from = constraint.resolvedVersion ?? rangeFloor(constraint.range);
      if (from === null || semver.valid(from) === null) return null;
      if (caretLine(from) === caretLine(version)) return null;
      return semver.gt(version, from) ? "up" : "down";
    };

    const holdsBackDowngrade: HoldsBack = (constraint, version) =>
      majorCrossing(constraint, version) === "down";
    const holdsBackAnyCrossing: HoldsBack = (constraint, version) =>
      majorCrossing(constraint, version) !== null;
    const nothingHeldBack: HoldsBack = () => false;
    const majorPolicy = dedupeByDirectMajorBump
      ? holdsBackDowngrade
      : holdsBackAnyCrossing;

    const heldNames = new Set(installedHolds.map((hold) => hold.packageName));
    const withHolds =
      (holdsBack: HoldsBack): HoldsBack =>
      (constraint, version) =>
        (heldNames.has(constraint.packageName) &&
          !accepts(version, constraint.range)) ||
        holdsBack(constraint, version);
    const heldBack = withHolds(majorPolicy);

    // A binding range decides whether a member is free to move at all — for a
    // non-duplicated member that means being re-resolved along with the family.
    // A workspace range the policy holds back binds the same way.
    const rejectingConstraints = (
      member: string,
      version: string,
      holdsBack: HoldsBack,
    ): ClusterExternalConstraint[] => [
      ...(bindingByMember.get(member) ?? []).filter(
        (constraint) => !accepts(version, constraint.range),
      ),
      ...workspaceConstraints.filter(
        (constraint) =>
          constraint.packageName === member && holdsBack(constraint, version),
      ),
    ];

    const canMove = (
      member: string,
      version: string,
      holdsBack: HoldsBack,
    ): boolean => rejectingConstraints(member, version, holdsBack).length === 0;

    // A range that accepts every version the member has installed expresses no
    // preference: it cannot be the reason two copies exist, and it follows
    // whatever the family resolves to.
    const isOpenRange = (member: string, range: string): boolean =>
      npmVersionsOf(member).every((version) => accepts(version, range));

    const hasRealConstraint = (member: string): boolean =>
      [
        ...(bindingByMember.get(member) ?? []),
        ...workspaceConstraints.filter(
          (constraint) => constraint.packageName === member,
        ),
      ].some((constraint) => !isOpenRange(member, constraint.range));

    const externalRangesOn = (member: string): string[] =>
      [
        ...(bindingByMember.get(member) ?? []),
        ...workspaceConstraints.filter(
          (constraint) => constraint.packageName === member,
        ),
      ].map((constraint) => constraint.range);

    // Re-resolving a member *to a named version* absent from the lock only makes
    // sense when a dependent asks for that version line: `^8.59.1` is evidence
    // that 8.59.1 exists, `*` and `0.83 - 0.86` are not. Without this, any
    // externally-requested member looks free to move anywhere its ranges happen
    // to admit — which is how a react-native@0.87.0 pulled into a metro cluster
    // ends up "converging" on a metro version number.
    const canReResolve = (member: string, version: string): boolean =>
      isInstalled(member, version) ||
      !membersWithExternalDependent.has(member) ||
      externalRangesOn(member).some((range) => {
        const floor = rangeFloor(range);
        return floor !== null && semver.eq(floor, version);
      });

    const duplicatedSet = new Set(duplicatedMembers);

    // Members that end up on `version`, as a fixed point: start from those free
    // to move — a duplicated one also has to already carry the version, since
    // the pure-lock pass copies an existing entry and never fetches — then drop
    // whoever an in-cluster requester pins elsewhere. Iterating matters because
    // such a requester only stops pinning if it converges too, and the family's
    // dependency edges run both ways.
    //
    // A requester its own requesters only ask for through an open range (`*`,
    // `^21.0.2`) is no exception: a resolver keeps a locked version they still
    // accept, so nothing moves it, and its pins block like any other.
    const convergentSetFor = (
      version: string,
      holdsBack: HoldsBack,
    ): Set<string> => {
      const converging = new Set(
        clusterMembers.filter(
          (member) =>
            canMove(member, version, holdsBack) &&
            canReResolve(member, version) &&
            (!duplicatedSet.has(member) || isInstalled(member, version)),
        ),
      );

      let settled = false;
      while (!settled) {
        settled = true;
        for (const member of converging) {
          const pinnedElsewhere = (internalByMember.get(member) ?? []).some(
            (internal) =>
              !accepts(version, internal.range) &&
              !converging.has(internal.requesterName),
          );
          if (pinnedElsewhere) {
            converging.delete(member);
            settled = false;
          }
        }
      }

      return converging;
    };

    const candidateFor = (version: string, holdsBack: HoldsBack): Candidate => {
      const converging = convergentSetFor(version, holdsBack);

      return {
        version,
        converging,
        // a pin the user would have to edit makes a candidate a last resort
        pinsToEdit: workspaceConstraints.filter(
          (constraint) =>
            !accepts(version, constraint.range) &&
            !holdsBack(constraint, version),
        ),
        convergentMembers: duplicatedMembers.filter((member) =>
          converging.has(member),
        ),
        excluded: new Map<string, ClusterExternalConstraint[]>(
          duplicatedMembers
            .filter((member) => !converging.has(member))
            .map((member) => [
              member,
              rejectingConstraints(member, version, holdsBack),
            ]),
        ),
        installedCount: [...converging].filter((member) =>
          isInstalled(member, version),
        ).length,
      };
    };

    const bestCandidate = (holdsBack: HoldsBack): Candidate | undefined => {
      let best: Candidate | undefined;
      for (const version of candidateVersions) {
        const candidate = candidateFor(version, holdsBack);
        best = best ? betterCandidate(best, candidate) : candidate;
      }
      return best;
    };

    // the edits a candidate makes to the user's ranges: only a member that
    // converges is edited, since a range pointed at a version the member never
    // reaches names one the registry may not even publish
    const workspaceChangesOf = (
      candidate: Candidate,
      holdsBack: HoldsBack,
    ): ClusterWorkspaceChange[] =>
      candidate.pinsToEdit
        .filter(
          (constraint) =>
            candidate.converging.has(constraint.packageName) &&
            canMove(constraint.packageName, candidate.version, holdsBack),
        )
        .map((constraint) => ({ ...constraint, to: candidate.version }));

    // the `direction` crossings the fix would make once `holdsBack` is the
    // policy
    const crossingsUnder = (
      holdsBack: HoldsBack,
      direction: ClusterMajorChange["direction"],
    ): ClusterMajorChange[] => {
      const candidate = bestCandidate(holdsBack);
      if (!candidate || candidate.convergentMembers.length === 0) return [];
      return workspaceChangesOf(candidate, holdsBack).flatMap((change) =>
        majorCrossing(change, change.to) === direction
          ? [{ ...change, direction }]
          : [],
      );
    };

    // An upgrade is reported from the run `dedupeByDirectMajorBump` would make, so
    // the flag applies exactly what is listed; a downgrade, which nothing
    // applies, from the run with no policy at all.
    const majorChanges: ClusterMajorChange[] =
      workspaceConstraints.length === 0
        ? []
        : [
            ...crossingsUnder(withHolds(nothingHeldBack), "down"),
            ...(dedupeByDirectMajorBump
              ? []
              : crossingsUnder(withHolds(holdsBackDowngrade), "up")),
          ];

    const alignmentsOn = (hold: ClusterVersionHold): ClusterHoldAlignment[] => {
      const holdsBackOthers: HoldsBack = (constraint, version) =>
        constraint.packageName !== hold.packageName &&
        heldBack(constraint, version);
      const candidate = candidateFor(hold.version, holdsBackOthers);
      if (!candidate.convergentMembers.includes(hold.packageName)) return [];
      return workspaceChangesOf(candidate, holdsBackOthers)
        .filter((change) => change.packageName === hold.packageName)
        .map((change) => ({
          ...change,
          direction: semver.gt(
            hold.version,
            change.resolvedVersion ?? rangeFloor(change.range) ?? hold.version,
          )
            ? "up"
            : "down",
        }));
    };

    // Compared with the same run without the holds, so that a report can name
    // the hold rather than leave a duplicate unexplained.
    const heldMembers = ((): ClusterHeldMember[] => {
      if (installedHolds.length === 0) return [];
      const [unheld] = identifyLockstepClusterFixes(
        [clusterMembers],
        members,
        dependents,
        { dedupeByDirectMajorBump },
      );
      const moved = new Set([
        ...(unheld?.convergentMembers ?? []),
        ...(unheld?.reResolutionSet ?? []),
      ]);
      const target = unheld?.target ?? null;
      return installedHolds
        .map((hold) => ({
          hold,
          to:
            target !== null &&
            moved.has(hold.packageName) &&
            !semver.eq(hold.version, target)
              ? target
              : null,
          alignments: alignmentsOn(hold),
          workspaceChanges: (unheld?.workspaceChanges ?? []).filter(
            (change) => change.packageName === hold.packageName,
          ),
        }))
        .filter(({ to, alignments }) => to !== null || alignments.length > 0);
    })();

    // The version an exact workspace pin fixes the family at, used to spot open
    // ranges that ignored it. Ambiguous pins (two members pinned to different
    // versions) anchor nothing. A pin is preferred, not immutable: a candidate
    // that violates one is ranked last, and proposed as a `workspaceChanges`
    // edit when nothing else deduplicates anything.
    const anchor = ((): string | null => {
      const pinned = new Set(
        exactWorkspacePins
          .filter((constraint) =>
            isInstalled(constraint.packageName, constraint.range),
          )
          .map((constraint) => constraint.range),
      );
      return pinned.size === 1 ? [...pinned][0]! : null;
    })();

    const isHeldAt = (member: string, version: string): boolean =>
      installedHolds.some(
        (hold) =>
          hold.packageName === member && semver.eq(hold.version, version),
      );

    // Open ranges that accept the anchored version, carry the anchored version
    // in the lock, and still resolved somewhere else.
    const reuseFixes: ClusterReuseFix[] =
      anchor === null
        ? []
        : clusterMembers.flatMap((member) =>
            isInstalled(member, anchor)
              ? (bindingByMember.get(member) ?? []).flatMap((constraint) =>
                  constraint.requesterName !== undefined &&
                  constraint.resolvedVersion !== undefined &&
                  !semver.eq(constraint.resolvedVersion, anchor) &&
                  !isHeldAt(member, constraint.resolvedVersion) &&
                  accepts(anchor, constraint.range)
                    ? [
                        {
                          requester: constraint.requester,
                          requesterName: constraint.requesterName,
                          packageName: member,
                          range: constraint.range,
                          from: constraint.resolvedVersion,
                          to: anchor,
                        },
                      ]
                    : [],
                )
              : [],
          );

    const best = bestCandidate(heldBack);

    if (!best || best.convergentMembers.length === 0) {
      fixes.push({
        members: clusterMembers,
        duplicatedMembers,
        memberVersions,
        target: null,
        direction: "none",
        convergentMembers: [],
        driverMembers: [],
        excludedMembers: [],
        anchor,
        reuseFixes,
        workspaceChanges: [],
        majorChanges,
        heldMembers,
        reResolutionSet: [],
        externalConstraints,
        needsRoundTrip: false,
        applicable: false,
      });
      continue;
    }

    const target = best.version;

    const workspaceChanges = workspaceChangesOf(best, heldBack);

    // Editing the pin moves the anchor along with it: a range repointed at the
    // version being left would split the family again.
    const movesAnchor = workspaceChanges.some(
      (change) => change.range === anchor,
    );

    // re-resolution set: members free to move that are pulled from outside the
    // cluster and do not carry the target version, so a pure-lock copy is
    // impossible. Internal-only members cascade from these. A member that is
    // not duplicated also has to survive the converging fixed point: one an
    // excluded sibling pins elsewhere would only become a new duplicate.
    const reResolutionSet = clusterMembers
      .filter(
        (member) =>
          membersWithExternalDependent.has(member) &&
          (duplicatedSet.has(member) || best.converging.has(member)) &&
          canMove(member, target, heldBack) &&
          canReResolve(member, target) &&
          !isInstalled(member, target),
      )
      .toSorted((a, b) => a.localeCompare(b));

    const replacedVersions = [
      ...best.convergentMembers,
      ...reResolutionSet,
    ].flatMap((member) =>
      npmVersionsOf(member).filter((version) => !semver.eq(version, target)),
    );

    fixes.push({
      members: clusterMembers,
      duplicatedMembers,
      memberVersions,
      target,
      direction: directionOf(replacedVersions, target),
      convergentMembers: best.convergentMembers,
      driverMembers: best.convergentMembers.filter(hasRealConstraint),
      excludedMembers: [...best.excluded].map(([packageName, blockedBy]) => ({
        packageName,
        blockedBy,
      })),
      anchor,
      reuseFixes: movesAnchor ? [] : reuseFixes,
      workspaceChanges,
      majorChanges,
      heldMembers,
      reResolutionSet,
      needsRoundTrip: reResolutionSet.length > 0 || workspaceChanges.length > 0,
      externalConstraints,
      applicable: true,
    });
  }

  return fixes;
};
