# ASSET CREDITS — APEX HORIZON

All bundled assets in **APEX HORIZON** are either **CC0 1.0 Universal (Public Domain)** external resources or **100% original procedural assets** authored specifically for this project. No real-world automotive trademarks, manufacturer emblems, or restrictive/unclear-license assets are used anywhere in the repository.

---

## 1. External CC0 1.0 Textures & HDRIs (Poly Haven)

All textures and environment maps below are sourced from **Poly Haven** (`https://polyhaven.com/`) under the **CC0 1.0 Universal (Public Domain Dedication)** license (`https://polyhaven.com/license`):

| Asset ID | Category | Local Path | Source URL | Author(s) | License |
|---|---|---|---|---|---|
| `asphalt_07` | PBR Surface Texture (1K Diffuse, Normal GL, Roughness) | `client/public/assets/textures/asphalt_07/` | https://polyhaven.com/a/asphalt_07 | Poly Haven (Rob Tuytel / Poly Haven Team) | CC0 1.0 Universal |
| `brushed_concrete_2` | PBR Surface Texture (1K Diffuse, Normal GL, Roughness) | `client/public/assets/textures/brushed_concrete_2/` | https://polyhaven.com/a/brushed_concrete_2 | Poly Haven | CC0 1.0 Universal |
| `gravel_floor_04` | PBR Surface Texture (1K Diffuse, Normal GL, Roughness) | `client/public/assets/textures/gravel_floor_04/` | https://polyhaven.com/a/gravel_floor_04 | Poly Haven | CC0 1.0 Universal |
| `aerial_grass_rock` | PBR Terrain Texture (1K Diffuse, Normal GL, Roughness) | `client/public/assets/textures/aerial_grass_rock/` | https://polyhaven.com/a/aerial_grass_rock | Poly Haven | CC0 1.0 Universal |
| `kloofendal_48d_partly_cloudy` | 1K HDRI Environment Map (Daylight) | `client/public/assets/hdri/kloofendal_48d_partly_cloudy_1k.hdr` | https://polyhaven.com/a/kloofendal_48d_partly_cloudy | Greg Zaal (Poly Haven) | CC0 1.0 Universal |
| `kloppenheim_02` | 1K HDRI Environment Map (Dusk / Overcast) | `client/public/assets/hdri/kloppenheim_02_1k.hdr` | https://polyhaven.com/a/kloppenheim_02 | Greg Zaal (Poly Haven) | CC0 1.0 Universal |

---

## 2. 3D Vehicle & Environmental Prop Models (Original Procedural glTF 2.0 / GLB)

All 6 vehicle class GLBs (`sports.glb`, `supercar.glb`, `muscle.glb`, `sedan.glb`, `suv.glb`, `racing.glb`) and 5 environment prop GLBs (`gantry.glb`, `grandstand.glb`, `barrier.glb`, `pine_tree.glb`, `palm_tree.glb`) in `client/public/assets/models/` are generated deterministically by `scripts/generate-fallback-assets.mjs` for APEX HORIZON (CC0 / Project Original), guaranteeing:
- Canonical `-Z` forward, `+Y` up orientation and exact meter scale matching `shared/src/vehicles/catalog.ts`.
- Standard named glTF nodes (`chassis`, `wheel_fl`, `wheel_fr`, `wheel_rl`, `wheel_rr`, `spoiler_lip`, `spoiler_gt`, `aero_street`, `aero_track`, `headlight_l`, `headlight_r`, `taillight_l`, `taillight_r`, `indicator_l`, `indicator_r`).
- Original fictional manufacturers (`Kurogane Motors`, `Valken Dynamics`, `Ironforge Auto`, `Aurelia Automotive`, `TerraPeak Works`, `Scuderia Nova`) with zero real-world automotive trademarks.

*(Note: Reference kits inspected during design: Kenney Car Kit `https://kenney.nl/assets/car-kit` [CC0 1.0] and Kenney Racing Kit `https://kenney.nl/assets/racing-kit` [CC0 1.0]; Khronos `CarConcept` was explicitly excluded because it carries third-party CC BY 4.0 logos.)*

---

## 3. Original Application Icon, UI Icons & Audio

- **Application Icon (`client/public/favicon.svg`)** and all fictional manufacturer badges / UI SVG icons are 100% original vector artwork created for APEX HORIZON.
- **Audio (`client/src/audio/SoundEngine.ts`)** is 100% real-time procedural Web Audio API synthesis with zero third-party audio samples.
