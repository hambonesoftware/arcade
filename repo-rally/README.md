# Repo Rally

First playable slice of the "debt-collector pursuit racer" concept: a fox cub villager being
chased down an island road by a raccoon tycoon's repo crew while trying to pay off a loan.

![Pursuit](screenshots/pursuit.png)

**Menu.** Pick Hideout Rally or Free Drive. Your best run and best island loop are kept in the
browser and shown there. `?rally` or `?free` in the address skips the menu.

**Pause.** Press P or Esc, or tap the pause button, to stop everything, including the payment clock.
From there you can start over or go back to the menu. The game also pauses when you switch away
from its tab or app.

**Opening.** The 20-second Acorn Island scene plays once per tab, after the menu. Use Skip intro,
Escape, Enter, Space or a driving key to jump into the game. Add `?intro=1` to
replay the scene or `?intro=0` to go straight to the road. The cinematic cruiser
doesn't affect the chase, debt or timer. Set `RALLY_INTRO=1` to watch the full
opening in the browser smoke test.

**Hideout rally.** Follow the lights into Cannery Alley on the left. The
checkered line under Cannery Loft starts a five-leg time trial. Race to Tidepool
Pier, Cider Barn, Slate Hollow and Hangar Five, then return to Cannery Loft.
The full circuit is 13.44 km. Each timed leg covers 2,688 m with an 87-second
par. At 120 km/h that takes about 81 seconds. The first left exit is 624 m
from the start, before timing begins. Best times are stored separately from
the old 4.8 km course.
The arrow beside the mirror (below it in portrait) previews the exit, then tells you which lane to take
at least five seconds before the turn at a steady speed. Follow the pavement
arrows on the road when the exit opens. The distance switches to the
hideout once you're through the fork. Press Enter or tap
the destination button to leave a hideout. A missed exit lets you retry from
the last hideout you reached with your current balance, Heat and lap time.

**Hideouts and the crew.** Mint means the garage is clear. Amber means the crew is
searching and you can stop if you stay out of sight. Red means you're being
chased or watched. The pavement arrows disappear and the turn panel tells you
to keep going or drive through. Reach a hideout in the middle of a
chase, by either road, and you drive on past: the next hideout becomes the target, everybody stays
behind you, and 500 acorns (plus the loop bonus, if it closed a loop) join the bounty you have to
get away with. Once they have lost you and are searching, you can slip inside, which counts as an escape
and banks the bounty, as long as no searchlight is on you and no cruiser is right there. Every
hideout you reach makes the crew hungrier: Heat starts the next leg at 2 or more and climbs with each
one, so the second loop brings closing gates and heavy units. A clean stop cools it by three
quarters of a level, down to that.

**Garage.** Follow the sign through the raised shutter and cross the checkered
line. Both shutters close while you choose a part. The exit opens when you
depart. In free drive you can pass straight through the workshop.
At each successful stop you can fit one free part before leaving. Tap a part to
preview it. Drag or use the arrow keys to rotate the car. **Zoom** follows the
part as you rotate. **Before** shows your current car from the same angle.
Choose **After** to return to the preview, then **Fit** to install the part.
Upgrades stay on the car through missed turns and busts until the run ends.

Switch between **Body** and **Stripes** to choose paint. Colours are free,
independent of the part allowance, and saved in this browser across runs.

The comparison beside Fit uses a separate simulation at 60 steps per second
with no traffic. Acceleration starts from rest unless stated. Braking starts
at 100 km/h. The turn test measures lateral travel in 0.4 seconds from 90 km/h
at 70% steering, in rain for the body kit. Signature cards describe their
special rules. The four build bars track unlocked stages by category.

Each hideout is its own trade, with its own room, its own mix of parts and one
signature part sold nowhere else:

| Garage | Parts | Signature part |
|---|---|---|
| Cannery Loft, engine builders | engine, exhaust, gearbox | **Dockside ram bar**: ram 60% harder and lose less speed |
| Tidepool Pier, nitro and boost | nitro, turbo, tyres | **Riptide kit**: drifts refill nitro twice as fast |
| Cider Barn, springs and rubber | suspension, tyres, engine | **Run-flat tyres**: spikes slow you for 5 s, not 16 s |
| Slate Hollow, brakes and stealth | brakes, suspension, gearbox | **Blackout kit**: slip out of sight 40% faster |
| Hangar Five, aero and airflow | aero, exhaust, nitro | **Radar scrambler**: speed cameras miss you and attack waves regroup 50% slower |

The nine lines have three stages each, and every stage is a different part on the
car: a cold-air box, then an open V8, then a supercharged one. Per stage: engine +12%
acceleration, tyres +8% steering grip, nitro +20% boost time, brakes +15% force,
suspension 15% less body roll, body kit +5% wet grip, turbo +10% boost thrust,
gearbox +8% launch thrust, exhaust +6% high-rev thrust.

Each timed leg pays 1,000 acorns off your cottage, plus 500 for beating the
clock. A complete circuit pays another 1,500. The cottage costs 15,000 in the rally and 9,000 in
Free Drive, the original continuous run with no stops.

**Controls.** Gas is automatic. Hold X to coast. ← → / A·D steer (or drag on touch), ↓ / S brakes, ↑ / W / Shift
fires nitro, **Space** is the handbrake for drifting, and holding **C** or the rearview mirror looks
back. On phones, BRAKE and NITRO pedals sit at the bottom of the screen; brake while steering hard
to drift. Sound starts with your first key press or tap; the **Sound** button or **M** turns it off,
and the choice is remembered.

**Camera.** Press V or tap the camera button to cycle through Close Chase, Far Chase
and Hood. The browser remembers your choice. Hold C or the mirror to look behind.
On 16:9 and wider displays the horizontal field of view moves from 78° at low speed to 87° at
cruising speed and 98° on full boost. Portrait limits vertical zoom. Reduced motion
keeps the lens steady and turns off chase swing, rumble and acceleration pullback.

**Handling.** Steering turns the nose first, then the tyres pull the car onto the new line.
Countersteer to catch a slide. The Assist button reduces outward pull in corners and helps the
car respond faster. It starts on for touch devices. Brake earlier during showers and while
the pavement dries, especially after leaving a tunnel.

**Passing lanes.** Watch the radar for wider pavement at the docks, coast, orchard and airfield.
At the docks, take the left lane under Dock 07 to break helicopter sight or head right for
the green nitro bypass. Ground crews can follow under the roof. Merge before the amber posts
close in.

**Cornering.** A bend carries the kart toward the outside barrier in
proportion to speed squared, so the tightest bend needs about 70% steering at top speed and more
than full lock on nitro. Hit the barrier hard and you lose speed and take damage; lean on it and
you grind. A drift (Space, or brake while steering hard above about 70 km/h) cancels most of the
outward push: hold the wheel well into the slide to follow the bend, add lock to tighten, ease off
to run wide, and straighten up to catch it. Slides scrub a little speed, refill nitro, and pay
bounty in a pursuit if they last a second and don't end in a wall. Chevron boards mark the outside
of every tight bend.

**The road.** Four 2.8 m lanes and shoulders, 12.5 m in all, and nothing scattered on it: you
dodge traffic and the crew, not litter. Every few hundred metres a **pursuit breaker** (a water tower
or a billboard, a yellow triangle on the radar) stands on the shoulder. Clip its leg and it comes
down across the road half a second later on whoever is chasing you, in slow motion, with the mirror
enlarged so you can watch. Hedge hideouts grow over the shoulder too.

**Road features.** The car follows the main road through banked curves and hills.
Docklands has tight bends and gated freight crossings. Beach Highway opens into
long sweeps. The orchard winds through a covered bridge, Cliffside climbs and
descends through linked bends, and the airport straight crosses a runway under
a passing plane. The freight roads and runway are scenery. Take the marked
side streets to reach the garages.
Steer onto a green chevron lane and pass under its gate to recharge up to 40% of the
nitro tank and gain speed. Look right in Docklands and on Beach Highway, left in the
orchard and on Cliffside, then right at the airfield. Watch the radar
for green lanes and blue tunnel sections. Tunnels interrupt helicopter tracking.
The ten steel truss crossings also give you a brief break from aerial tracking.
Ground crews can still follow you under cover. At racing speed, traffic arrives
more frequently and slower pickups give you more opportunities to overtake.

**Starting a chase.** You begin with nobody after you. Gas alone tops out under the 130 km/h limit;
nitro doesn't. Pass a parked repo cruiser over the limit, get flashed by a speed camera (it pays bounty
for the photo, then sends a car), ram a cruiser, or crash in front of one, and it's on. From Heat 2 the
crew recognise the kart and need no excuse. After an escape you cruise again until the next offence.

**Side streets.** Each zone has one: Cannery Alley, the Boardwalk, Barn Track, Quarry Cut and Hangar
Row. A slip lane opens 40 m before the turn; steer into it and the street peels away behind the
buildings for 216 m. Units close behind follow nose to tail. The rest miss the turn, lose sight of
you and race round to block the far end. In free drive, the hedge arch halfway along
loses them if nobody followed. Dither at the split and you hit the crash barrels.

**The chase loop.** A pursuit builds a **bounty** (chase time, takedowns, roadblocks cleared,
near misses). Get out of every cop's sight for a few seconds and the **Evade** meter fills; then
**get away** (below) and the bounty is paid off your debt. Get boxed in or stopped with a cop on you
and the **Busted** meter fills: you lose the bounty and pay an impound fee. Pay the debt to zero to win.

**Waves.** The crew comes at you in waves. Survive one (or wreck everyone in it, for double) and it
pays bounty and nitro; they drop back for 6 to 10 seconds, then the radio calls the next team and
three seconds later it hits: tail, box, wall, heavy units, or everybody. Each wave adds to the Heat and
from the third on brings an extra car. Roadblocks and Bruisers come with the wave. The lull is the time
to spend a tank of nitro and disappear. Slow down in it and they are on you anyway.

**Getting away.** Losing them doesn't end it. The crew switches to searchlights and starts to seal
the road ahead: the bar at the bottom shows how far the gate is and how long until it shuts (420 m in
21 seconds at Heat 1, 620 m in 17.5 at Heat 5, which needs nitro). Get through, or duck into a hedge
with nobody close behind, and you're clear. Sit in a searchlight for half a second, or arrive too late,
and the chase is back on at the wave you left.

**Beat the clock.** From Heat 3 every other roadblock is a **gate** already rolling shut. Slip through
for bounty, more if it is tight; hit an arm and you smash it, lose speed and dent the car. The
**drawbridge** between the Docklands and the beach goes up when you come at it with the crew on you at
Heat 2 or more. Get there in time and the rising leaf is a ramp: you jump the river and anyone well
behind is stranded. Too late and it stops you until it comes down again.

**The payment clock.** A payment is always due: 1,500 in three minutes to begin with, then a little
more, a little sooner. Bounty counts towards it only once you escape, so the choice in every chase is
to bank what you have or push for more. The striped part of the bar is bounty in hand; when it covers
the payment you get a full tank of nitro to run for it. Pay on time and one strike is cleared. Miss it
and 10% interest (300 to 1,500) lands on the debt, Heat goes up a level, and if nobody was after you,
they are now. Anything over the payment comes off the debt but doesn't buy time.

**Busted at speed.** Two or more cops tight on the kart fill the Busted meter however fast you're
going: barely at Heat 1, in four to six seconds with three of them on you at Heat 3 and up. Stopping
with anyone on you is still the quickest way to get caught. As it fills, red closes in from the edges
on a heartbeat, the music sinks under it and the crew counts down over the radio. Break out after the
meter passes 70% and the close call pays bounty and nitro. Every bust is a strike; debt, the clock and
most of your Heat carry over, and the third strike impounds the car and ends the run.

![Checking behind](screenshots/look-back.png)

Three.js and Blender-built assets are served locally with the game. No build step is required.

| File | Role |
|---|---|
| `route.js` | Centre line, banking, cover, passing lanes, bypasses and side streets for the 13,440 m loop. |
| `gfx/streets.js` | The five side streets: pavement, crash barrels, exit signs and scenery. |
| `gfx/weather.js` | Wet asphalt, reflections, light streaks, cloud, showers. |
| `bench.js` | Repeatable performance tests for the garage. |
| `gfx/lift.js` | Scissor tables supporting the car during wheel work. |
| `gfx/workshop.js` | The garage you drive through, and its shutters. |
| `gfx/showroom.js` | The baked room you shop in, its lamps, and how it lights and reflects the car. |
| `gfx/parts.js` | Fits every upgrade to the car as a real part, and flies it in while you try it. |
| `gfx/tunnel.js` | Tunnel portals, lighting and modular interior panels. |
| `handling.js` | Steering, slip, traction, pedal response and body motion. |
| `rally.js` | Hideout destinations, timed legs, checkpoints and rewards. |
| `stock.js` | What each garage sells: the nine part lines, their stages and names, the five signature parts. |
| `records.js` | Best times, kept in the browser. |
| `core.js` | Game state and rules, including what starts a chase. No DOM. |
| `pressure.js` | The payment clock, strikes, how fast you get Busted, and how frightening it should feel. |
| `waves.js` | The rhythm of a chase: hit, lull, radio warning, harder hit, and who comes with each. |
| `manhunt.js` | Getting away: searchlights, and the cordon closing ahead. |
| `setpieces.js` | The rolling gate and the drawbridge: when they shut, what gets through, the jump. |
| `gfx/setpieces.js` | Draws the bridge, the gate and the searchlights. |
| `squad.js` | The repo crew's brain: tactics, slots around the kart, attacks, and each unit's line through traffic. |
| `vehicles.js` | Sizes, weights and speeds of every vehicle, and the lane centres. |
| `game.js` | Loop, input, DOM HUD. |
| `render.js` | Scene, sky, lights, post-processing chain, camera, syncing game objects to models. |
| `sound.js` | Engine, sirens, rotor, wind and tyres (synthesized live), one-shots, tunnel reverb, the on/off switch. |
| `music.js` | Picks the song and how much of it plays; loads and loops the stems. |
| `drivetrain.js` | Six-speed gearbox behind the engine note and the gear readout. |
| `radio.js` | What the repo crew says over the radio, and when. |
| `tools/audio/` | The score and the scripts that turn it into REAPER sessions and MP3s. |
| `assets/audio/` | Music stems, the one-shot sheet `effects.mp3` and `audio.json` (loop points and slices). |
| `gfx/fur.js` | The coats on the fox and the crew: one instanced mesh of strand layers per coat, combed, blown back by speed, with more layers up close than while driving. |
| `gfx/shaders.js` | Curved-world vertex patch, fresnel rim light, final color-grade pass. |
| `gfx/models.js` | Loads the Blender-built vehicles, characters and scenery (crumple morphs, anchors, per-instance paint); procedural fallbacks and props; static-mesh batching. |
| `tools/build_fleet.py`, `tools/autobody.py` | Blender scripts that model the road cars and export `assets/cars/*.glb`. |
| `tools/build_parts.py` | Blender source for every upgrade (`assets/cars/parts.glb`) and the shop pictures (`assets/shop.webp`). |
| `tools/build_showrooms.py`, `tools/showroom_kit.py` | Blender source for the five showrooms, and the tools that bake their light into `assets/showrooms/*.glb`. |
| `tools/build_cars.py` | Shared Blender helpers, the copter, barrier and spike strip. |
| `assets/cars/` | The exported vehicles (about 34-55k triangles each; props 1-8k). |
| `tools/build_chars.py` | Blender script that sculpts the fox driver and raccoon crew heads from metaballs, paints their colours and how long the coat is (`comb()`, kept in the U coordinate), and exports `assets/chars/*.glb`. |
| `tools/build_district.py` | Blender source for the industrial blocks, streetlights, truss crossing, water tower and billboard in `assets/scenery/district.glb`. |
| `tools/build_setpieces.py` | Blender source for the drawbridge, its towers and signals, the quay and the rolling gate in `assets/scenery/setpieces.glb`. |
| `tools/build_scenery.py` | Blender script that builds the cottages, trees, pines, palms and clouds and exports `assets/scenery/scenery.glb`. |
| `gfx/world.js` | Recycled road chunks dressed per zone, instanced grass/flowers, ocean, hills, clouds. |
| `gfx/textures.js` | Canvas-generated textures (asphalt, surface relief, lane markings, signs, grass, sand, wood, stripes, water normals). |
| `gfx/fx.js` | Tire dust, coin sparkles, falling petals/leaves, breaker and wreck debris, engine smoke, scrape sparks. |

## Run it
```
python -m http.server 8080
```
then open http://127.0.0.1:8080/.

Quality: `?q=high` turns on screen-space ambient occlusion, 4x MSAA, soft shadows and 1.5x
resolution (for a real GPU). By default the first frame runs a short benchmark behind the loading
screen. Slow GPUs (integrated laptop chips, most phones) then drop real-time shadows and
multisampling, update the mirror every other frame, draw the crew's cars without clearcoat and thin
the grass, flowers and pebbles. These
choices are made once: switching shadows mid-game recompiles every shader and freezes the game.
After that the render scale moves between 0.6 and 1 (0.5 on phones) to hold about 30 fps.
`?q=low` forces the cheapest path. The rearview mirror skips ground cover and the backdrop
(`SCENERY_LAYER` in `gfx/world.js`).

Sense of speed: the field of view widens with speed and punches out when nitro fires, the camera
rumbles harder with speed, nitro, slides and scrapes and jolts off barrier hits, it swings out to
show the kart side-on in a drift, and radial speed lines and zoom blur grow toward the edges.

## Sound
The music is composed in [tools/audio/songs.py](tools/audio/songs.py) and played, amped, mixed and
rendered by REAPER:

| Track | When | Style |
|---|---|---|
| `easy-payments` | Nobody is after you | Laid-back boom bap, 88 BPM: electric piano, vibes, vinyl |
| `past-due` | Pursuits (alternating) | Driving rock in E minor, 152 BPM: two amped rhythm guitars, a lead |
| `repo-crew` | Pursuits (alternating) | Hard hip hop with a drop-D riff, 98 BPM: 808s, strings, brass, scratches |

Each pursuit track is two stems in step. BASE always plays; HEAT (lead guitar and organ, or
strings, brass and hat rolls) fades in between Heat 1.4 and 2.6. In cooldown the song drops behind a
low-pass, a takedown slows it like a tape, and a bust cuts it off with a stinger. Songs are decoded
at a reduced rate and only the ones needed next are kept, so phones hold about 25 MB of audio.

To rebuild (needs REAPER, ffmpeg, numpy and scipy, and the free
[GeneralUser GS](https://www.schristiancollins.com/generaluser) soundfont, whose license allows use
in music and software):
```
python tools/audio/make.py --soundfont GeneralUser-GS.sf2 --out <session folder> --cfg <empty folder>/reaper.ini
```
It writes ordinary `.rpp` sessions with every sampler, amp and compressor in place, so a mix can be
opened and changed by hand. `--cfg` gives REAPER its own settings folder and leaves yours alone.

The crew's radio always shows as a caption. On computers it is also spoken when the system has an
offline English voice; phones get the squelch and caption only.

## Vehicles
The road cars are modelled in Blender by [tools/build_fleet.py](tools/build_fleet.py), from real
proportions at 0.82 scale (a 1.9 m wide car is 1.5 m, on 2.8 m lanes):

| Car | File | In the game |
|---|---|---|
| FOX 07, an open mid-engined two-seater | `kart.glb` | You |
| Repo cruiser, a muscle saloon | `cruiser.glb` | The crew, and parked across roadblocks |
| Bruiser, a full-size 4x4 with a ram bar | `bruiser.glb` | Charges head-on from Heat 4 |
| Repo Co. wrecker | `truck.glb` | Joins at Heat 3 |
| Hatchback, saloon, farm pickup | `hatch.glb`, `sedan.glb`, `pickup.glb` | Traffic, repainted per car |

[tools/autobody.py](tools/autobody.py) draws the bodies. Each is a cage of cross-sections whose rows
are the lines you'd draw along a real car (rocker, door tuck, crease, shoulder, belt, roof rail),
given as curves over its length and smoothed by subdivision, creased only where a line should be
crisp. An open cockpit is sunk into the cage so the body stays watertight and later cuts are
reliable. Arch lips, shut lines, lamp units, vents and lettering are laid on by casting rays at the
skin; liveries are cut into it, so they can't flicker and they dent with the panel. Wheels have
tapered, dished spokes, discs, calipers and bolts.

Every car body is a separate `Shell` with a **Crumple** shape key: dents pressed into the nose,
corners, flanks and roof, exported as a glTF morph target. The game blends it in as a cop loses
health (and as your car takes hits), and wrecked cars sit fully crumpled. Named anchors mark the
bonnet (smoke), the driver's seat, the exhausts (nitro flames) and the copter's searchlight;
taillights are their own material so the brake lights flare when you brake. Drivers sit at half the
size they were modelled at, so they fit the seats.

`tools/build_cars.py` holds the shared Blender helpers, the **Repo Copter** (spinning rotor and tail
rotor), the roadblock **barrier** and the **spike strip**.
```
blender -b --python tools/build_fleet.py -- [--only fox07 cruiser ...] --preview <dir> [--dry]
```
`--preview` renders four studio views of each car and `--dry` leaves the assets alone. If the body
dimensions change, update the half extents in `vehicles.js`.

## Scenery

The garages are modelled around the parked camera (`EYES` in `tools/showroom_kit.py` and the parked
view in `render.js` must match), so what it can't see is left out and nearby surfaces get the
sharpest texture. Rebuild one room in about four minutes, or preview it in under one:

```
blender -b --factory-startup -P tools/build_showrooms.py -- plaza
blender -b --factory-startup -P tools/build_showrooms.py -- plaza --preview <dir> --samples 3
blender -b --factory-startup -P tools/build_parts.py                      # assets/cars/parts.glb
blender -b --factory-startup -P tools/build_parts.py -- --icons <dir>     # then assets/shop.webp
```

Rebuild Docklands with `blender -b --factory-startup -P tools/build_district.py`, and the drawbridge
and gate with the same command and `tools/build_setpieces.py` (add `-- --preview <dir>` for renders).
The two road chunks that meet at the bridge stop halfway, so there is a real river under it.
The game batches its vertex-painted meshes per 24 m section. Each road tile spans
12.5 by 24 m at 64 pixels per metre (42 on phones). The red and green channels of a shared texture
drive asphalt bump and roughness. Lane dividers sit halfway between traffic lanes.
The roadside cottages, leafy and blossom trees, orchard fruit trees, pines and palms are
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

The simulation measures lateral position and distance along the road. The renderer
uses the tangent at the car as its reference frame and bends the visible geometry
in the vertex shader. The cameras, radar and shader share coefficients in `route.js`.

## Rendering
- Physically based materials, clearcoat car paint, ACES tone mapping
- Physical sky with a low golden-hour sun that sinks toward sunset as Heat rises; the sky also
  lights shiny surfaces (paint, chrome, gold coins, glass, water) through a prefiltered env map
- Real-time sun shadows, plus contact blob shadows under vehicles
- "Rolling log" curved world: the island bends away over a near horizon, so things rise into
  view (one patched vertex chunk, so shadows and AO stay consistent)
- Fresnel rim light on fur for a soft, felt-toy look
- Post: bloom on lights and emissives, speed zoom-blur with slight chromatic fringe,
  golden-brown, high-contrast late-2000s grade, vignette, film grain
- Wet asphalt: a puddle map darkens and polishes every road surface so the sky shines in it, and
  tail lights, sirens, nitro and street lamps smear down it toward the camera
- True road reflections on fast GPUs: the scene is drawn a second time upside down through the same
  road-bending vertex shader, so it lines up on hills and bends. Slow GPUs and phones skip it
- Torn overcast with sunlit edges, lit windows on the skyline, and showers that come and go every
  minute or so and leave the road shining
- Particles: tire dust, windblown leaves (Docklands) / autumn leaves (orchard), coin sparkles,
  breaker and wreck debris with bounce physics

## What's implemented
- Five zones, each with its own road surface, verge and props: Docklands (workshops, cargo yards,
  steel crossings, street lamps), Beach Highway (palms, umbrellas, sea), Orchard Back
  Roads (dusty asphalt, fences, fruit trees, hay, barns), Cliffside (guard rail, pines, rocks,
  lighthouse, museum), Airport Runway (runway lights, hangars, tower, parked planes)
- Driving: automatic gas, brakes, a nitro tank that refills slowly (and on near misses,
  smashes, takedowns and drifts), blown tires that cap your speed, bends that push you wide,
  handbrake drifts, and barrier hits that cost speed
- Heat (1-5) rises with chase time and takedowns and sets what the crew sends:
  - Heat 1: two repo cruisers
  - Heat 2: three cruisers, PIT manoeuvres, ambushes from the shoulder, and roadblocks
  - Heat 3: a tow truck makes four, plus rolling roadblocks and more parked cruisers
  - Heat 3 also closes gates across the road
  - Heat 4: spike strips beside the gap, and Bruisers charging head-on down your lane
  - Heat 4.5+: the Repo Copter, which tracks you outside tunnels until it runs low on fuel
- The crew works as a squad (`squad.js`). It picks a tactic every 9-14 s and gives each unit a slot:
  - **Hunt:** one on your bumper, one on your rear quarter, the rest alongside, attacking in turn
  - **Box:** front, both sides and rear, then they brake together. Swing hard into one to break out
  - **Wall:** two abreast in front as a rolling roadblock, with another on your bumper
  - A **PIT** spins you; steer into the slide to catch it early
  - Each unit plans its own line around traffic, wrecks and roadblocks, and keeps clear of its mates
  - A roadblock always leaves one clean lane, never the one you're in
  - Once they lose you they come through one lane at a time with searchlights; dodge the light
- Collisions with momentum: rear-end or side-swipe a cop to damage it, wreck it for its bounty
  (with a slow-motion beat); cops also wreck themselves on traffic, wrecks, roadblocks and spikes
- Backup only comes with a wave. Wreck the whole team and the next one takes longer to arrive
- Civilian traffic in four lanes (never more than two cars in one stretch), near-miss bonuses
- Pursuit breakers that topple across the road onto the crew
- Busted and Evade meters, a gate countdown while you are hunted, bounty banked on escape, impound
  fee and lost bounty on bust
- Hedge-arch hideouts that end a pursuit instantly when the crew is far enough back
- Coins line the nitro bypasses, and passive income also pays down the debt; win state when it reaches 0
- Music that follows the chase, a geared engine note, sirens that rise and bend as cops close in,
  tunnel reverb, crew radio chatter
- HUD: leaf-shaped Heat meter, debt and bounty, Busted/Evade bar, nitro ring on the speedometer,
  radar, touch pedals, busted / escaped screens

## Deliberately not built yet
- A true open island to roam freely: this is one loop with five bypasses and five side streets
- The 15-rival Blacklist and boss races
- Paint shop, a choice of cars, house upgrades
- Pre-rendered villain-intro cutscenes

## Naming note
The design brief that inspired this referenced Animal Crossing characters/terms by name
(Tom Nook, Timmy & Tommy, Bells, K.K. Slider). This implementation does not use those names
anywhere in code, UI copy, or assets. The antagonist here is a generic raccoon tycoon and the
currency is plain coins, to keep this an original, inspired-by prototype rather than a clone
that reuses Nintendo IP.
