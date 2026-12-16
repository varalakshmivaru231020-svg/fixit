# CI/CD: FixiT monorepo

Instructions for working on the pipeline: `.github/workflows/`, anything else under `.github/`, and the commands CI runs. Deployment targets and runtime configuration are covered in `deploy/CLAUDE.md`.

## Current state (checked 2026-12-16)

- **No pipeline exists.** `.github/workflows/` is empty. The repository is on GitHub at `varalakshmivaru231020-svg/fixit`, default branch `main`. `docs/08-architecture.md` section 12 lists "no CI pipeline" as a known gap.
- **Nothing is deployed.** Hosting (D-03) and the production database (D-01) are still open in `docs/07-decisions-log.md`, so CD has no target. Do not add deploy jobs until the user has chosen these.
- These folders assume GitHub Actions. If the repository ends up on another host, move this file next to that host's pipeline config.

## The gate

These are the checks a change must pass. Timings are from a local Windows run.

| Step | Command (repo root unless noted) | Status today | Time |
|---|---|---|---|
| Install | `pnpm install --frozen-lockfile` | passes | - |
| Typecheck | `pnpm typecheck` (every workspace package) | passes | ~50 s |
| Unit and integration tests | `pnpm test` (api 279, admin-web 34, customer-web 13) | passes | ~80 s |
| Web build | `pnpm build` (tsc, then vite, for each app in `apps/`) | passes | ~25 s |
| Lint | `pnpm lint` | **fails**: ESLint is not installed and there is no `eslint.config.*` | - |
| Flutter analyze | `flutter analyze --no-fatal-infos` in each app | passes. Plain `flutter analyze` exits 1 on 6 (customer) and 4 (provider) info-level notes | ~5 s |
| Flutter tests | `flutter test` in each app | passes | - |
| Flutter compile | `flutter build bundle` in each app | passes | - |

Flutter apps: `apps/customer-app`, `apps/provider-app`. The first `flutter` run on a cold machine took ~5 min; later runs took under a minute.

Leave lint out of CI until ESLint is set up (add `eslint`, `typescript-eslint` and a flat config to the two web apps, then fix what it reports). Do not add it as an always-failing or `continue-on-error` step.

## Toolchain to pin

- **Node 20 or later.** `apps/api/README.md` requires 20+; development runs on Node 24. There is no `engines` field.
- **pnpm 10.34.5**, taken from `packageManager` in the root `package.json`. Use `corepack enable` or `pnpm/action-setup` without a `version` input, so the version is never set in two places.
- **Flutter 3.44.1** (Dart 3.12.1). Pin it exactly: the apps depend on `intl ^0.20.2` and `lucide_icons_flutter ^4.0.5` because of this SDK, and older SDKs fail to resolve or compile.
- No database service. API tests run on PGlite, an embedded Postgres engine, in memory (`memory://`). Docker and Postgres are not needed.

## How the repo builds (what CI must respect)

- Shared packages (`packages/*`) are consumed as TypeScript source. They have no build step. Each Vite build compiles them, and `tsx` runs them for the API.
- `apps/api` has no build step either. `pnpm --filter @fixit/api start` runs `src/server.ts` through `tsx`, so CI only typechecks and tests it.
- The web apps' `build` scripts are Node scripts (`scripts/build.mjs`), not shell chains, because pnpm's script shell may be PowerShell 5.1 on Windows, where `&&` is invalid. Keep new package scripts shell-agnostic the same way.
- `flutter analyze` alone misses package-level compile failures. Run `flutter build bundle` too.
- Neither Flutter app has real `android/` or `ios/` projects (`flutter create` has not been run), so CI cannot build an APK, AAB or IPA yet. Add those jobs only after the platform folders are generated and committed.
- Build output is `apps/admin-web/dist` and `apps/customer-web/dist`. Upload those as artifacts if a later job needs them.

## Suggested pipeline shape

1. `web-and-api` (ubuntu): checkout, Node, pnpm with store cache, `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`, then the production-bundle check below.
2. `flutter` (ubuntu, matrix over the two apps): Flutter 3.44.1 with cache, `flutter pub get`, `flutter analyze --no-fatal-infos`, `flutter test`, `flutter build bundle`.
3. Trigger on pull requests and pushes to `main`. Use a `concurrency` group that cancels superseded runs on the same branch.

Also worth adding later:
- A job that runs the API tests against a real PostgreSQL service container. Row versioning and locking have only been tested on PGlite's single connection (`apps/api/README.md`, "Not verified"). This needs a way to point the test helper at `DATABASE_URL`, which does not exist yet.
- `pnpm audit --audit-level high` and `flutter pub outdated`, as listed in `docs/06-testing.md` section 8.

## Production bundle check

`docs/06-testing.md` requires that production builds contain no mock code. The mock is behind `import.meta.env.DEV`, so it is tree-shaken. Verified 2026-12-16: no JS file in `dist/assets` contains it. However, `public/mockServiceWorker.js` is copied into both `dist` folders. That file is harmless without the mock, but it should not ship. A CI check should fail if `dist/assets/*.js` mentions `mockCredentials` or `startMockWorker`. Remove the worker file either in the build script or in the deploy step.

## Secrets

- CI needs no secrets today. Tests use fixed OTPs and a built-in development JWT secret.
- When a deploy job is added, keep credentials in GitHub Environments (for example `staging` and `production`) with required reviewers on `production`. Never put them in workflow YAML, `.env` files or logs. `.env` and `.env.*` are gitignored, except `.env.example`.
- Client builds receive no secrets. `VITE_*` and `--dart-define` values are public once built.

## Rules for Claude

- Never make CI pass by weakening it: no skipped or deleted tests, no `continue-on-error`, no `--no-verify`, no loosened typecheck. Fix the cause, or ask.
- Run the commands locally before adding them to a workflow, and state which ones you ran.
- Give workflows `permissions: contents: read` unless a job needs more. Pin third-party actions to a major version or a SHA.
- Creating a remote, pushing, or adding a workflow that deploys or touches external services is outward-facing. Ask the user first.
- When you add or change a gate, update the table above and `docs/06-testing.md` section 9 (release checklist).
