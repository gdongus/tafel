#!/usr/bin/env python3
"""PreToolUse hook of the Muse worker (scripts/worker/run-muse.sh): blocks shell commands whose segment starts with a
prefix from scripts/worker/denylist.txt. Reads the hook event as JSON on stdin; exit 2 blocks with the reason on stderr.

Usage: muse-deny-hook.py <denylist> [log-file]
"""
import json
import re
import shlex
import sys


def commands(value):
    """Every string under a key that looks like a shell command."""
    if isinstance(value, dict):
        for key, child in value.items():
            if key in ('command', 'cmd', 'script') and isinstance(child, str):
                yield child
            else:
                yield from commands(child)
    elif isinstance(value, list):
        for child in value:
            yield from commands(child)


def segments(command):
    for part in re.split(r'&&|\|\||;|\||\n|\$\(|`', command):
        part = part.strip().lstrip('({ ').strip()
        # Drop leading variable assignments and wrappers such as `env X=1`, `sudo`, `nohup`, `timeout 5`.
        try:
            words = shlex.split(part)
        except ValueError:
            words = part.split()
        while words and (re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*=.*', words[0])
                         or words[0] in ('env', 'sudo', 'nohup', 'exec', 'command', 'builtin', 'time')):
            words = words[1:]
        if words and words[0] == 'timeout':
            words = words[2:] if len(words) > 1 else []
        if words and words[0].startswith('-'):
            words = words[1:]
        yield ' '.join(words)


def blocked(command, prefixes):
    for segment in segments(command):
        normalized = re.sub(r'^\./', '', segment)
        normalized = re.sub(r'^(?:/[^ ]*/)?(bash|sh|dash|zsh|fish|git|vi|vim|nano|emacs|tmux|screen)\b', r'\1', normalized)
        for prefix in prefixes:
            if normalized == prefix or normalized.startswith(prefix + ' '):
                return prefix
    return None


def main():
    prefixes = [line.strip() for line in open(sys.argv[1]) if line.strip() and not line.startswith('#')]
    raw = sys.stdin.read()
    if len(sys.argv) > 2:
        with open(sys.argv[2], 'a') as log:
            log.write(raw.replace('\n', ' ')[:4000] + '\n')
    try:
        event = json.loads(raw)
    except ValueError:
        return 0
    for command in commands(event):
        prefix = blocked(command, prefixes)
        if prefix:
            print(f'Blocked by the tafel worker denylist ({prefix}): the main agent does this.', file=sys.stderr)
            return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
