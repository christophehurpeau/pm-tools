import type { PlannedOverride } from "pm-dedup-core";
import semver from "semver";
import { packageEntries } from "./syml.ts";
import type { YarnEntries, YarnEntry } from "./syml.ts";
import { parseYarnDescriptor, splitEntryKey } from "./yarnDescriptor.ts";

export interface RelockRepointedRangesResult {
  entries: YarnEntries;
  relocked: string[];
}

const resolutionOf = (entryKey: string, entry: YarnEntry): string =>
  entry.resolution ?? splitEntryKey(entryKey)[0]!;

/**
 * yarn applies a resolution to a descriptor before looking it up, so the
 * lockfile it writes keys the entry by the version the resolution names: the
 * range the requester declared is left in its `dependencies` and nowhere else.
 * Remove the resolution and that range is no longer locked — yarn resolves it
 * afresh to the highest version it accepts, and a convergence onto a lower one
 * comes undone although the range accepts it.
 *
 * Listing each such range in the key of the entry it was repointed to locks it
 * there, as if the requester had resolved it that way on its own. A range that
 * rejects the version is left unlocked: only the resolution was holding it, and
 * the re-resolution is what reveals that.
 */
export const relockRepointedRanges = (
  entries: YarnEntries,
  overrides: Pick<PlannedOverride, "packageName" | "version">[],
): RelockRepointedRangesResult => {
  const versionByName = new Map(
    overrides.map((override) => [override.packageName, override.version]),
  );

  const lockedDescriptors = new Set(
    packageEntries(entries).flatMap(([entryKey]) => splitEntryKey(entryKey)),
  );

  const targetKeyByName = new Map<string, string>();
  for (const [entryKey, entry] of packageEntries(entries)) {
    const descriptor = parseYarnDescriptor(resolutionOf(entryKey, entry));
    if (
      descriptor.protocol === "npm" &&
      versionByName.get(descriptor.npmName) === entry.version
    ) {
      targetKeyByName.set(descriptor.npmName, entryKey);
    }
  }

  const relockedByTargetKey = new Map<string, Set<string>>();
  for (const [, entry] of packageEntries(entries)) {
    for (const [name, range] of Object.entries(entry.dependencies ?? {})) {
      const descriptorString = `${name}@${range}`;
      if (lockedDescriptors.has(descriptorString)) continue;

      const descriptor = parseYarnDescriptor(descriptorString);
      const version = versionByName.get(descriptor.npmName);
      const targetKey = targetKeyByName.get(descriptor.npmName);
      if (
        version === undefined ||
        targetKey === undefined ||
        descriptor.protocol !== "npm" ||
        semver.validRange(descriptor.selector) === null ||
        !semver.satisfies(version, descriptor.selector)
      ) {
        continue;
      }

      const relocked = relockedByTargetKey.get(targetKey) ?? new Set();
      relocked.add(descriptorString);
      relockedByTargetKey.set(targetKey, relocked);
    }
  }

  if (relockedByTargetKey.size === 0) return { entries, relocked: [] };

  const newEntries: YarnEntries = {};
  if (entries.__metadata) newEntries.__metadata = entries.__metadata;
  for (const [entryKey, entry] of packageEntries(entries)) {
    const relocked = relockedByTargetKey.get(entryKey);
    const key =
      relocked === undefined
        ? entryKey
        : // sorted the way yarn writes a key
          [...splitEntryKey(entryKey), ...relocked].toSorted().join(", ");
    newEntries[key] = entry;
  }

  return {
    entries: newEntries,
    relocked: [...relockedByTargetKey.values()].flatMap((relocked) => [
      ...relocked,
    ]),
  };
};
