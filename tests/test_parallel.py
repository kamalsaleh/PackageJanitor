# SPDX-License-Identifier: GPL-2.0-or-later
"""Integration checks with real GAP and the generated PackageJanitor targets."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from jinja2 import Environment, FileSystemLoader

ROOT = Path(__file__).resolve().parents[1]
ENV = Environment(loader=FileSystemLoader(ROOT / "templates"), trim_blocks=True)
ENV.tests["any"] = any  # Ansible test used by the metapackage template


class ParallelTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.pkg = self.root / "Demo"
        self.tst = self.pkg / "tst"
        self.tst.mkdir(parents=True)
        self.failed = self.pkg / ".parallel-tests/failed.json"
        package = dict(name="Demo", description="Demo", docu_only=False, has_notebooks=False,
                       tests_without_precompiled_code=False)
        for template, path in [("testall.g", self.tst / "testall.g"),
                               ("makefile", self.pkg / "makefile"),
                               ("meta_package_makefile", self.root / "makefile")]:
            path.write_text(ENV.get_template(template + ".j2").render(
                package=package, doc_packages=[package], has_notebooks=False))
        shutil.copy(ROOT / "files/parallel_tests.py", self.tst)

    def invoke(self, *args, meta=False, success=True):
        result = subprocess.run(
            ["make", "-o", "doc", "JOBS=2", "RECNAMES=normal", *args],
            cwd=self.root if meta else self.pkg, text=True, timeout=120,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
            env=dict(os.environ, INCLUDE_PRECOMPILE="0", SKIP_START_GC="0", MEMORY="0", PARENT_GC="0", GC_PROBE="0", FORK="0", FILTER="", BATCH="1", TIMEOUT="0", FAIL_FAST="0"))
        self.assertEqual(result.returncode == 0, success, result.stdout)
        return result.stdout

    def test_precompilation_selection(self):
        (self.tst / "a.tst").write_text("# examples/PrecompileFinQuivers.g:1-3\ngap> 1;\n2\n")
        (self.tst / "b.tst").write_text("# examples/Other.g:1-2\ngap> 1;\n1\n")
        (self.tst / "c.tst").write_text(
            "# examples/Other.g:3-4\ngap> CapJitPrecompileCategoryAndCompareResult( );\n")
        (self.tst / "PrecompileDemo.tst").write_text("gap> 1;\n2\n")
        (self.tst / "PrecompiledUse.tst").write_text(
            "#@if ValueOption( \"no_precompiled_code\" ) = fail\ngap> 1;\n1\n#@fi\n")
        out = self.invoke("test-parallel", "FORK=1", meta=True)
        self.assertIn("skipped 3 category precompilation", out)
        self.assertIn("[1/1] PASS Demo/tst/PrecompiledUse.tst", out)
        out = self.invoke("test-parallel", "FILTER=FinQuivers", success=False)
        self.assertIn("INCLUDE_PRECOMPILE=1", out)
        out = self.invoke("test-parallel", "FILTER=FinQuivers", "INCLUDE_PRECOMPILE=1", success=False)
        self.assertIn("FAIL Demo/tst/a.tst", out)
        self.assertIn("FAIL Demo/tst/a.tst", self.invoke("test-failed", success=False))

    def test_fragment_replay(self):
        (self.tst / "100_LoadPackage.tst").write_text("gap> pjValue := 20;;\n")
        (self.tst / "a.tst").write_text("# examples/Group.g:1-3\ngap> pjValue := pjValue+3;;\n")
        b = self.tst / "b.tst"
        b.write_text("# examples/Group.g:5-7\ngap> pjValue;\n42\n")
        (self.tst / "c.tst").write_text("gap> false;\ntrue\n")
        out = self.invoke("test-parallel", "FILTER=Group.g", "RECNAMES=both",
                          meta=True, success=False)
        self.assertIn("examples/Group.g:5-7", out)
        self.assertIn("line 2", out)
        self.assertEqual(json.loads(self.failed.read_text()),
                         [["normal", "tst/b.tst"], ["reversed", "tst/b.tst"]])
        b.write_text(b.read_text().replace("42", "23"))
        self.assertEqual(self.invoke("test-failed").count("PASS Demo/"), 4)
        self.assertEqual(json.loads(self.failed.read_text()), [])
        self.assertIn("No failed tests", self.invoke("test-failed"))

    def test_fail_fast_and_filter(self):
        (self.tst / "a.tst").write_text("gap> 1;\n2\n")
        (self.tst / "b.tst").write_text("gap> 1;\n1\n")
        out = self.invoke("test-parallel", "JOBS=1", "FAIL_FAST=1", success=False)
        self.assertIn("unrun=1", out)
        self.assertEqual(len(json.loads(self.failed.read_text())), 2)
        self.invoke("test-parallel", "FILTER=missing", success=False)

    def test_fork_isolation_and_order(self):
        (self.tst / "100_LoadPackage.tst").write_text(
            'gap> pjParent := IO_getpid();; pjValue := 20;;\n')
        (self.tst / "a.tst").write_text(
            'gap> IO_getppid() = pjParent and pjValue = 20;\ntrue\n'
            'gap> pjValue := 0;;\n')
        (self.tst / "b.tst").write_text(
            '# examples/Group.g:1-3\ngap> pjValue;\n20\n'
            'gap> pjValue := 23;;\n')
        (self.tst / "c.tst").write_text(
            '# examples/Group.g:5-7\ngap> pjValue;\n23\n')
        log = self.invoke("test-parallel", "FORK=1", "JOBS=1")
        self.assertEqual(log.count("START Demo"), 1)
        self.assertIn("examples/Group.g:1-3", log)
        self.assertLess(log.index("a.tst"), log.index("b.tst"))
        timings = self.failed.with_name("timings.json")
        data = json.loads(timings.read_text())
        data["normal"]["tst/c.tst"] = 100
        timings.write_text(json.dumps(data))
        log = self.invoke("test-parallel", "FORK=1", "JOBS=1")
        self.assertLess(log.index("c.tst"), log.index("a.tst"))
        self.assertLess(log.index("b.tst"), log.index("c.tst"))

    def test_fork_failure_and_rerun(self):
        (self.tst / "a.tst").write_text("gap> 1;\n2\n")
        (self.tst / "b.tst").write_text("gap> 1;\n1\n")
        out = self.invoke("test-parallel", "FORK=1", "RECNAMES=both", success=False)
        self.assertEqual(out.count("FAIL Demo/tst/a.tst"), 2)
        self.assertEqual(out.count("PASS Demo/tst/b.tst"), 2)
        (self.tst / "a.tst").write_text("gap> 1;\n1\n")
        out = self.invoke("test-failed", "FORK=1")
        self.assertEqual(out.count("PASS Demo/tst/a.tst"), 2)
        self.assertNotIn("b.tst", out)

    def test_fork_crash_and_timeout(self):
        (self.tst / "exit.tst").write_text("gap> FORCE_QUIT_GAP(0);\n")
        out = self.invoke("test-parallel", "FORK=1", success=False)
        self.assertIn("ERROR Demo/tst/exit.tst", out)
        (self.tst / "exit.tst").write_text("gap> Sleep(60);\n")
        out = self.invoke("test-failed", "FORK=1", "TIMEOUT=10", success=False)
        self.assertIn("TIMEOUT Demo/tst/exit.tst", out)
        self.assertEqual(json.loads(self.failed.read_text()), [["normal", "tst/exit.tst"]])

    @unittest.skipUnless(Path("/proc/self/smaps_rollup").exists(), "Linux smaps required")
    def test_collection_probe(self):
        (self.tst / "a.tst").write_text("gap> 1;\n1\n")
        out = self.invoke("test-parallel", "FORK=1", "JOBS=auto",
                          "PARENT_GC=1", "GC_PROBE=1")
        self.assertIn("AUTO Demo [normal] jobs=1", out)
        data = json.loads((self.failed.parent / "normal/memory.json").read_text())
        self.assertIn("tst/a.tst", data["files"])
        self.assertTrue(data["parent_gc"])
        self.assertEqual([p["kind"] for p in data["probes"]], ["control", "partial", "full", "flush", "start"])
        self.assertGreaterEqual(data["probes"][2]["delta"]["full"], 1)
        self.assertGreaterEqual(data["probes"][4]["delta"]["full"], 1)
        self.assertGreater(data["probes"][0]["before"]["pss_kib"], 0)

    def test_skip_only_start_collection(self):
        self.invoke("test-parallel", "SKIP_START_GC=1", success=False)
        (self.tst / "100_LoadPackage.tst").write_text(
            "gap> pjGC := CollectGarbage;; pjRO := IsReadOnlyGlobal(\"CollectGarbage\");;\n")
        (self.tst / "a.tst").write_text(
            'gap> n := GasmanStatistics().nfull;;\n'
            'gap> START_TEST("tiny");\n'
            'gap> GasmanStatistics().nfull = n and AssertionLevel() >= 2;\ntrue\n'
            'gap> IsIdenticalObj(pjGC, CollectGarbage) and pjRO = IsReadOnlyGlobal("CollectGarbage");\ntrue\n'
            'gap> CollectGarbage(true);;\n'
            'gap> GasmanStatistics().nfull > n;\ntrue\n'
            'gap> STOP_TEST("tiny", 1);\n')
        out = self.invoke("test-parallel", "FORK=1", "SKIP_START_GC=1", "PARENT_GC=1")
        self.assertIn("PASS Demo/tst/a.tst", out)

    def test_start_error_restores_collector(self):
        (self.tst / "100_LoadPackage.tst").write_text(
            'gap> pjGC := CollectGarbage;;\n'
            'gap> MakeReadWriteGlobal("CollectGarbage");;\n'
            'gap> START_TEST := function(name) JUMP_TO_CATCH(17); end;;\n')
        (self.tst / "a.tst").write_text(
            'gap> CALL_WITH_CATCH(START_TEST, ["bad"]);\n[ false, 17 ]\n'
            'gap> IsIdenticalObj(pjGC, CollectGarbage) and not IsReadOnlyGlobal("CollectGarbage");\ntrue\n')
        out = self.invoke("test-parallel", "FORK=1", "SKIP_START_GC=1")
        self.assertIn("PASS Demo/tst/a.tst", out)

    def test_auto_limits(self):
        from runpy import run_path
        jobs = run_path(str(ROOT / "files/parallel_tests.py"))["auto_jobs"]
        units = [[str(i)] for i in range(8)]
        jobs.__globals__["capacity"] = lambda: (8, 8 * 1024**2)
        self.assertEqual(jobs(units, {}, 0), 2)
        times = {u[0]: 1 for u in units}
        self.assertEqual(jobs(units, times, 0), 4)
        self.assertEqual(jobs(units, times, 4 * 1024**2), 1)
        times["1"] = 20
        self.assertEqual(jobs(units, times, 0), 2)
        jobs.__globals__["capacity"] = lambda: (1, None)
        self.assertEqual(jobs(units, times, 0), 1)

    def test_timeout_and_exit(self):
        (self.tst / "sleep.tst").write_text("gap> Sleep(60);\n")
        (self.tst / "exit.tst").write_text("gap> FORCE_QUIT_GAP(0);\n")
        self.assertIn("TIMEOUT Demo/tst/sleep.tst", self.invoke(
            "test-parallel", "TIMEOUT=10", "FILTER=sleep", success=False))
        self.assertIn("ERROR Demo/tst/exit.tst", self.invoke(
            "test-parallel", "FILTER=exit", success=False))


if __name__ == "__main__":
    unittest.main()
