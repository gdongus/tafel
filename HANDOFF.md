# Tafel handoff to Codex

This note records the state of `main` on December 11, 2026, at design revision `324fb3b`. See [AGENTS.md](AGENTS.md) for project rules and responsibilities.

## Next step at the time of handoff

The user found the old and new designs too similar. Three distinct visual directions were under discussion before the next implementation. The user had yet to choose one.

- Minimal Premium with a reduced toolset and precise typography
- Creative Studio with vivid colors and distinctive frames
- Modern Professional with a clear hierarchy and grouped tools

Compare the directions using the same retrospective board with three columns, several notes and one selection. Make the toolbar, notes, frame titles and context bar visibly distinct in each design. Use Miro as the interaction reference. The user wants continuous center guides across objects.

## Implementation and verification

D1 through D9 covered colors, typography, icons, paper edges, selection, transitions, the grid and frames, dark mode and optional focus mode in the board menu. The latest local build produced one 304,056-byte HTML file. Aim for under 300 KiB with a hard limit of 310 KiB. Add no runtime dependencies. Keep testing and benchmarking local and retain GitHub Pages.

All 128 unit tests passed. Chromium tests, including iPhone and Android profiles, intermittently failed when creating a second note. Reruns passed. Live synchronization succeeded only in a diagnostic run with a local STUN server. WebKit was unavailable. With 1,000 objects and 4× CPU throttling, CPU time for dragging rose from 4.55 to 6.98 ms per frame. Sustained 60 fps on physical hardware remains unverified.

## Muse in a new environment

Codex coordinates the work. The external worker `scripts/worker/run-muse.sh` defaults to `muse-ember-1.1` at `max` effort using the Muse subscription. See the [worker guide](scripts/worker/README.md). The CLI, login and network access to Muse are specific to each environment. If necessary, run `muse login` in the target environment. Never copy credentials from another environment. The wrapper requires an isolated container because it disables Muse's internal sandbox and approval prompts.
