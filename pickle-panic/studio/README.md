# Pickle Panic rendering laboratory

An independent Three.js/WebGL art laboratory. The playable Canvas game and its authoritative gameplay rules are unchanged. Do not integrate this renderer into the game until the user approves the actual renders.

## Review status

Six acquired CC0 models, five HDR environments, three LOD presets per model, five geometric hero damage states, and separate collision hulls are present. Browser screenshots, measured frame timing and Khronos validation are under `evidence/`. The lab includes real orbit controls, PBR/clearcoat/normal/roughness maps, ACES tone mapping, sRGB output, shadows, optional SSAO, lighting/exposure controls, texture inspection and adaptive resolution.

**Art acceptance remains open.** The hero is an adapted fresh-cucumber photogrammetry scan, with brined color/roughness and procedural displacement, rather than a scan of a dill pickle. Interior flesh and seed patterns are procedural support materials. Damage changes actual geometry, but final wound anatomy and material-specific physics effects still need art work and later gameplay milestones. The reference image mentioned in the request was not supplied as a visible attachment in this workspace. Do not describe this work as matched to that image or as visually approved.

`asset-research.json` screens multiple candidates for all 17 requested object classes. Only `asset-manifest.json` identifies acquired files. Metadata-only candidates have explicit unknown measurements and have not passed visual review. Unresolved license selections, authentication requirements, commercial restrictions, and unsuitable geometry are recorded rather than bypassed.

## Run and capture

From this directory, using Node 22 and Python 3.11+:

```sh
npm ci
python -m pip install requests Pillow
npm run serve
```

Open `http://127.0.0.1:8127/pickle-panic/studio/`. All runtime dependencies and assets are checked in; npm is only needed for tooling. The GitHub Pages preview route is `/arcade/pickle-panic/studio/`. `review.html` displays actual renders and raw measured performance.

```sh
npx playwright install chromium webkit
npm run validate
python tools/inspect_glb.py
node tools/offline_catalog.mjs
node tools/capture.mjs
node tools/webkit.mjs
```

Run Chrome and WebKit sampling sequentially when comparing performance. Playwright WebKit on a Windows/Linux desktop is a compatibility check, not a physical iPhone test. Do not infer iPhone FPS from viewport emulation or from the WebKit privacy-redacted GPU string. Six-second warm-frame samples include mean, p50/p95, draw calls, triangles, actual drawing-buffer size, quality setting, user agent and reported GPU. Optional SSAO has a separate performance row.

## Non-destructive asset pipeline

The studio uses blurred variance shadows on supported desktop WebGL2 hardware and PCF shadows on mobile. Static shadows are cached and invalidated when the asset, lighting or preset changes. This is appropriate for an orbiting asset viewer; later gameplay would need dynamic shadow updates for moving objects.

`evidence/host-performance.json` and `host-webkit.json` preserve the locally measured review-session results. The gallery uses these explicitly labeled host results. CI produces its own `performance.json` and `webkit.json`; those may use a software GPU and must not be presented as measurements of the user's Intel GPU or of an iPhone. CI captures remain downloadable as a separate workflow evidence artifact.

Blender 5.2.4 was exercised locally. Unmodified downloads go in ignored `source-assets/`; editable derived master `.blend` files and reference renders go in ignored `work/`. Runtime GLBs go in `assets/models/`. Download receipts, source dimensions, creators, licenses, runtime counts, texture resolutions and optimization history are in the manifest. Original geometry is never overwritten.

```sh
python tools/build.py --blender /path/to/blender --acquire --render
```

The same command works with a quoted Windows Blender executable path. `acquire.py` uses only official public download endpoints and checks provider MD5 hashes where supplied; all receipts include SHA-256. Source ZIP paths are validated before extraction. A custom FBX/OBJ/GLTF/GLB/BLEND can be processed with:

```sh
blender -b --python tools/process_assets.py -- --input /path/to/source.fbx --id my-prop --length 1.2 --render
```

Custom assets are not automatically licensed or added to the public runtime manifest. Confirm their redistribution license before adding them. The format importers use Blender's official APIs; local acquisition exercised OBJ and GLTF, with exported GLB/BLEND files. Arbitrary FBX versions and procedural source shaders still need per-source testing. `--bake` supports base-color baking for procedural materials; complex layered shaders need artist inspection rather than a guaranteed automatic conversion.

The pipeline applies transforms, resolves parent transforms, corrects origin/physical size, recalculates normals, removes loose geometry, checks UV presence, preserves PBR materials, bakes hero color/roughness, generates desktop/mobile/distant meshes and simplified convex collision hulls, and exports GLB. Scan source-specific duplicate LOD and material-variant assemblies are removed deliberately. A post-export step verifies the *embedded* image dimensions and re-encodes JPEG/PNG payloads. Undefined tangent frames at collapsed UVs are reconstructed from existing normals; other frames are normalized. Vertex positions, UVs and topology are preserved by this repair.

Texture tiers are 2K/1K/512. These are compressed image payloads, not KTX2/Basis GPU-compressed textures. GPU compression remains a future optimization; it is not silently claimed. Runtime color/normal textures still consume their full decoded GPU memory. Distant boulder simplification is less effective because of source topology and needs retopology before terrain integration.

`--render` produces actual Blender Cycles reference PNGs. `capture.mjs` separately captures real browser WebGL imagery; a Blender reference is not used as proof of the browser renderer. A human must review the images for material realism, silhouette, texture detail, shadow quality and framing.

## Offline and deployment isolation

Use **Download lab for offline use** to cache the lab. The worker is scoped to `studio/`, downloads a complete content-versioned file catalog, marks it installed only after all requests succeed, and keeps an older complete cache if a replacement fails. The playable Arcade game package excludes the studio, so it retains its original size and files. The lab is available as a separate offline PWA.

`.github/workflows/pickle-studio.yml` validates assets and captures actual browser evidence without rebuilding other games. Its optional manual source rebuild downloads pinned Blender and checks its published SHA-256. For publication it downloads the latest successful complete Arcade Pages artifact, hashes every file outside the lab route, overlays only the lab and proves those hashes remain identical. It refuses to publish a lab-only site if no complete baseline exists. Every artifact name includes the workflow run ID and attempt.

The existing full Pages build and gameplay/offline tests remain enabled. Studio-only updates are ignored by the full collection build and handled by the lab workflow. No Burp Man playthrough step was added.
