Two new separate layers to add to the GRANULAR viewer (Nordregio, Dec 2026).
Text of readme.docx; source files as received, except the TPRI GeoTIFF, which
was re-saved losslessly with DEFLATE compression.

1. High-Resolution Transport Poverty Risk Index (TPRI) — GRANULAR.TPRI.2025.tif
   A high-resolution, spatially detailed, and timely measure of transport
   poverty risk in Europe's rural areas.
   Metadata: https://zenodo.org/records/22129376
   Legend: low to high.
   Viewer layer: "tpri" (public/data/tpri), tiled with
     python scripts/tile_raster.py --source data/GRANULAR-NOR/GRANULAR.TPRI.2025.tif \
       --column tpri --resolutions 1000 2000 5000 10000 --src-nodata nan \
       --out public/data/tpri

2. OSM-based Economic Diversity Analysis (as of May 2025) — GRANULAR_FRA_PRED_EC_DIV.gpkg
   The index has been estimated for Functional Rural Areas (FRA) using
   user-defined POI descriptors in OSM. FRAs are defined as catchment areas
   with 50,000 inhabitants within a 30–60 minute drive.
   Metadata: https://zenodo.org/records/22869057
   Legend: Herfindahl-Hirschman Index (HHI) — the pred_hhi field.
   The GeoPackage has four rows per FRA (one prediction per model); the viewer
   shows their mean (pred_hhi_mean in the Zenodo metadata).
   Viewer layer: "economic_diversity" (public/data/economic_diversity), built with
     python scripts/rasterize_fra.py --source data/GRANULAR-NOR/GRANULAR_FRA_PRED_EC_DIV.gpkg \
       --out-tif /tmp/fra_hhi_1km.tif --out-names public/data/economic_diversity/fra_names.json
     python scripts/tile_raster.py --source /tmp/fra_hhi_1km.tif --columns hhi fra \
       --resolutions 1000 2000 5000 10000 --resampling mode --src-nodata auto \
       --out public/data/economic_diversity
