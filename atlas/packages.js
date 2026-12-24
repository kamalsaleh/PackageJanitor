const pkg = $("#pkg"),
  view = $("#mode"),
  choice = $("#choice"),
  defs = meta.definitions;
function options(box, list) {
  box.replaceChildren();
  for (let [key, label] of list) el(box, "option", label).value = key;
}
const packages = [...new Set([...meta.selected, ...Object.values(cap)])].sort();
options(pkg, [
  ...packages.map((n) => [n, n + (meta.selected.includes(n) ? "" : " · dependency")]),
  ["*", "All loaded methods"],
]);
pkg.value = meta.selected[0];
if (!Object.keys(defs).length)
  for (let k of ["defs", "map"]) view.querySelector("[value=" + k + "]").disabled = true;
const typeNames = {
  object: "IsCapCategoryObject",
  category: "IsCapCategory",
  morphism: "IsCapCategoryMorphism",
  integer: "IsInt",
  bool: "IsBool",
  list_of_objects: "List of objects",
  list_of_morphisms: "List of morphisms",
};
function capRow(n) {
  let r = meta.records[n];
  return r
    ? [n, r.slice(2).map((t) => [typeNames[t] || t]), ["CAP record · " + r[0]]]
    : [n, [], ["No registered CAP signature"]];
}
function switchView(rebuild = true) {
  let prior = choice.value;
  mode = view.value;
  scope = pkg.value;
  let doctrine = mode == "map" || mode == "defs";
  pkg.hidden = doctrine;
  choice.hidden = !doctrine && mode != "filters";
  $(".search").hidden = mode != "filters";
  $(".seg").hidden = mode != "filters";
  $("#parents").parentElement.hidden = mode != "filters";
  $("#undo").hidden = mode != "filters";
  $("#kind").hidden = doctrine || mode == "cap";
  $(".tools").hidden = mode == "map";
  for (let id of ["prev", "page", "next"]) $("#" + id).hidden = mode == "map";
  historyList = [];
  selection = signature = null;
  panel.hidden = true;
  inherit = false;
  start = 0;
  $("#query").value = $("#find").value = "";
  $("#kind").value = "all";
  $("#parents").checked = false;
  if (doctrine) {
    let ds = Object.keys(defs).sort();
    if (rebuild)
      options(
        choice,
        ds.map((n) => [n, n + " · " + defs[n].length]),
      );
    if (rebuild && Object.hasOwn(defs, prior)) choice.value = prior;
    activeRows = (defs[choice.value] || []).map(capRow);
    $("#summary").textContent =
      "All loaded doctrines · " +
      ds.length +
      "   /   " +
      activeRows.length +
      " defining operations";
  } else {
    let local = rows.filter((r) => scope == "*" || r[2].some((s) => s.startsWith(scope + "/")));
    activeRows =
      mode == "cap"
        ? Object.keys(cap)
            .filter((n) => scope == "*" || cap[n] == scope)
            .map(capRow)
        : mode == "filters"
          ? rows
          : local;
    if (mode == "filters" && rebuild) {
      let own = meta.owners[scope] || [],
        inputs = [...new Set(local.flatMap((r) => r[1].flat()))];
      let list = [...new Set([...own, ...inputs.sort(), ...keys])];
      options(
        choice,
        list.map((f) => [f, f]),
      );
      let hits = new Set(inputs);
      choice.value =
        own.find((n) => hits.has(n) && n.endsWith("Object")) ||
        own.find((n) => hits.has(n)) ||
        list[0];
    }
    $("#summary").textContent =
      mode == "filters"
        ? "Package filters first · matching methods across all loaded packages"
        : mode == "cap"
          ? "Signatures from CAP method records"
          : (meta.versions[scope] || "") + " · " + local.length + " installed signatures";
  }
  initial = mode == "filters" && choice.value ? [choice.value] : [];
  focus = initial.slice();
  indexRows();
  refresh();
  if (!activeRows.length && mode != "map")
    $(".notice").textContent = "No entries for this selection. Try another view.";
}
pkg.onchange = view.onchange = () => switchView();
choice.onchange = () => switchView(false);
$("#home").onclick = () => {
  if (mode == "map") $("#fit").click();
  else {
    $("#size").value = "5";
    switchView(false);
  }
};
function drawMap() {
  panel.hidden = true;
  svg.selectAll("*").remove();
  let root = choice.value;
  if (!root) {
    $(".notice").textContent = "No CAP doctrines registered.";
    return;
  }
  $(".notice").textContent = "";
  let reachable = (n) => {
    let seen = new Set([n]);
    for (let x of seen) for (let y of meta.edges[x] || []) seen.add(y);
    return seen;
  };
  let subset = reachable(root);
  $("#hint").textContent =
    subset.size +
    " doctrines · Arrows point to implied doctrines. Hover to trace consequences. Click a node to open defining operations.";
  let graph = new dagre.graphlib.Graph()
    .setGraph({ rankdir: "TB", nodesep: 28, ranksep: 74, marginx: 22, marginy: 20 })
    .setDefaultEdgeLabel(() => ({}));
  for (let n of subset) graph.setNode(n, { width: Math.max(175, n.length * 8.6 + 26), height: 59 });
  for (let n of subset) for (let m of meta.edges[n]) graph.setEdge(n, m);
  dagre.layout(graph);
  let g = svg.append("g");
  svg
    .append("defs")
    .append("marker")
    .attr("id", "dart")
    .attr("orient", "auto")
    .attr("refX", 9)
    .attr("refY", 5)
    .attr("markerWidth", 10)
    .attr("markerHeight", 10)
    .append("path")
    .attr("d", "M0,1 L9,5 L0,9 Z")
    .attr("fill", "#328779");
  let links = g
    .selectAll("path")
    .data(graph.edges())
    .join("path")
    .attr("fill", "none")
    .attr("stroke", "#428c80")
    .attr("stroke-width", 1.8)
    .attr("marker-end", "url(#dart)")
    .attr("d", (e) =>
      d3
        .line()
        .x((p) => p.x)
        .y((p) => p.y)
        .curve(d3.curveBasis)(graph.edge(e).points),
    );
  let items = g
    .selectAll(".dag")
    .data([...subset])
    .join("g")
    .attr("class", "dag")
    .attr("transform", (n) => "translate(" + graph.node(n).x + "," + graph.node(n).y + ")")
    .attr("role", "button")
    .attr("tabindex", 0);
  function trace(n) {
    let active = n ? reachable(n) : subset;
    items.attr("opacity", (x) => (active.has(x) ? 1 : 0.19));
    links.attr("opacity", (e) => (active.has(e.v) ? 1 : 0.1));
  }
  function open(n) {
    choice.value = n;
    view.value = "defs";
    switchView(false);
  }
  items
    .each(function (n) {
      let a = d3.select(this),
        w = graph.node(n).width;
      a.append("rect")
        .attr("x", -w / 2)
        .attr("y", -29)
        .attr("width", w)
        .attr("height", 58)
        .attr("rx", 13)
        .attr("stroke", "#699c9c")
        .attr("fill", n == root ? "#095f57" : "white");
      a.append("text")
        .attr("text-anchor", "middle")
        .attr("y", -3)
        .attr("font-weight", 600)
        .attr("fill", n == root ? "white" : "#143345")
        .text(n);
      a.append("text")
        .attr("text-anchor", "middle")
        .attr("y", 17)
        .attr("font-size", 12)
        .attr("fill", n == root ? "#bef6e1" : "#5a7187")
        .text(defs[n].length + " defining operations");
    })
    .on("mouseenter", trace)
    .on("mouseleave", () => trace(null))
    .on("click", open)
    .on("keydown", (n) => {
      if (d3.event.key == "Enter") open(n);
    });
  let z = d3
    .zoom()
    .scaleExtent([0.02, 6])
    .on("zoom", () => g.attr("transform", d3.event.transform));
  svg.call(z);
  $("#fit").onclick = () => {
    let w = svg.node().clientWidth,
      h = svg.node().clientHeight,
      s = Math.min(w / graph.graph().width, h / graph.graph().height, 1.3);
    svg.call(
      z.transform,
      d3.zoomIdentity
        .translate((w - s * graph.graph().width) / 2, (h - s * graph.graph().height) / 2)
        .scale(s),
    );
  };
  $("#less").onclick = () => svg.call(z.scaleBy, 0.8);
  $("#more").onclick = () => svg.call(z.scaleBy, 1.25);
  $("#fit").click();
}
switchView();
