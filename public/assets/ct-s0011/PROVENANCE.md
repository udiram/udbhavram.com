# CT viewer data: TotalSegmentator v2.0.1, subject s0011

The homepage CT viewer shows real CT voxels and the dataset's own organ masks for one de-identified public research case. It is not for diagnosis.

## Source

- Dataset: TotalSegmentator dataset, small subset, v2.0.1 (Wasserthal et al.)
- Record: https://zenodo.org/records/10047263
- DOI: https://doi.org/10.5281/zenodo.10047263
- Archive: `Totalsegmentator_dataset_small_v201.zip`, 3,244,617,817 bytes, MD5 `6b5524af4b15e6ba06ef2d700c0c73e0`
- License: Creative Commons Attribution 4.0 International (CC BY 4.0), https://creativecommons.org/licenses/by/4.0/
- Subject: `s0011`
- `s0011/ct.nii.gz` SHA-256: `9e958d65f02971d517105c3b32de6521b60439ac15df532835722ba8fb9ef47c`
- `s0011/segmentations/*.nii.gz` set digest: SHA-256 of the newline-joined lines `<file name> <file SHA-256>` for all 117 files, sorted by name: `52681a8b5810cb8e9075922125ed25669e4360cd7e5bf447e14f5c1c54f5581c`

Only the s0011 members were read from the archive, with HTTP byte ranges (zip64 central directory, CT member, segmentation members). The full 3.2 GB zip was not downloaded. Every member was inflated and checked against its zip CRC-32 and the SHA-256 values above.

## Volume

- Geometry: 311 × 311 × 431 voxels, int16, 1.5 mm isotropic, RAS orientation.
- Stored values are Hounsfield units (air ≈ −1024). Range in this volume: −1550 to 3710 HU.
- Display orientation: radiological convention, anterior up, patient right on the viewer's left (R/L marks on the image).

## What the page ships

- 96 axial planes: every 8th source slice for z 0–159 and z 366–430, every 3rd for z 161–359. The default plane is source z = 221 (z = 270.5 mm).
- One crop for every plane: columns 0–310, display rows 52–270 (311 × 219 voxels). The crop removes empty air and the couch. No pixel inside the crop is masked, painted, resampled or inpainted.
- `frames/zNNN-hu.bin`: every voxel of the cropped plane as little-endian int16 Hounsfield units, unwindowed.
- `frames/zNNN-labels.json`: SVG paths for each official mask on that plane.
- `preview-z221-soft.webp`: a W400/L40 rendering of the default plane, shown only until the HU data loads (and without JavaScript).
- `manifest.json`: source, geometry, groups, structures and frame list.

## Windowing

Windowing happens in the browser from the stored HU values: grey = clamp((HU − (L − W/2)) / W, 0, 1) × 255. Presets are Soft tissue W400/L40, Lung W1500/L−600, Bone W1800/L400 and Liver W150/L30; width and level can also be set freely. No window is baked into the data.

## Organ labels

The coloured outlines are the dataset's official reference masks shipped in `s0011/segmentations/`. No model was run (TotalSegmentator or otherwise) and no label was drawn, edited, smoothed or resampled for this page. Each outline is the exact 0.5 iso-contour of the binary mask, traced with `skimage.measure.find_contours`, with only exactly collinear points removed; coordinates are crop voxel indices (voxel centres on integers). Of the 117 masks, 108 are nonempty on this subject; the 9 empty ones (brain, kidney cysts left and right, vertebrae C1–C6) are not listed. Hover readouts name the first visible mask whose outline contains the voxel centre.

## Reproduce

```
python3 -m venv tmp/real-ct-venv
tmp/real-ct-venv/bin/pip install nibabel numpy pillow scikit-image
tmp/real-ct-venv/bin/python scripts/prepare-totalseg-s0011-viewer.py --fetch
```

## Citations

- Wasserthal J, Breit H-C, Meyer MT, et al. TotalSegmentator: Robust Segmentation of 104 Anatomic Structures in CT Images. Radiology: Artificial Intelligence. 2023;5(5):e230024. https://doi.org/10.1148/ryai.230024
- Wasserthal J. Dataset with segmentations of 117 important anatomical structures in 1228 CT images (v2.0.1). Zenodo. https://doi.org/10.5281/zenodo.10047263
