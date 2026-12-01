# Sponsor access readiness: Gemini and Codex

Status on 2026-11-28, written for the advisor meeting on Monday 2026-11-30.

The sponsor is providing two things we do not have yet: a **Gemini API account**,
which the AI assistant calls at runtime, and **Codex**, a coding agent the team
uses to write code. This document records what is already in place for each,
what is still missing, and what happens on the day access arrives, so neither
one waits on us.

AWS access is also pending. Its setup is already written up in
`docs/infra/aws-account-setup.md` and is not repeated here.

## Summary

| | Gemini API | Codex |
| --- | --- | --- |
| Used for | The S-08 assistant (F15), its guardrails (F16), and dashboard narratives (F18) | Writing and reviewing code in this repository |
| Ready now | Configuration, the guardrail contract, the S-08 interface on sample answers | `AGENTS.md`, the rule file Codex reads |
| Missing | The provider client, the tools, and the endpoint behind S-08 | Seats and repository access |
| Blocked on the sponsor for | An API key and a decision on the paid or free tier | Seats for five people and approval to connect the repository |

## Gemini API

### What it is for

The AI layer answers questions such as "which products will run out this month"
by calling read-only tools against the ERP, then explaining the result. It never
writes. When a person asks it to create something, such as a purchase order, it
returns a draft that opens in the normal screen under the normal role checks.
Gemini is the model behind it. It was chosen during design and is already the
configured default.

### Already in place

- **Configuration.** `LLM_PROVIDER` defaults to `gemini` in
  `backend/app/core/config.py`. `LLM_MODEL` and `GEMINI_API_KEY` are listed in
  `.env.example`, and `docker-compose.yml` passes all three to the backend.
  The key is read from the environment only, and `.env` is excluded from git.
- **The guardrail contract.** `backend/app/core/contracts/assistant.py` fixes the
  shape the assistant must work within, so the guardrails hold by construction
  rather than by prompt:
  - A tool receives the tenant from the signed-in session, separately from the
    arguments the model fills in. The model has no field it could use to name
    another organization (R27).
  - Tools are built per request around a session already scoped to the caller's
    organization, so a tool cannot open an unscoped query.
  - There is no kind of tool that writes. A request to create something comes
    back as a `DraftIntent` that a person confirms (R28).
  - `generate_dashboard_narrative` phrases figures the code already computed. The
    model never produces a number that was not handed to it (R31).
- **Isolation, enforced by tests.** The `ai` addon depends only on `base`.
  `backend/tests/architecture/test_addon_deps.py` fails CI if it imports any
  operational addon, ORM model, or database session.
- **The registry slot.** `ai_tools` in `backend/app/core/registry.py` is where each
  module registers its own read-only tools, so the assistant never imports the
  modules it reads.
- **The interface.** The S-08 command bar (Cmd+K) is built and mounted in the app
  shell. It shows an answer, the tools it called, the facts it cited, and a draft
  with "Open as draft". It runs on sample answers in
  `frontend/src/addons/ai/fixtures/ai.ts`, which have the same shape as the
  endpoint response.

### Still missing

| Gap | Where | Size |
| --- | --- | --- |
| No Gemini client library in the backend's dependencies | `backend/pyproject.toml` | Small |
| `Settings` does not declare the API key, so nothing validates it at startup | `backend/app/core/config.py` | Small |
| The provider client, and a fake provider so tests run without a key | `backend/app/addons/ai/service.py` | Medium |
| No module has registered a tool yet | each addon, under `ai_tools` | Medium, one per track (S2-AIX-05) |
| No endpoint behind S-08 | `backend/app/addons/ai/router.py`, `schemas.py` | Medium |
| The command bar still matches sample answers | `frontend/src/addons/ai/hooks/useAsk.ts` | Small once the endpoint exists |
| The AWS setup doc lists the secrets for Secrets Manager but omits `GEMINI_API_KEY` | `docs/infra/aws-account-setup.md` | One line |

Most of this can be built before the key arrives. With a fake provider behind the
same interface, the tools, the endpoint, the guardrail tests, and the S-08 wiring
can all be written and tested now. The key then only changes which provider runs.

### The day the key arrives

1. Put the key in your own `.env` as `GEMINI_API_KEY`, and set `LLM_MODEL` to the
   model the sponsor approves. Do not commit it, and do not paste it in chat,
   issues, or pull requests.
2. `make up`, sign in as the demo owner, open Cmd+K, and ask a question that needs
   a tool, for example a stock question.
3. Check the three guardrails on a real response: the tenant is never in the
   model's arguments, no tool writes, and a create request comes back as a draft.
4. For the deployed environment, store the key in AWS Secrets Manager as
   `sector7/<env>/gemini_api_key`, following the existing naming convention.

### Fallback if the key does not arrive before December 3

The sprint board already plans for this. Its first carry item for CSCE 4902 is
"Ask mode on S-08: three canned tools, no free-form questions". The assistant runs
the same read-only tools on fixed questions, with no model in the path, so the
read-only story and the S-08 screen still demo. The narrative (S3-AIX-03) can fall
back to showing the computed figures without prose.

## Codex

### What it is for

Codex is a coding agent. It reads the repository, makes changes on a branch, and
opens pull requests. It is a development tool, not part of the product, and it
never sees production data.

### Already in place

- **`AGENTS.md` at the repository root**, the file Codex reads before it works. It
  carries every project rule: AI layer isolation, `Decimal` money, tenant scoping
  on every query, server-side totals, ORM-only SQL, the addon layout, and the
  frontend boundaries. It also lists the commands that must pass and the commit
  rules.
- **One rule file for every agent.** `CLAUDE.md` and `GEMINI.md` now import
  `AGENTS.md` instead of carrying their own copies, so the rules cannot drift
  between tools. Edit `AGENTS.md` only.
- **CI as the backstop.** Whatever wrote the code, a pull request must pass lint,
  typecheck, tests, and build on the frontend, and Ruff, the migration cycle, and
  the tests on the backend. The architecture tests catch an agent that crosses an
  addon boundary.

### The day access arrives

1. Each teammate signs in with their own seat. Do not share one account.
2. Connect Codex to `kikaiuto/CSCE4901-Capstone` with access to this one
   repository only.
3. Agents work on branches and open pull requests. Nobody, human or agent, pushes
   to `main`, and every pull request gets a human review before it merges.
4. The student who merges a change owns it. Commits carry no tool attribution.

## Questions for the advisors

1. **Gemini tier.** Will the key be on a paid tier? On the free tier, Google may
   use submitted content to improve its products. Our seed data is synthetic, so
   the risk is low, but the advisors should decide, and we should confirm the
   current terms.
2. **Model and quota.** Which model does the sponsor want us to use? What rate
   limit and monthly cap come with the key? A demo needs a few dozen calls. A
   test suite that called the live API would need far more, which is why the
   tests use a fake provider.
3. **Codex seats.** Is it one seat per teammate, five in total? Can it be
   connected to the team's GitHub repository?
4. **Using agents in graded work.** Is code written with Codex acceptable in
   graded sprint work? If it is, how should we show what was ours: pull request
   descriptions, the traceability matrix, or something else? The syllabus
   penalises a teammate who writes no code, so this needs a clear answer before
   anyone relies on it.
5. **Timing.** If neither arrives before Thursday December 3, is the canned-tool
   fallback for S-08 acceptable for the Sprint 3 grade?
