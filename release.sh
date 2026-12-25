#!/usr/bin/env bash
set -uo pipefail
cd "$(dirname "$0")"

MODE="${1:-}"
VERSION="${2:-}"
TAG="v$VERSION"
NAME="bandage"
ASSETS=(dist/bandage.wasm dist/bandage-linux-x64)

usage() {
    echo "usage: ./release.sh check|dry|publish VERSION" >&2
    exit 2
}

[ "$#" -eq 2 ] || usage
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || usage
case "$MODE" in check|dry|publish) ;; *) usage ;; esac

FAILED=0
pass() { echo "ok   $1"; }
fail() { echo "FAIL $1"; FAILED=1; }
skip() { echo "skip $1"; }

COMMIT="$(git rev-parse HEAD)"
BRANCH="$(git symbolic-ref --short HEAD 2>/dev/null || echo HEAD)"

# Working tree.
if [ -z "$(git status --porcelain)" ]; then
    pass "working tree clean"
else
    fail "working tree clean"
fi

# Branch and remote position.
if [ "$MODE" = dry ]; then
    skip "on main and equal to origin/main (dry run on $BRANCH at ${COMMIT:0:12})"
elif [ "$BRANCH" = main ] && [ "$(git rev-parse origin/main 2>/dev/null || true)" = "$COMMIT" ]; then
    pass "on main and equal to origin/main"
else
    fail "on main and equal to origin/main (on $BRANCH at ${COMMIT:0:12})"
fi

# Manifest version.
MANIFEST_VERSION="$(sed -n 's/^[[:space:]]*version:[[:space:]]*"\([^"]*\)".*/\1/p' package.blood | head -n 1)"
if [ "$MANIFEST_VERSION" = "$VERSION" ]; then
    pass "package.blood version is $VERSION"
else
    fail "package.blood version is $VERSION (found '${MANIFEST_VERSION:-none}')"
fi

# No path dependencies in the root package manifest.
if grep -Eq 'source:[[:space:]]*\.Path' package.blood; then
    fail "no path dependencies in package.blood"
else
    pass "no path dependencies in package.blood"
fi

# Changelog dated section with text.
NOTES="$(awk -v v="$VERSION" '
    index($0, "## [" v "] - ") == 1 && $0 ~ /^## \[[^]]+\] - [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]$/ {
        found = 1
        next
    }
    found && $0 ~ /^## \[/ { exit }
    found { print; if (NF) body = 1 }
    END { if (!found || !body) exit 1 }
' CHANGELOG.md)"
if [ "$?" -eq 0 ]; then
    pass "CHANGELOG.md has a dated section for $VERSION with text"
else
    fail "CHANGELOG.md has a dated section for $VERSION with text"
    NOTES=""
fi

# Tag absent locally and on origin.
if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null 2>&1; then
    fail "tag $TAG does not exist locally"
else
    pass "tag $TAG does not exist locally"
fi
if remote_tags="$(git ls-remote --tags origin "refs/tags/$TAG" 2>&1)"; then
    if [ -n "$remote_tags" ]; then
        fail "tag $TAG does not exist on origin"
    else
        pass "tag $TAG does not exist on origin"
    fi
else
    fail "tag $TAG does not exist on origin (cannot query origin)"
fi

# Check and tests.
if output="$(blood check 2>&1)"; then
    pass "blood check"
else
    fail "blood check"
    printf '%s\n' "$output" | tail -n 20 >&2
fi
if output="$(blood test . --timeout=300 2>&1)"; then
    pass "blood test ."
else
    fail "blood test ."
    printf '%s\n' "$output" | tail -n 20 >&2
fi

# Fetch and use the current commit from an empty package through .Git.
TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT
if [ "$MODE" = dry ]; then
    URL="$PWD"
else
    URL="$(git remote get-url origin)"
fi
if (cd "$TMP" && blood new app >/dev/null 2>&1) &&
   cat > "$TMP/app/package.blood" <<PKG &&
Package {
    name: "app"
    version: "0.1.0"
    entry: "app.main"
    deps: [
        Dep { name: "bandage", source: .Git { url: "$URL", rev: "$COMMIT" }, caps: [.Fs] },
    ]
    grants: [
        Grant { via: ["bandage", "audio"], caps: [.Fs] },
    ]
}
PKG
   cat > "$TMP/app/main.blood" <<'MAIN' &&
namespace app

pub fn main() -> u8 {
    try { if bandage.parse("music-box: c d e")?.notes.len() == 3 { 0 } else { 1 } } catch { _ => 1 }
}
MAIN
   output="$(cd "$TMP/app" && blood pkg lock 2>&1 && blood run 2>&1)"
then
    pass "an empty package fetches and uses $NAME at ${COMMIT:0:12} through .Git"
else
    fail "an empty package fetches and uses $NAME at ${COMMIT:0:12} through .Git"
    printf '%s\n' "${output:-}" | tail -n 20 >&2
fi

# What people download, built from this commit.
mkdir -p dist
if output="$( { ./web/build.sh && cp web/bandage.wasm dist/ && blood build bandage.main --release -o dist/bandage-linux-x64; } 2>&1)"; then
    pass "built ${ASSETS[*]}"
else
    fail "built ${ASSETS[*]}"
    printf '%s\n' "$output" | tail -n 20 >&2
fi
if [ -n "$(git status --porcelain)" ]; then fail "the site has the same build as this commit (git status shows what differs)"; else pass "the site has the same build as this commit"; fi

if [ "$MODE" = check ]; then
    exit "$FAILED"
fi

ASSET_FILES=()
for f in "${ASSETS[@]}"; do
    [ -f "$f" ] && ASSET_FILES+=("$f")
done

if [ "$MODE" = dry ]; then
    echo "dry: publish would run:"
    echo "  git tag -a $TAG -m \"Release $VERSION\""
    echo "  git push origin $TAG"
    if [ "${#ASSET_FILES[@]}" -gt 0 ]; then
        echo "  gh release create $TAG --title $TAG --notes-file <changelog section> ${ASSET_FILES[*]}"
        for f in "${ASSET_FILES[@]}"; do
            echo "  asset $f ($(wc -c < "$f") bytes)"
        done
    else
        echo "  gh release create $TAG --title $TAG --notes-file <changelog section> (no assets)"
    fi
    exit "$FAILED"
fi

if [ "$FAILED" -ne 0 ]; then
    echo "release: checks failed, nothing published" >&2
    exit 1
fi

NOTES_FILE="$TMP/notes.md"
printf '%s\n' "$NOTES" > "$NOTES_FILE"
if ! git tag -a "$TAG" -m "Release $VERSION"; then
    echo "release: could not create tag $TAG" >&2
    exit 1
fi
if ! git push origin "$TAG"; then
    echo "release: could not push tag $TAG" >&2
    exit 1
fi
if ! gh release create "$TAG" --title "$TAG" --notes-file "$NOTES_FILE" "${ASSET_FILES[@]}"; then
    echo "release: could not create the GitHub release" >&2
    exit 1
fi
