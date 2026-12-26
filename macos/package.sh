#!/bin/sh
# Packs build/Animetro.app into the files a release publishes, and checks them as someone who downloads them gets them.
# The release workflow runs this for a tag and for a dry run alike, and so can you: it opens nothing and publishes nothing.
#   ./macos/build.sh && ./macos/package.sh   -> build/release/: Animetro-<version>-macOS.zip and .dmg, a .sha256 for each,
#                                               and notes.md, the text of the release
#   ./macos/package.sh check [folder]        -> only checks the files in there (default: build/release)
# The version is package.json's, as in build.sh: VERSION can only confirm it. An app built from another version, missing
# notes, and a damaged or incomplete file are each refused: the reason on stderr, exit code 1.
set -e
cd "$(dirname "$0")/.."
APP=build/Animetro.app
OUT=build/release
fail() { echo "package: $*" >&2; exit 1; }

case "$#:$1" in
  0:) ;;
  1:check) ;;
  2:check) OUT=$2 ;;
  *) echo "Usage: ./macos/package.sh [check [folder]]" >&2; exit 2 ;;
esac
STAMP=$(node macos/release.mjs version)
NAME="Animetro-$STAMP-macOS"

TMP=$(mktemp -d "${TMPDIR:-/tmp}/animetro-package.XXXXXX") # named, because a bare `mktemp -d` ignores TMPDIR here
VOLUME="$TMP/volume"
MOUNTED=
# A volume can be busy for a moment after it was read (Spotlight, XProtect).
detach() {
  for wait in 1 2 3; do
    if hdiutil detach -quiet "$VOLUME"; then MOUNTED=; return; fi
    sleep "$wait"
  done
  hdiutil detach -quiet -force "$VOLUME" && MOUNTED=
}
# rmdir, not rm -r, for the mount point: whatever happens, nothing is deleted through it.
trap '[ -z "$MOUNTED" ] || detach || true; rmdir "$VOLUME" 2>/dev/null || true; [ -e "$VOLUME" ] || rm -rf "$TMP"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

# What has to be true of the app wherever it is: this version, both chips, and an ad-hoc signature that still holds.
check_app() { # path, what to call it
  [ -d "$1" ] && [ ! -L "$1" ] || fail "$2 isn't there."
  for key in CFBundleShortVersionString CFBundleVersion; do
    is=$(plutil -extract "$key" raw -o - "$1/Contents/Info.plist") || fail "$2 has no $key."
    [ "$is" = "$STAMP" ] || fail "$2 is version $is, but package.json says $STAMP. Build it again: ./macos/build.sh"
  done
  case "$(lipo -archs "$1/Contents/MacOS/Animetro")" in
    'arm64 x86_64' | 'x86_64 arm64') ;;
    *) fail "$2 isn't for both Apple Silicon and Intel." ;;
  esac
  codesign --verify --deep --strict "$1" || fail "$2's signature doesn't hold."
  codesign -dv "$1" 2>&1 | grep -qx 'Signature=adhoc' || fail "$2 isn't signed ad hoc."
}
# The .sha256 has to be this file's, name included: `shasum -c` alone would take one that is about another file.
check_sum() {
  [ -f "$OUT/$1" ] || fail "$1 is missing."
  [ -f "$OUT/$1.sha256" ] || fail "$1.sha256 is missing."
  (cd "$OUT" && shasum -a 256 "$1") | cmp -s - "$OUT/$1.sha256" || fail "$1 doesn't match its checksum."
}
check() {
  check_sum "$NAME.zip"
  check_sum "$NAME.dmg"

  mkdir "$TMP/unzipped"
  ditto -x -k "$OUT/$NAME.zip" "$TMP/unzipped" || fail "$NAME.zip can't be unpacked."
  [ "$(ls -A "$TMP/unzipped")" = Animetro.app ] || fail "$NAME.zip has something besides the app."
  check_app "$TMP/unzipped/Animetro.app" "The app in $NAME.zip"

  hdiutil verify -quiet "$OUT/$NAME.dmg" || fail "$NAME.dmg is damaged."
  mkdir "$VOLUME"
  MOUNTED=maybe # from here on, also when this is interrupted halfway
  # -nobrowse: neither Finder nor the desktop shows it
  hdiutil attach -quiet -nobrowse -noautoopen -readonly -mountpoint "$VOLUME" "$OUT/$NAME.dmg" || { MOUNTED=; fail "$NAME.dmg can't be opened."; }
  # Names that start with a dot are the file system's own.
  [ "$(ls "$VOLUME")" = "$(printf 'Animetro.app\nApplications')" ] || fail "$NAME.dmg has to hold Animetro.app and Applications, nothing else."
  [ "$(readlink "$VOLUME/Applications")" = /Applications ] || fail "Applications in $NAME.dmg isn't a link to /Applications."
  check_app "$VOLUME/Animetro.app" "The app in $NAME.dmg"
  diff -r "$TMP/unzipped/Animetro.app" "$VOLUME/Animetro.app" >/dev/null || fail "The .zip and the .dmg hold different apps."
  detach || fail "$NAME.dmg is still mounted at $VOLUME."
}

if [ "$1" != check ]; then
  check_app "$APP" "$APP" # before the last files are removed
  node macos/release.mjs page "v$STAMP" > "$TMP/notes.md"
  rm -rf "$OUT"
  mkdir -p "$OUT"
  mv "$TMP/notes.md" "$OUT/notes.md"
  ditto -c -k --keepParent "$APP" "$OUT/$NAME.zip"
  mkdir "$TMP/image"
  ditto "$APP" "$TMP/image/Animetro.app"
  ln -s /Applications "$TMP/image/Applications"
  # hdiutil fills a volume of its own for this, and on GitHub's Macs that is now and then "busy". (makehybrid needs no
  # volume, but it marks the files for Finder, and then the app's signature no longer holds.)
  for try in 1 2 3; do
    if hdiutil create -quiet -volname Animetro -srcfolder "$TMP/image" -fs HFS+ -format UDZO -ov "$OUT/$NAME.dmg"; then break; fi
    [ "$try" -lt 3 ] || fail "hdiutil couldn't make $NAME.dmg."
    echo "package: hdiutil couldn't make $NAME.dmg, trying again" >&2
    sleep 5
  done
  for file in "$NAME.zip" "$NAME.dmg"; do (cd "$OUT" && shasum -a 256 "$file" > "$file.sha256"); done
fi
check
echo "Checked $OUT:"
cat "$OUT/$NAME.zip.sha256" "$OUT/$NAME.dmg.sha256"
