# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [4.0.1](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core%404.0.0...pm-dedup-core%404.0.1) (2026-12-31)

### Bug Fixes

* keep versions held by an override in pnpm-dedupe ([#222](https://github.com/christophehurpeau/pm-tools/issues/222))

## [4.0.0](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core%403.0.1...pm-dedup-core%404.0.0) (2026-12-25)

### ⚠ BREAKING CHANGES

* **deps:** drop Node 22, engines.node is now ^24.24.0 || >=26.15.0

### Features

* **deps:** update dependency @types/bun to v1.5.0 ([#211](https://github.com/christophehurpeau/pm-tools/issues/211))

### Miscellaneous Chores

* **deps:** update @pob/root to 30.0.0 ([#215](https://github.com/christophehurpeau/pm-tools/issues/215))

## [3.0.1](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core%403.0.0...pm-dedup-core%403.0.1) (2026-12-16)

### Bug Fixes

* **deps:** update dependency @types/bun to v1.4.5 ([#197](https://github.com/christophehurpeau/pm-tools/issues/197))
* **deps:** update dependency semver to v7.8.6 ([#188](https://github.com/christophehurpeau/pm-tools/issues/188))

## [3.0.0](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core%402.3.1...pm-dedup-core%403.0.0) (2026-11-03)

### ⚠ BREAKING CHANGES

* run as --check where pnpm or bun installs use a frozen lockfile

### Features

* run as --check where pnpm or bun installs use a frozen lockfile

### Bug Fixes

* skip nested dedupe runs, check only where yarn installs are immutable, closes [#186](https://github.com/christophehurpeau/pm-tools/issues/186)

## [2.3.1](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core%402.3.0...pm-dedup-core%402.3.1) (2026-11-03)

### Bug Fixes

* **deps:** update dependency @types/bun to v1.4.3 ([#183](https://github.com/christophehurpeau/pm-tools/issues/183))
* **deps:** update dependency @types/bun to v1.4.4 ([#187](https://github.com/christophehurpeau/pm-tools/issues/187))

## [2.3.0](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core%402.2.2...pm-dedup-core%402.3.0) (2026-10-13)

### Features

* hold back cluster fixes that move a declared range across a major, references [#182](https://github.com/christophehurpeau/pm-tools/issues/182)

### Bug Fixes

* never edit the workspace range of a member the fix does not converge, closes [#182](https://github.com/christophehurpeau/pm-tools/issues/182)
* report only the major crossings a run would act on, references [#182](https://github.com/christophehurpeau/pm-tools/issues/182)

## [2.2.2](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core@2.2.1...pm-dedup-core@2.2.2) (2026-10-10)

### Bug Fixes

* drop reuse fixes aimed at a pin the same fix moves
* never leave overrides behind in pnpm-dedupe, closes [#180](https://github.com/christophehurpeau/pm-tools/issues/180)
* **pnpm-dedup:** stop planning reuse overrides pnpm cannot hold
* stop counting on the resolver to move unpinned cluster members

## [2.2.1](https://github.com/christophehurpeau/pm-tools/compare/pm-dedup-core@2.2.0...pm-dedup-core@2.2.1) (2026-10-05)

Note: no notable changes


## 2.2.0 (2026-10-05)

### Features

* add empty pm-tools package to reserve the name on npm
* **deps:** update dependency @types/bun to v1.4.2 ([#176](https://github.com/christophehurpeau/pm-tools/issues/176))
* rename pm-utils to pm-dedup-core, point bins at dist, add bun-dedup bin alias

### Bug Fixes

* **deps:** update dependency picomatch to v4.0.7 ([#173](https://github.com/christophehurpeau/pm-tools/issues/173))

## [2.1.0](https://github.com/christophehurpeau/pm-tools/compare/v2.0.0...v2.1.0) (2026-10-04)

### Features

* add empty pm-tools package to reserve the name on npm
* **deps:** update dependency @types/bun to v1.4.2 ([#176](https://github.com/christophehurpeau/pm-tools/issues/176))
* rename pm-utils to pm-dedup-core, point bins at dist, add bun-dedup bin alias

### Bug Fixes

* **deps:** update dependency picomatch to v4.0.7 ([#173](https://github.com/christophehurpeau/pm-tools/issues/173))

