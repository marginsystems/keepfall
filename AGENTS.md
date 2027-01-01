# Keepfall, for agents

A one-minute escape through a collapsing cliffside fortress. Three.js, Vite, strict TypeScript, no framework. Read this file first, then `docs/notes.md` on the part you change.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | the game on a local address |
| `npm run check` | types, lint, file rules, unused code, copied code, format, tests, build and its size. It passes before every pull request, and CI runs the same command |
| `npm run format` | puts every file in shape |
| `node --test test/world.test.ts` | one test file |
| `npm run trace [checkpoint] [seconds]` | prints what the autopilot does |
| `npm run play`, `npm run shots`, `npm run film` | drive the built game in `dist` with a headless browser |
| `sh tools/assets/build.sh` | fetches and prepares sky, surfaces and models |
| `sh tools/bake/build.sh` | bakes the light again |

## Where things are

| Folder | What lives there |
| --- | --- |
| `src/sim` | the rules in fixed steps, 60 a second. No Three.js, no DOM, no clock, no `Math.random` |
| `src/world` | the visible geometry and its light atlas layout, built from the level. No Three.js, so tools can run it |
| `src/body` | the character and what animates it |
| `src/view` | rendering, camera, water, effects. It reads the simulation and never changes it |
| `src/game` | screen text, input devices, sound, reactions to events |
| `test` | one test file per part, named after it |
| `tools` | checks, asset and bake scripts, capture tools |

## Code

- Strict TypeScript only, for the game, its tests and its tools.
- No `any`, no `@ts-` comment, no `eslint-disable`. Use `unknown` and narrow it when you cannot know.
- A shape used in two files is one named type in one place. Import it.
- No comments in the code. A reason, a measured number or a trap goes into `docs`.
- A file has at most 1,000 lines, tests and tools included. Split it by what its parts do. Only what a tool writes, in a `generated/` folder, may be longer.
- Never weaken a check or add an exception to get a change through.
- Look for an existing helper before you write one.
- A bug fix brings a test that fails without it.

## What must not change by accident

- The same inputs give the same run. `test/world.test.ts` checks it.
- The autopilot escapes from every checkpoint.
- After changing the fixed geometry, bake the light again. `test/build.test.ts` fails until then.
- `private/` is ignored by Git and holds optional local movement code. Nothing from it is committed, and the game must work without it.
- The budget in `tools/build-budget.json`. Raise it only with a reason in the pull request.

## Playtests

Start muted. Check the built game in motion at its real size.

## Pull requests

Every change goes on a branch and through a pull request. Say in plain words what changed for the player and how it was checked.
