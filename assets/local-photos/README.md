# Local Developer Photography (`assets/local-photos/<STATE>/<county>/`)

Place high-resolution developer-owned or licensed photographs under:

```text
assets/local-photos/IA/clay/
  manifest.json   (or manifest.csv)
  my-photo-1.jpg
```

All photograph files under `assets/local-photos/` are excluded from Git by `.gitignore` so private originals are never committed.

## Supported `manifest.json` Format

```json
[
  {
    "filename": "clay-county-fair-ferris-wheel-dusk.jpg",
    "photographer": "Developer Name",
    "publicCredit": "Photo: Postcards from the Midwest",
    "actualSubject": "Clay County Fair Midway Ferris Wheel at Dusk",
    "county": "Clay",
    "state": "IA",
    "town": "Spencer",
    "captureDate": "2025-09-10",
    "season": "autumn",
    "permissionStatus": "approved",
    "sourceInfo": "Developer original camera roll",
    "focalPoint": { "x": 0.5, "y": 0.44 },
    "preferredSubjectId": "clay-fair-midway-dusk",
    "preferredCrop": null,
    "priority": true,
    "allowVisionUpload": true
  }
]
```

CSV manifests (`manifest.csv`) with matching column headers (`filename,photographer,publicCredit,actualSubject,county,town,captureDate,season,permissionStatus,sourceInfo,focalX,focalY,preferredSubjectId,priority`) are also supported.
