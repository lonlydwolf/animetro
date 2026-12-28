#!/bin/sh
# Builds Animetro.app: a native macOS window around the web app (no server needed).
# Needs Xcode or the Command Line Tools (`xcode-select --install`), and Node with `npm ci` run once (TypeScript).
#   ./macos/build.sh               -> build/Animetro.app (runs on Apple Silicon and Intel)
#   ./macos/build.sh --install     -> also copies it to /Applications
# The app gets package.json's version. VERSION can only confirm it (the release workflow passes the tag): another one stops the build.
set -e
cd "$(dirname "$0")/.."
APP=build/Animetro.app
# The app's scripts are TypeScript in src/: compile them into web/js/ first (type errors stop the build).
if [ ! -x node_modules/.bin/tsc ]; then
  echo "TypeScript isn't installed: run \`npm ci\` first (Node 20 from 20.19, 22 from 22.13, or 24 or later)." >&2
  exit 1
fi
STAMP=$(node macos/release.mjs version) # checked before anything is removed
rm -rf web/js # so the app carries no script left over from a renamed or deleted source
node_modules/.bin/tsc -p .
rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/web"
cp -R web/. "$APP/Contents/Resources/web/"
cp macos/Info.plist "$APP/Contents/"
cp macos/Animetro.icns "$APP/Contents/Resources/"
plutil -replace CFBundleShortVersionString -string "$STAMP" "$APP/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$STAMP" "$APP/Contents/Info.plist"
# one binary for both Mac chips
for arch in arm64 x86_64; do
  swiftc -O -parse-as-library -target "$arch-apple-macos13" macos/Animetro.swift -o "build/Animetro-$arch"
done
lipo -create build/Animetro-arm64 build/Animetro-x86_64 -output "$APP/Contents/MacOS/Animetro"
rm build/Animetro-arm64 build/Animetro-x86_64
codesign --force --sign - "$APP" >/dev/null 2>&1   # ad-hoc signature so macOS will open a locally built app
echo "Built $APP"
if [ "$1" = "--install" ]; then
  rm -rf /Applications/Animetro.app
  cp -R "$APP" /Applications/
  echo "Installed /Applications/Animetro.app"
fi
