# Assets

The code is under the MIT license in `LICENSE`. The assets below keep their own licenses.

## Sky, surfaces and models

All from [Poly Haven](https://polyhaven.com), [CC0 1.0](https://polyhaven.com/license). `tools/assets/build.sh` fetches and prepares them. It and `tools/bake/build.sh` need [uv](https://docs.astral.sh/uv/). `public/world/assets.json` has the same list with more detail.

| File | Source | Authors | Changes |
| --- | --- | --- | --- |
| `public/world/sky.webp, sky.hdr` | [kloofendal_48d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal, Jarod Guest | Sun disc removed, sun lowered and turned, exposure and tint adjusted, full 4096 x 2048 kept |
| `public/world/surfaces/wall_*.webp` | [large_sandstone_blocks_01](https://polyhaven.com/a/large_sandstone_blocks_01) | Rob Tuytel | Color, normal and ARM maps at 2048 px as WebP. Real size 3.0 m |
| `public/world/surfaces/ashlar_*.webp` | [sandstone_blocks_05](https://polyhaven.com/a/sandstone_blocks_05) | Rob Tuytel | Color, normal and ARM maps at 2048 px as WebP. Real size 3.0 m |
| `public/world/surfaces/paving_*.webp` | [cobblestone_floor_08](https://polyhaven.com/a/cobblestone_floor_08) | Rob Tuytel | Color, normal and ARM maps at 2048 px as WebP. Real size 2.0 m |
| `public/world/surfaces/rubble_*.webp` | [broken_wall](https://polyhaven.com/a/broken_wall) | Rob Tuytel | Color, normal and ARM maps at 2048 px as WebP. Real size 3.0 m |
| `public/world/surfaces/grit_*.webp` | [rubble](https://polyhaven.com/a/rubble) | Amal Kumar | Color, normal and ARM maps at 1024 px as WebP. Real size 2.0 m |
| `public/world/surfaces/timber_*.webp` | [weathered_planks](https://polyhaven.com/a/weathered_planks) | Dario Barresi, Dimitrios Savva | Color, normal and ARM maps at 2048 px as WebP. Real size 2.0 m |
| `public/world/surfaces/iron_*.webp` | [rusty_metal_04](https://polyhaven.com/a/rusty_metal_04) | Amal Kumar | Color, normal and ARM maps at 1024 px as WebP. Real size 2.0 m |
| `public/world/surfaces/rock_*.webp` | [marble_cliff_03](https://polyhaven.com/a/marble_cliff_03) | Amal Kumar | Color, normal and ARM maps at 2048 px as WebP. Real size 5.748 m |
| `public/world/surfaces/roof_*.webp` | [clay_roof_tiles_02](https://polyhaven.com/a/clay_roof_tiles_02) | Amal Kumar | Color, normal and ARM maps at 1024 px as WebP. Real size 2.5 m |
| `public/world/surfaces/cloth_*.webp` | [hessian_230](https://polyhaven.com/a/hessian_230) | colormass, Rico Cilliers | Color, normal and ARM maps at 1024 px as WebP. Real size 0.269 m |
| `public/world/surfaces/turf_*.webp` | [aerial_grass_rock](https://polyhaven.com/a/aerial_grass_rock) | Rob Tuytel | Color, normal and ARM maps at 2048 px as WebP. Real size 15.0 m |
| `public/world/models/cliff.glb` | [coastal_cliff_02](https://polyhaven.com/a/coastal_cliff_02) | Rob Tuytel | 943,284 to 42,445 triangles, WebP textures, meshopt compression |
| `public/world/models/face.glb` | [rock_face_01](https://polyhaven.com/a/rock_face_01) | Dario Barresi | 20,174 to 6,051 triangles, WebP textures, meshopt compression |
| `public/world/models/crag.glb` | [rock_face_02](https://polyhaven.com/a/rock_face_02) | Dario Barresi, Rico Cilliers | 29,566 to 5,912 triangles, WebP textures, meshopt compression |
| `public/world/models/boulder.glb` | [namaqualand_boulder_05](https://polyhaven.com/a/namaqualand_boulder_05) | Jenelle van Heerden, Dario Barresi | 89,618 to 2,688 triangles, WebP textures, meshopt compression |
| `public/world/models/fort.glb` | [modular_fort_01](https://polyhaven.com/a/modular_fort_01) | Rico Cilliers | 28,218 to 17,928 triangles, WebP textures, meshopt compression |
| `public/world/models/barrel.glb` | [wine_barrel_01](https://polyhaven.com/a/wine_barrel_01) | James Ray Cock | 10,820 to 4,362 triangles, WebP textures, meshopt compression |
| `public/world/models/crate.glb` | [wooden_crate_02](https://polyhaven.com/a/wooden_crate_02) | James Ray Cock, Jurita Burger | 5,176 to 2,068 triangles, WebP textures, meshopt compression |
| `public/world/models/ship.glb` | [dutch_ship_medium](https://polyhaven.com/a/dutch_ship_medium) | James Ray Cock, Rico Cilliers, Nicolò Zubbini | WebP textures, meshopt compression |
| `public/world/models/shrub.glb` | [shrub_02](https://polyhaven.com/a/shrub_02) | Rico Cilliers | WebP textures, meshopt compression |

`public/world/light.webp` and `probes.bin` were baked for this game with `tools/bake/build.sh`.

## Character

| File | Source | License |
| --- | --- | --- |
| `public/hero/man.*`, `hair.*` | [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) by Quaternius, fitted for [The Lost Storm](https://github.com/marginsystems/the-lost-storm) | CC0 1.0 |
| `public/hero/ranger.*` | [Modular Character Outfits - Fantasy](https://quaternius.com/packs/modularcharacteroutfitsfantasy.html) by Quaternius, fitted for The Lost Storm | CC0 1.0 |
| `public/hero/armour.*` | Field armour made for The Lost Storm | CC0 1.0 |
| `public/hero/clips.glb` | Ten clips from [Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) and [Universal Animation Library 2](https://quaternius.com/packs/universalanimationlibrary2.html) by Quaternius | CC0 1.0 |

## Code

The light probes, the offscreen targets and the mirrored water view follow the [Three.js rendering kit](https://github.com/marginsystems/threejs-game-rendering), MIT, Copyright (c) 2026 Margin Systems. The project setup comes from its strict TypeScript starter.
