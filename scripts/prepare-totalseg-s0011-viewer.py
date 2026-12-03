#!/usr/bin/env python3
"""Build the homepage CT viewer from TotalSegmentator v2.0.1 subject s0011.

Only the s0011 members are read from the public 3.2 GB Zenodo zip, with HTTP byte
ranges: the zip64 central directory, then the CT member and the packed block of
117 segmentation members. Every member is inflated and checked against its zip
CRC-32, and the files are checked against the SHA-256 values recorded below.

The output is a compact pack for the browser: unwindowed int16 Hounsfield units
for each selected axial plane (the page windows them itself, so any width and
level is real), plus the exact 0.5 boundary of every official mask traced with
skimage.measure.find_contours. No model is run and no label is drawn or edited.

Build dependency setup (not needed by the website at runtime):
  python3 -m venv tmp/real-ct-venv
  tmp/real-ct-venv/bin/pip install nibabel numpy pillow scikit-image

Example:
  tmp/real-ct-venv/bin/python scripts/prepare-totalseg-s0011-viewer.py --fetch
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import struct
import urllib.request
import zlib
from pathlib import Path

import nibabel as nib
import numpy as np
from PIL import Image
from skimage.measure import find_contours


RECORD = "https://zenodo.org/records/10047263"
DOI = "https://doi.org/10.5281/zenodo.10047263"
ZIP_URL = "https://zenodo.org/api/records/10047263/files/Totalsegmentator_dataset_small_v201.zip/content"
ZIP_SIZE = 3_244_617_817
ZIP_MD5 = "6b5524af4b15e6ba06ef2d700c0c73e0"
SUBJECT = "s0011"
CT_SHA256 = "9e958d65f02971d517105c3b32de6521b60439ac15df532835722ba8fb9ef47c"
# SHA-256 of the sorted "<file name> <sha256>" lines (newline-joined, no trailing
# newline) for all 117 extracted s0011/segmentations/*.nii.gz files.
MASKS_SHA256 = "52681a8b5810cb8e9075922125ed25669e4360cd7e5bf447e14f5c1c54f5581c"
EXPECTED_SHAPE = (311, 311, 431)
DEFAULT_SOURCE_Z = 221

# Axial planes for the page: every 3rd source slice through the chest and abdomen
# (z 161-359), every 8th through the thighs and lower neck. Always includes z=221.
SOURCE_SLICES = sorted(set(range(0, 160, 8)) | set(range(161, 361, 3)) | set(range(366, 431, 8)))
# One rectangle for every plane, in display coordinates (anterior up). Across the
# selected planes the body spans display rows 59-270 and columns 6-310; the couch
# starts at row 270 or lower at the midline. Rows 52-270 keep the body and drop the
# couch; no pixel inside the crop is masked, painted or inpainted.
CROP = {"x0": 0, "y0": 52, "w": 311, "h": 219}

PRESETS = (
    ("soft", "Soft tissue", 400, 40),
    ("lung", "Lung", 1500, -600),
    ("bone", "Bone", 1800, 400),
    ("liver", "Liver", 150, 30),
)

# Display groups. Each official mask belongs to exactly one group; the HU probe still
# names the individual structure. Colours are picked for the dark image well.
GROUPS = (
    ("liver", "Liver", "#f0a63c", True, ("liver",)),
    ("spleen", "Spleen", "#b892ff", True, ("spleen",)),
    ("kidneys", "Kidneys", "#ffe066", True, ("kidney_left", "kidney_right")),
    ("aorta", "Aorta", "#ff5c5c", True, ("aorta",)),
    ("lungs", "Lungs", "#5cb8ff", True, ("lung_upper_lobe_left", "lung_lower_lobe_left", "lung_upper_lobe_right", "lung_middle_lobe_right", "lung_lower_lobe_right")),
    ("heart", "Heart", "#ff82b4", True, ("heart",)),
    ("vertebrae", "Vertebrae", "#4fe0c4", True, ("vertebrae_*",)),
    ("pancreas", "Pancreas", "#ef6bff", True, ("pancreas",)),
    ("stomach", "Stomach", "#a6e85c", True, ("stomach",)),
    ("gallbladder", "Gallbladder", "#3ddc84", False, ("gallbladder",)),
    ("duodenum", "Duodenum", "#ffb38a", False, ("duodenum",)),
    ("small_bowel", "Small bowel", "#ffd1a6", False, ("small_bowel",)),
    ("colon", "Colon", "#d9a66b", False, ("colon",)),
    ("esophagus", "Esophagus", "#ff9ecf", False, ("esophagus",)),
    ("trachea", "Trachea", "#9fd8ff", False, ("trachea",)),
    ("adrenal_glands", "Adrenal glands", "#fff3a3", False, ("adrenal_gland_left", "adrenal_gland_right")),
    ("urinary_bladder", "Urinary bladder", "#ffe9a8", False, ("urinary_bladder",)),
    ("prostate", "Prostate", "#c9a2ff", False, ("prostate",)),
    ("thyroid_gland", "Thyroid gland", "#ffa3a3", False, ("thyroid_gland",)),
    ("veins", "Major veins", "#6f9bff", False, ("inferior_vena_cava", "superior_vena_cava", "portal_vein_and_splenic_vein", "iliac_vena_left", "iliac_vena_right", "brachiocephalic_vein_left", "brachiocephalic_vein_right", "pulmonary_vein")),
    ("arteries", "Other arteries", "#ff8f70", False, ("iliac_artery_left", "iliac_artery_right", "brachiocephalic_trunk", "common_carotid_artery_left", "common_carotid_artery_right", "subclavian_artery_left", "subclavian_artery_right")),
    ("atrial_appendage", "Left atrial appendage", "#ffb3d9", False, ("atrial_appendage_left",)),
    ("spinal_cord", "Spinal cord", "#f5f5f5", False, ("spinal_cord",)),
    ("ribs", "Ribs, sternum and costal cartilage", "#9ee6d8", False, ("rib_*", "sternum", "costal_cartilages")),
    ("pelvis", "Hip bones and sacrum", "#7fd1b9", False, ("hip_left", "hip_right", "sacrum")),
    ("femurs", "Femurs", "#b5e3a8", False, ("femur_left", "femur_right")),
    ("shoulder", "Clavicles, scapulae and humeri", "#c2e8a0", False, ("clavicula_left", "clavicula_right", "scapula_left", "scapula_right", "humerus_left", "humerus_right")),
    ("skull", "Skull", "#e0e0b0", False, ("skull",)),
    ("gluteal", "Gluteal muscles", "#ff9e9e", False, ("gluteus_*",)),
    ("iliopsoas", "Iliopsoas", "#ffc27a", False, ("iliopsoas_left", "iliopsoas_right")),
    ("back_muscles", "Back muscles", "#e6b3ff", False, ("autochthon_left", "autochthon_right")),
)
# Readable structure names for the probe, where the file name alone reads poorly.
LABEL_OVERRIDES = {
    "portal_vein_and_splenic_vein": "Portal and splenic vein",
    "atrial_appendage_left": "Left atrial appendage",
    "autochthon_left": "Left autochthonous back muscle",
    "autochthon_right": "Right autochthonous back muscle",
    "costal_cartilages": "Costal cartilages",
    "inferior_vena_cava": "Inferior vena cava",
    "superior_vena_cava": "Superior vena cava",
    "brachiocephalic_trunk": "Brachiocephalic trunk",
    "small_bowel": "Small bowel",
    "urinary_bladder": "Urinary bladder",
    "thyroid_gland": "Thyroid gland",
    "spinal_cord": "Spinal cord",
    "pulmonary_vein": "Pulmonary vein",
}


def structure_label(name: str) -> str:
    if name in LABEL_OVERRIDES:
        return LABEL_OVERRIDES[name]
    parts = name.split("_")
    if parts[0] == "vertebrae":
        return f"Vertebra {parts[1]}"
    if parts[0] == "rib":
        return f"{parts[1].capitalize()} rib {parts[2]}"
    if parts[0] == "lung":
        side = parts[-1]
        return f"{side.capitalize()} lung, {parts[1]} lobe"
    side = None
    if parts[-1] in ("left", "right"):
        side = parts.pop()
    words = " ".join(parts).replace("clavicula", "clavicle").replace("vena", "vein").replace("gluteus", "gluteus")
    return f"{side.capitalize()} {words}" if side else words.capitalize()


def group_for(name: str) -> str:
    for group_id, _label, _colour, _default, members in GROUPS:
        for member in members:
            if member == name or (member.endswith("*") and name.startswith(member[:-1])):
                return group_id
    raise RuntimeError(f"No display group for {name}")


# --- zip access ---------------------------------------------------------------

def fetch(start: int, end: int) -> bytes:
    request = urllib.request.Request(ZIP_URL, headers={"Range": f"bytes={start}-{end}", "User-Agent": "udbhavram.com asset preparation"})
    with urllib.request.urlopen(request, timeout=300) as response:  # noqa: S310 - fixed official URL
        payload = response.read()
        if response.status != 206 or len(payload) != end - start + 1:
            raise RuntimeError(f"Expected HTTP 206 with {end - start + 1} bytes, got {response.status} and {len(payload)}")
        return payload


def central_directory() -> list[dict[str, int | str]]:
    tail = fetch(ZIP_SIZE - 65_636, ZIP_SIZE - 1)
    locator = tail.rfind(b"PK\x06\x06")
    if locator < 0:
        raise RuntimeError("No zip64 end-of-central-directory record")
    _sig, _size, _vm, _vn, _disk, _cd_disk, _here, count, cd_size, cd_offset = struct.unpack("<IQHHIIQQQQ", tail[locator:locator + 56])
    directory = fetch(cd_offset, cd_offset + cd_size - 1)
    members, position = [], 0
    for _ in range(count):
        fields = struct.unpack("<IHHHHHHIIIHHHHHII", directory[position:position + 46])
        method, crc, comp, uncomp, name_len, extra_len, comment_len, local = fields[4], fields[7], fields[8], fields[9], fields[10], fields[11], fields[12], fields[16]
        name = directory[position + 46:position + 46 + name_len].decode()
        extra = directory[position + 46 + name_len:position + 46 + name_len + extra_len]
        cursor = 0
        while cursor < len(extra):
            header_id, header_size = struct.unpack("<HH", extra[cursor:cursor + 4])
            if header_id == 1:
                values = list(struct.unpack(f"<{header_size // 8}Q", extra[cursor + 4:cursor + 4 + header_size]))
                if uncomp == 0xFFFFFFFF: uncomp = values.pop(0)
                if comp == 0xFFFFFFFF: comp = values.pop(0)
                if local == 0xFFFFFFFF: local = values.pop(0)
            cursor += 4 + header_size
        if name.startswith(f"{SUBJECT}/") and comp:
            members.append({"name": name, "method": method, "crc32": crc, "comp": comp, "uncomp": uncomp, "localOffset": local})
        position += 46 + name_len + extra_len + comment_len
    return members


def extract(members: list[dict[str, int | str]], out: Path) -> list[dict[str, int | str]]:
    """Fetch each contiguous run of members in one range request, then inflate and CRC-check."""
    members = sorted(members, key=lambda member: int(member["localOffset"]))
    runs: list[list[dict[str, int | str]]] = []
    for member in members:
        if runs and int(member["localOffset"]) - (int(runs[-1][-1]["localOffset"]) + int(runs[-1][-1]["comp"])) < 4096:
            runs[-1].append(member)
        else:
            runs.append([member])
    for run in runs:
        start = int(run[0]["localOffset"])
        end = int(run[-1]["localOffset"]) + int(run[-1]["comp"]) + 1024
        block = fetch(start, end)
        for member in run:
            offset = int(member["localOffset"]) - start
            signature, *_rest, name_len, extra_len = struct.unpack("<IHHHHHIIIHH", block[offset:offset + 30])
            if signature != 0x04034B50 or member["method"] != 8:
                raise RuntimeError(f"Unexpected local header for {member['name']}")
            data_start = offset + 30 + name_len + extra_len
            raw = zlib.decompress(block[data_start:data_start + int(member["comp"])], -15)
            if len(raw) != member["uncomp"] or zlib.crc32(raw) != member["crc32"]:
                raise RuntimeError(f"CRC or size mismatch for {member['name']}")
            target = out / str(member["name"])
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)
    return members


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# --- image preparation ----------------------------------------------------------

def display_plane(volume: np.ndarray, source_slice: int) -> np.ndarray:
    """RAS axial plane -> radiological display: anterior up, patient right on image left."""
    return volume[:, :, source_slice].T[::-1, ::-1]


def crop(plane: np.ndarray) -> np.ndarray:
    return plane[CROP["y0"]:CROP["y0"] + CROP["h"], CROP["x0"]:CROP["x0"] + CROP["w"]]


def window_ct(plane: np.ndarray, width: int, level: int) -> np.ndarray:
    normalized = np.clip((plane.astype(np.float32) - (level - width / 2)) / width, 0, 1)
    return np.rint(normalized * 255).astype(np.uint8)


def drop_collinear(points: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """Removes only points that lie exactly on the segment between their neighbours."""
    kept: list[tuple[float, float]] = []
    count = len(points)
    for index, (x, y) in enumerate(points):
        px, py = points[index - 1]
        nx, ny = points[(index + 1) % count]
        if (x - px) * (ny - y) - (y - py) * (nx - x) != 0:
            kept.append((x, y))
    return kept


def contour_path(mask: np.ndarray) -> str:
    """Exact 0.5 boundary of a binary mask, in crop pixel coordinates (voxel centres on integers)."""
    rings = []
    padded = np.pad(mask.astype(np.float32), 1)
    for contour in find_contours(padded, 0.5, fully_connected="high"):
        points = [(float(column) - 1, float(row) - 1) for row, column in contour[:-1]]
        points = drop_collinear(points)
        if len(points) < 3:
            continue
        rings.append("M" + "L".join(f"{x:g} {y:g}" for x, y in points) + "Z")
    return "".join(rings)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--work", type=Path, default=Path("tmp/totalseg-s0011"))
    parser.add_argument("--out", type=Path, default=Path("public/assets/ct-s0011"))
    parser.add_argument("--viewer-data", type=Path, default=Path("src/ctViewerData.json"))
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()

    if args.fetch:
        members = central_directory()
        (args.work).mkdir(parents=True, exist_ok=True)
        (args.work / "members.json").write_text(json.dumps(members, indent=1))
        extract(members, args.work)
    members = json.loads((args.work / "members.json").read_text())

    ct_path = args.work / SUBJECT / "ct.nii.gz"
    if sha256(ct_path) != CT_SHA256:
        raise RuntimeError("ct.nii.gz SHA-256 mismatch")
    mask_paths = sorted((args.work / SUBJECT / "segmentations").glob("*.nii.gz"))
    mask_hashes = {path.name: sha256(path) for path in mask_paths}
    digest = hashlib.sha256("\n".join(f"{name} {value}" for name, value in sorted(mask_hashes.items())).encode()).hexdigest()
    if len(mask_paths) != 117 or digest != MASKS_SHA256:
        raise RuntimeError(f"Segmentation set mismatch: {len(mask_paths)} files, digest {digest}")

    ct_image = nib.load(ct_path)
    if ct_image.shape != EXPECTED_SHAPE or nib.aff2axcodes(ct_image.affine) != ("R", "A", "S"):
        raise RuntimeError(f"Unexpected CT geometry {ct_image.shape} {nib.aff2axcodes(ct_image.affine)}")
    spacing = [float(value) for value in ct_image.header.get_zooms()]
    if not np.allclose(spacing, 1.5):
        raise RuntimeError(f"Unexpected spacing {spacing}")
    ct = np.asanyarray(ct_image.dataobj)
    if ct.dtype != np.int16:
        raise RuntimeError(f"Expected stored int16 HU, got {ct.dtype}")

    structures, empty, masks = [], [], {}
    for path in mask_paths:
        name = path.name.removesuffix(".nii.gz")
        image = nib.load(path)
        if image.shape != ct_image.shape or not np.allclose(image.affine, ct_image.affine, atol=1e-5):
            raise RuntimeError(f"{name} geometry differs from the CT")
        data = np.asanyarray(image.dataobj)
        values = np.unique(data)
        if not set(values.tolist()) <= {0, 1}:
            raise RuntimeError(f"{name} is not binary: {values.tolist()}")
        if not values.max():
            empty.append(name)
            continue
        masks[name] = data.astype(bool)
        z_extent = np.where(masks[name].any(axis=(0, 1)))[0]
        structures.append({"id": name, "label": structure_label(name), "group": group_for(name), "sourceZRange": [int(z_extent[0]), int(z_extent[-1])], "voxelCount": int(masks[name].sum())})

    for stale in (args.out,):
        if stale.exists():
            shutil.rmtree(stale)
    (args.out / "frames").mkdir(parents=True)
    group_order = {group[0]: index for index, group in enumerate(GROUPS)}
    structures.sort(key=lambda item: (group_order[item["group"]], item["id"]))

    frames = []
    for index, source_z in enumerate(SOURCE_SLICES):
        plane = crop(display_plane(ct, source_z))
        stem = f"z{source_z:03d}"
        (args.out / "frames" / f"{stem}-hu.bin").write_bytes(np.ascontiguousarray(plane).astype("<i2").tobytes())
        outlines = {}
        for structure in structures:
            mask = display_plane(masks[structure["id"]], source_z)
            if not mask.any():
                continue
            if mask[: CROP["y0"]].any() or mask[CROP["y0"] + CROP["h"]:].any():
                raise RuntimeError(f"{structure['id']} at z={source_z} extends outside the display crop")
            outlines[structure["id"]] = contour_path(crop(mask))
        (args.out / "frames" / f"{stem}-labels.json").write_text(json.dumps({"sourceSlice": source_z, "contours": outlines}, separators=(",", ":")) + "\n")
        frames.append({
            "index": index,
            "sourceSlice": source_z,
            "zMm": round(float(ct_image.affine[2, 2] * source_z + ct_image.affine[2, 3]), 2),
            "hu": f"/assets/ct-s0011/frames/{stem}-hu.bin",
            "labels": f"/assets/ct-s0011/frames/{stem}-labels.json",
            "structures": list(outlines),
        })
        if source_z == DEFAULT_SOURCE_Z:
            default_index = index
            default_contours = outlines
            Image.fromarray(window_ct(plane, 400, 40), mode="L").save(args.out / "preview-z221-soft.webp", "WEBP", quality=90, method=6)

    present = {name for frame in frames for name in frame["structures"]}
    structures = [item for item in structures if item["id"] in present]
    groups = [
        {"id": group_id, "label": label, "colour": colour, "defaultOn": default, "structures": [item["id"] for item in structures if item["group"] == group_id]}
        for group_id, label, colour, default, _members in GROUPS
    ]
    groups = [group for group in groups if group["structures"]]
    hu_range = [int(ct.min()), int(ct.max())]

    display = {
        "presets": [{"id": i, "label": l, "windowWidthHu": w, "windowLevelHu": c} for i, l, w, c in PRESETS],
        "defaultPreset": PRESETS[0][0],
        "sourceWidth": EXPECTED_SHAPE[0],
        "sourceHeight": EXPECTED_SHAPE[1],
        "crop": CROP,
        "pixelSpacingMm": spacing[0],
        "hu": {"width": CROP["w"], "height": CROP["h"], "dtype": "int16-le", "method": "every voxel of the cropped native 311 x 311 plane, unresampled", "rangeHu": hu_range},
        "defaultIndex": default_index,
        "frameCount": len(frames),
        "preview": "/assets/ct-s0011/preview-z221-soft.webp",
    }
    manifest = {
        "schemaVersion": 3,
        "dataset": "TotalSegmentator dataset, small subset v2.0.1",
        "subject": SUBJECT,
        "source": {
            "record": RECORD,
            "doi": DOI,
            "archive": ZIP_URL,
            "archiveBytes": ZIP_SIZE,
            "archiveMd5": ZIP_MD5,
            "accessed": "2026-12-03",
            "license": "CC BY 4.0",
            "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
            "ctSha256": CT_SHA256,
            "segmentationsSha256": MASKS_SHA256,
            "zipMembers": [{key: member[key] for key in ("name", "crc32", "comp", "uncomp", "localOffset")} for member in members],
        },
        "geometry": {
            "shape": list(ct_image.shape),
            "spacingMm": spacing,
            "affine": [[round(float(value), 4) for value in row] for row in ct_image.affine],
            "orientation": "RAS input; axial radiological display with anterior up and patient right on image left",
            "huRange": hu_range,
        },
        "display": display,
        "reference": {
            "kind": "official TotalSegmentator dataset reference masks (not model output)",
            "boundaryMethod": "skimage.measure.find_contours at the 0.5 binary-mask boundary; only exactly collinear points removed",
            "coordinateSpace": f"crop pixels; voxel centres on integer coordinates; render with viewBox -0.5 -0.5 {CROP['w']} {CROP['h']}",
            "emptyOnThisSubject": empty,
            "maskSha256": mask_hashes,
        },
        "groups": groups,
        "structures": structures,
        "frames": frames,
    }
    (args.out / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8")
    viewer_data = {
        "license": "CC BY 4.0",
        "manifest": "/assets/ct-s0011/manifest.json",
        "display": display,
        "groups": groups,
        "structures": [{"id": item["id"], "label": item["label"], "group": item["group"]} for item in structures],
        "defaultContours": default_contours,
        "frames": [{key: frame[key] for key in ("sourceSlice", "zMm", "hu", "labels")} for frame in frames],
    }
    args.viewer_data.write_text(json.dumps(viewer_data, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(frames)} frames, {len(structures)} structures in {len(groups)} groups; default index {default_index}; empty: {empty}")


if __name__ == "__main__":
    main()
