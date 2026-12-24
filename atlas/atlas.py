"""Build an offline GAP/CAP atlas from local package checkouts."""

import argparse
import json
import re
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path
from urllib.parse import unquote

HERE = Path(__file__).resolve().parent


def discover(roots):
    result = {}
    for root in roots:
        root = root.resolve()
        found = False
        for file in sorted(root.rglob("PackageInfo.g")):
            if any(x.startswith(".") for x in file.relative_to(root).parts):
                continue
            match = re.search(
                r'(?im)^\s*PackageName\s*:=\s*"([^"]+)"',
                file.read_text(errors="replace"),
            )
            if not match:
                continue
            name = match[1]
            if not re.fullmatch(r"[\w.+-]+", name):
                raise ValueError(name)
            if name in result and result[name] != file.parent.resolve():
                raise ValueError("Two checkouts of " + name)
            result[name] = file.parent.resolve()
            found = True
        if not found:
            raise ValueError(
                f"No literal PackageName in {root}/PackageInfo.g or descendants"
            )
    return result


def run(args, roots, selected, tmp):
    # Prepend a temporary GAP root without writing into the supplied checkouts.
    pkg = tmp / "pkg"
    pkg.mkdir()
    for name, path in roots.items():
        (pkg / name).symlink_to(path, target_is_directory=True)
    file = tmp / "snapshot.tsv"
    q = lambda x: json.dumps(str(x), ensure_ascii=False)
    code = "AtlasOutput:=" + q(file) + ";;\n"
    for name in selected:
        code += (
            f'if LoadPackage({q(name)})<>true then Error("Could not load {name}");fi;\n'
        )
    if args.setup:
        code += "Read(" + q(args.setup.resolve()) + ");\n"
    code += "Read(" + q(HERE / "export.g") + ");\nQUIT;\n"
    script = tmp / "run.g"
    script.write_text(code)
    cmd = [args.gap, "-A", "-q", "--quitonbreak", "-l", str(tmp) + ";", str(script)]
    subprocess.run(cmd, check=True, stdin=subprocess.DEVNULL)
    if not file.exists() or not file.read_text().splitlines()[-1].startswith("END\t"):
        raise RuntimeError("GAP did not complete the export")
    return file


def collect(file, roots, selected):
    cap, defs, implies, loaded, versions = {}, {}, {}, {}, {}
    files = defaultdict(set)
    owners = defaultdict(set)
    sources = {}

    def split(s):
        return [unquote(x) for x in s.split("&") if x]

    for line in file.read_text().split("\n"):
        if not line:
            continue
        tag, *a = line.split("\t")
        n = unquote(a[0])
        if tag == "P":
            src = Path(unquote(a[1]))
            loaded[n] = src.resolve()
            versions[n] = unquote(a[2])
            for path in (src, src.resolve()):
                sources[str(path) + "/"] = n
        elif tag == "C":
            cap[n] = list(map(unquote, a[1:]))
        elif tag == "D":
            defs[n] = split(a[1])
        elif tag == "F":
            implies[n] = split(a[1])
        elif tag == "M":
            loc = unquote(a[1])
            for prefix, pkg in sources.items():
                if loc.startswith(prefix):
                    loc = pkg + "/" + loc[len(prefix) :]
                    break
            else:
                loc = "/".join(loc.split("/")[-3:])
            files[n, tuple(tuple(split(x)) for x in a[2:])].add(loc)
        elif tag == "END":
            version = n
    for name in selected:
        if loaded.get(name) != roots[name]:
            raise RuntimeError(
                f"{name} loaded from {loaded.get(name)}, expected {roots[name]}. Check GAP package versions."
            )
    docs = defaultdict(list)
    for name, root in loaded.items():
        if name not in selected and name not in {v[0] for v in cap.values()}:
            continue
        for p in sorted((root / "gap").rglob("*.gd")):
            s = p.read_text(errors="replace")
            for m in re.finditer(
                r'((?:^[ \t]*#![^\n]*\n)*)^[ \t]*(?:Declare(?:Property|Operation|Attribute|Category|Filter|Representation)|KeyDependentOperation)\s*\(\s*"([^"]+)"([^;]+);',
                s,
                re.MULTILINE,
            ):
                n = m[2].replace("\\", "")
                if n in implies:
                    owners[name].add(n)
                doc = re.sub(r"^\s*#! ?", "", m[1], flags=re.MULTILINE).strip()
                if doc:
                    loc = (
                        name
                        + "/"
                        + str(p.relative_to(root))
                        + ":"
                        + str(s.count("\n", 0, m.start(2)) + 1)
                    )
                    docs[n].append([loc, doc, re.findall(r"\b(?:Is|Has)\w+", m[3])])
    rows = []
    for (n, sig), locs in files.items():
        for arg in sig:
            for f in arg:
                implies.setdefault(f, [f])
        rows.append([n, sig, sorted(locs)])
    for c in list(implies.values()):
        for f in c:
            implies.setdefault(f, [f])

    def reduce_edges(keys):
        result = {}
        for f in keys:
            anc = {g for g in implies.get(f, []) if g in keys and f not in implies[g]}
            result[f] = sorted(
                g
                for g in anc
                if not any(
                    h != g and g in implies[h] and h not in implies[g] for h in anc
                )
            )
        return result

    meta = {
        "selected": selected,
        "owners": {p: sorted(fs) for p, fs in owners.items()},
        "versions": versions,
        "gap": version,
        "definitions": defs,
        "edges": reduce_edges(defs),
        "records": cap,
    }
    return [
        rows,
        implies,
        reduce_edges(implies),
        {n: v[0] for n, v in cap.items()},
        docs,
        meta,
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roots", nargs="+", type=Path)
    parser.add_argument(
        "--package",
        action="append",
        help="Only load this discovered package and dependencies. Repeatable.",
    )
    parser.add_argument("--gap", default="gap", help="Path to GAP executable")
    parser.add_argument(
        "--setup", type=Path, help="Trusted GAP script to run after loading packages"
    )
    parser.add_argument("--json", type=Path, help="Also save the graph data")
    parser.add_argument("-o", "--output", type=Path, default=Path("Atlas.html"))
    args = parser.parse_args()
    roots = discover(args.roots)
    selected = args.package or list(roots)
    if set(selected) - roots.keys():
        parser.error("Unknown package. Discovered " + ", ".join(roots))
    print("Loading", ", ".join(selected), flush=True)
    with tempfile.TemporaryDirectory() as t:
        data = collect(run(args, roots, selected, Path(t)), roots, selected)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
        "<", r"\u003c"
    )
    if args.json:
        args.json.write_text(text)
    html = (HERE / "viewer.html").read_text()
    for f in (
        "math.css",
        "math.js",
        "d3.js",
        "LICENSE.d3",
        "LICENSE.katex",
        "graph.js",
        "packages.js",
        "dagre.js",
        "LICENSE.dagre",
    ):
        html = html.replace("/*" + f + "*/", (HERE / f).read_text())
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent) as work:
        result = Path(work) / "atlas.html"
        result.write_text(html.replace("/*DATA*/", text), encoding="utf-8")
        result.replace(args.output)
    print(
        args.output,
        len(data[0]),
        "method signatures,",
        len(data[-1]["definitions"]),
        "loaded doctrines",
    )


if __name__ == "__main__":
    main()
