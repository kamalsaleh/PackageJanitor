# CAP Atlas

Build an offline HTML graph for one or more local GAP packages. Use Python 3.10+ and GAP with the required packages and their dependencies. Tested on Linux with GAP 4.14.0 and CAP 2026.12-24. No pip or npm installation is required to build the graph. Use only trusted checkouts, since GAP loads their code.

## Generate the make targets

From the PackageJanitor checkout, preview and apply the relevant templates.
Replace HigherHomologicalAlgebra with the desired host in the inventory.

    ./check --limit HigherHomologicalAlgebra --tags atlas
    ./apply --limit HigherHomologicalAlgebra --tags atlas

These tasks render the managed package makefiles and ignore files and the managed
monorepo makefile block. Review the preview for any other template changes in
your checkout. Documentation-only packages and packages managing their own
Makefile.in do not receive a package makefile from PackageJanitor.

    cd ~/.gap/pkg/HigherHomologicalAlgebra/HomotopyCategories
    make atlas
    # Open doc/atlas.html
    cd ..
    make atlas
    # Open tmp/atlas.html

The shared generator is read from `~/.gap/PackageJanitor/atlas`. No copy of the
viewer is needed in each package. Override defaults as needed.

    make atlas PACKAGEJANITOR=/path/to/PackageJanitor ATLAS_GAP=/path/to/gap ATLAS_OUTPUT=/tmp/my-atlas.html

The root target loads all configured code packages together. A failed GAP run
leaves any previous HTML in place. The command does not change installed GAP
packages, build the manual or publish any files.

## Direct Python interface

Run from the PackageJanitor atlas directory. Adjust paths to match your local clones.

    python3 atlas.py ~/.gap/pkg/HigherHomologicalAlgebra/TriangulatedCategories -o Triangles.html
    python3 atlas.py ~/.gap/pkg/HigherHomologicalAlgebra -o Higher.html
    python3 atlas.py ~/.gap/pkg/HigherHomologicalAlgebra ~/.gap/pkg/CAP_project/CAP -o Combined.html

Supply several repositories as search roots and select specific packages when other packages have unavailable dependencies.

    python3 atlas.py ~/src/CAP_project ~/src/CategoricalTowers ~/src/HigherHomologicalAlgebra \
        --package CAP --package HomotopyCategories --package TriangulatedCategories \
        --json graph.json -o Selected.html

Open the resulting HTML in a browser with JavaScript enabled. To see the abelian example choose Doctrine implications, then IsAbelianCategory. Click the root to open the 27 defining operations. Use the view menu to go back to the implication graph. Drag to pan, scroll to zoom, and click Fit for an overview.

## Scope of the five views

- Package methods groups installed signatures by the package where GAP locates the method. Filter by operation name or click an operation to isolate a signature. A number inside a box counts signatures. Numbers on arrows indicate input positions. The graph shows the union of input requirements of the displayed overloads.
- Filter graph puts the selected package's declared filters first in the menu. It searches methods across the loaded session so that extensions in other packages are visible. Add filters through the search field. Direct matches any occurrence of a filter. Include inherited also accepts an argument when all its requirements follow from one selected filter. Matching one input does not establish applicability to a complete argument tuple.
- CAP operations lists registered method record signatures by their registering package. These types include the explicit category input. A package that only implements existing CAP operations can have no registered operations of its own.
- Doctrine implications uses every loaded constructive doctrine, including dependencies. Edges point from a stronger to a weaker property. Hover to trace consequences. This is the reduction of unary implications among the exported doctrines. It is not a trace of InstallTrueMethod declarations, a representation of joint hypotheses or a comparison of operation sets.
- Defining operations uses the full GAP list, including inherited operations. The green doctrine box links back to the implication map. The old abelian demo's handcrafted grouping and shortcut arrow are not hardcoded here.

## How extraction works

1. atlas.py discovers literal PackageName fields in PackageInfo.g files recursively, links packages into a temporary GAP root and launches GAP with -A. The selected checkouts are verified against GAPInfo.PackagesLoaded. Dependencies are resolved by GAP. Passing a whole monorepo loads every discovered package unless --package is supplied. One failed load stops the export. Use --gap /path/to/gap for another executable.
2. export.g reads OPERATIONS, MethodsOperation and argFilt for arities 1 through 6. NamesFilter converts flags to names. WITH_IMPS_FLAGS(FLAGS_FILTER(f)) produces a filter's implication closure. CAP_INTERNAL_METHOD_NAME_RECORDS_BY_PACKAGE provides registered operations, input types and return types. ListOfDefiningOperations supplies each entry named in CAP_INTERNAL_CONSTRUCTIVE_CATEGORIES_RECORD. These GAP and CAP internals can vary between versions.
3. Python merges equal names and signatures, computes the reduced implication edges, and attaches adjacent AutoDoc comments from gap/**/*.gd in selected packages and loaded CAP record providers. Method locations and adjacent declarations are different sources. The association by name and filter is heuristic. Unloaded definitions, early methods without argument flags, constructors, global functions, dynamically generated documentation, declarations outside gap/ and unknown source locations can be absent or unattributed. Identically named runtime objects are merged. Generic unrestricted arguments use IsObject.
4. The viewer embeds D3, Dagre and KaTeX, with their license files. No server is needed. The optional JSON is an array containing method rows, filter closures, reduced parent lists, CAP operation owners, documentation and metadata. Metadata includes selected packages, loaded versions, filter owners, defining operations, doctrine edges and method records. Review embedded source excerpts before sharing.

For methods installed only after category construction, provide --setup setup.g with your own trusted GAP commands. The file runs after LoadPackage in the same process, before extraction. It should not quit GAP. Do not edit the supplied exporter for individual packages.

## Verification

The example uses homalg-project/HigherHomologicalAlgebra 79fa5bb and CAP_project a6563ad with CategoricalTowers 6e7e1c9 and homalg_project eb4de45 dependencies. To repeat the optional browser checks on the combined example, install Playwright separately and run python3 smoke.py Combined.html with an optional second argument giving a Chromium executable path. The checks include all selected package views, a shared homotopy object node, the 19-node abelian implication graph, 27 defining operations, rendered mathematics and the StandardConeObject record.


To exercise the generated targets on HigherHomologicalAlgebra, run the following
from PackageJanitor with Python Playwright and Chromium available. This rebuilds
the local HTML files and checks Git ignore rules and the browser views.

    python3 atlas/test_make.py ~/.gap/pkg/HigherHomologicalAlgebra
    python3 atlas/smoke.py ~/.gap/pkg/HigherHomologicalAlgebra/tmp/atlas.html

Both scripts accept a Chromium executable path as an optional second argument.
