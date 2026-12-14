(function () {
  "use strict";

  var CFG = window.ESTIMATOR_CONFIG;
  var TRADE = CFG.trades[CFG.activeTrade];
  var BRAND = CFG.brand;
  var STORE_KEY = "estimator:" + CFG.activeTrade;
  var SQM_TO_SQFT = 10.7639;
  var M_TO_FT = 3.28084;

  var surfaceTypes = {};
  TRADE.surfaces.forEach(function (s) { surfaceTypes[s.id] = s; });

  var money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
  var rateFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var num = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") n.textContent = attrs[k];
      else if (k === "class") n.className = attrs[k];
      else if (k.indexOf("on") === 0) n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  /* ---------- Brand ---------- */
  document.documentElement.style.setProperty("--primary", BRAND.primary);
  document.documentElement.style.setProperty("--accent", BRAND.accent);
  $("brandName").textContent = BRAND.name;
  $("brandTag").textContent = BRAND.tagline;
  $("brandPhone").textContent = BRAND.phone;
  $("brandPhone").href = "tel:" + BRAND.phone.replace(/[^\d+]/g, "");
  document.querySelectorAll('[data-brand="name"]').forEach(function (n) { n.textContent = BRAND.name; });
  document.querySelectorAll('[data-brand="contact"]').forEach(function (n) { n.textContent = BRAND.phone + "  ·  " + BRAND.email; });

  /* ---------- Map ---------- */
  var map = L.map("map", { zoomControl: true, maxZoom: 21 }).setView(CFG.map.center, CFG.map.zoom);
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxNativeZoom: 19, maxZoom: 21,
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics | Search &copy; OpenStreetMap contributors"
  }).addTo(map);
  var labels = L.layerGroup([
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 21, opacity: 0.8 }),
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxNativeZoom: 19, maxZoom: 21 })
  ]).addTo(map);
  $("labelsToggle").addEventListener("change", function (e) {
    if (e.target.checked) labels.addTo(map); else map.removeLayer(labels);
  });
  map.pm.setGlobalOptions({ snappable: true, snapDistance: 12, allowSelfIntersection: false });

  /* ---------- Geometry ---------- */
  function ring(layer) {
    var ll = layer.getLatLngs();
    while (Array.isArray(ll[0])) ll = ll[0];
    return ll;
  }
  // Spherical polygon area (same approach as Leaflet.draw's geodesicArea).
  function areaSqFt(layer) {
    var pts = ring(layer), d2r = Math.PI / 180, R = 6378137, a = 0;
    for (var i = 0; i < pts.length; i++) {
      var p1 = pts[i], p2 = pts[(i + 1) % pts.length];
      a += (p2.lng - p1.lng) * d2r * (2 + Math.sin(p1.lat * d2r) + Math.sin(p2.lat * d2r));
    }
    return Math.abs(a * R * R / 2) * SQM_TO_SQFT;
  }
  function perimeterFt(layer) {
    var pts = ring(layer), m = 0;
    for (var i = 0; i < pts.length; i++) m += map.distance(pts[i], pts[(i + 1) % pts.length]);
    return m * M_TO_FT;
  }

  /* ---------- State ---------- */
  var surfaces = []; // {uid, type, name, layer, areaOverride, perimeterOverride, services:{id:bool}, options:{id:value}}
  var uidSeq = 1;
  var selectedUid = null;

  function measured(s) {
    var area = s.areaOverride != null ? s.areaOverride : areaSqFt(s.layer);
    var perim = s.perimeterOverride != null ? s.perimeterOverride : perimeterFt(s.layer);
    return { area: area, perimeter: perim };
  }
  function optionChoice(s, optId) {
    var t = surfaceTypes[s.type];
    var opt = (t.options || []).filter(function (o) { return o.id === optId; })[0];
    if (!opt) return {};
    var v = s.options[optId] || opt.default;
    return opt.choices.filter(function (c) { return c.value === v; })[0] || opt.choices[0];
  }

  // Price one service on one surface -> {qty, rate, amount, qtyLabel}
  function priceService(s, svc) {
    var m = measured(s), qty, rate = svc.rate, detail = "";
    if (svc.basis === "wall") {
      var st = optionChoice(s, "stories");
      var stories = st.stories || 1;
      qty = m.perimeter * TRADE.wallHeightFt * stories;
      rate = rate * (st.sidingRateMultiplier || 1);
      detail = num.format(m.perimeter) + " ft perimeter × " + TRADE.wallHeightFt + " ft × " + stories + (stories > 1 ? " stories" : " story");
    } else if (svc.basis === "roof") {
      var p = optionChoice(s, "pitch");
      qty = m.area * (p.roofFactor || 1);
      rate = rate + (p.roofRateAdd || 0);
      detail = num.format(m.area) + " sq ft footprint × " + (p.roofFactor || 1) + " pitch factor";
    } else {
      qty = m.area;
    }
    return { qty: qty, rate: rate, amount: qty * rate, detail: detail };
  }

  function computeQuote() {
    var lines = [];
    surfaces.forEach(function (s) {
      var t = surfaceTypes[s.type];
      t.services.forEach(function (svc) {
        if (!s.services[svc.id]) return;
        var p = priceService(s, svc);
        lines.push({ surface: s, svc: svc, qty: p.qty, rate: p.rate, amount: p.amount, detail: p.detail });
      });
    });
    var subtotal = lines.reduce(function (a, l) { return a + l.amount; }, 0);
    var discount = 0;
    if (TRADE.bundle && lines.length >= TRADE.bundle.minServices) discount = subtotal * TRADE.bundle.percent / 100;
    var afterDiscount = subtotal - discount;
    var minimumAdj = lines.length && afterDiscount < TRADE.minimumJob ? TRADE.minimumJob - afterDiscount : 0;
    return { lines: lines, subtotal: subtotal, discount: discount, minimumAdj: minimumAdj, total: lines.length ? afterDiscount + minimumAdj : 0 };
  }

  /* ---------- Persistence ---------- */
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        view: { c: map.getCenter(), z: map.getZoom() },
        customer: { name: $("custName").value, address: $("custAddress").value },
        surfaces: surfaces.map(function (s) {
          return { type: s.type, name: s.name, pts: ring(s.layer).map(function (p) { return [+p.lat.toFixed(7), +p.lng.toFixed(7)]; }),
            areaOverride: s.areaOverride, perimeterOverride: s.perimeterOverride, services: s.services, options: s.options };
        })
      }));
    } catch (e) { /* storage unavailable */ }
  }
  function load(raw) {
    if (!raw) { try { raw = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { raw = null; } }
    if (!raw) return false;
    if (raw.view) map.setView(raw.view.c, raw.view.z);
    if (raw.customer) { $("custName").value = raw.customer.name || ""; $("custAddress").value = raw.customer.address || ""; }
    (raw.surfaces || []).forEach(function (d) {
      if (!surfaceTypes[d.type]) return;
      var layer = L.polygon(d.pts).addTo(map);
      addSurface(d.type, layer, d);
    });
    return true;
  }

  /* ---------- Surfaces ---------- */
  function styleFor(type, selected) {
    var c = surfaceTypes[type].color;
    return { color: selected ? "#ffffff" : c, weight: selected ? 3 : 2, fillColor: c, fillOpacity: 0.35, dashArray: null };
  }
  function nextName(type) {
    var base = surfaceTypes[type].defaultName;
    var n = surfaces.filter(function (s) { return s.type === type; }).length;
    return n ? base + " " + (n + 1) : base;
  }
  function addSurface(type, layer, data) {
    var t = surfaceTypes[type];
    var s = {
      uid: uidSeq++, type: type, layer: layer,
      name: (data && data.name) || nextName(type),
      areaOverride: data ? data.areaOverride : null,
      perimeterOverride: data ? data.perimeterOverride : null,
      services: (data && data.services) || {}, options: (data && data.options) || {}
    };
    if (!data) t.services.forEach(function (svc) { s.services[svc.id] = !!svc.default; });
    (t.options || []).forEach(function (o) { if (!s.options[o.id]) s.options[o.id] = o.default; });
    layer.setStyle(styleFor(type, false));
    layer.bindTooltip("", { permanent: true, direction: "center", className: "shape-label" });
    layer.on("click", function (e) { L.DomEvent.stopPropagation(e); if (!drawingType) select(s.uid); });
    layer.on("pm:edit", function () { s.areaOverride = null; s.perimeterOverride = null; render(); });
    surfaces.push(s);
    return s;
  }
  function removeSurface(uid) {
    var s = find(uid); if (!s) return;
    map.removeLayer(s.layer);
    surfaces = surfaces.filter(function (x) { return x.uid !== uid; });
    if (selectedUid === uid) selectedUid = null;
    render();
  }
  function find(uid) { return surfaces.filter(function (s) { return s.uid === uid; })[0]; }
  function select(uid) {
    surfaces.forEach(function (s) {
      var on = s.uid === uid;
      s.layer.setStyle(styleFor(s.type, on));
      if (on) s.layer.pm.enable({ allowSelfIntersection: false }); else s.layer.pm.disable();
    });
    selectedUid = uid;
    render();
    var card = document.querySelector('[data-uid="' + uid + '"]');
    if (card) card.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  /* ---------- Drawing ---------- */
  var drawingType = null;
  TRADE.surfaces.forEach(function (t) {
    $("addButtons").appendChild(el("button", {
      type: "button", class: "add-btn", style: "--c:" + t.color,
      onclick: function () { startDraw(t.id); }
    }, [el("span", { class: "dot" }), el("span", { text: "+ " + t.defaultName })]));
  });
  function startDraw(type) {
    if (drawingType) map.pm.disableDraw();
    select(null);
    drawingType = type;
    var t = surfaceTypes[type];
    map.pm.enableDraw("Polygon", {
      snappable: true, finishOn: null,
      templineStyle: { color: t.color }, hintlineStyle: { color: t.color, dashArray: "5,5" },
      pathOptions: styleFor(type, false)
    });
    $("drawHint").textContent = type === "house"
      ? "Trace the roof outline: click each corner, then click the first point (or Finish)."
      : "Trace the " + t.defaultName.toLowerCase() + ": click each corner, then click the first point (or Finish).";
    $("drawBanner").hidden = false;
  }
  function endDraw() { drawingType = null; $("drawBanner").hidden = true; }
  map.on("pm:create", function (e) {
    var type = drawingType || "concrete";
    endDraw();
    var s = addSurface(type, e.layer);
    select(s.uid);
  });
  map.on("pm:drawend", function () { if (drawingType) endDraw(); });
  $("cancelDraw").addEventListener("click", function () { map.pm.disableDraw(); endDraw(); });
  $("undoPoint").addEventListener("click", function () {
    var d = map.pm.Draw.Polygon; if (d && d._removeLastVertex) d._removeLastVertex();
  });
  $("finishShape").addEventListener("click", function () {
    var d = map.pm.Draw.Polygon;
    if (d && d._layer && d._layer.getLatLngs().length >= 3) d._finishShape();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && drawingType) { map.pm.disableDraw(); endDraw(); }
  });
  map.on("click", function () { if (!drawingType && selectedUid != null) select(null); });

  /* ---------- Rendering ---------- */
  function numberInput(value, onchange) {
    var i = el("input", { type: "number", min: "0", step: "1", value: Math.round(value), class: "num-input" });
    i.addEventListener("change", function () { var v = parseFloat(i.value); onchange(isFinite(v) && v >= 0 ? v : null); });
    return i;
  }

  function renderList() {
    var list = $("surfaceList");
    list.innerHTML = "";
    $("emptyState").hidden = surfaces.length > 0;
    surfaces.forEach(function (s) {
      var t = surfaceTypes[s.type], m = measured(s);
      var head = el("div", { class: "card-head" }, [
        el("span", { class: "dot", style: "--c:" + t.color }),
        (function () {
          var n = el("input", { class: "name-input", value: s.name, "aria-label": "Surface name" });
          n.addEventListener("change", function () { s.name = n.value || t.defaultName; render(); });
          return n;
        })(),
        el("button", { type: "button", class: "icon", title: "Zoom to", "aria-label": "Zoom to " + s.name,
          onclick: function () { map.fitBounds(s.layer.getBounds(), { maxZoom: 20, padding: [40, 40] }); select(s.uid); } }, [el("span", { text: "⌖" })]),
        el("button", { type: "button", class: "icon danger", title: "Delete", "aria-label": "Delete " + s.name,
          onclick: function () { removeSurface(s.uid); } }, [el("span", { text: "✕" })])
      ]);

      var measures = el("div", { class: "measures" }, [
        el("label", null, [el("span", { text: s.type === "house" ? "Footprint (sq ft)" : "Area (sq ft)" }),
          numberInput(m.area, function (v) { s.areaOverride = v; render(); })])
      ]);
      if (s.type === "house") {
        measures.appendChild(el("label", null, [el("span", { text: "Perimeter (ft)" }),
          numberInput(m.perimeter, function (v) { s.perimeterOverride = v; render(); })]));
      }
      if (s.areaOverride != null || s.perimeterOverride != null) {
        measures.appendChild(el("button", { type: "button", class: "link small", text: "Use map measurement",
          onclick: function () { s.areaOverride = null; s.perimeterOverride = null; render(); } }));
      }

      var opts = el("div", { class: "opts" });
      (t.options || []).forEach(function (o) {
        var sel = el("select", { "aria-label": o.label });
        o.choices.forEach(function (c) {
          var op = el("option", { value: c.value, text: c.label });
          if ((s.options[o.id] || o.default) === c.value) op.selected = true;
          sel.appendChild(op);
        });
        sel.addEventListener("change", function () { s.options[o.id] = sel.value; render(); });
        opts.appendChild(el("label", null, [el("span", { text: o.label }), sel]));
      });

      var svcs = el("div", { class: "svcs" });
      t.services.forEach(function (svc) {
        var p = priceService(s, svc);
        var cb = el("input", { type: "checkbox" });
        cb.checked = !!s.services[svc.id];
        cb.addEventListener("change", function () { s.services[svc.id] = cb.checked; render(); });
        svcs.appendChild(el("label", { class: "svc" + (cb.checked ? " on" : "") }, [
          cb,
          el("span", { class: "svc-label", text: svc.label }),
          el("span", { class: "svc-price", text: money.format(p.amount) })
        ]));
      });

      list.appendChild(el("div", { class: "card" + (s.uid === selectedUid ? " selected" : ""), "data-uid": s.uid,
        onclick: function (e) { if (e.target === e.currentTarget) select(s.uid); } },
        [head, measures, opts.childNodes.length ? opts : null, svcs]));

      var chosen = t.services.filter(function (svc) { return s.services[svc.id]; }).length;
      s.layer.setTooltipContent("<b>" + escapeHtml(s.name) + "</b><br>" + num.format(m.area) + " sq ft" + (chosen ? "" : " · no service"));
    });
  }

  function renderSummary() {
    var q = computeQuote(), box = $("summary");
    box.innerHTML = "";
    if (!q.lines.length) {
      box.appendChild(el("p", { class: "muted", text: "Select at least one service to see your price." }));
      $("openQuote").disabled = true;
      return q;
    }
    box.appendChild(row("Services", q.lines.length + ""));
    box.appendChild(row("Subtotal", money.format(q.subtotal)));
    if (q.discount) box.appendChild(row("Bundle discount (" + TRADE.bundle.percent + "%)", "−" + money.format(q.discount), "save"));
    else if (TRADE.bundle) box.appendChild(el("p", { class: "hint", text: "Add " + (TRADE.bundle.minServices - q.lines.length) + " more service" + (TRADE.bundle.minServices - q.lines.length > 1 ? "s" : "") + " to save " + TRADE.bundle.percent + "%." }));
    if (q.minimumAdj) box.appendChild(row("Minimum job adjustment", money.format(q.minimumAdj)));
    box.appendChild(row("Estimated total", money.format(q.total), "total"));
    $("openQuote").disabled = false;
    return q;
  }
  function row(label, value, cls) {
    return el("div", { class: "row" + (cls ? " " + cls : "") }, [el("span", { text: label }), el("span", { text: value })]);
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function render() { renderList(); renderSummary(); save(); }

  /* ---------- Quote ---------- */
  var quoteNo = null;
  function openQuote() {
    var q = computeQuote();
    if (!quoteNo) {
      var d = new Date();
      quoteNo = BRAND.quotePrefix + "-" + String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + "-" + Math.floor(1000 + Math.random() * 9000);
    }
    var today = new Date(), valid = new Date(Date.now() + BRAND.quoteValidDays * 864e5);
    var dfmt = { month: "short", day: "numeric", year: "numeric" };
    $("quoteMeta").innerHTML = "";
    [["Quote #", quoteNo], ["Date", today.toLocaleDateString("en-US", dfmt)], ["Valid until", valid.toLocaleDateString("en-US", dfmt)]].forEach(function (r) {
      $("quoteMeta").appendChild(el("div", null, [el("span", { text: r[0] }), el("b", { text: r[1] })]));
    });

    var body = $("quoteLines"); body.innerHTML = "";
    q.lines.forEach(function (l) {
      body.appendChild(el("tr", null, [
        el("td", null, [el("div", { class: "svc-name", text: l.svc.label }), el("div", { class: "svc-sub", text: l.surface.name + (l.detail ? " · " + l.detail : "") })]),
        el("td", { class: "r", text: num.format(l.qty) + " sq ft" }),
        el("td", { class: "r", text: rateFmt.format(l.rate) }),
        el("td", { class: "r", text: money.format(l.amount) })
      ]));
    });
    var foot = $("quoteTotals"); foot.innerHTML = "";
    function frow(label, value, cls) { foot.appendChild(el("tr", { class: cls || "" }, [el("td", { colspan: "3", class: "r", text: label }), el("td", { class: "r", text: value })])); }
    frow("Subtotal", money.format(q.subtotal));
    if (q.discount) frow("Bundle discount (" + TRADE.bundle.percent + "% for " + TRADE.bundle.minServices + "+ services)", "−" + money.format(q.discount), "save");
    if (q.minimumAdj) frow("Minimum job charge (" + money.format(TRADE.minimumJob) + ")", money.format(q.minimumAdj));
    frow("Total", money.format(q.total), "grand");

    var notes = $("quoteNotes"); notes.innerHTML = "";
    TRADE.quoteNotes.forEach(function (n) { notes.appendChild(el("li", { text: n })); });
    $("quoteBackdrop").hidden = false;
  }
  $("openQuote").addEventListener("click", openQuote);
  $("closeQuote").addEventListener("click", function () { $("quoteBackdrop").hidden = true; });
  $("quoteBackdrop").addEventListener("click", function (e) { if (e.target === e.currentTarget) $("quoteBackdrop").hidden = true; });
  $("printQuote").addEventListener("click", function () { window.print(); });
  ["custName", "custAddress"].forEach(function (id) { $(id).addEventListener("change", save); });
  function clearAll() {
    surfaces.slice().forEach(function (s) { map.removeLayer(s.layer); });
    surfaces = []; selectedUid = null; quoteNo = null;
    $("custName").value = ""; $("custAddress").value = "";
  }
  $("resetAll").addEventListener("click", function () { clearAll(); render(); });
  function loadDemo() {
    var d = CFG.demoJob; if (!d) return;
    clearAll();
    load({ view: { c: d.center, z: d.zoom }, customer: d.customer, surfaces: d.surfaces });
    render();
  }
  if (CFG.demoJob) {
    $("addButtons").appendChild(el("button", { type: "button", class: "add-btn demo-btn", text: "Load sample job", onclick: loadDemo }));
  }

  /* ---------- Address search (OpenStreetMap Nominatim) ---------- */
  var results = $("searchResults");
  $("searchForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var q = $("searchInput").value.trim();
    if (!q) return;
    results.hidden = false;
    results.innerHTML = "<li class='muted'>Searching…</li>";
    var url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=" + encodeURIComponent(CFG.map.searchCountry) + "&q=" + encodeURIComponent(q);
    // Nominatim first; Photon (also OpenStreetMap data) as a fallback.
    function photon() {
      var c = map.getCenter();
      return fetch("https://photon.komoot.io/api/?limit=5&lat=" + c.lat + "&lon=" + c.lng + "&q=" + encodeURIComponent(q))
        .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then(function (g) {
          return g.features.map(function (f) {
            var pr = f.properties;
            var name = [pr.name, [pr.housenumber, pr.street].filter(Boolean).join(" "), pr.city, pr.state, pr.postcode].filter(Boolean).join(", ");
            return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], display_name: name };
          });
        });
    }
    fetch(url, { headers: { "Accept": "application/json" } })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(photon)
      .then(function (data) {
        results.innerHTML = "";
        if (!data.length) { results.appendChild(el("li", { class: "muted", text: "No matches. Try adding the city and state." })); return; }
        data.forEach(function (d) {
          results.appendChild(el("li", null, [el("button", { type: "button", text: d.display_name, onclick: function () {
            map.setView([+d.lat, +d.lon], 20);
            results.hidden = true;
            if (!$("custAddress").value) $("custAddress").value = d.display_name.split(", ").slice(0, 4).join(", ");
            save();
          } })]));
        });
      })
      .catch(function () { results.innerHTML = "<li class='muted'>Search is unavailable right now. Pan the map instead.</li>"; });
  });
  document.addEventListener("click", function (e) { if (!$("searchForm").contains(e.target)) results.hidden = true; });

  map.on("moveend", save);

  /* ---------- Start ---------- */
  if (/[?&]demo\b/.test(location.search) && CFG.demoJob) { load({ view: { c: CFG.demoJob.center, z: CFG.demoJob.zoom }, customer: CFG.demoJob.customer, surfaces: CFG.demoJob.surfaces }); }
  else load();
  // Optional deep link: ?at=lat,lng,zoom
  var at = new URLSearchParams(location.search).get("at");
  if (at) {
    var a = at.split(",").map(Number);
    if (a.length >= 2 && a.every(isFinite)) map.setView([a[0], a[1]], a[2] || 20);
  }
  render();
})();
