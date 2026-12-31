# Changelog

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

## [4.0.1](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%404.0.0...pnpm-dedup%404.0.1) (2026-12-31)

### Bug Fixes

* keep versions held by an override in pnpm-dedupe ([#222](https://github.com/christophehurpeau/pm-tools/issues/222))

Version bump for dependency: pm-dedup-core


## [4.0.0](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%403.1.1...pnpm-dedup%404.0.0) (2026-12-25)

### ⚠ BREAKING CHANGES

* **deps:** drop Node 22, engines.node is now ^24.24.0 || >=26.15.0

### Features

* **deps:** update dependency @types/bun to v1.5.0 ([#211](https://github.com/christophehurpeau/pm-tools/issues/211))

### Miscellaneous Chores

* **deps:** update @pob/root to 30.0.0 ([#215](https://github.com/christophehurpeau/pm-tools/issues/215))

Version bump for dependency: pm-dedup-core


## [3.1.1](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%403.1.0...pnpm-dedup%403.1.1) (2026-12-16)

### Bug Fixes

* **bun-dedup:** judge held overrides against the state before them

## [3.1.0](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%403.0.0...pnpm-dedup%403.1.0) (2026-12-16)

### Features

* **deps:** update dependency ci-info to v4.5.0 ([#190](https://github.com/christophehurpeau/pm-tools/issues/190))

### Bug Fixes

* **deps:** update dependency @types/bun to v1.4.5 ([#197](https://github.com/christophehurpeau/pm-tools/issues/197))
* **deps:** update dependency semver to v7.8.6 ([#188](https://github.com/christophehurpeau/pm-tools/issues/188))

Version bump for dependency: pm-dedup-core


## [3.0.0](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%402.3.1...pnpm-dedup%403.0.0) (2026-11-03)

### ⚠ BREAKING CHANGES

* run as --check where pnpm or bun installs use a frozen lockfile

### Features

* run as --check where pnpm or bun installs use a frozen lockfile

### Bug Fixes

* skip nested dedupe runs, check only where yarn installs are immutable, closes [#186](https://github.com/christophehurpeau/pm-tools/issues/186)

Version bump for dependency: pm-dedup-core


## [2.3.1](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%402.3.0...pnpm-dedup%402.3.1) (2026-11-03)

### Bug Fixes

* **deps:** update dependency @types/bun to v1.4.3 ([#183](https://github.com/christophehurpeau/pm-tools/issues/183))
* **deps:** update dependency @types/bun to v1.4.4 ([#187](https://github.com/christophehurpeau/pm-tools/issues/187))

Version bump for dependency: pm-dedup-core


## [2.3.0](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup%402.2.2...pnpm-dedup%402.3.0) (2026-10-13)

### Features

* hold back cluster fixes that move a declared range across a major, references [#182](https://github.com/christophehurpeau/pm-tools/issues/182)

### Bug Fixes

* report only the major crossings a run would act on, references [#182](https://github.com/christophehurpeau/pm-tools/issues/182)

Version bump for dependency: pm-dedup-core


## [2.2.2](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup@2.2.1...pnpm-dedup@2.2.2) (2026-10-10)

### Bug Fixes

* drop reuse fixes aimed at a pin the same fix moves
* never leave overrides behind in pnpm-dedupe, closes [#180](https://github.com/christophehurpeau/pm-tools/issues/180)
* **pnpm-dedup:** read the project document of a multi-document lockfile, closes [#181](https://github.com/christophehurpeau/pm-tools/issues/181)
* **pnpm-dedup:** stop planning reuse overrides pnpm cannot hold
* stop counting on the resolver to move unpinned cluster members

Version bump for dependency: pm-dedup-core


## [2.2.1](https://github.com/christophehurpeau/pm-tools/compare/pnpm-dedup@2.2.0...pnpm-dedup@2.2.1) (2026-10-05)

Version bump for dependency: pm-dedup-core


## 2.2.0 (2026-10-05)

### Features

* cluster dedupe, many tests and fixes
* **deps:** update dependency @types/bun to v1.4.2 ([#176](https://github.com/christophehurpeau/pm-tools/issues/176))
* improvements, docs and yarn support
* pnpm-dedup
* rename pm-utils to pm-dedup-core, point bins at dist, add bun-dedup bin alias

### Bug Fixes

* **deps:** update dependency yaml to v2.9.1 ([#179](https://github.com/christophehurpeau/pm-tools/issues/179))
* enhance alias handling in dependency resolution and add tests

Version bump for dependency: pm-dedup-core


## [2.1.0](https://github.com/christophehurpeau/pm-tools/compare/v2.0.0...v2.1.0) (2026-10-04)

### Features

* cluster dedupe, many tests and fixes
* **deps:** update dependency @types/bun to v1.4.2 ([#176](https://github.com/christophehurpeau/pm-tools/issues/176))
* improvements, docs and yarn support
* pnpm-dedup
* rename pm-utils to pm-dedup-core, point bins at dist, add bun-dedup bin alias

### Bug Fixes

* **deps:** update dependency yaml to v2.9.1 ([#179](https://github.com/christophehurpeau/pm-tools/issues/179))
* enhance alias handling in dependency resolution and add tests

Version bump for dependency: pm-dedup-core


