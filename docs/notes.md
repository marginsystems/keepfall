# Notes

What the code cannot say by itself: reasons, measured numbers and traps.

## World

Metres, Y up. The course runs along +Z, the cliff is on +X and the sea on -X at y = -32. Yaw 0 faces +Z.

## Pieces and joints (`src/sim/pieces.ts`)

Every structure is a piece made of boxes. A piece is held, loose on a joint, settled, falling or gone. Joints are hinges, swings (a parallelogram linkage that keeps the deck level) and slides. Spring stiffness and damping are given per unit of inertia, so they read as angular acceleration. `drive` on a swing keeps its amplitude at the starting angle. `load` scales the hero's 80 kg. `build.ts` lets the level give every coordinate in world space.

## Moving with a structure (`carrier.ts`, `hero.ts`)

The mover that walks and climbs the hero works in one continuous frame, the carrier, and is never rebased. On foot the carrier follows the translation and yaw of the supporting piece, so tilt shows up as slope. While climbing or hanging it is locked rigidly to the piece, which keeps hands on the edge. Afterwards it eases back upright. Climbs need axis-aligned boxes, so before a grab the carrier turns to line up with the target during the flight.

## Flight (`flight.ts`, `aim.ts`)

The simulation owns flight in world space. Takeoff velocity includes the velocity of the support. Aimed leaps pick a landing spot or a ledge, predict where a moving target will be, and steer gently on the way. Gravity in flight is 13 m/s² for a snappier arc. `leapReach` and `grabReach` are the one source of truth for both aiming and routing.

Running at a deadly edge without a target stops the hero. Holding forward there leaps as soon as a target comes into reach.

`flatten` lowers the arc of a landing leap after the target is chosen. The apex comes down by about 0.14 m, and the leap gains at most 0.6 m/s. It never touches `hang` or `leapReach`, so every gap the routes accept can still be crossed. A flattened arc that would hit something falls back to the original one.

## Push-off (`push.ts`, `hero.ts`)

Every leap from the ground starts with a short wind-up that the simulation owns. It lasts 0.13 s at a run, about the ground contact of a running stride, and up to 0.25 s when a lot of speed has to be gained, as from standing. Forward speed builds up over that time, so it no longer changes in a single tick. From standing the speed comes late, after the dip. Close to an edge the wind-up gets shorter, down to 0.07 s, and the hips may pass the edge by 0.35 m while the foot stays on the floor.

A running leap looks for its target from the point where the wind-up will end. It starts on the first tick in a window of 0.24 s at which the mover reports `ready`, meaning a foot is down in front or about to come down. At the end of the window, still clear of the edge, it starts anyway. While he waits with a target in reach he keeps running, also toward a deadly edge: braking there would spoil the leap, and the end of the window guarantees the takeoff. Leaps onto much lower floors, and leaps that would brake hard, wait for the edge, or the hero would hop early and land on the floor he stands on. Leaps to or from a swing never wait.

The target is solved again at takeoff. A difference under 1.5 m/s is left to the steering in flight, which keeps the speed continuous.

## Routes (`route.ts`, `director.ts`)

A graph over the walkable tops of all pieces, with walk, climb, drop, leap and grab links. It is rebuilt every 0.4 s and whenever the hero changes support. Latched pieces that are moving count at their resting pose. Triggers marked `opens` count before they fire. A `guard` trigger waits while it would cut the last way. A `stranded` trigger fires when no way is left.

## Movers (`mover.ts`, `plain.ts`)

`Mover` is the seam between the rules and the body. `plain.ts` is the built-in one, animated in `src/body/plain.ts` with Quaternius clips and two-bone IK for hands and feet. If `private/adapter.ts` and `private/data/` exist, the build uses that mover instead. `?plain` forces the built-in one.

During a wind-up the mover gets `windUp` in place of `step`. The built-in mover keeps its gait phase in the simulation (`gait.ts`), so `ready` is deterministic. In the jog clip the left foot lands at phase 0 and leaves at 0.17. A running leap plays that stride on through the flight and lands on the other foot. `src/body/kick.ts` adds the dip, the lean and the planted foot.

## Geometry and light (`src/world`, `tools/bake`)

Geometry is generated from the level at load. Each face or group of faces gets a rectangle in a 2048² atlas, packed deterministically. `tools/bake/export.ts` writes the same geometry for Blender. Cycles bakes sky light and bounced sunlight without direct sun, which stays live. The atlas stores light divided by `range`, sRGB encoded.

Probes cover the course on a 2 x 1.5 x 2 m grid. Six hemispheres per probe are reduced to a mean, a direction and a directional color: light = mean + color * dot(normal, direction). Probes inside stone take their neighbours' values. Moving pieces and the hero sample them.

## Rendering (`src/view`)

Main view and mirrored water view render into full resolution half float targets with 4x MSAA. Tone mapping happens once in the final pass. The sky keeps all 4096 x 2048 pixels, stored as the square root of light over `range`.

## Capture

`?film` stops the clock and exposes `window.keepfall` for `tools/shots.ts` and `tools/film.ts`.
