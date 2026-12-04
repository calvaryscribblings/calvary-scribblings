# DEPS-1 (part 1): no apt cache name is the start of another (4 Dec 2026)

CI-1.1's run found that `actions/cache` restores by prefix. `apt-debs-<ImageOS>-chromium-` is
also the start of `apt-debs-<ImageOS>-chromium-webkit-…`, so the Chromium-only jobs restored the
152 MB WebKit set: 196 packages, 177 pruned at once. Each then failed a harmless save.

**The change.**
- Every set name now ends in a dot: `apt-debs-<ImageOS>-chromium.` and `…-chromium-webkit.`. No
  dot can begin another set's name, so neither can be the start of the other. That covers all
  six jobs: four in reader-tests, two in rules-and-hygiene.
- A second restore key falls back to the old `…-chromium-webkit-` name, which holds every
  package both sets need. It is there for one run only, so the first run after the rename
  restores rather than downloads. The job's own name is always tried first, so once a cache
  exists under the new names the fallback is never reached. It can go in any later change to
  these steps.

**The test.** `tests/ci/workflows.test.mjs` now does two more things:
- It collects every apt cache name across the workflows and fails if one is the start of
  another. A built-in mutation feeds it CI-1.1's two names and expects one overlap.
- It checks that each job's first restore key is its own name.

Mutation on the real file: dropping the dot from `rules-browsers` (`…-chromium`) fails the new
test with "apt-debs-${ImageOS:-linux}-chromium is the start of
apt-debs-${ImageOS:-linux}-chromium-webkit.". The job check fails too, because it no longer
finds the key step.

**Checks, Node 22.22.3.** `test:ci`: 1951 of 1951 passed. `lint:ratchet` held at the baseline.

---

# CI-1.1: the same apt cache for rules-and-hygiene (4 Dec 2026)

CI-1 cached apt's downloads for the four reader-tests jobs. `rules-and-hygiene.yml` installed the
same Chromium and WebKit packages uncached, so a slow Ubuntu mirror could still run it out of
time. On 6 Nov (cd3eb6e0) it already had: 9m50s and 10m20s, both on the mirror.

**The jobs changed.**
- `rules-browsers` (`install --with-deps chromium`) and `rules-notes` (`install --with-deps
  chromium webkit`) restore `~/apt-debs` and run `scripts/ci/apt-debs.sh seed` before the
  install. After it they run `collect`, then `actions/cache/save`, but only when the list
  changed.
- The keys are the ones reader-tests already uses (`apt-debs-<ImageOS>-chromium-` and
  `-chromium-webkit-`), because the package sets are the same. So the first rules-and-hygiene
  run can restore what CI-1's run saved.
- What gets installed is unchanged, and so are the browsers, the fonts, the Playwright version and
  every time limit. `scripts/ci/apt-debs.sh` is now in rules-and-hygiene's paths. Its header names
  every job that uses it.
- No other rules-and-hygiene job installs browser packages (`rules`, `drift` and `hygiene` don't).
  `w33-proof.yml` does, but it runs by hand only (workflow_dispatch, against production, last run
  3 Oct). It is left unchanged and exempted by name in the test.

**The test.** `tests/ci/workflows.test.mjs` now splits every workflow into jobs. A job that runs
`playwright install --with-deps` must have the following, in order:
- a cache key step whose browser set matches what it installs;
- a restore of `~/apt-debs` before the first install;
- `seed` between the restore and the install;
- `collect` after the last install;
- a save keyed on the collect's hash, after the collect.

A guard fails the test if fewer than six installing jobs are found. Mutations:
- **On the workflow:** removing `seed` from `rules-browsers` fails it with "rules-browsers: apt
  is not pointed at the cache between the restore and the install".
- **In the test itself:** a missing seed, a collect moved before the install, and a
  `chromium-webkit` job keyed `chromium` are each caught.

**Checks, Node 22.22.3.** `test:ci`: 1949 of 1949 passed. `lint:ratchet` held at the baseline
(128 errors, 90 warnings).

---

# CI-1: reader tests timing out on GitHub (4 Dec 2026)

Reader-tests run 47250389181 (BAR-1.2's `5df11e58`) was cancelled twice. Both times, the job
"the React boundary, doors, print and copy, stories, designed states" hit its 30-minute limit.
The other three jobs passed both times. **No test was slow and nothing hung. The time went on
downloading Ubuntu packages.**

## Where the time went

Every job ran on `ubuntu-latest`, which is `ubuntu-26.04` in all three runs. Seconds per step
(the steps in between took about the same each time):

| step | aff3a154 (green) | 5df11e58, try 1 | 5df11e58, try 2 |
|---|---|---|---|
| runner image version | 20261122.9.1 | 20261129.15.1 | 20261129.15.1 |
| npm ci | 20 | 19 | 12 |
| Restore the Playwright browsers (269 MB, from GitHub) | 5 | 4 | 5 |
| **Install Chromium** (`--with-deps`: apt, 35.1 MB) | **14** | **785** | **572** |
| Build the static export | 19 | 20 | 17 |
| App harness | 76 | 77 | 76 |
| Gateway doors | 21 | 22 | 24 |
| **Install WebKit** (`--with-deps`: apt, 117 MB) | **20** | **875, cut off** | **1096, cut off** |
| Print and copy · Story responses · Designed states | 33 · 87 · 203 | skipped | skipped |

- **What apt logged.** The 35.1 MB came down at 128 MB/s on the green run. On 5df11e58 it came
  down in 12min 42s (46.0 kB/s) and then 9min 23s (62.3 kB/s), from the same mirror
  (`azure.archive.ubuntu.com`) and the same package list. Within each install, the time went
  package by package in proportion to size: 276s for a 12.4 MB archive, 235s for 10.2 MB.
  The 117 MB for WebKit never finished.
- **The same runners were not slow everywhere.** They restored the 269 MB browser cache from
  GitHub's cache service in about a second, and npm ci was as fast as ever. Only the Ubuntu
  mirror was slow.
- **The runner image did change** (20261122.9.1 → 20261129.15.1), **but it is not the cause.** On
  aff3a154's green run, the two Book Store jobs already ran 20261129.15.1 and fetched the same
  35.1 MB at 65.5 and 70.6 MB/s. On 5df11e58, jobs on 20261129.15.1 fetched it at anywhere from
  54.7 kB/s to 117 MB/s. Four of eight jobs were slow, at random. This job is the one that died
  because it is the only one with two apt installs (152 MB). Pinning the image label would not
  help: `ubuntu-latest` and `ubuntu-26.04` are the same runners. GitHub does not let a workflow
  choose an image version.

## The change

Every reader-tests job now keeps its apt packages in the Actions cache, the way it already kept
the browsers (NOTIF-B2):

- `scripts/ci/apt-debs.sh seed` points apt at `~/apt-debs`, restored by `actions/cache/restore`,
  before the `playwright install --with-deps` steps.
- `collect` runs after them. It keeps only the `.debs` of packages installed at the versions
  installed, then saves them under a key hashed from that file list, but only when the list
  changed. Two caches: `chromium` for three jobs, `chromium-webkit` for this one.
- **The packages are the same.** apt still resolves every package against the image's own index
  and checks each cached file's hash against it, so what is installed is exactly what a
  download would fetch. A package the index has moved past is downloaded, and the cache is
  saved again. The browsers, fonts and Playwright version are untouched.
- **Why `~/apt-debs` and not `/var/cache/apt/archives`.** An image with a docker-clean hook
  empties that directory after each install (the codespace has one). Checked in the codespace:
  the first install downloaded the package and the second fetched `0 B`. A package no longer
  installed is pruned.
- `tests/ci/workflows.test.mjs` read `uses: owner/name@vN` only, so `actions/cache/restore@v5`
  matched nothing and went unchecked. It reads sub-paths now, and both sub-actions are in
  FLOORS at v5, where they run on node24. Mutation: `restore@v4` fails it.
- The 30-minute limit is unchanged.

**Not covered.** The first run after this change has an empty cache, so it still downloads from
the mirror once, at whatever speed the mirror gives it. `rules-and-hygiene.yml` installs
`chromium webkit` with `--with-deps` too, and is not changed in this round.
