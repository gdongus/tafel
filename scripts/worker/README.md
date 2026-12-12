# Delegated workers

The [common project rules](../../AGENTS.md#delegation) define when Codex or Claude Code delegates. Claude Code imports them through [CLAUDE.md](../../CLAUDE.md). The main agent runs tests directly in the local shell. The following order applies to delegated assignments.

| Order | Worker | Model | Script | Report |
|---|---|---|---|---|
| 1 (standard) | Muse Code (user subscription) | `muse-ember-1.1`, effort `max` | `run-muse.sh` | `<out>/report.jsonl`, `<out>/result.txt` |
| 2 (after two failures, limit reached or without Muse login) | Claude Code CLI on OpenCode Go (user subscription) | `deepseek-v4.1-flash`, effort `max` | `run.sh` | `<out>/report.json` |
| 3 (on outage or two failures, if available) | Haiku subagent in Claude Code | `haiku`, effort `high`, second attempt `max` | – | Subagent reply |

## Invocation

```sh
scripts/worker/run-muse.sh <agent> <brief-file> <out-folder> [model]
scripts/worker/run.sh <agent> <brief-file> <out-folder> [model]
```

- `agent` is `research` (read only), `build` (one fully described step with tests) or `check` (explicitly commissioned analysis of extensive test results, report only). Instructions are in `agents/<agent>.md` and common rules are in `worker-prompt.md`.
- `out-folder` is a folder in the scratchpad, never in the repository.
- `TAFEL_WORKER_EFFORT` overrides the effort (default `max`). `TAFEL_WORKER_STEPS` overrides the step count of Muse.
- Start in the background. Do not change the scripts (and do not pull a change to them) while a worker is running. Bash keeps reading the script while it runs.

## Permissions

- Every shell command runs without asking, except for the prefixes in `denylist.txt` (interactive shells and editors, Git commands that change history or working state). The list is a guardrail, not a sandbox. In Muse, the PreToolUse hook `muse-deny-hook.py` enforces it (Exit 2 blocks). In Go, `--disallowedTools` enforces it.
- `research` and `check` receive no write tools. `build` writes with Edit and Write.
- Workers never commit or push. The main agent does that after reviewing the diff.

## Muse Code

- Installation per container with `curl -fsSL https://dev.meta.ai/install.sh | bash` (starter in `~/.local/bin/muse`).
- The domains `dev.meta.ai`, `developer.meta.com`, `api.meta.ai`, `lookaside.facebook.com` and `auth.meta.com` must be allowed in the cloud environment.
- Login per container with `muse login` in the background. Give the device code URL to the user and wait for `Logged in`. Muse stores credentials in `~/.config/muse/auth.json` (never print, copy or commit it). No network secret may exist for `api.meta.ai`, otherwise the proxy replaces the login token. `muse usage` shows the quota.
- For privacy the script sets `--contributor-mode off`, `--disable-web-tools` and `--no-foreign-personal-context` and switches off telemetry, feedback and diagnostic upload.
- In cardo, Muse sometimes changed or broke existing tests. Review test diffs carefully.

## OpenCode Go

- The Go key is a network secret of the cloud environment for `opencode.ai`. The proxy inserts it and the script passes only the placeholder `proxy-injected`. On a machine without this proxy use `OPENCODE_API_KEY="$(pass show opencode-go)" scripts/worker/run.sh …` (from a password manager, never from a file).
- Its own configuration folder `~/.tafel-worker` separates the worker from the session of the main agent.
- The warning `[claude-code:unrecognized_model]` is harmless. Cancel a run with no progress over several minutes.
