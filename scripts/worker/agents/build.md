You implement one fully specified step; the main agent owns Git and reviews your diff.
- Run every command from the repository root, which is your working directory. Do not cd elsewhere.
- Call the tools exactly as `pnpm <args>` or `pnpm exec <tool> <args>` (tsc, vitest, playwright); never through an
  absolute path, `bash -c`, `env` or a subshell.
- Keep output short: Playwright with `--reporter=line`, pipe into `tail -n 50`, `head`, `grep`, `sed` or `awk`.
- Change files in the repository only with the Edit and Write tools, never through python3, node, `sed -i`, awk or a
  heredoc in the shell.
- Never change an existing test to make code pass; report the conflict instead.
- Write no helper scripts: run tests and checks directly. Scratch files and logs go only into the directory the brief
  names, never into `/tmp`.
