#!/bin/bash
# Install only this clone's pre-commit guard; preserve any existing foreign hook.
# Undo: unlink the installed pre-commit symlink (verify its target first).
set -eu
ROOT="$(git -C "$(dirname "$0")/.." rev-parse --show-toplevel)"
SOURCE="$ROOT/tools/hooks/pre-commit"
HOOKS="$(git -C "$ROOT" rev-parse --git-path hooks)"
case "$HOOKS" in /*) ;; *) HOOKS="$ROOT/$HOOKS" ;; esac
TARGET="$HOOKS/pre-commit"
if [ ! -x "$SOURCE" ] || [ ! -f "$ROOT/tools/check_secret_literals.py" ]; then
  echo "secret-literals: tracked tooling missing or not executable; not installed." >&2
  exit 1
fi
if [ -L "$TARGET" ] && [ "$(readlink "$TARGET")" = "$SOURCE" ]; then
  echo "secret-literals: hook already installed."
  exit 0
fi
if [ -e "$TARGET" ] || [ -L "$TARGET" ]; then
  echo "secret-literals: existing pre-commit hook preserved; install manually after review." >&2
  exit 1
fi
mkdir -p "$HOOKS"
ln -s "$SOURCE" "$TARGET"
echo "secret-literals: installed blocking pre-commit hook."
