const $ = (s) => document.querySelector(s),
  svg = d3.select("svg"),
  panel = $("aside"),
  keys = Object.keys(closure).sort();
let initial = [],
  activeRows = [],
  scope = "",
  mode = "methods";
const index = new Map();
function indexRows() {
  index.clear();
  for (const row of activeRows)
    for (const f of new Set(row[1].flat())) {
      if (!index.has(f)) index.set(f, []);
      index.get(f).push(row);
    }
}
let focus = initial.slice(),
  inherit = false,
  start = 0,
  selection = null,
  signature = null,
  historyList = [],
  current = [],
  groups,
  shown,
  layer,
  zoom,
  links,
  items;
const sigKey = (s) => JSON.stringify(s),
  isCap = (n) => Object.hasOwn(cap, n);
function el(p, t, s, fn) {
  let a = document.createElement(t);
  a.textContent = s;
  p.append(a);
  if (fn) a.onclick = fn;
  return a;
}
function button(p, s, fn) {
  return el(p, "button", s, fn);
}
function save() {
  historyList.push([
    focus.slice(),
    inherit,
    start,
    $("#query").value,
    $("#kind").value,
    $("#size").value,
    $("#parents").checked,
  ]);
}
function setFocus(fs) {
  if (mode != "filters") {
    $("#mode").value = "filters";
    switchView(false);
  }
  save();
  focus = [...new Set(fs)];
  $("#query").value = "";
  $("#kind").value = "all";
  $("#find").value = "";
  $("#results").replaceChildren();
  refresh();
}
$("#undo").onclick = () => {
  if (historyList.length) {
    [
      focus,
      inherit,
      start,
      $("#query").value,
      $("#kind").value,
      $("#size").value,
      $("#parents").checked,
    ] = historyList.pop();
    refresh(false);
  }
};
$("#home").onclick = () => {
  save();
  focus = initial.slice();
  inherit = false;
  $("#parents").checked = false;
  $("#size").value = 10;
  $("#query").value = "";
  $("#kind").value = "all";
  $("#find").value = "";
  refresh();
};
for (let id of ["direct", "inherit"])
  $("#" + id).onclick = () => {
    save();
    inherit = id == "inherit";
    refresh();
  };
for (let id of ["size", "kind", "query", "parents"]) $("#" + id).oninput = () => refresh();
$("#prev").onclick = () => {
  start = Math.max(0, start - Number($("#size").value));
  refresh(false);
};
$("#next").onclick = () => {
  start += Number($("#size").value);
  refresh(false);
};
function suggestions() {
  let q = $("#find").value.toLowerCase(),
    box = $("#results");
  box.replaceChildren();
  let found = keys
    .filter((f) => f.toLowerCase().includes(q))
    .sort((a, b) => a.toLowerCase().indexOf(q) - b.toLowerCase().indexOf(q) || a.length - b.length);
  for (let f of found.slice(0, 70)) {
    let line = el(box, "div", "");
    line.className = "row";
    let b = button(line, f, () => setFocus([f]));
    el(b, "small", new Set((index.get(f) || []).map((r) => r[0])).size + " direct operations");
    if (!focus.includes(f)) button(line, "+ Add", () => setFocus([...focus, f])).className = "add";
  }
  if (!found.length) el(box, "p", "No matching filters");
}
$("#find").onfocus = $("#find").oninput = suggestions;
$("#find").onkeydown = (e) => {
  if (e.key == "Enter") $("#results button")?.click();
  if (e.key == "Escape") $("#results").replaceChildren();
};
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".search")) $("#results").replaceChildren();
});
function refresh(reset = true) {
  if (mode == "map") {
    drawMap();
    return;
  }
  if (reset) start = 0;
  selection = signature = null;
  panel.hidden = true;
  $("#undo").disabled = !historyList.length;
  $("#direct").classList.toggle("on", !inherit);
  $("#inherit").classList.toggle("on", inherit);
  let q = $("#query").value.toLowerCase(),
    kind = $("#kind").value;
  groups = new Map();
  let seen = new Set();
  if (mode != "filters")
    for (let row of activeRows) {
      let n = row[0];
      if (
        !n.toLowerCase().includes(q) ||
        (kind == "cap" && !isCap(n)) ||
        (kind == "other" && isCap(n))
      )
        continue;
      if (!groups.has(n)) groups.set(n, []);
      groups.get(n).push(row);
    }
  for (let f of focus) {
    let valid = new Set(inherit ? [f, ...closure[f]] : [f]);
    for (let g of valid)
      for (let row of index.get(g) || []) {
        let [n, s] = row;
        if (
          seen.has(row) ||
          !n.toLowerCase().includes(q) ||
          (kind == "cap" && !isCap(n)) ||
          (kind == "other" && isCap(n))
        )
          continue;
        if (!s.some((arg) => arg.includes(f) || (inherit && arg.every((a) => valid.has(a)))))
          continue;
        seen.add(row);
        if (!groups.has(n)) groups.set(n, []);
        groups.get(n).push(row);
      }
  }
  const rank = (n) => {
    let entries = groups.get(n),
      exact = entries.some((r) => r[1].flat().some((f) => focus.includes(f)));
    if (inherit && !exact) return isCap(n) ? 0 : 4;

    return isCap(n) ? 1 : 2;
  };
  current = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  let size = Number($("#size").value) || current.length || 1;
  if (start >= current.length) start = 0;
  shown = current.slice(start, start + size);
  $("#page").textContent =
    (shown.length ? start + 1 + "–" + (start + shown.length) : "0") +
    " of " +
    current.length.toLocaleString() +
    " operations";
  $("#prev").disabled = !start;
  $("#next").disabled = start + size >= current.length;
  $("#count").textContent = meta.selected.length + " selected packages · GAP " + meta.gap;
  $(".notice").textContent = shown.length
    ? ""
    : "No matching methods. Try another filter or include inherited methods.";
  $("#hint").textContent =
    inherit || $("#parents").checked
      ? "Solid arrows show inputs. Dashed arrows show filter implications."
      : "Arrows point to input filters. Numbers give argument positions.";
  draw();
}
function doc(p, n, sigs) {
  let ds = Object.hasOwn(docs, n) ? docs[n] : [];
  let matches = ds.filter(
    (x) => x[2].length && sigs.some((s) => x[2].every((f) => s.flat().includes(f))),
  );
  if (!matches.length && ds.length && sigs.length)
    el(p, "small", "Name-level documentation · may describe another overload");
  if (!ds.length) el(p, "small", "No adjacent AutoDoc block found.");
  for (let [loc, d] of matches.length ? matches : ds) {
    let a = el(p, "p", "");
    for (let part of d
      .replace(/@Description/g, "")
      .replace(/@(Arguments|Returns)/g, "$1 · ")
      .replace(/<\/?(?:A|C|M|F|K|B)>/g, "")
      .split(/(\$[^$]+\$)/g)) {
      if (part.startsWith("$") && part.endsWith("$") && part.length > 1)
        katex.render(part.slice(1, -1), el(a, "span", ""), {
          throwOnError: false,
          trust: false,
          strict: "ignore",
        });
      else a.append(document.createTextNode(part));
    }
    el(p, "small", loc);
  }
}
function inspect(id) {
  if (id === "scope") {
    if (mode === "defs") {
      view.value = "map";
      switchView(false);
    } else {
      view.value = "filters";
      switchView();
    }
    return;
  }
  selection = id;
  signature = null;
  panel.hidden = !id;
  panel.replaceChildren();
  if (!id) {
    draw();
    return;
  }
  let n = id.slice(2),
    op = id.startsWith("o:");
  let head = el(panel, "div", "");
  head.className = "row";
  el(head, "span", op ? (isCap(n) ? cap[n] + " · CAP" : "GAP operation") : "Filter").className =
    "label";
  button(head, "Close ×", () => inspect(null)).className = "space";
  el(panel, "h2", n);
  if (op) {
    let rr = groups.get(n);
    if (isCap(n)) el(panel, "p", "CAP return type · " + meta.records[n][1]);
    el(panel, "h3", "Matching signatures · " + rr.length);
    if (rr.length > 1) el(panel, "small", "Each row is an alternative. Select one to isolate it.");
    let buttons = [];
    for (let [name, s, src] of rr) {
      let b = button(panel, s.map((a, i) => i + 1 + "  " + a.join(" and ")).join("\n"), () => {
        signature = signature === s ? null : s;
        buttons.forEach(([btn, ss]) => btn.classList.toggle("on", signature === ss));
        highlight(id);
      });
      b.style.whiteSpace = "pre-line";
      b.className = "sig";
      buttons.push([b, s]);
      let d = el(panel, "details", "");
      el(d, "summary", "Method locations · " + src.length);
      src.forEach((l) => el(d, "small", l || "Not recorded"));
    }
    el(panel, "hr", "");
    el(panel, "h3", "AutoDoc");
    doc(
      panel,
      n,
      rr.map((r) => r[1]),
    );
  } else {
    let actions = el(panel, "div", "");
    actions.className = "row";
    if (Object.hasOwn(closure, n)) button(actions, "Explore alone", () => setFocus([n]));
    if (Object.hasOwn(closure, n) && !focus.includes(n))
      button(actions, "+ Add", () => setFocus([...focus, n]));
    else if (focus.length > 1)
      button(actions, "Remove", () => setFocus(focus.filter((a) => a != n)));
    let par = parents[n] || [];
    el(panel, "h3", "Immediate implications · " + par.length);
    for (let x of par) button(panel, x, () => setFocus([x]));
    let children = keys.filter((f) => parents[f]?.includes(n));
    let d = el(panel, "details", "");
    el(d, "summary", "Child filters · " + children.length);
    children.forEach((x) => button(d, x, () => setFocus([x])));
    el(panel, "hr", "");
    doc(panel, n, []);
  }
  panel.scrollTop = 0;
  draw();
}
const colors = {
  focus: ["#0d615a", "#08554e", "#ffffff"],
  other: ["#e9edfD", "#a5b4df", "#324e87"],
  CAP: ["#eef6ff", "#80addb", "#174b7f"],
  GAP: ["#ffffff", "#b5c5d1", "#203b50"],
};
function draw() {
  if (mode == "map") {
    drawMap();
    return;
  }
  svg.selectAll("*").remove();
  let defs = svg.append("defs");
  for (let [n, color] of [
    ["focus", "#348f80"],
    ["other", "#7184b7"],
    ["parent", "#9c7442"],
    ["active", "#007e6b"],
  ]) {
    defs
      .append("marker")
      .attr("id", "m" + n)
      .attr("orient", "auto")
      .attr("refX", 8)
      .attr("refY", 5)
      .attr("markerUnits", "userSpaceOnUse")
      .attr("markerWidth", 11)
      .attr("markerHeight", 11)
      .append("path")
      .attr("d", "M0,1 L8,5 L0,9 Z")
      .attr("fill", color);
  }
  layer = svg.append("g");
  let filters = new Set(focus),
    edges = [],
    counts = new Map(),
    opList = [];
  for (let [i, n] of shown.entries()) {
    let by = new Map();
    for (let [, s] of groups.get(n))
      s.forEach((arg, k) =>
        arg.forEach((f) => {
          filters.add(f);
          if (!by.has(f)) by.set(f, []);
          by.get(f).push([s, k + 1]);
        }),
      );
    for (let [f, uses] of by) {
      edges.push({ from: "o:" + n, to: "f:" + f, uses });
      if (!counts.has(f)) counts.set(f, []);
      counts.get(f).push(i);
    }
    opList.push({ id: "o:" + n, n, kind: isCap(n) ? "CAP" : "GAP" });
  }
  let parentEdges = new Set();
  function parent(f, g) {
    let key = JSON.stringify([f, g]);
    if (!parentEdges.has(key) && g != f) {
      parentEdges.add(key);
      filters.add(g);
      edges.push({ from: "f:" + f, to: "f:" + g, uses: [] });
    }
  }
  for (let f of focus) {
    if ($("#parents").checked) for (let p of parents[f] || []) parent(f, p);
    if (inherit) for (let g of closure[f]) if (counts.has(g)) parent(f, g);
  }
  const avg = (f) => d3.mean(counts.get(f) || [0]);
  let order = (f) => {
    let k = focus.findIndex((x) => closure[x].includes(f));
    return k < 0 ? focus.length : k;
  };
  let extra = [...filters]
    .filter((f) => !focus.includes(f))
    .sort((a, b) => order(a) - order(b) || avg(a) - avg(b));
  let left = focus.map((n) => ({ id: "f:" + n, n, kind: "focus" })),
    right = extra.map((n) => ({ id: "f:" + n, n, kind: "other" }));
  if (mode != "filters" && opList.length) {
    left.push({
      id: "scope",
      n: mode == "defs" ? choice.value : scope == "*" ? "Loaded packages" : scope,
      kind: "focus",
    });
    for (let op of opList) edges.push({ from: "scope", to: op.id, uses: [], membership: true });
  }
  let H = Math.max(430, opList.length * 62 + 45, Math.max(left.length, right.length) * 103 + 50),
    W = 1240;
  function position(list, x, width, step) {
    list.forEach((d, i) =>
      Object.assign(d, { x, y: 28 + ((H - 32) * (i + 0.5)) / list.length, w: width, h: step }),
    );
  }
  position(left, 166, 306, 76);
  position(opList, 630, 360, 46);
  position(right, 1085, 276, 70);
  if (!left.length) {
    position(opList, 322, 424, 46);
    position(right, 928, 386, 70);
  } else if (!right.length) {
    for (let d of opList) d.x -= 100;
    for (let d of [...left, ...opList]) d.x += 160;
  }
  let nodes = [...left, ...opList, ...right],
    lookup = new Map(nodes.map((d) => [d.id, d]));
  for (let [x, label] of [
    [left[0]?.x, mode == "filters" ? "Selected filters" : mode == "defs" ? "Doctrine" : "Package"],
    [opList[0]?.x, "Operations"],
    [right[0]?.x, mode == "filters" ? "Additional inputs & parents" : "Input requirements"],
  ])
    if (x)
      layer
        .append("text")
        .attr("x", x)
        .attr("y", 16)
        .attr("text-anchor", "middle")
        .attr("font-size", 11)
        .attr("font-weight", 600)
        .attr("letter-spacing", 1.6)
        .attr("fill", "#657a90")
        .text(label.toUpperCase());
  let incoming = new Map(),
    outgoing = new Map();
  for (let e of edges) {
    let key = e.from + "|" + (lookup.get(e.to).x < lookup.get(e.from).x);
    if (!outgoing.has(key)) outgoing.set(key, []);
    outgoing.get(key).push(e);
  }
  for (let arr of outgoing.values()) arr.sort((u, v) => lookup.get(u.to).y - lookup.get(v.to).y);
  for (let e of edges) {
    if (!incoming.has(e.to)) incoming.set(e.to, []);
    incoming.get(e.to).push(e);
  }
  for (let arr of incoming.values())
    arr.sort((a, b) => lookup.get(a.from).y - lookup.get(b.from).y).forEach((e, i) => (e.idx = i));
  links = layer.append("g").selectAll("g").data(edges).join("g").attr("class", "wire");
  links.each(function (e) {
    let a = lookup.get(e.from),
      b = lookup.get(e.to),
      dir = a.x < b.x ? 1 : -1,
      arr = incoming.get(e.to),
      idx = e.idx;
    let y = b.y + (idx - (arr.length - 1) / 2) * Math.min(11, (b.h - 27) / arr.length);
    let x0 = a.x + (dir * a.w) / 2,
      x1 = b.x - dir * (b.w / 2 + 2);
    let peers = outgoing.get(e.from + "|" + (b.x < a.x));
    let off = e.uses.length
      ? (peers.indexOf(e) - (peers.length - 1) / 2) * Math.min(19, 40 / peers.length)
      : 0;
    let path = d3.linkHorizontal()({ source: [x0, a.y + off], target: [x1, y] });
    e.kind = e.membership ? "focus" : e.uses.length ? b.kind : "parent";
    if (!e.uses.length && !e.membership) {
      if (a.x == b.x) {
        x0 = a.x - a.w / 2;
        x1 = b.x - b.w / 2;
        path =
          "M" +
          x0 +
          "," +
          a.y +
          " C" +
          (x0 - 20) +
          "," +
          a.y +
          " " +
          (x1 - 20) +
          "," +
          y +
          " " +
          x1 +
          "," +
          y;
      } else {
        let lane = a.y < H / 2 ? 29 : H - 3;
        path =
          "M" +
          x0 +
          "," +
          a.y +
          " C" +
          (x0 + 75) +
          "," +
          a.y +
          " " +
          (x0 + 22) +
          "," +
          lane +
          " " +
          (x0 + 100) +
          "," +
          lane +
          " H" +
          (x1 - 90) +
          " C" +
          (x1 - 12) +
          "," +
          lane +
          " " +
          (x1 - 64) +
          "," +
          y +
          " " +
          x1 +
          "," +
          y;
      }
    }
    let g = d3.select(this);
    g.append("path")
      .attr("fill", "none")
      .attr("stroke", e.kind == "focus" ? "#65a99e" : e.kind == "parent" ? "#9c7442" : "#91a6ce")
      .attr("stroke-width", 1.6)
      .attr("stroke-dasharray", e.uses.length || e.membership ? null : "5 4")
      .attr("d", path);
    if (e.uses.length) {
      let xx = x0 + dir * 33,
        yy = a.y + off;
      e.tag = g.append("g").attr("transform", "translate(" + xx + "," + yy + ")");
      e.tag
        .append("rect")
        .attr("y", -9)
        .attr("height", 18)
        .attr("rx", 8)
        .attr("fill", "white")
        .attr("stroke", "#c2d5dd");
      e.tag
        .append("text")
        .attr("text-anchor", "middle")
        .attr("y", 4)
        .attr("font-size", 11)
        .attr("fill", "#35556a");
    }
  });
  items = layer
    .append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .attr("class", "unit")
    .attr("data-id", (d) => d.id)
    .attr("tabindex", 0)
    .attr("role", "button")
    .attr("aria-label", (d) => d.n)
    .attr("transform", (d) => "translate(" + d.x + "," + d.y + ")");
  items.each(function (d) {
    let g = d3.select(this),
      c = colors[d.kind],
      op = d.id.startsWith("o:");
    g.append("rect")
      .attr("x", -d.w / 2)
      .attr("y", -d.h / 2)
      .attr("width", d.w)
      .attr("height", d.h)
      .attr("rx", op ? 11 : 25)
      .attr("fill", c[0])
      .attr("stroke", c[1])
      .attr("stroke-width", 1.3);
    let label = d.n,
      sz = op ? 15 : 16;
    let txt = g
      .append("text")
      .attr("text-anchor", "middle")
      .attr("y", op ? 5 : 13)
      .attr("fill", c[2])
      .attr("font-size", sz)
      .text(label);
    let max = d.w - (op ? 55 : 25),
      length = txt.node().getComputedTextLength();
    if (length > max) {
      if ((sz * max) / length >= 11) txt.attr("font-size", (sz * max) / length);
      else {
        let mid = Math.ceil(label.length / 2);
        txt
          .attr("font-size", 11)
          .attr("y", op ? -3 : 5)
          .text("");
        for (let [i, str] of [label.slice(0, mid), label.slice(mid)].entries()) {
          let t = txt
            .append("tspan")
            .attr("x", 0)
            .attr("dy", i * 14)
            .text(str);
          if (t.node().getComputedTextLength() > max)
            t.text(str.slice(0, Math.floor(max / 7)) + "…");
        }
      }
    }
    if (!op)
      g.append("text")
        .attr("class", "pill")
        .attr("text-anchor", "middle")
        .attr("y", -13)
        .attr("fill", d.kind == "focus" ? "#abebd8" : "#536e9f")
        .text(
          d.id == "scope"
            ? mode == "defs"
              ? "OPEN IMPLICATIONS"
              : "EXPLORE FILTERS"
            : d.kind == "focus"
              ? "FILTER"
              : mode == "defs" || mode == "cap"
                ? "CAP INPUT"
                : "RELATED FILTER",
        );
    else {
      g.append("circle")
        .attr("cx", -d.w / 2 + 14)
        .attr("r", 4)
        .attr("fill", isCap(d.n) ? "#3881ca" : "#9eb1bf");
      if (groups.get(d.n).length > 1)
        g.append("text")
          .attr("x", d.w / 2 - 14)
          .attr("text-anchor", "middle")
          .attr("y", 4)
          .attr("font-size", 11)
          .attr("fill", "#697b86")
          .text(groups.get(d.n).length);
    }
    g.append("title").text(d.n);
  });
  items
    .on("mouseenter", (d) => highlight(d.id))
    .on("mouseleave", () => highlight(selection))
    .on("click", (d) => inspect(selection == d.id ? null : d.id))
    .on("keydown", (d) => {
      if (d3.event.key == "Enter") inspect(d.id);
    });
  zoom = d3
    .zoom()
    .scaleExtent([0.005, 8])
    .on("zoom", () => layer.attr("transform", d3.event.transform));
  svg.call(zoom).on("dblclick.zoom", null);
  function fit(all = false) {
    let w = svg.node().clientWidth,
      h = svg.node().clientHeight;
    let z = Math.min(w / W, h / H);
    if (!all && z < 0.6 && opList.length > 10)
      z = Math.min(1, Math.max(w / W, Math.min(0.6, h / H)));
    svg.call(
      zoom.transform,
      d3.zoomIdentity.translate((w - W * z) / 2, Math.max(0, (h - H * z) / 2)).scale(z),
    );
  }
  $("#fit").onclick = () => fit(true);
  $("#less").onclick = () => svg.call(zoom.scaleBy, 0.8);
  $("#more").onclick = () => svg.call(zoom.scaleBy, 1.25);
  fit();
  highlight(selection);
}
function highlight(id) {
  let lit = new Set([id]);
  if (id && id.startsWith("o:"))
    for (let e of links.data())
      if (e.from == id && (!signature || id != selection || e.uses.some((u) => u[0] === signature)))
        lit.add(e.to);
  links.each(function (e) {
    let show = !signature || e.from != selection || e.uses.some((u) => u[0] === signature);
    let active =
      id &&
      (e.from == id || e.to == id || (!e.uses.length && id.startsWith("o:") && lit.has(e.to))) &&
      show;
    if (active) {
      lit.add(e.from);
      lit.add(e.to);
    }
    let g = d3
      .select(this)
      .classed("dim", !show || (!!id && !active))
      .classed("active", !!active);
    g.select("path").attr(
      "marker-end",
      e.membership ? null : "url(#m" + (active ? "active" : e.kind) + ")",
    );
    if (e.tag) {
      let s = [
        ...new Set(
          e.uses
            .filter((u) => !show || !signature || e.from != selection || u[0] === signature)
            .map((u) => u[1]),
        ),
      ].join(",");
      if (s.length > 7 && e.uses.length && s.split(",").every((x, i) => +x == i + 1))
        s = "1–" + s.split(",").length;
      let w = 12 + s.length * 6;
      e.tag.select("text").text(s);
      e.tag
        .select("rect")
        .attr("width", w)
        .attr("x", -w / 2);
    }
  });
  items.classed("dim", (d) => !!id && !lit.has(d.id)).classed("selected", (d) => d.id == selection);
}
window.onresize = draw;
document.addEventListener("keydown", (e) => {
  if (e.key == "Escape" && mode != "map") inspect(null);
});
