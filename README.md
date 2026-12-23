# PackageJanitor

## HowTo

1. Install [Ansible](https://docs.ansible.com/ansible/latest/installation_guide/intro_installation.html).
2. Add your package to `site.yml` (see existing packages for options).
3. Adapt `hosts` (only packages listed there will be considered).
4. Execute `ansible-playbook -i hosts site.yml --diff --check` (shorthand: `./check`) to see what would be changed.
5. Execute `ansible-playbook -i hosts site.yml --diff` (shorthand: `./apply`) to actually apply the changes.

## Parallel GAP tests

Run these targets from a generated package or metapackage makefile.
They build the documentation first. The runner needs Python 3.8+ on a POSIX
system and uses only the standard library. The sequential `make test` and
the CI coverage targets remain available.

```sh
make test-parallel JOBS=2 FORK=1 RECNAMES=normal
make test-parallel JOBS=3 BATCH=8 RECNAMES=normal
make test-parallel FILTER=Yoneda TIMEOUT=300 FAIL_FAST=1
make test-failed JOBS=2
```

- `INCLUDE_PRECOMPILE=1` (or `--include-precompile`) includes category
  precompilation tests. By default the runner lists and skips examples whose
  source or test basename starts with `Precompile` (except `Precompiled`) or
  whose GAP input calls `CapJitPrecompileCategory` or
  `CapJitPrecompileCategoryAndCompareResult`. All fragments of a source
  stay together. This applies even with `FILTER`. To run just the named
  precompilation examples use `make test-parallel INCLUDE_PRECOMPILE=1 FILTER=Precompile`.
  Explicit `make test-failed` replays recorded failures regardless of this
  setting. Sequential `make test` is unchanged.
- `JOBS` limits concurrent test workers (default 2). The scheduler processes
  one package and one RecNames order at a time.
- `FORK=1` starts a single GAP parent per package and RecNames order. After
  loading GAP IO and running `tst/100_LoadPackage.tst` once if present, the
  parent forks a fresh child per example. Children inherit the initialized
  GAP state. Changes they make to GAP objects are private to each child.
  This mode ignores BATCH. The default `FORK=0` uses independent GAP processes.
- `BATCH` limits independent examples per process (default 1). The runner keeps
  AutoDoc fragments with the same GAP source in filename order in one process.
  Other test files are separate examples. With FORK=0 each process runs
  `tst/100_LoadPackage.tst` first when present. Increase BATCH to amortize
  setup costs if the examples can safely share GAP state. Use 1 to isolate them.
- `RECNAMES` accepts `normal`, `reversed`, `random` (one choice per run,
  the default) or `both`. Reruns use the recorded mode for each failure.
- `FILTER` matches a case-insensitive substring in a test path or AutoDoc
  source path and selects complete examples. An empty selection is an error.
- `TIMEOUT` limits startup and each test file separately in seconds (0 disables
  it). A timeout kills the worker process group. In fork mode this includes
  the parent and sibling workers for that package and order.
- `FAIL_FAST=1` stops dispatch on the first failure. In fork mode it also
  stops siblings immediately. Reruns include interrupted and unstarted files.

Use fork mode with single-threaded GAP on Unix and a GAP IO installation
providing IO_fork. Avoid it if package setup starts threads or opens persistent
connections to external systems. Children inherit file descriptors and share
the filesystem. For example, start a Singular session within the example
instead of sharing one created in the load test. Use `FORK=0` when unsure.
A child crash stops that fork group. Normal output differences allow the
remaining examples to run unless FAIL_FAST is set.

The runner reports GAP startup, package setup and test durations separately.
For AutoDoc tests it prints the original source path and line range when
available. Successful file times are saved per RecNames order in
`.parallel-tests/timings.json`. On the next run examples with the greatest
sum of fragment times are scheduled first. Files without a history keep
their relative order after timed examples. Remove the timing file after
renumbering AutoDoc examples to reset the estimates.

The runner prints the first difference in each file as GAP reports it.
See `.parallel-tests/<mode>/tst/` in each package for logs, including
the expected and actual output. Each run replaces that package's
`.parallel-tests/failed.json`. Use `make test-failed` before another run
or renumbering AutoDoc examples. It includes earlier fragments needed by
the failing example. Run only one scheduler per package at a time.

From PackageJanitor, run `python3 tests/test_parallel.py` with GAP, GAP IO,
GNU Make and Jinja2 installed to test the generated targets.

### Worker selection and GAP memory measurements

```sh
make test-parallel FORK=1 JOBS=auto MEMORY=1 RECNAMES=normal
make test-parallel FORK=1 GC_PROBE=3 FILTER=100_LoadPackage RECNAMES=normal
make test-parallel FORK=1 GC_PROBE=3 FILTER=100_LoadPackage RECNAMES=normal PARENT_GC=1
```

`JOBS=auto` chooses a worker count for each package and RecNames order.
It respects the available example count, CPU affinity and visible cgroup v2
limits. It reserves 25% of available memory and estimates each worker at the
greater of 512 MiB and 125% of the last sampled process peak in private dirty
pages. The initial target is two workers. With previous timings it uses the
total estimated work divided by the longest example, rounded up. Automatic
selection is capped at four workers. These are heuristics. An explicit
positive JOBS value overrides them. The default remains two.

`MEMORY=1` requires Linux smaps_rollup and GAP with GASMAN. It saves results
in `.parallel-tests/<mode>/memory.json` and overwrites that file on each
instrumented run. Save a copy before comparing configurations. Measurements
include the following values.

- Per-file snapshots before and after the test with partial and full collection
  counts, RSS, PSS and private and shared dirty memory in KiB.
- The largest sampled sum of proportional set sizes (PSS) of live GAP
  processes and the largest sampled private dirty size of one process.
  The sampler runs about every 200 ms. Short peaks may be missed. External
  programs such as Singular are excluded.

`GC_PROBE=N` implies MEMORY and requires FORK. Before scheduling examples,
each repetition forks five separate children from the initialized parent.
They measure a control, a partial collection, a full collection,
`FlushCaches()` alone and `START_TEST` with the selected settings. Check the actual collection counters,
since a partial request may trigger a full collection. No examples run in
these children. Probe time and memory are included in the run totals.

An increase in private dirty pages accompanied by a similar decrease in
shared dirty pages and little RSS change is evidence of copy-on-write.
Allocations also affect private memory, so a change during an arbitrary test
cannot be attributed solely to the collector.

`PARENT_GC=1` requests a full collection once after setup and before any
forks. Use this to test whether clearing the parent's young generation helps
on your workload. It costs time up front and is disabled by default.

`SKIP_START_GC=1` (or `--skip-start-gc`) requires `FORK=1`. In each
child it temporarily suppresses explicit full collections during GAP's
`START_TEST`. GAP still flushes caches and sets up the test as usual.
The wrapper restores `CollectGarbage` and its protection before returning
or propagating a caught error. Automatic GC remains active. Setup runs
unchanged in the parent. This option is experimental and off by default.
It can preserve shared pages but may shift GC work into the timed test.

Compare these from a package directory on Linux. Use the same job count
and repeat both runs to account for timing variation and scheduling history.

```sh
make test-parallel JOBS=2 RECNAMES=normal FORK=1 MEMORY=1 SKIP_START_GC=0
make test-parallel JOBS=2 RECNAMES=normal FORK=1 MEMORY=1 SKIP_START_GC=1
```

Add `PARENT_GC=1` to both commands to measure the effect of collecting
before forking. Run `GC_PROBE=3 FILTER=100_LoadPackage` separately with
each setting to keep probe overhead out of the timings. Save
`.parallel-tests/normal/memory.json` after each run as it is overwritten.

## Speed up the execution

One can speed up the execution considerably by using the Ansible plugin [Mitogen for Ansible](https://mitogen.networkgenomics.com/ansible_detailed.html).

## FAQ

1. #### Error: `There was an error. Make sure there is a branch named 'doc'.`
   If a package has no release process (and thus no HTML documentation on GitHub Pages), the CI publishes the PDF documentation via a branch named `doc`.
   You have to manually create this branch once.
   If you have activated CircleCI for the repository, create the file `.circleci/config.yml` on the `doc` branch with content
   ```yaml
   version: 2.0
    jobs:
      build:
        branches:
          ignore:
            - doc
   ```
   to disable CircleCI for the `doc` branch.
2. #### Error: `There was an error. Make sure there is a branch named 'gh-pages'.`
   If a package has an automated release process, the CI publishes the release via GitHub Pages and needs a branch named `gh-pages`.
   You have to manually create this branch once (see [GitHubPages](https://github.com/gap-system/GitHubPagesForGAP?tab=readme-ov-file#using-an-existing-gh-pages-branch)).
   If you have activated CircleCI for the repository, create the file `.circleci/config.yml` on the `gh-pages` branch with content
   ```yaml
   version: 2.0
    jobs:
      build:
        branches:
          ignore:
            - gh-pages
   ```
   to disable CircleCI for the `gh-pages` branch.
