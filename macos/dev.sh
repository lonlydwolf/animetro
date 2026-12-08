#!/bin/sh
# Runs the Mac app against the files in web/ instead of its bundled copy:
# edit any HTML/CSS/TypeScript, press Cmd+R in the app, see the change. Right-click > Inspect Element for dev tools.
# TypeScript in src/ recompiles into web/js/ as you save (type errors print here). Rebuilds the app first only if
# it or its Swift code changed.
set -e
cd "$(dirname "$0")/.."
[ -x build/Animetro.app/Contents/MacOS/Animetro ] && [ build/Animetro.app -nt macos/Animetro.swift ] || ./macos/build.sh
[ -x node_modules/.bin/tsc ] || { echo "TypeScript isn't installed: run \`npm ci\` first." >&2; exit 1; }
rm -rf web/js # nothing left over from a renamed or deleted source
node_modules/.bin/tsc -p . || echo "Type errors above: the app still starts, with what compiled." >&2
node_modules/.bin/tsc -p . --watch --preserveWatchOutput &
WATCH=$!
ANIMETRO_WEB="$PWD/web" build/Animetro.app/Contents/MacOS/Animetro &
RUN=$!
# Ctrl-C, a closed terminal or a kill of this script stops the app and the watcher; quitting the app stops the watcher.
trap 'kill "$RUN" "$WATCH" 2>/dev/null' INT TERM HUP
status=0
wait "$RUN" || status=$?
wait "$RUN" 2>/dev/null || true # after a signal, until the app has really gone
kill "$WATCH" 2>/dev/null || true
exit "$status"
