# MolOrbit 3D — Reference Solution

100% offline, zero-external-API Three.js + Vite interactive 3D molecular structure laboratory.

## Requirements
- Node.js `>= 20`
- npm `>= 10`

## Quick Start
```bash
npm ci
npm run build
npm run preview
```

Development mode:
```bash
npm run dev
```

## Module Structure
- `src/data/molecules.json` — Byte-identical dataset of 4 molecules (Caffeine, Aspirin, Benzene, A-T Base Pair) matching `02_inputs/molecules.json`.
- `src/core/chem_math.js` — Zero-DOM pure computational chemistry math kernel (Euclidean bond lengths in `Å`, 3-atom bond angles in `°`, Hill formula aggregation, centroid, CPK radii, and dataset validation).
- `src/scene/mol_builder.js` — Procedural Three.js geometry generator for CPK atoms, single / parallel double / aromatic conjugated / dashed hydrogen bonds via 3D orthonormal bases, 3 display modes (`ball_stick`, `space_filling`, `wireframe`), translucent electrostatic density cloud envelope, and continuous normal-mode thermal vibration.
- `src/scene/stage.js` — WebGL renderer, studio PBR lighting + `RoomEnvironment`, OrbitControls, Raycasting atom picker, 3D measurement dashed lines & angle arc, and 2D screen-space callout projection.
- `src/ui/panel.js` & `src/styles.css` — 1280×720 zero-overflow scientific laboratory UI and read-only frozen `window.__MOL_LAB__` telemetry probe.
