import { layers as layerConfigs } from "./layers.js";
import {
  Map as GvMap,
  GridLayer,
  BackgroundLayer,
  MultiResolutionDataset,
  ShapeColorSizeStyle,
} from "gridviz";
import { TiledParquetGrid } from "gridviz-parquet";

// Build a continuous color ramp: (value) => "rgb(...)". Values outside
// [min,max] are clamped; NaN/undefined returns null so the cell isn't drawn.
function makeRamp([min, max], palette) {
  const stops = palette.map((hex) => {
    const v = hex.replace("#", "");
    return [parseInt(v.slice(0, 2), 16),
            parseInt(v.slice(2, 4), 16),
            parseInt(v.slice(4, 6), 16)];
  });
  const span = max - min;
  return (value) => {
    if (value == null || Number.isNaN(+value)) return null;
    let t = (value - min) / span;
    if (t <= 0) t = 0;
    else if (t >= 1) t = 1;
    const idx = t * (stops.length - 1);
    const i0 = Math.floor(idx);
    const i1 = Math.min(i0 + 1, stops.length - 1);
    const f = idx - i0;
    const [r0, g0, b0] = stops[i0];
    const [r1, g1, b1] = stops[i1];
    return `rgb(${Math.round(r0 + (r1 - r0) * f)},${
      Math.round(g0 + (g1 - g0) * f)},${
      Math.round(b0 + (b1 - b0) * f)})`;
  };
}

// For categorical layers: map an integer class value to its fixed colour.
// Values with no matching class (or NaN/undefined) return null so the cell
// isn't drawn.
function makeCategoricalColor(categories) {
  const lut = new Map(categories.map((c) => [c.v, c.color]));
  return (value) => {
    if (value == null || Number.isNaN(+value)) return null;
    return lut.get(Math.round(+value)) ?? null;
  };
}

// For classed (stepped) layers: a value takes the colour of the first step
// whose (exclusive) `max` it is below, so 5 falls in "5–15", not "< 5".
// NaN/undefined returns null so the cell isn't drawn.
function makeClassedColor(steps) {
  return (value) => {
    if (value == null || Number.isNaN(+value)) return null;
    const v = +value;
    return steps.find((c) => v < c.max)?.color ?? null;
  };
}

// Embed mode: rendered inside an <iframe>. Accepts ?embed=1 to hide the sidebar.
const params = new URLSearchParams(location.search);
const isEmbed = params.get("embed") === "1";
if (isEmbed) {
  document.body.classList.add("embed");
  // The sidebar (hidden in embed mode) holds both the layer switcher and the
  // legend. Relocate both into a single floating column pinned to the map's
  // left edge: the switcher sits at the top at its natural height, the legend
  // fills the remaining height and scrolls when it's taller than the viewport
  // (e.g. with every layer enabled). Stacking them in one column — rather than
  // two independent overlays — stops the legend growing up over the switcher.
  // Both elements are populated later by id, so relocating them now is fine.
  const panel = document.createElement("div");
  panel.className = "embed-panel";
  panel.appendChild(document.getElementById("layer-toggles"));
  panel.appendChild(document.getElementById("legend"));
  document.body.appendChild(panel);
}

// Gridviz reads container.offsetHeight at init. Because the inline <canvas>
// it creates influences layout, we pin the container to the intended viewport
// dimensions ourselves and pass them in explicitly — without this there's a
// feedback loop that grows the canvas unboundedly.
const mapEl = document.getElementById("map");
const sidebarWidth = isEmbed ? 0 : 280;
function sizeMap() {
  mapEl.style.width = `${window.innerWidth - sidebarWidth}px`;
  mapEl.style.height = `${window.innerHeight}px`;
}
sizeMap();

// View centre — central Europe, in EPSG:3035 metres.
const CENTER_X = 4500000;
const CENTER_Y = 3100000;

// Keep the view inside GISCO's EPSG:3035 basemap coverage. Past roughly the
// European extent the LAEA tile grid has no tiles, so the map fills with the
// empty background colour (black) and a few stray pale ocean tiles (white).
// Both zooming out and panning can run off the tiles, so we bound both.
//
// COVERAGE is the box of CRS metres we keep the view within — the region GISCO
// serves usable European basemap for. Its north edge is the grid origin
// (y = 6,000,000, a hard edge); south of ~1,000,000 the tiles turn into empty
// pale (white) desert and then nothing (black), so we stop well above that.
const COVERAGE = { xMin: 1000000, yMin: 1000000, xMax: 8000000, yMax: 5950000 };
const MIN_Z = 10; // closest zoom-in, in metres-per-pixel (smaller = closer)
const DEFAULT_Z = 4000;
// Largest visible span (metres) we allow at full zoom-out — frames ~all of
// Europe. MUST stay below the COVERAGE span in each axis, or the pan bounds
// below would invert at max zoom-out. Height is the tighter limit.
const MAX_VISIBLE_W = 6500000;
const MAX_VISIBLE_H = 4800000;

const viewportW = () => window.innerWidth - sidebarWidth;
const viewportH = () => window.innerHeight;
// The void onset depends on the visible extent (zoom × pixels), so the cap is
// derived from the viewport rather than hard-coded — correct on any screen.
const maxZoomOut = () =>
  Math.min(MAX_VISIBLE_W / viewportW(), MAX_VISIBLE_H / viewportH());

const map = new GvMap(mapEl, {
  x: CENTER_X,
  y: CENTER_Y,
  // On very wide viewports the zoom-out cap is tighter than the default zoom,
  // so start no further out than the cap allows.
  z: Math.min(DEFAULT_Z, maxZoomOut()),
  w: viewportW(),
  h: viewportH(),
  backgroundColor: "#0b0d12",
});

// Clamp zoom, then derive the pan bounds from the *current* zoom so that no view
// edge can cross a COVERAGE edge — i.e. the centre is kept at least half a
// viewport away from each side. Recomputed on resize and after every zoom (zoom
// changes the half-viewport in metres, hence the allowed centre range).
function applyViewLimits() {
  const maxZ = maxZoomOut();
  map.setZoomExtent([MIN_Z, maxZ]);
  // setZoomExtent/setCenterExtent only clamp future gestures, so also pull the
  // current view in if a resize/zoom left it outside the new bounds.
  const z = Math.min(map.getZoom(), maxZ);
  const halfW = (z * viewportW()) / 2;
  const halfH = (z * viewportH()) / 2;
  const ext = [
    COVERAGE.xMin + halfW, COVERAGE.yMin + halfH,
    COVERAGE.xMax - halfW, COVERAGE.yMax - halfH,
  ];
  map.setCenterExtent(ext);
  const v = map.getView();
  const cx = Math.min(Math.max(v.x, ext[0]), ext[2]);
  const cy = Math.min(Math.max(v.y, ext[1]), ext[3]);
  if (z !== v.z || cx !== v.x || cy !== v.y) {
    map.setView(cx, cy, z);
    map.redraw();
  }
}
applyViewLimits();
map.geoCanvas.onZoomEndFun = applyViewLimits;

window.addEventListener("resize", () => {
  sizeMap();
  applyViewLimits();
  map.redraw();
});

// Basemap: Eurostat GISCO OSM Positron in EPSG:3035. Resolutions/origin match
// what gridviz-eurostat's giscoBackgroundLayer() helper uses internally — the
// scheme is web-mercator-style geometry but served in LAEA coords.
const basemap = new BackgroundLayer({
  url: "https://gisco-services.ec.europa.eu/maps/tiles/OSMPositronBackground/EPSG3035/",
  resolutions: Array.from({ length: 19 },
                          (_, i) => 156543.03392804097 * Math.pow(2, -i)),
  origin: [0, 6000000],
});

const escapeHTML = (t) => String(t).replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Build a GridLayer per configured layer.
const state = new Map();
for (const cfg of layerConfigs) {
  const isCategorical = cfg.kind === "categorical";
  // Categorical layers use a fixed value->colour lookup, classed layers a
  // stepped one; continuous layers use a clamped gradient ramp.
  const colorFor = isCategorical
    ? makeCategoricalColor(cfg.categories)
    : cfg.kind === "classed"
      ? makeClassedColor(cfg.steps)
      : makeRamp(cfg.valueDomain, cfg.palette);
  // `entry.column` is read on every draw so multi-band layers (cfg.bands) can
  // switch which column is shown without rebuilding the layer.
  const style = new ShapeColorSizeStyle({
    color: (cell) => colorFor(cell[entry.column]),
  });

  // MultiResolutionDataset picks the right TiledGrid for the current zoom.
  // Its selection logic walks `resolutions` ascending — finest to coarsest.
  const sorted = cfg.resolutions.slice().sort((a, b) => a.res - b.res);
  const mrd = new MultiResolutionDataset(
    sorted.map((r) => r.res),
    sorted.map((r) => new TiledParquetGrid(map, r.url)),
  );

  // gridviz expects `visible` as a (zoom) => boolean predicate. We track the
  // user's toggle on our own state object and have the predicate read it.
  const entry = {
    cfg, style, colorFor,
    column: cfg.column,
    enabled: cfg.defaultVisible !== false,
  };
  entry.layer = new GridLayer(mrd, [style], {
    minPixelsPerCell: 2,
    visible: () => entry.enabled,
    cellInfoHTML: (cell) => {
      const v = cell[entry.column];
      if (v == null || Number.isNaN(+v)) return null;
      const band = cfg.bands?.find((b) => b.column === entry.column);
      // Optional per-cell name (e.g. the Functional Rural Area), looked up
      // from cfg.labels once its JSON has loaded.
      const name = entry.labelMap?.[cell[cfg.labels.column]];
      const title = `<strong>${cfg.title}</strong>` +
        (band ? ` · ${band.label}` : "") +
        (name ? `<br/>${escapeHTML(name)}` : "");
      if (isCategorical) {
        const cat = cfg.categories.find((c) => c.v === Math.round(+v));
        // showCode defaults to true: show "<code> — <label>". When false, lead
        // with the label alone (the 4-digit GRANULAR codes would just clutter).
        const text = cat
          ? (cfg.showCode === false ? cat.label : `${cat.v} — ${cat.label}`)
          : (+v).toFixed(0);
        return `${title}<br/>${text}`;
      }
      return `${title}<br/>${(+v).toFixed(cfg.decimals ?? 2)}${cfg.valueSuffix ?? ""}`;
    },
  });
  state.set(cfg.id, entry);
  if (cfg.labels) {
    fetch(cfg.labels.url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((m) => { entry.labelMap = m; })
      .catch((e) => console.warn(`${cfg.id}: label lookup failed`, e));
  }
}

// gridviz's hover lookup stops at the topmost visible layer, even where that
// layer has no cell (gaps in a sparse layer) or no value (a month with no data
// in a multi-band layer) — hiding the tooltip of the layer drawn underneath.
// Fall through to the next layer down instead.
map.getCellFocusInfo = function (posGeo) {
  const z = this.geoCanvas.view.z;
  for (let i = this.layers.length - 1; i >= 0; i--) {
    const layer = this.layers[i];
    if (layer.visible && !layer.visible(z)) continue;
    if (typeof layer.cellInfoHTML !== "function" || !layer.getDataset) continue;
    const dsc = layer.getDataset(z);
    if (!dsc) continue;
    const cell = dsc.getCellFromPosition(posGeo, dsc.getViewCache());
    if (!cell) continue;
    const resolution = dsc.getResolution();
    const html = layer.cellInfoHTML(cell, resolution);
    if (html) return { cell, html, resolution };
  }
  return undefined;
};

map.layers = [basemap, ...Array.from(state.values()).map((s) => s.layer)];

// Build the legend card for one layer. Continuous layers get a gradient bar
// with optional ordinal class anchors; categorical layers get a list of class
// swatches. Reuses the .legend-classes/.sw/.v/.lbl styles for both.
function buildLegendCard(s) {
  const { cfg } = s;
  const legend = document.createElement("div");
  legend.className = "legend-card";

  const source = cfg.source
    ? `<a href="${cfg.source.href}" target="_blank" rel="noopener">${cfg.source.label}</a>`
    : "";
  const meta = `
    <div class="legend-meta">
      ${cfg.resolutionLabel ? `<span>${cfg.resolutionLabel}</span>` : ""}
      ${source}
    </div>`;
  const desc = cfg.description
    ? `<p class="legend-desc">${cfg.description}</p>` : "";

  // Categorical and classed layers both get a list of class swatches.
  if (cfg.kind === "categorical" || cfg.kind === "classed") {
    // showCode defaults to true; when false (and always for classed layers,
    // whose classes are ranges, not codes), omit the numeric class chip so the
    // legend reads as swatch + short term only.
    const showCode = cfg.kind === "categorical" && cfg.showCode !== false;
    const items = (cfg.categories ?? cfg.steps).map((c) => `
      <li>
        <span class="sw" style="background:${c.color}"></span>
        ${showCode ? `<span class="v">${c.v}</span>` : ""}
        <span class="lbl">${c.label}</span>
      </li>`).join("");
    // Without code chips the rows are swatch + label only, so drop the middle
    // grid column (see .legend-classes.no-code in style.css).
    const listClass = showCode ? "legend-classes" : "legend-classes no-code";
    legend.innerHTML = `
      <div class="legend-title">${cfg.title}</div>
      <div class="legend-sub">${cfg.unit ?? ""}</div>
      <ul class="${listClass}">${items}</ul>
      ${desc}
      ${meta}`;
    return legend;
  }

  // Continuous: gradient swatch + optional ordinal class anchors.
  const stops = cfg.palette.map((c, i) =>
    `${c} ${(i / (cfg.palette.length - 1) * 100).toFixed(0)}%`).join(",");
  const [vmin, vmax] = cfg.axisLabels ?? cfg.valueDomain;
  const classTicks = (cfg.classes ?? []).map((cls) => `
      <li>
        <span class="sw" style="background:${s.colorFor(cls.v)}"></span>
        <span class="v">${cls.v}</span>
        <span class="lbl">${cls.label}</span>
      </li>`).join("");
  legend.innerHTML = `
    <div class="legend-title">${cfg.title}</div>
    <div class="legend-sub">${cfg.unit ?? ""}</div>
    <div class="legend-bar" style="background:linear-gradient(to right,${stops})"></div>
    <div class="legend-axis">
      <span>${vmin}</span><span>${vmax}</span>
    </div>
    ${classTicks ? `<ul class="legend-classes">${classTicks}</ul>` : ""}
    ${cfg.bands ? bandSliderHTML(s) : ""}
    ${desc}
    ${meta}`;
  if (cfg.bands) wireBandSlider(s, legend);
  return legend;
}

// Multi-band layers (cfg.bands, e.g. one column per month) get a slider in
// their legend card that picks which band is drawn.
function bandSliderHTML(s) {
  const { bands } = s.cfg;
  const i = bands.findIndex((b) => b.column === s.column);
  return `
    <label class="band-slider">
      <span class="band-label">${bands[i].label}</span>
      <input type="range" min="0" max="${bands.length - 1}" step="1"
             value="${i}" aria-label="${s.cfg.title}: period"
             aria-valuetext="${bands[i].label}"/>
      <span class="band-axis">
        <span>${bands[0].label}</span><span>${bands.at(-1).label}</span>
      </span>
    </label>`;
}

function wireBandSlider(s, legend) {
  const input = legend.querySelector(".band-slider input");
  const label = legend.querySelector(".band-label");
  input.addEventListener("input", () => {
    const band = s.cfg.bands[+input.value];
    s.column = band.column;
    label.textContent = band.label;
    input.setAttribute("aria-valuetext", band.label);
    // The tooltip only refreshes on pointer move; drop it so it can't keep
    // showing the previous period's value after a keyboard change.
    map.tooltip.hide();
    map.redraw();
  });
}

// Sidebar UI — checkboxes to toggle each configured layer.
const toggles = document.getElementById("layer-toggles");
const legendContainer = document.getElementById("legend");

// The legend only describes what's actually on the map, so it's (re)built from
// the currently-enabled layers — at startup and after every toggle.
function renderLegend() {
  legendContainer.replaceChildren();
  for (const s of state.values()) {
    if (s.enabled) legendContainer.appendChild(buildLegendCard(s));
  }
}

for (const [id, s] of state) {
  const row = document.createElement("div");
  row.className = "layer-row";
  row.innerHTML = `
    <input type="checkbox" id="chk-${id}" ${s.enabled ? "checked" : ""}/>
    <label for="chk-${id}">
      <strong>${s.cfg.title}</strong>
      <small>${s.cfg.subtitle ?? ""}</small>
    </label>
  `;
  row.querySelector("input").addEventListener("change", (e) => {
    s.enabled = e.target.checked;
    renderLegend();
    map.redraw();
  });
  toggles.appendChild(row);
}

renderLegend();
map.redraw();
