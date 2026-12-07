# Round reports (website codespace)

Newest first. Prepend each new report; never replace an old one.

---

## DESK-W1 — the desktop app's first session on the website codespace (7 Dec 2026)

Read-only apart from freeing disk and this file. Run from the Claude desktop app (Code tab) over
SSH, in `/workspaces/calvary-scribblings`.

### 0 · On the codespace?

| check | result |
|---|---|
| `/workspaces/.codespaces` exists | yes |
| `/workspaces/calvary-scribblings` exists | yes |

### 1 · Where the session is

| | |
|---|---|
| pwd | `/workspaces/calvary-scribblings` |
| branch | `claude/quiz-2` (tracks `origin/main`; 3 ahead, 10 behind — the 3 are earlier cuts of ACCOUNT-1 / SERIES-N1 commits that landed on `main` under other hashes) |
| `git status --short` | 14 untracked scratch files only (`_v2.mjs`, `_vshot.mjs`, `_w27inv.mjs`, `_w32raf.mjs`, `_w34*.mjs`, `_w35s0.mjs`, `live-check2.mjs`, `cards/`, `scripts/cards/`, three `scripts/bench-*`/`trace-*` files); nothing modified |
| worktrees at start | 12: the main checkout + `bar-1-2`, `bell-canvas`, `ci-1`, `ci-1-1`, `deps-1`, `p4-b3`, `p4-queue`, `p4-s0`, `qz21-live`, `qz21-wt`, `unrel-1` |

### 2 · FENCE-W1

| | |
|---|---|
| shipped | **Nothing found.** No commit, branch (local or `origin`), doc, memory note or session transcript in this codespace mentions FENCE-W1. `origin/main` is at `322a725f` (UNREL-1, 4 Dec). |
| left | Unknown — it did not run here. If it ran, it ran in another codespace or session. |
| uncommitted / unpushed | None attributable to it. No round is mid-flight (no agent, build or emulator process running). |

### 3 · Tools

| tool | path | version |
|---|---|---|
| node (default) | `/home/codespace/nvm/current/bin/node` | v24.15.0 |
| node 22 (suites) | nvm: `/usr/local/share/nvm/versions/node/v22.22.3` | v22.22.3 — installed, **not the default**; `nvm use 22` before the suites |
| npm | `/home/codespace/nvm/current/bin/npm` | 11.12.1 |
| git | `/usr/local/bin/git` | 2.54.0 |
| gh | `/usr/bin/gh` | 2.92.0, signed in as calvaryscribblings (`repo` scope) |
| deploy: site | push to `main` → Cloudflare Pages Git build | — |
| deploy: rules | `npm run rules:deploy[:db\|:storage]` → repo-local `firebase-tools` | 15.25.1 |
| deploy: Workers | `scripts/workers/upload-*.mjs` (API, never wrangler; wrangler not installed) | — |
| Claude Code | `~/.claude/remote/ccd-cli/2.1.335-4bf1cf401f44` (running); `claude` on PATH | 2.1.336 |

### 4 · Secrets (names only, no values read)

All names in `/workspaces/.codespaces/shared/.env-secrets` are **set** in this shell:
`CLOUDENV_ENVIRONMENT_ID`, `CODESPACE_NAME` (listed twice), `GITHUB_SERVER_URL`, `GITHUB_API_URL`,
`GITHUB_GRAPHQL_URL`, `GITHUB_REPOSITORY`, `INTERNAL_VSCS_TARGET_URL`,
`GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN`, `GITHUB_CODESPACE_TOKEN`, `GITHUB_TOKEN`, `GITHUB_USER`,
`FEATURE_SPARK_POST_COMMIT_CREATE_ITERATION`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`,
`CMS_DEPLOY_HOOK_URL`, `EXPO_ACCESS_TOKEN`, `FIREBASE_SA_KEY`, `PAYSTACK_TEST_SECRET_KEY`,
`STRIPE_TEST_SECRET_KEY`, `PAYSTACK_LIVE_SECRET_KEY`, `STRIPE_LIVE_SECRET_KEY`, `CODESPACES`.

Not a Codespaces secret (unchanged from the browser session): `EDGE_LEDGER_KEY` is a Pages secret,
so a full local `npm run build` stops at the edge guard, as it always has here.

### 5 · Hooks

| file | hooks |
|---|---|
| `~/.claude/settings.json` | none |
| `.claude/settings.json` | absent |
| `.claude/settings.local.json` | none |
| run in this session | none |

### 6 · Disk

Free on `/workspaces`: **3.43 GiB before → 5.23 GiB after** (+1.79 GiB).

| folder | fate | why |
|---|---|---|
| `bell-canvas`, `ci-1`, `ci-1-1`, `deps-1`, `p4-b3`, `p4-queue`, `p4-s0`, `unrel-1` | **removed** (`git worktree remove`) | clean, nothing unpushed, HEAD in `origin/main`, no open files or process cwd; branches kept |
| `bar-1-2` (2.1 GB) | kept | dirty: `public/_redirects` modified |
| `qz21-live` | kept | dirty: `database.rules.json` modified |
| `qz21-wt` | kept | dirty: 18 modified, 8 untracked |
| main checkout | kept | the session's own folder |
| `calvary-private` (`/workspaces`, `~`) | kept | by rule |
| `claude/cards-r1` checkout | not present as a worktree here | — |
| `.claude/worktrees/` | empty | — |
| npm cache (`~/.npm/_cacache`, 900 MB) | **cleared** | `npm cache clean --force` |
| Copilot CLI `~/.cache/copilot/pkg/linux-x64` | kept `1.0.48` | the only version present |

### Verdict

**Yes** — the Fifty to One round can run here exactly as from the browser session: same folder,
same secrets (all set), same tools, `gh` signed in, no hooks. Two things to do at its start, as
before: branch from `origin/main` (the checkout sits on a stale `claude/quiz-2`), and run the
suites under `nvm use 22`. FENCE-W1 left no trace in this codespace.
