#!/bin/sh
# Runs the Mac app against the files in web/ instead of its bundled copy:
# edit any HTML/CSS/TypeScript, press Cmd+R in the app, see the change. Right-click > Inspect Element for dev tools.
# TypeScript in src/ recompiles into web/js/ as you save (type errors print here). Rebuilds the app first only if
# it or its Swift code changed.
set -e
cd "$(dirname "$0")/.."
[ -x build/Animetro.app/Contents/MacOS/Animetro ] && [ build/Animetro.app -nt macos/Animetro.swift ] || ./macos/build.sh
[ -x node_modules/.bin/tsc ] || { echo "TypeScript isn't installed: run \`npm ci\` first." >&2; exit 1; }
node_modules/.bin/tsc -p . || echo "Type errors above: the app still starts, with what compiled." >&2
node_modules/.bin/tsc -p . --watch --preserveWatchOutput &
WATCH=$!
trap 'kill $WATCH 2>/dev/null' EXIT INT TERM
ANIMETRO_WEB="$PWD/web" build/Animetro.app/Contents/MacOS/Animetro
