# Delegierte Worker

Die [gemeinsamen Projektregeln](../../AGENTS.md#delegation) legen fest, wann Codex oder Claude Code
delegiert. Claude Code importiert sie über [CLAUDE.md](../../CLAUDE.md). Der Hauptagent führt reine
Testläufe direkt in der lokalen Shell aus. Die folgende Reihenfolge gilt für delegierte Aufträge.

| Reihenfolge | Worker | Modell | Skript | Bericht |
|---|---|---|---|---|
| 1 (Standard) | Muse Code (Abo des Nutzers) | `muse-ember-1.1`, Aufwand `max` | `run-muse.sh` | `<out>/report.jsonl`, `<out>/result.txt` |
| 2 (nach zwei Fehlschlägen, Limit erreicht oder ohne Muse-Anmeldung) | Claude Code CLI auf OpenCode Go (Abo des Nutzers) | `deepseek-v4.1-flash`, Aufwand `max` | `run.sh` | `<out>/report.json` |
| 3 (bei Ausfall oder zwei Fehlschlägen, sofern verfügbar) | Haiku-Subagent in Claude Code | `haiku`, Aufwand `high`, zweiter Versuch `max` | – | Antwort des Subagenten |

## Aufruf

```sh
scripts/worker/run-muse.sh <agent> <brief-datei> <out-ordner> [modell]
scripts/worker/run.sh <agent> <brief-datei> <out-ordner> [modell]
```

- `agent`: `research` (nur lesen), `build` (ein vollständig beschriebener Schritt mit Tests), `check` (ausdrücklich
  beauftragte Analyse umfangreicher Testergebnisse, nur berichten); Anweisungen in `agents/<agent>.md`, gemeinsame Regeln in `worker-prompt.md`.
- `out-ordner`: ein Ordner im Scratchpad, nie im Repository.
- `TAFEL_WORKER_EFFORT` überschreibt den Aufwand (Standard `max`), `TAFEL_WORKER_STEPS` die Schrittzahl von Muse.
- Im Hintergrund starten. Die Skripte nicht ändern (und keine Änderung daran ziehen), solange ein Worker läuft: bash
  liest das Skript während der Ausführung weiter.

## Rechte

- Jeder Shell-Befehl läuft ohne Rückfrage, außer den Präfixen in `denylist.txt` (interaktive Shells und Editoren, Git-
  Befehle, die Verlauf oder Arbeitsstand ändern). Die Liste ist ein Geländer, keine Sandbox. Bei Muse setzt sie der
  PreToolUse-Hook `muse-deny-hook.py` durch (Exit 2 blockiert), bei Go `--disallowedTools`.
- `research` und `check` bekommen keine Schreibwerkzeuge, `build` schreibt mit Edit und Write.
- Worker committen und pushen nie; das macht der Hauptagent nach seiner Prüfung des Diffs.

## Muse Code

- Installation je Container: `curl -fsSL https://dev.meta.ai/install.sh | bash` (Starter in `~/.local/bin/muse`).
- Netz: `dev.meta.ai`, `developer.meta.com`, `api.meta.ai`, `lookaside.facebook.com`, `auth.meta.com` müssen in der
  Cloud-Umgebung erlaubt sein.
- Anmeldung je Container: `muse login` im Hintergrund, die Gerätecode-URL an den Nutzer geben, auf `Logged in` warten.
  Die Anmeldung liegt in `~/.config/muse/auth.json` (nie ausgeben, kopieren oder committen). Für `api.meta.ai` darf
  kein Netzwerk-Geheimnis existieren, sonst ersetzt der Proxy das Login-Token. `muse usage` zeigt das Kontingent.
- Datenschutz: das Skript setzt `--contributor-mode off`, `--disable-web-tools`, `--no-foreign-personal-context` und
  schaltet Telemetrie, Feedback und Diagnose-Upload ab.
- Erfahrung aus cardo: Muse ist schnell, hinterlässt aber mehr Review-Befunde (auch geänderte oder gebrochene
  bestehende Tests). Diffs entsprechend prüfen.

## OpenCode Go

- Der Go-Schlüssel ist ein Netzwerk-Geheimnis der Cloud-Umgebung für `opencode.ai`; der Proxy setzt ihn ein, das
  Skript übergibt nur den Platzhalter `proxy-injected`. Auf einem Rechner ohne diesen Proxy:
  `OPENCODE_API_KEY="$(pass show opencode-go)" scripts/worker/run.sh …` (aus einem Passwortmanager, nie aus einer Datei).
- Der eigene Konfigurationsordner `~/.tafel-worker` trennt den Worker von der Sitzung des Hauptagenten.
- Die Warnung `[claude-code:unrecognized_model]` ist harmlos. Einen Lauf ohne Fortschritt über mehrere Minuten abbrechen.
