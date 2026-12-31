import { PackageDependencyDescriptorUtils } from "pm-dedup-core";
import type { ClusterVersionHold } from "pm-dedup-core";
import semver from "semver";
import type { PnpmLockFile } from "../pnpmLockTypes.ts";
import type { PnpmProtocol } from "./pnpmProtocol.ts";

// the `>` between a parent and its dependency, not the one of a range
// (`leaf@>1`, `leaf@>=1 <3 || >4`)
const parentDelimiter = /[^ |@]>/u;

const overriddenPackageName = (key: string): string => {
  const delimiterIndex = key.search(parentDelimiter);
  const target = delimiterIndex === -1 ? key : key.slice(delimiterIndex + 2);
  const rangeIndex = target.indexOf("@", 1);
  return rangeIndex === -1 ? target : target.slice(0, rangeIndex);
};

/**
 * The versions the project's own overrides hold packages at. Read from the
 * lockfile rather than from `pnpm-workspace.yaml`: pnpm records there the
 * overrides it applied, wherever they are configured, with `catalog:` and `$ref`
 * values resolved. An override to a range still lets the version move, so it
 * holds nothing.
 */
export const collectOverrideHolds = (
  lock: PnpmLockFile,
): ClusterVersionHold[] =>
  Object.entries(lock.overrides ?? {}).flatMap(([key, value]) => {
    const { npmName, selector } =
      PackageDependencyDescriptorUtils.parse<PnpmProtocol>(
        overriddenPackageName(key),
        value,
      );
    const version = semver.valid(selector);
    return version === null
      ? []
      : [{ packageName: npmName, version, source: `override "${key}"` }];
  });
