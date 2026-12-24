# Contributing to Twiggy Genie

Thanks for helping. This is a small, single-app Next.js project; the bar is
simple: keep the guardrails in code, keep the MCP contract stable, and keep
the numbers honest.

## Setup

Requirements: Node.js ≥ 20.

```bash
npm install
cp .env.example .env.local   # optional — the app runs with zero keys
npm run dev                  # http://localhost:3000
```

## Before you open a pull request

Run the same gates CI runs (`.github/workflows/ci.yml`):

```bash
npm run lint
npm run typecheck
npm run validate-data
npm run build
npm run start -- -p 3100 &   # in another terminal, or background it
BASE_URL=http://localhost:3100 npm test
BASE_URL=http://localhost:3100 npm run eval
npm run format               # Prettier, before committing
```

All 21 integration tests must pass, and the eval must stay at ≥ 95% task
success with **0 constraint violations**. If your change moves an eval
number, update `eval-results.json` and the README table in the same PR and
explain why — never tune the eval to hide a failure.

## Ground rules

- **Guardrails are code, not prompts.** Allergen, diet, confirmation and
  high-value checks live in `lib/guardrails.ts` / `lib/commerce.ts` and are
  shared by MCP, REST and web chat via `lib/tools.ts`. A change that lets a
  model talk its way past a check will not be merged.
- **Don't break the MCP/eval contract.** Tool names, the eval-token flow and
  legacy error codes/statuses are relied on by automated tests. Additive
  changes are fine; renames need a contract version bump and a changelog
  entry.
- **Validate at the boundary.** New inputs get a zod schema in
  `lib/schemas.ts`; new errors use `ApiError` codes from `lib/errors.ts`.
- **Storage goes through the repository layer** (`lib/repo/`), never direct
  map/JSON access from domain code.
- **No secrets in the repo.** `.env.example` documents variable names only.
  Set a real `TWIGGY_SECRET` in deployments; never commit one.
- **Dataset ids are stable** (`R001`, `D0001`, …). Run
  `npm run validate-data` after touching `data/*.json`.
- Keep files small and single-purpose; add a test in `tests/` for any new
  guardrail, endpoint or tool behaviour.

## Reporting issues

Bug reports: include the surface (web chat / REST / MCP), the profile
(diet/allergens/city), the exact request or message, and the `request_id`
from the response if you have one. Security issues — especially guardrail
bypasses — go through the private route in [SECURITY.md](SECURITY.md), not
a public issue.

## Licence

By contributing you agree your contributions are licensed under the
[MIT License](LICENSE).
