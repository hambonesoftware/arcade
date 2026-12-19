# Pickle Panic gameplay review

[Play](https://hambonesoftware.github.io/arcade/games/pickle-panic/) · [Rendering lab](https://hambonesoftware.github.io/arcade/pickle-panic/studio/) · [Asset receipts](../assets/hill/sources.json)

These screenshots come from the playable Three.js renderer. Playwright selects repeatable object layouts, distances and health values in the browser. The gallery includes staged late-game scenes and stepped impacts. It does not document a continuous playthrough.

![Garden on desktop](chrome/garden-1200.png)

| Chrome portrait | WebKit portrait |
|---|---|
| ![Portrait](chrome/garden-390.png) | ![WebKit portrait](webkit/garden-390.png) |

![Chrome landscape](chrome/garden-844.png)
![WebKit landscape](webkit/garden-844.png)

| Suburban Chaos | Farm Country | Dill Valley |
|---|---|---|
| ![Suburbs](chrome/suburban.png) | ![Farm](chrome/farm.png) | ![Valley](chrome/valley.png) |

## Impacts

| Contact | Separation | Debris |
|---|---|---|
| ![Pot](chrome/pot-1.png) | ![Pot breaking](chrome/pot-5.png) | ![Ceramic](chrome/pot-12.png) |
| ![Crate](chrome/crate-1.png) | ![Crate breaking](chrome/crate-5.png) | ![Wood](chrome/crate-12.png) |
| ![Car](chrome/car-1.png) | ![Car breaking](chrome/car-5.png) | ![Panels](chrome/car-12.png) |
| ![Tower](chrome/tower-1.png) | ![Tower breaking](chrome/tower-5.png) | ![Stone](chrome/tower-12.png) |

![Final impact](chrome/fragmentation.png)

## Reproduce

From the repository root, install Playwright 1.56.1 and its Chromium and WebKit browsers. The capture tool also uses installed Google Chrome. Run the two browser sessions separately.

```sh
python pickle-panic/tools/stage.py
node tests/pickle-panic-browser.test.mjs
cd pickle-panic
node tools/review.mjs
node tools/review.mjs --webkit
```

The [Chrome](chrome/performance.json) and [WebKit](webkit/performance.json) reports count animation frames during at least 4.5 seconds of active Garden gameplay per viewport. Each records actual elapsed time and the final adaptive framebuffer. The tests share one page across rotations. Shader compilation, caching and host load affect these short runs. Windows WebKit's masked GPU string does not establish Apple hardware. Physical iPhone and iPad performance remains unmeasured.

## Build and limitations

The game uses Three.js 0.181.2, locally hosted Meshopt and Basis decoders, and cannon-es 0.20.0. The original core owns all collisions, movement, health, growth and scoring. A separate bounded physics world handles only debris using pooled bodies and a local ground plane. Vehicle components retain their named assemblies. Other materials use cached partitions of source triangles. Broken surfaces can have open edges. Soil, juice and loose seeds are not simulated separately.

The approved hero is derived from ambientCG's cucumber scan. Poly Haven supplies the HDR, grass path and soil maps, boulder, pots, crate and bin. Tevy provides CC0 KTX2 and meshopt-compressed scenery and vehicles, including a roundpole fence in place of a picket fence. The four zones share a terrain material. The residential area and farm do not yet have separate paved driveways or planted field surfaces.

To rebuild, install the locked studio dependencies, run `node tools/vendor-game.mjs` here and run `python tools/game_assets.py` with Pillow and requests. The latter uses the studio GLBs, retrieves current public catalog entries, verifies Tevy hashes and records the selected versions. Review changed receipts before committing. The cannon-es distribution and license are copied from the 0.20.0 npm package. Development tools, the gallery and the standalone studio are excluded from the offline game pack.

Automatic and Mobile use adaptive resolution and reduced shadow and scenery costs. High enables antialiasing, more scenery and larger shadows at a fixed pixel ratio. Classic selects the previous renderer. Browsers without WebGL2 use Classic automatically.
