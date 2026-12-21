"""Rasterize the GRANULAR Functional Rural Area (FRA) economic-diversity
polygons onto the EPSG:3035 1 km grid, so tile_raster.py can tile them like
any other gridviz layer.

The GeoPackage carries four rows per FRA (identical geometry, one HHI
prediction per model); the published indicator is their mean
(`pred_hhi_mean` in the Zenodo metadata), so that is what we rasterize.

Outputs:
  * a 2-band float32 GeoTIFF (EPSG:3035, 1 km, NoData -9999):
      band 1 = mean predicted HHI, band 2 = FRA index (1..n)
  * a JSON lookup {index: "Name (CC)"} for the viewer's tooltip.

FRAs are defined on the 1 km grid and don't overlap, so each cell belongs to
exactly one FRA. FRAs whose predictions are all missing are left as NoData.

Example:
    python scripts/rasterize_fra.py \
        --source data/GRANULAR-NOR/GRANULAR_FRA_PRED_EC_DIV.gpkg \
        --out-tif /tmp/fra_hhi_1km.tif \
        --out-names public/data/economic_diversity/fra_names.json
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import rasterio
from rasterio.features import rasterize

TARGET_CRS = "EPSG:3035"
RES = 1000
NODATA = -9999.0
UNNAMED = "Unnamed area"


def fix_mojibake(text: str) -> str:
    """Names were stored as UTF-8 bytes decoded as Windows-1252/Latin-1
    ("Å aÄ¾a" for "Šaľa"). Re-encode each char to its single byte (cp1252
    where it has one, Latin-1 for the five bytes cp1252 leaves undefined)
    and decode as UTF-8. Names that don't round-trip are returned as-is."""
    if not isinstance(text, str):
        return text
    try:
        raw = bytearray()
        for ch in text:
            try:
                raw += ch.encode("cp1252")
            except UnicodeEncodeError:
                raw += ch.encode("latin-1")
        return raw.decode("utf-8")
    except (UnicodeEncodeError, UnicodeDecodeError):
        return text


def display_name(name) -> str:
    """Tooltip name for an FRA. The source stores the literal string "None"
    (or nothing) for FRAs that have no place name; show a neutral label
    instead of "None (AT)"."""
    if not isinstance(name, str) or name.strip() in ("", "None", "nan"):
        return UNNAMED
    return fix_mojibake(name.strip())


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--source", required=True, help="FRA GeoPackage")
    ap.add_argument("--out-tif", required=True)
    ap.add_argument("--out-names", required=True)
    args = ap.parse_args()

    gdf = gpd.read_file(args.source).to_crs(TARGET_CRS)
    fra = (
        gdf.groupby("id", sort=True)
        .agg(name=("name", "first"), ms=("ms", "first"),
             hhi=("pred_hhi", "mean"), geometry=("geometry", "first"))
        .reset_index()
    )
    fra = gpd.GeoDataFrame(fra, geometry="geometry", crs=TARGET_CRS)
    missing = fra["hhi"].isna().sum()
    fra = fra[fra["hhi"].notna()].reset_index(drop=True)
    fra["idx"] = np.arange(1, len(fra) + 1)
    print(f"[info] {len(fra)} FRAs with an HHI estimate, {missing} without")

    xmin, ymin, xmax, ymax = fra.total_bounds
    xmin = math.floor(xmin / RES) * RES
    ymin = math.floor(ymin / RES) * RES
    xmax = math.ceil(xmax / RES) * RES
    ymax = math.ceil(ymax / RES) * RES
    width, height = int((xmax - xmin) / RES), int((ymax - ymin) / RES)
    transform = rasterio.transform.from_origin(xmin, ymax, RES, RES)

    def burn(values):
        return rasterize(
            zip(fra.geometry, values), out_shape=(height, width),
            transform=transform, fill=NODATA, dtype="float32",
        )

    hhi = burn(fra["hhi"].astype("float32"))
    idx = burn(fra["idx"].astype("float32"))

    Path(args.out_tif).parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(
        args.out_tif, "w", driver="GTiff", width=width, height=height,
        count=2, dtype="float32", crs=TARGET_CRS, transform=transform,
        nodata=NODATA, compress="deflate",
    ) as dst:
        dst.write(hhi, 1)
        dst.write(idx, 2)
    print(f"[ok] {args.out_tif}: {width}x{height}, "
          f"{int((hhi != NODATA).sum())} cells")

    names = {int(r.idx): f"{display_name(r.name)} ({r.ms})"
             for r in fra.itertuples()}
    Path(args.out_names).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out_names).write_text(
        json.dumps(names, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8")
    print(f"[ok] {args.out_names}: {len(names)} names")
    return 0


if __name__ == "__main__":
    sys.exit(main())
