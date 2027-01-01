# Keepfall

Escape a cliffside fortress as it collapses into the sea. A Three.js browser game where you climb and run across structures that move and break.

This is the first playable test: one escape of about a minute.

## Play

```sh
npm install
npm run dev
```

| Input | Action |
| --- | --- |
| W A S D or arrow keys | Run |
| Space | Jump, climb |
| C | Let go of a ledge |
| Shift | Walk |
| Drag the mouse | Look around |
| R | Back to the last checkpoint |
| M | Sound on or off |

Running at a gap leaps it on its own. At an edge with nowhere to land the hero stops, and Space jumps anyway. Touch controls appear on touch screens. Sound starts off.

`?play` skips the title, `?from=3` starts at a checkpoint.

## What is in it

- Structures hang on hinges, swings and slides with mass, springs, damping and hard stops. The hero's weight moves them.
- While the hero hangs from or climbs a moving structure, the hands stay locked to its edge.
- A jump keeps the speed of whatever the hero jumped from, so some gaps only open with that momentum.
- A toppled tower becomes a bridge.
- The game keeps a map of what can still be reached. When a collapse cuts the way, another one opens.

## Develop

```sh
npm run check    # types, lint, tests, build
npm run trace    # prints an autopilot run without graphics
npm run build && npm run play    # plays the built game in a browser
npm run shots    # screenshots into shots/
npm run film     # records the autopilot run
```

`AGENTS.md` explains the layout and `docs/notes.md` the reasons behind it. `ASSETS.md` lists sources and licenses.
