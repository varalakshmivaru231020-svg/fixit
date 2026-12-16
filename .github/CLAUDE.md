# CI/CD: FixiT monorepo

Instructions for working on the pipeline: `.github/workflows/`, anything else under `.github/`, and the commands CI runs. Deployment targets and runtime configuration are covered in `deploy/CLAUDE.md`.

## Current state (checked 2026-12-16)

- **One workflow, `workflows/ci.yml`.** It runs the gate below on pull requests, pushes to `main` and manual dispatch. Four jobs: `web-and-api` (install, typecheck, test, build, bundle check, upload `dist` folders), `flutter` (matrix over both apps: pub get, analyze, test, build bundle), `api-postgres` (the API suite against a PostgreSQL 16 service container) and `api-container` (builds `deploy/api.Dockerfile`, bootstraps an empty PostgreSQL, starts the image with production settings, signs in as the bootstrapped admin, and checks that a second bootstrap is refused). The first two were run on a fresh clone before being added; the last two can only run in CI, because the development machine has neither PostgreSQL nor Docker.
- The repository is on GitHub at `varalakshmivaru231020-svg/fixit`, default branch `main`. CI is not yet a required status check on `main`; branch protection is set in the GitHub UI.
- **Nothing is deployed.** Hosting (D-03) and the production database (D-01) are still open in `docs/07-decisions-log.md`, so CD has no target. Do not add deploy jobs until the user has chosen these.

## The gate

These are the checks a change must pass. Timings are from a local Windows run.

| Step | Command (repo root unless noted) | Status today | Time |
|---|---|---|---|
| Install | `pnpm install --frozen-lockfile` | passes | - |
| Typecheck | `pnpm typecheck` (every workspace package) | passes | ~50 s |
| Unit and integration tests | `pnpm test` (api 315, admin-web 46, customer-web 18). Each web app's `src/test/real-api.test.tsx` starts the real API as a child process (`@fixit/api/testing`), so these need the whole workspace installed, not just the web app | passes | ~100 s |
| Web build | `pnpm build` (tsc, then vite, for each app in `apps/`) | passes | ~25 s |
| Lint | `pnpm lint` | **fails**: ESLint is not installed and there is no `eslint.config.*` | - |
| Flutter analyze | `flutter analyze --no-fatal-infos` in each app | passes. Plain `flutter analyze` exits 1 on 6 (customer) and 4 (provider) info-level notes | ~5 s |
| Flutter tests | `flutter test` in each app | passes | - |
| Flutter compile | `flutter build bundle` in each app | passes | - |
| API tests on PostgreSQL | `TEST_DATABASE_URL=postgres://... pnpm --filter @fixit/api test` | passes (CI only, job `api-postgres`; first green run 2026-12-16) | ~2 min |
| API container | `docker build -f deploy/api.Dockerfile .`, then bootstrap, start and sign in | passes (CI only, job `api-container`; first green run 2026-12-16) | ~2 min |

The test helper (`apps/api/test/helpers.ts`, `openTestDatabase`) gives each test file its own schema when `TEST_DATABASE_URL` is set, so the files still run in parallel on one server.

Flutter apps: `apps/customer-app`, `apps/provider-app`. The first `flutter` run on a cold machine took ~5 min; later runs took under a minute. Both apps gitignore `pubspec.lock`, so CI resolves packages fresh each run. Committing the lock files would make runs reproducible.

Runners are in UTC while development happens in IST. API tests pin `TZ=Asia/Kolkata` in `vitest.config.ts`; the web tests pass in both zones (verified). Keep new date-dependent tests zone-independent or pin the zone the same way.

Leave lint out of CI until ESLint is set up (add `eslint`, `typescript-eslint` and a flat config to the two web apps, then fix what it reports). Do not add it as an always-failing or `continue-on-error` step.

## Toolchain to pin

- **Node 24** in CI, matching development. `apps/api/README.md` requires 20+. There is no `engines` field.
- **pnpm 10.34.5**, taken from `packageManager` in the root `package.json`. `pnpm/action-setup` runs without a `version` input, so the version is never set in two places.
- **Flutter 3.44.1** (Dart 3.12.1), pinned exactly in the workflow: the apps depend on `intl ^0.20.2` and `lucide_icons_flutter ^4.0.5` because of this SDK, and older SDKs fail to resolve or compile. Bump the workflow and the memory of the local SDK together.
- No database service. API tests run on PGlite, an embedded Postgres engine, in memory (`memory://`). Docker and Postgres are not needed.

## How the repo builds (what CI must respect)

- Shared packages (`packages/*`) are consumed as TypeScript source. They have no build step. Each Vite build compiles them, and `tsx` runs them for the API.
- `apps/api` has no build step either. `pnpm --filter @fixit/api start` runs `src/server.ts` through `tsx`, so CI only typechecks and tests it.
- The web apps' `build` scripts are Node scripts (`scripts/build.mjs`), not shell chains, because pnpm's script shell may be PowerShell 5.1 on Windows, where `&&` is invalid. Keep new package scripts shell-agnostic the same way.
- `flutter analyze` alone misses package-level compile failures. Run `flutter build bundle` too.
- Neither Flutter app has real `android/` or `ios/` projects (`flutter create` has not been run), so CI cannot build an APK, AAB or IPA yet. Add those jobs only after the platform folders are generated and committed.
- Build output is `apps/admin-web/dist` and `apps/customer-web/dist`. Upload those as artifacts if a later job needs them.

## Pipeline shape (`workflows/ci.yml`)

1. `web-and-api` (ubuntu): checkout, pnpm, Node 24 with pnpm store cache, `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`, the production-bundle check below, then upload both `dist` folders as the `web-dist` artifact (kept 7 days).
2. `flutter` (ubuntu, matrix over the two apps, `fail-fast: false`): Flutter 3.44.1 with cache, `flutter pub get`, `flutter analyze --no-fatal-infos`, `flutter test`, `flutter build bundle`.
3. `api-postgres` (ubuntu, `postgres:16-alpine` service with a health check): install, then `pnpm --filter @fixit/api test` with `TEST_DATABASE_URL` pointing at the service.
4. `api-container` (ubuntu, same service): `docker build`, bootstrap run with `--network host` so the container reaches the service on `localhost`, start the image, poll `/health`, `POST /auth/admin/login`, then a second bootstrap that must fail. The job's `JWT_SECRET` and admin password are CI-only literals, not secrets; nothing outside the runner ever sees them.
5. Triggers: pull requests, pushes to `main`, manual dispatch. The `concurrency` group cancels superseded pull-request runs; runs on `main` always finish.

Worth adding later:
- `pnpm audit --audit-level high` and `flutter pub outdated`, as listed in `docs/06-testing.md` section 8.

## Production bundle check

`docs/06-testing.md` requires that production builds contain no mock code. The mock is behind `import.meta.env.DEV`, so it is tree-shaken. The workflow fails if any file in `dist/assets/*.js` contains `Admin@123` or `[MSW]`. Those are string literals, which survive minification, and they appear only in the mock and in MSW itself. (Identifier names such as `mockCredentials` are minified away, so they are useless as markers.) `public/mockServiceWorker.js` is still copied into both `dist` folders. It is harmless without the mock, but it should not ship. Remove it in the build script or the deploy step.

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
