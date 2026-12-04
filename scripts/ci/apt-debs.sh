#!/usr/bin/env bash
# CI-1 — the OS packages Playwright's `install --with-deps` needs, kept between runs.
#
# On 4 Dec the run for 5df11e58 was cancelled at its 30-minute limit twice. No test failed. On those
# runners azure.archive.ubuntu.com served the packages at 46–62 kB/s, against 30–128 MB/s
# the day before. The Chromium packages (35 MB) took 9–13 minutes and the WebKit ones (117 MB)
# never finished. The same runners restored the 269 MB browser cache from GitHub in about a
# second. So the .debs now travel the same way.
#
# apt is pointed at a directory of our own ($APT_DEBS) for its downloaded archives. It is
# restored from the Actions cache before the installs and saved after them. apt still resolves
# every package against the image's own index and checks each cached file's hash against it.
# So the packages installed are exactly the ones a download would have fetched. The cache only
# changes where the bytes come from. A package the index has moved past is simply downloaded,
# and the cache is saved again under a new key.
#
# Our own directory, not /var/cache/apt/archives, because an image with a docker-clean hook
# (this codespace has one) empties that directory after every install.
#
#   seed     before the installs: point apt at $APT_DEBS and say what was restored.
#   collect  after the installs: keep only the .debs of packages now installed, at the version
#            installed; make the directory readable for the cache; set `key` (a hash of the
#            file list) and `changed` (true when it differs from what was restored).
#
# Used by every job that runs `playwright install --with-deps` on a push: the four reader-tests
# jobs (CI-1) and rules-browsers and rules-notes in rules-and-hygiene.yml (CI-1.1). Jobs that
# install the same browsers share one key prefix, across both workflows. tests/ci/workflows.test.mjs
# fails a job that installs without the cache, or with its steps out of order.
#
# Counts only, never package contents.
set -euo pipefail

APT_DEBS="${APT_DEBS:-$HOME/apt-debs}"
CONF=/etc/apt/apt.conf.d/99-ci-apt-debs
LIST_AT_SEED="$APT_DEBS/.restored-list"

list() { (cd "$APT_DEBS" && find . -maxdepth 1 -name '*.deb' -printf '%f\n' | LC_ALL=C sort); }

case "${1:-}" in
  seed)
    mkdir -p "$APT_DEBS/partial"
    sudo rm -f "$APT_DEBS/lock"
    list > "$LIST_AT_SEED"
    printf 'Dir::Cache::Archives "%s/";\n' "$APT_DEBS" | sudo tee "$CONF" > /dev/null
    echo "apt archives: $APT_DEBS ($(wc -l < "$LIST_AT_SEED") .debs restored from the cache)"
    ;;
  collect)
    sudo rm -rf "$APT_DEBS/partial" "$APT_DEBS/lock"
    sudo chown -R "$(id -u):$(id -g)" "$APT_DEBS"
    installed="$(dpkg-query -W -f='${Package} ${Architecture} ${Version}\n')"
    kept=0; pruned=0
    while IFS= read -r f; do
      [ -n "$f" ] || continue
      triple="$(dpkg-deb -f "$APT_DEBS/$f" Package Architecture Version | awk -F': ' '{printf "%s ", $2}' | sed 's/ $//')"
      if grep -qxF "$triple" <<< "$installed"; then kept=$((kept + 1)); else rm -f "$APT_DEBS/$f"; pruned=$((pruned + 1)); fi
    done < <(list)
    now="$(list)"
    before="$(cat "$LIST_AT_SEED" 2>/dev/null || true)"
    fetched="$(comm -13 <(printf '%s\n' "$before" | sed '/^$/d') <(printf '%s\n' "$now" | sed '/^$/d') | wc -l)"
    reused="$(comm -12 <(printf '%s\n' "$before" | sed '/^$/d') <(printf '%s\n' "$now" | sed '/^$/d') | wc -l)"
    rm -f "$LIST_AT_SEED"
    key="$(printf '%s\n' "$now" | sha256sum | cut -c1-16)"
    changed=false; [ "$now" = "$before" ] || changed=true
    echo "apt archives: $kept kept ($reused from the cache, $fetched downloaded), $pruned stale removed"
    if [ "$kept" -eq 0 ]; then
      echo "::warning::no .debs collected in $APT_DEBS, so nothing will be cached; check $CONF took effect"
      changed=false
    fi
    sudo rm -f "$CONF"
    if [ -n "${GITHUB_OUTPUT:-}" ]; then
      { echo "key=$key"; echo "changed=$changed"; } >> "$GITHUB_OUTPUT"
    fi
    ;;
  *)
    echo "usage: $0 seed|collect" >&2; exit 2 ;;
esac
