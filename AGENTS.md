# TracerAI contributor guide

Keep this file at the repository root. It applies to human contributors and coding agents working on the HackOrbit demo.

## Start here

1. Read [PRD.md](PRD.md) for the user journey and [TECHNICAL_ARCHITECTURE.md](TECHNICAL_ARCHITECTURE.md) for the wire format. For all UI work, follow [FRONTEND.md](FRONTEND.md) for layouts, state, motion and acceptance checks.
2. Open `fixtures/ambiguous.json`. Each fixture pairs a request with its expected response. The starter contains specs and examples only. Application directories and commands below are implementation targets.
3. Pick a workstream. Keep edits scoped to your task and preserve teammates’ changes. Coordinate shared field changes before merging. Update the contract, both consumers and fixtures together.

## Who edits what

| Owner | Branch | Files and outputs |
|---|---|---|
| A • reasoning | `dev-a` | Backend entry point, shared models, solver, decisions, resolving offsets, evidence removal and solver tests. Register all three routes at CP1. Own shared dependency changes. |
| B • perception and interface | `dev-b` | Extraction and explanation routers, vision and witness adapters, cache, claim validator, their tests and the entire frontend. Start the mock dashboard immediately. |
| Both | `integration` | Agree on request and response formats before branching. A commits shared changes once. B checks consumers. Keep the seven fixtures unchanged unless both approve a contract revision. |

## Merge checkpoints

Start from one shared commit. Create `integration` from `main`, then both work branches from `integration`. At each checkpoint, review the changed files, merge A and then B into `integration`, and run the checks on that combined version. A teammate should demonstrate the result to the other. Record the passing commit and sync both work branches from it. Keep `main` stable until CP5.

| Gate | A delivers | B delivers | Both must see before passing |
|---|---|---|---|
| CP1 · 2 h | API stubs, schema, test discovery | Vite shell and fixture switcher | API docs at `localhost:8000/docs` show all three routes. At `localhost:5173` switch samples with backend stopped. Seven fixture cases are collected. |
| CP2 · 6 h | Complete solve response with rejection reasons | Extraction sample and explanation templates | All seven tests pass against the original expectations. Explain the 4 s and 11 s boundary. Inspect one real extraction and confirm both dock markings are null. |
| CP3 · 12 h | Live solve and next observation | Upload, review, solve and validated explanation wired together | Disable sample mode. Upload four stills, inspect the actual API calls and demonstrate ambiguous → blurred → exact. See the PRD checks. |
| CP4 · 18 h | Recompute edits and verify second venue | Timeline, what-if controls, offline modes and reset | Run the challenge tests in both technical guides. Confirm the second venue recommends recall. Freeze features. |
| CP5 · 22 h | Clean setup, backend tests and README | Frontend build, demo rehearsal and backup video | Run the entire walkthrough three times, including on a second laptop. Confirm no secrets are tracked. Promote the tested integration commit to main and rerun a smoke test. |

If a check fails, record the input, expected result and actual result. Fix it on the owning branch, merge the fix and repeat the failed check plus the seven fixtures. Keep the last passing commit available. If the solver is still failing at hour 8, pause optional UI polish and debug the smallest failing case together. Reserve hours 22–24 for fixes and presentation.

## Prompts for each coding agent

Replace the bracketed fields. Use one checkpoint per request.

**Start the task**

> Read AGENTS.md and the linked contracts. I am Dev [A/B] on [branch]. Implement only [checkpoint and feature]. First summarize the input, processing, expected output and files you own. Preserve the shared JSON contract and existing tests. Run relevant checks. Tell me what I can click or inspect to verify the result. Stop before merging.

**Verify before merge**

> Explain the feature in plain language. Show actual input and output, commands run, test results and a table of expected versus actual behavior. List changed files, remaining mocks, hardcoded values, skipped checks and risks to the other developer. Demonstrate one changed input. Mark untested checks as unverified. Do not change expected results to make a test pass.

**Improve a failed result**

> At [checkpoint], I used [input or clicks]. I expected [result] but saw [actual result]. Reproduce it first. Trace the issue through extraction, request, solver response and screen. Identify the first incorrect step, add a regression test, make the smallest fix in your area and show the before/after evidence. Flag any shared contract change for both owners.

## Rules for every change

- Keep model calls outside the solver. Use one shared integer offset per scenario, inclusive bounds and one-to-one assignments. Never infer identity from arrival order.
- Derive decisions from all feasible assignments. Handle zero survivors before testing agreement. Witness evidence can annotate results only.
- Keep unknown markings null. Keep event observations, the inventory mapping and the operator’s required item separate. Never use the intended destination to filter routes.
- Recompute from the original evidence for each edit. Never promote a simulation into observed evidence. Do not reuse an explanation after inputs change.
- Keep API keys on the backend in local environment variables. Ignore local secrets, raw private uploads and generated caches in Git. Use synthetic or approved demo data for shared examples.
- Reuse existing project tooling once scaffolded. Avoid unrelated refactors, production services and provider-specific code outside adapters.

## Frontend rules

- Inspecting an offset selects a preview only. Changing allowed offsets triggers a new solve. Keep the global verdict tied to the entire reviewed snapshot.
- Keep observed timestamps visible. Label possible routes as reconstructions. Respect reduced motion and retain an equivalent scenario table.
- Discard stale API results, label fixture replay and clear old explanations when inputs change.

## Verification and handoff

Target local commands after scaffolding, from the indicated directories, with dependencies installed.

| Directory | Command | Purpose |
|---|---|---|
| backend | `python -m pytest -q` | Contract and reasoning tests |
| backend | `python -m uvicorn app.main:app --reload --port 8000` | Local API |
| frontend | `npm run dev` | Vite UI with /api proxy |
| frontend | `npm run build` | Type check and production build |

Commit dependency manifests and the frontend lockfile when scaffolding. Document actual installation steps and environment variable names in the project README. Update these commands if tooling changes.

Before handoff, run relevant checks. Verify the +5 s boundary, blurred calibration, exact flash, witness removal, impossible input, reset and second venue. For UI changes check loading, error and offline states. Report changed files, tests actually run, any skipped checks and the next integration step. Keep unmeasured performance claims out of the demo.
