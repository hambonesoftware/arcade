# Repo Rally

First playable slice of the "debt-collector pursuit racer" concept: a fox cub villager being
chased down an island road by a raccoon tycoon's repo crew while trying to pay off a loan.

![Pursuit](screenshots/pursuit.png)

Hold **Space** or press and hold the rearview mirror to check behind the kart. Release to face forward. Swipe or steer late to make a pursuer miss, hit a stall for a boost or pass through a hedge arch to lose the crew. The mirror shows the nearest pursuer and its distance in metres. Select **Sound off** to enable engine, wind and siren audio.

![Checking behind](screenshots/look-back.png)

Three.js and Blender-built assets are served locally with the game. No build step is required.

| File | Role |
|---|---|
| `core.js` | Game state and rules. No DOM. |
| `game.js` | Loop, input, DOM HUD. |
| `render.js` | Scene, sky, lights, post-processing chain, camera, syncing game objects to models. |
| `gfx/shaders.js` | Curved-world vertex patch, fresnel rim light, final color-grade pass. |
| `gfx/models.js` | Loads the Blender-built vehicles; procedural models for everything else (fox, raccoon crews, copter, props) and static-mesh batching. |
| `tools/build_cars.py` | Blender script that models the kart, repo van and tow truck and exports `assets/cars/*.glb`. |
| `assets/cars/` | The exported vehicles (about 30-36k triangles each). |
| `tools/build_chars.py` | Blender script that sculpts the fox driver and raccoon crew heads from metaballs and exports `assets/chars/*.glb`. |
| `tools/build_scenery.py` | Blender script that builds the cottages, trees, pines, palms and clouds and exports `assets/scenery/scenery.glb`. |
| `gfx/world.js` | Recycled road chunks dressed per zone, instanced grass/flowers, ocean, hills, clouds. |
| `gfx/textures.js` | Canvas-generated textures (cobbles, asphalt, dirt, grass, sand, wood, stripes, water normals). |
| `gfx/fx.js` | Tire dust, coin sparkles, falling petals/leaves, breaker debris. |

## Run it
```
python -m http.server 8080
```
then open http://127.0.0.1:8080/. Steer with arrow keys / A·D, or drag on touch/mouse.

Quality: `?q=high` turns on screen-space ambient occlusion, 4x MSAA, soft shadows and 1.5x
resolution (for a real GPU). Default is tuned for laptop integrated graphics and steps down
resolution, then shadows, on its own if frames run slow. `?q=low` forces the cheapest path.

## Vehicles
The player's roadster, the Collection Crew van and the Repo Co. tow truck are modeled in
Blender by script, not hand-placed boxes: each body is a lofted shell with rounded cross-sections,
fender pods merged on, wheel arches, cockpits and windows cut out, and every hard seam beveled.
Details include lugged tires with flower hubcaps, frog-eye lamps, chrome bumpers, glass, lettering
wrapped onto the panels, interiors with a driver, and a repossessed armchair on the truck bed.

Rebuild them (about a minute without previews) with the Blender install in this workspace:
```
blender -b --python tools/build_cars.py -- --only kart van truck --preview <dir>
```
`--preview` also renders three Cycles shots of each vehicle. The game falls back to its old
procedural vehicles if a GLB is missing.

## Scenery
The roadside cottages, leafy and blossom trees, orchard fruit trees, pines, palms and clouds are
also built in Blender by script ([tools/build_scenery.py](tools/build_scenery.py)). Cottages have a
fieldstone plinth, timber framing, layered shingle rows, arched doors, shuttered windows with
flower boxes, chimneys, porches, lanterns and stepping-stone paths. Canopies, bushes and clouds
are metaball clusters of puffs. Shading (darker under eaves and canopies, sunlit tops, leafy
clumps) is baked into vertex colors, and the game recolors walls, roofs, shutters, doors and fruit
per instance. The distant hills (wooded patches with tree clumps), mossy rocks and roadside
shrubs are shaded the same way in code.
```
blender -b --python tools/build_scenery.py -- --preview <dir>
```

## Rendering
- Physically based materials, clearcoat car paint, ACES tone mapping
- Physical sky with a low golden-hour sun that sinks toward sunset as Heat rises; the sky also
  lights shiny surfaces (paint, chrome, gold coins, glass, water) through a prefiltered env map
- Real-time sun shadows, plus contact blob shadows under vehicles
- "Rolling log" curved world: the island bends away over a near horizon, so things rise into
  view (one patched vertex chunk, so shadows and AO stay consistent)
- Fresnel rim light on fur for a soft, felt-toy look
- Post: bloom on lights and emissives, speed zoom-blur with slight chromatic fringe,
  late-2000s warm/green color grade, vignette, film grain
- Particles: tire dust, cherry-blossom petals (plaza) / autumn leaves (orchard), coin sparkles,
  smashed-breaker debris with bounce physics

## What's implemented
- Five zones, each with its own road surface, verge and props: Town Plaza (cobbles, cottages,
  lamp posts, cafe tables, blossom trees), Beach Highway (palms, umbrellas, sea), Orchard Back
  Roads (dirt track, fences, fruit trees, hay, barns), Cliffside (guard rail, pines, rocks,
  lighthouse, museum), Airport Runway (runway lights, hangars, tower, parked planes)
- Heat meter (0-5: Clear -> Most Wanted) that rises while pursued, falls in hideouts
- Pursuers: Collection Crew vans from the start, Repo Trucks at Heat 3+, a Repo Copter with a
  searchlight at Heat 5. Sirens flash and cast red/blue light on the road
- Pursuit breakers (crates, fruit stalls, beehives, picket fences) that burst apart and knock
  pursuers back when driven through
- Hedge-arch hideouts that drain Heat while you drive under them
- Coin pickups and passive income pay down the debt; getting caught adds to it
- Win state when the debt reaches 0
- HUD: leaf-shaped Heat meter with stars, coin debt counter, arc speedometer

## Deliberately not built yet
- A true open island to roam freely (this is one endless road through the zones)
- The 15-rival Blacklist and boss races
- Kart customization, garages, house upgrades
- Pre-rendered villain-intro cutscenes
- Background music
- Weather (rain-slick roads)

## Naming note
The design brief that inspired this referenced Animal Crossing characters/terms by name
(Tom Nook, Timmy & Tommy, Bells, K.K. Slider). This implementation does not use those names
anywhere in code, UI copy, or assets. The antagonist here is a generic raccoon tycoon and the
currency is plain coins, to keep this an original, inspired-by prototype rather than a clone
that reuses Nintendo IP.
