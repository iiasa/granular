// Layer registry. Each entry describes one gridviz dataset + how to style it.
// To add a new layer: drop tiles under data/<name>/<res>m/ (with info.json per
// resolution) and append a new object below. The UI + map pick it up
// automatically.

export const layers = [
  {
    id: "landscape_attractiveness",
    title: "Landscape attractiveness",
    subtitle: "Roth et al. (2021) model extended pan-Europe — IIASA, 2024",
    // Multi-resolution pyramid: pixel/cell sizes (m) and URL to each info.json.
    // The order matters — gridviz picks the finest resolution that yields
    // >= minPixelsPerCell screen pixels.
    resolutions: [
      { res: 10000, url: "data/landscape_attractiveness/10000m/" },
      { res: 5000,  url: "data/landscape_attractiveness/5000m/" },
      { res: 2000,  url: "data/landscape_attractiveness/2000m/" },
      { res: 1000,  url: "data/landscape_attractiveness/1000m/" },
    ],
    column: "attr",
    valueDomain: [0, 6], // model output range
    // Sequential palette: low (muted tan) -> high (rich teal/green)
    palette: ["#4a3b2a", "#7a6a3a", "#a89447", "#8ec07c", "#5fbf8f", "#2a9d8f", "#1a6b5a"],
    unit: "Perceived attractiveness rating (0–6)",
    // Ordinal class anchors from the model documentation — rendered below
    // the gradient so users can map colours to concrete categories.
    classes: [
      { v: 0, label: "Not very aesthetic" },
      { v: 1, label: "Low" },
      { v: 2, label: "Moderately low" },
      { v: 3, label: "Moderate" },
      { v: 4, label: "Moderately high" },
      { v: 5, label: "High" },
      { v: 6, label: "Very naturally aesthetic" },
    ],
    resolutionLabel: "1 km cells · pyramid to 10 km",
    source: {
      label: "Hofer, M. (IIASA, 2024) — CC-BY 4.0",
      href: "https://doi.org/10.5281/zenodo.18618619",
    },
    defaultVisible: false,
  },
  {
    id: "hemeroby",
    title: "Hemeroby index",
    subtitle: "Human disturbance intensity, 2018 — GRANULAR (Berchoux, 2026)",
    // Discrete classification: each integer value maps to a fixed colour.
    kind: "categorical",
    resolutions: [
      { res: 10000, url: "data/hemeroby/10000m/" },
      { res: 5000,  url: "data/hemeroby/5000m/" },
      { res: 2000,  url: "data/hemeroby/2000m/" },
      { res: 1000,  url: "data/hemeroby/1000m/" },
    ],
    column: "hemeroby",
    // 1 = most natural … 7 = most artificial. Green -> red "naturalness" ramp.
    categories: [
      { v: 1, label: "Natural (Ahemerob)",                  color: "#1a7a3a" },
      { v: 2, label: "Near-natural (Oligohemerob)",         color: "#5aa84a" },
      { v: 3, label: "Semi-natural (Mesohemerob)",          color: "#9ecb5a" },
      { v: 4, label: "Moderate agriculture (β-euhemerob)",  color: "#e8d24a" },
      { v: 5, label: "Intensive agriculture (α-euhemerob)", color: "#f0a23b" },
      { v: 6, label: "Mixed artificial (Polyhemerob)",      color: "#e0662e" },
      { v: 7, label: "Artificial surfaces (Metahemerob)",   color: "#b51d2a" },
    ],
    unit: "Hemeroby class (1 natural – 7 artificial)",
    description:
      "Degree of human alteration of land cover, from 1 (natural) to 7 " +
      "(artificial), derived from CORINE Land Cover 2018 on the EUROSTAT 1 km grid.",
    resolutionLabel: "1 km cells · pyramid to 10 km",
    source: {
      label: "Berchoux, T. — GRANULAR (Horizon Europe 101061068)",
      href: "https://cordis.europa.eu/project/id/101061068",
    },
    defaultVisible: false,
  },
  {
    id: "rural_typology",
    title: "Rural typology",
    subtitle: "GRANULAR Typology of Rural Europe — Nordregio (GRANULAR, 2026)",
    // Discrete classification: each GRANULAR Level-3 code maps to a fixed colour.
    kind: "categorical",
    // 4-digit GRANULAR codes are the raster's native values; the legend/tooltip
    // lead with the short term instead, so suppress the numeric code chip.
    showCode: false,
    resolutions: [
      { res: 10000, url: "data/rural_typology/10000m/" },
      { res: 5000,  url: "data/rural_typology/5000m/" },
      { res: 2000,  url: "data/rural_typology/2000m/" },
      { res: 1000,  url: "data/rural_typology/1000m/" },
    ],
    column: "typology",
    // Three settlement types (open cells / settlements / towns), each split into
    // a peri-rural (lighter) and a peri-urban (darker) variant — 3 hues × 2 shades.
    categories: [
      { v: 3111, label: "Open rural cells",                      color: "#9fcf6e" },
      { v: 3112, label: "Open rural cells in peri-urban areas",  color: "#2e7d32" },
      { v: 3121, label: "Rural settlements in peri-rural areas", color: "#c9a8e0" },
      { v: 3122, label: "Rural settlements in peri-urban areas", color: "#855bb0" },
      { v: 3131, label: "Rural towns in peri-rural areas",       color: "#f3b24d" },
      { v: 3132, label: "Rural towns in peri-urban areas",       color: "#bf5a1b" },
    ],
    unit: "GRANULAR Level-3 rural class",
    description:
      "Territorial typology of rural Europe (GRANULAR Level 3), refining the " +
      "DEGURBA rural classes by K-means clustering on topography, landscape " +
      "modification, built environment, population dynamics and accessibility " +
      "to urban areas. Covers DEGURBA rural cells only.",
    resolutionLabel: "1 km cells · pyramid to 10 km",
    source: {
      label: "Nordregio — GRANULAR (Horizon Europe 101061068)",
      href: "https://cordis.europa.eu/project/id/101061068",
    },
    defaultVisible: true,
  },
  {
    id: "accessibility",
    title: "Travel time to a city",
    subtitle: "Minutes by car to the nearest town/city > 50,000 inhabitants — RIATE (GRANULAR, 2025)",
    // Stepped classes: each value falls in the first class whose `max`
    // (exclusive upper bound) it is below. Breaks + colours follow RIATE's own viewer (5–120 min).
    kind: "classed",
    resolutions: [
      { res: 10000, url: "data/accessibility/10000m/" },
      { res: 5000,  url: "data/accessibility/5000m/" },
      { res: 2000,  url: "data/accessibility/2000m/" },
      { res: 1000,  url: "data/accessibility/1000m/" },
    ],
    column: "minutes",
    classes: [
      { max: 5,        label: "< 5 min",     color: "#ffffcc" },
      { max: 15,       label: "5–15 min",    color: "#fff0a0" },
      { max: 30,       label: "15–30 min",   color: "#fed976" },
      { max: 45,       label: "30–45 min",   color: "#feb24c" },
      { max: 60,       label: "45–60 min",   color: "#fd8d3c" },
      { max: 90,       label: "60–90 min",   color: "#f03b20" },
      { max: 120,      label: "90–120 min",  color: "#c4161c" },
      { max: Infinity, label: "> 120 min",   color: "#800026" },
    ],
    valueSuffix: " min",
    decimals: 1,
    unit: "Minutes by car",
    description:
      "Travel time by car from each populated 1 km cell to the nearest " +
      "town/city with more than 50,000 inhabitants. Only cells within 100 km " +
      "of such a town are computed; beyond that the town is considered " +
      "inaccessible for basic services (no data).",
    resolutionLabel: "1 km cells · pyramid to 10 km",
    source: {
      label: "RIATE — GRANULAR (Zenodo 17136149)",
      href: "https://zenodo.org/records/17136149",
    },
    defaultVisible: false,
  },
  {
    id: "mobility",
    title: "Monthly mobility 2025",
    subtitle: "Daytime inbound mobility to the GRANULAR study areas (GRANULAR, 2025)",
    resolutions: [
      { res: 10000, url: "data/mobility/10000m/" },
      { res: 5000,  url: "data/mobility/5000m/" },
    ],
    // One column per month; the legend card gets a month slider that switches
    // which one is drawn. `column` is the initially shown band.
    bands: [
      "Jan", "Feb", "Mar", "Apr", "May", "Jun",
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
    ].map((label, i) => ({
      column: `m${String(i + 1).padStart(2, "0")}`,
      label: `${label} 2025`,
    })),
    column: "m01",
    valueDomain: [0, 100],
    // Sequential low -> high: pale yellow-green -> deep blue (YlGnBu).
    palette: ["#ffffd9", "#c7e9b4", "#7fcdbb", "#41b6c4", "#1d91c0", "#225ea8", "#0c2c84"],
    unit: "Relative mobility (low – high)",
    axisLabels: ["Low", "High"],
    description:
      "Monthly daytime inbound mobility connections to the GRANULAR study " +
      "areas in 2025, scaled to a relative index. Weekly data and further " +
      "details are on Zenodo.",
    resolutionLabel: "~5 km cells · pyramid to 10 km",
    source: {
      label: "GRANULAR (Zenodo 23198203)",
      href: "https://zenodo.org/records/23198203",
    },
    defaultVisible: false,
  },
];
