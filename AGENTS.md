## AI Agents Guide

Basic guardrails and quick-start for AI coding agents contributing to this
repository.

### Overview

- This repo is an OpenShift Console dynamic plugin for the OpenShift Lightspeed
  (OLS) chat UI
- See `README.md` for general project instructions

### Architecture

This plugin adds an AI chat assistant (OpenShift Lightspeed) to the OpenShift
web console. It runs as a dynamic plugin, meaning the console discovers and
loads it at runtime. The main UI is a floating popover chat window that appears
over any console page.

**Entry points:** `console-extensions.json` declares the OpenShift web console
extensions used by this plugin.

**API proxy:** All requests to the OLS backend API go through the console's
built-in plugin proxy at `/api/proxy/plugin/lightspeed-console-plugin/ols`. This
avoids CORS issues and leverages the console's authentication.

**Plugin SDK docs:** When working with console extensions, SDK APIs, or
PatternFly compatibility, fetch the relevant docs from the `openshift/console`
repo. The URLs below use the `main` branch of `openshift/console`; to target
a specific OCP version, replace `main` in the URL with the corresponding
`openshift/console` branch (e.g. `release-4.17`):
- SDK overview: `https://raw.githubusercontent.com/openshift/console/main/frontend/packages/console-dynamic-plugin-sdk/README.md`
- Extension types: `https://raw.githubusercontent.com/openshift/console/main/frontend/packages/console-dynamic-plugin-sdk/docs/console-extensions.md`
- API reference (hooks, components, K8s utilities): `https://raw.githubusercontent.com/openshift/console/main/frontend/packages/console-dynamic-plugin-sdk/docs/api.md`

### Data flow

The user types a prompt and optionally attaches context from the Kubernetes
resource they are currently viewing (YAML, logs, events). The prompt is sent as
a streaming request to the OLS backend API via the console's API proxy. Tokens
are streamed back and rendered incrementally in the chat window.

All conversation state (chat history, attachments, etc.) is managed in Redux.

### Code structure

- Frontend React code lives in `src/` (TypeScript/React)
  - React components in `src/components/`
  - React hooks in `src/hooks/`
  - Redux code in `src/`
- Put images and other assets in `src/assets/`
- Modules and extensions exposed by the plugin are added to
  `console-extensions.json`
- End-to-end tests live in `tests/`
- Unit tests live in `unit-tests/`
- `branches/` contains git submodules for release branches — never modify files
  under `branches/` directly; changes to those repos must be made in their own
  repositories

### Coding style

- Use TypeScript and ES6 syntax for all code
- Prefer meaningful, descriptive names and early returns
- Prefer functional coding patterns
- Avoid excessive comments that add little value
- End lines with semicolons
- Prefer single quotes for strings
- Sort JSX props alphabetically (case-insensitive). This isn't enforced by the
  linter.
- Further coding style details are defined in `.oxlintrc.json` and
  `.prettierrc.yml`

### Linting

- Run `npm run lint-fix` before considering any code change ready to push - CI
  runs a lint check before e2e tests, so unlinted code will fail the CI pipeline
- ALWAYS use `npm run lint-fix` instead of `npm run lint`. The `lint-fix`
  command automatically fixes most oxlint, Prettier, and Stylelint issues
- Only use `npm run lint` if you specifically need to check for errors without
  fixing them

### CSS

- Stylelint is used for CSS linting
- Use class names prefixed with `ols-plugin__` for all styling rules
  - Strictly limiting all CSS to styling `ols-plugin__*` classes avoids any
    conflicts with the default PatternFly and web console styles
- We disallow hex colors because PatternFly design tokens should be used instead
- CSS lint rules are defined in `.stylelintrc.yaml`

### i18n

- We use the react-i18next internationalization framework
- i18n JSON files are in `locales/`
- Use i18n for all user-facing strings by wrapping them in t('...') translation
  calls
- All translations should use the namespace `plugin__lightspeed-console-plugin`
- After adding or changing UI text, update locale files by running
  `npm run i18n`

### Dependencies

- Always pin exact versions in `package.json` (e.g. `"8.1.1"`, not `"^8.1.1"`),
  including `overrides` entries. Renovate is configured to pin and will open PRs
  to pin any ranges.

### Running

- Dependencies are installed by running `npm install`
- To run the project locally:
  - Run `npm run start` in one terminal
    - Starts the dev server for the plugin on port 9001
  - Run `npm run start-console` in a second terminal
    - Run the OpenShift web console container connected to your current cluster
    - Requires prior `oc login`
- For local development and testing, the lightspeed-service is expected to be
  running on `http://localhost:8080`
  - The `start-console.sh` script includes a proxy configuration that routes
    requests through the console, avoiding CORS issues

### End-to-end tests (Playwright)

- Run `npx playwright install` to download browser binaries (required because
  `.npmrc` sets `ignore-scripts=true`)
- To run all tests: `npm run test-headless`
- To run just some tests filtered by tag:
  `npm run test-headless -- --grep "@attach"`
- See `tests/README.md` for full details and environment variables

### Unit tests

- Unit tests live in `unit-tests/` and use Vitest
- Vitest doesn't type-check, so `npm run lint` / `npm run lint-fix` type-check the tests with
  `tsc -p unit-tests`
- To run: `npm run test-unit`
- To run in watch mode: `npm run test-watch`
- Components and hooks are tested with React Testing Library (`render`) and the `renderHook()`
  helper in `unit-tests/test-utils.tsx`, because React 17 needs `@testing-library/react` v12, which
  has no `renderHook`
  - Add `// @vitest-environment jsdom` at the top of any test file that needs a DOM
  - Use `renderWithStore()` from `unit-tests/test-utils.tsx` for components that use Redux
  - `@openshift-console/dynamic-plugin-sdk` is aliased to
    `unit-tests/__mocks__/dynamic-plugin-sdk.ts`; add any SDK exports a test needs there
  - Mock other modules, such as `react-router`, with `vi.mock()` in the test file

### Keeping tests up to date

When making code changes, add or update unit tests (`unit-tests/`) and
end-to-end tests (`tests/`) to cover new or changed functionality.

### Do not commit

- Secrets or tokens (e.g., `OLS_API_BEARER_TOKEN`)
- `node_modules/`, build artifacts in `dist/`, or test output in
  `gui_test_screenshots/`

### PR checklist

- Apply lint rules: `npm run lint-fix`
- Update i18n strings: `npm run i18n`
- Ensure build works: `npm run build`
- Ensure unit tests pass: `npm run test-unit`
- Ensure tests pass: `npm run test-headless`

## Git and PR Workflow

### Release branches
- `main` — supports OpenShift 4.22+
- `release-4.19` — supports OpenShift 4.19 – 4.21
- `pattern-fly-5` — supports OpenShift 4.16 – 4.18

### Commit Messages
- Start with the Jira ticket reference: `OLS-XXXX: description`
- Keep the first line under 72 characters
- Use imperative mood

### Pull Requests
This repo uses a **fork-based workflow**. Never merge or commit directly
to `main`, `release-4.19`, or `pattern-fly-5` — all changes go through
PRs.

1. **Push to your fork**, not to `origin` (openshift/lightspeed-console)
2. **Create the PR** against `origin/main` using your fork's branch:
   ```bash
   git push <your-fork-remote> <branch>
   gh pr create --repo openshift/lightspeed-console --head <your-github-user>:<branch> --base main
   ```
3. **PR title** must start with the Jira reference: `OLS-XXXX: description`
4. **Squash commits** before pushing -- one logical commit per PR unless the PR explicitly tracks multiple independent changes

### Branch Completion
When finishing a development branch:
1. Remove any process artifacts (design docs, plans in `docs/superpowers/`)
2. Squash commits with the Jira-prefixed message
3. Push to the contributor's fork remote (not `origin`)
4. Create the PR against `origin/main` using `--head <user>:<branch>`

## Risk Levels

Risk levels are enforced via a PreToolUse hook before every Jira create/edit call. The rubric and classification examples live in [lightspeed-team-harness/hooks/risk-rubric.md](https://github.com/openshift/lightspeed-team-harness/blob/main/hooks/risk-rubric.md).
