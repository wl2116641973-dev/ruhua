# Audio Assets Licenses & Attribution (`public/audio/`)

This inventory covers the audio files distributed with **《星夜回廊》**. Credits and upstream names are grouped by source below. Local paths are relative to this directory.

- Inventory checked 2027-01-02
- 69 files, including 12 piano notes and 57 sound effects, ambience and harp samples
- 9,012,424 bytes
- 23 Ogg recordings each have an MP3 fallback. Each fallback is a separate file derived from the Ogg recording on the same line.

---

## Summary by Source Repository

| # | GitHub Repository | Upstream Creator / Pack | Audio License | Files Count | Attribution Required? |
|---|---|---|---|---:|---|
| 1 | https://github.com/nbrosowsky/tonejs-instruments | VSCO2 Community Edition (Versilian Studios), packaged by Nicholaus P. Brosowsky | **CC BY 3.0** (code MIT) | 15 | Yes (CC BY 3.0) |
| 2 | https://github.com/facebookincubator/Meta-open-sound | Oculus Audio Pack 1 by Oculus VR, LLC (Meta Creative Audio) | **CC BY 4.0** | 34 | Yes (CC BY 4.0) |
| 3 | https://github.com/Tonejs/audio | OLPC Berklee Sound Library (`berklee/`), hosted by Tone.js | **CC BY 3.0** | 5 | Yes (CC BY 3.0) |
| 4 | https://github.com/code4fukui/sound-cc0 | Membeth via Wikimedia Commons (`File:Bienenkorbglocke.1133.Hz.ogg`), packaged by Code for FUKUI | **CC0 1.0 Universal** (repo Unlicense) | 1 | No (appreciated) |
| 5 | https://github.com/Boyquotes/kenney-rpg-audio-for-godot | Kenney RPG Audio (`kenney.nl`), ported by Boyquotes | **CC0 1.0 Universal** | 4 | No (appreciated) |
| 6 | https://github.com/Robj1925/free-sfx-library | Curated CC0 upstream packs (Wyzowl `sfx-kit`, garsipal `redeclipse-ambience`, `lavender-cc0-sounds`, `cabled_mess` via Freesound #349504 / `barty-motion-graphics`) | **CC0 1.0 Universal** | 10 | No (appreciated) |

---

## Required Attributions (CC BY 3.0 / CC BY 4.0)

### 1. VSCO2 Community Edition via `nbrosowsky/tonejs-instruments` (CC BY 3.0)
- **GitHub Repository:** https://github.com/nbrosowsky/tonejs-instruments
- **License File Checked:** https://raw.githubusercontent.com/nbrosowsky/tonejs-instruments/master/LICENSE.md (`SAMPLES RELEASED UNDER CC-BY 3.0`) and `sample-source-info.txt` (`piano - VSO2`, `harp - VSO2`)
- **License:** Creative Commons Attribution 3.0 Unported (https://creativecommons.org/licenses/by/3.0/)
- **Credit Line:**
  > Acoustic piano and concert harp samples from Versilian Community Orchestra 2 (VSCO2 Community Edition, Versilian Studios, http://vis.versilstudios.net/vsco-community.html), redistributed via `nbrosowsky/tonejs-instruments` (https://github.com/nbrosowsky/tonejs-instruments) under CC BY 3.0.
- **Included Files (15):**
  - `piano/C3.mp3`, `piano/D3.mp3`, `piano/E3.mp3`, `piano/G3.mp3`, `piano/A3.mp3`
  - `piano/C4.mp3`, `piano/D4.mp3`, `piano/E4.mp3`, `piano/G4.mp3`, `piano/A4.mp3`, `piano/B4.mp3`, `piano/D5.mp3`
  - `sfx/star_harp_c5.mp3`, `sfx/star_harp_e5.mp3`, `sfx/star_harp_g5.mp3`

### 2. Oculus Audio Pack 1 via `facebookincubator/Meta-open-sound` (CC BY 4.0)
- **GitHub Repository:** https://github.com/facebookincubator/Meta-open-sound
- **License & Attribution Files Checked:**
  - https://raw.githubusercontent.com/facebookincubator/Meta-open-sound/main/corpora/oculus-audio-pack/LICENSE
  - https://raw.githubusercontent.com/facebookincubator/Meta-open-sound/main/corpora/oculus-audio-pack/ATTRIBUTION.md
- **License:** Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/)
- **Verbatim Required Credit Line:**
  > "Oculus Audio Pack 01" by Oculus VR, LLC (https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/), licensed under CC BY 4.0. Files renamed to the UCS naming convention; OGG previews transcoded from the original WAVs.
- **Modifications by the project:** The 17 Ogg previews below were renamed for local use. Each arrow identifies a second file created by transcoding that Ogg preview to MP3 for browser compatibility. Both versions retain the Oculus credit above and are distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Included Files (34):**
  - `sfx/ambience_night_air.ogg` → `sfx/ambience_night_air.mp3` (`AMBForst_Night_LOOP_01.ogg`)
  - `sfx/water_ripple_loop.ogg` → `sfx/water_ripple_loop.mp3` (`WATRLap_WaterLapping_LOOP_01.ogg`)
  - `sfx/paper_scroll_open.ogg` → `sfx/paper_scroll_open.mp3` (`OBJBook_BookOpen_OS_01.ogg`)
  - `sfx/tile_contact.ogg` → `sfx/tile_contact.mp3` Oculus Audio Pack 1 (CERMImpt_CeramicSmallImpact_OS_01.ogg)
  - `sfx/footstep_wood_01.ogg` → `sfx/footstep_wood_01.mp3` Oculus Audio Pack 1 (FEETHmn_ShoeWoodWalk_OS_01.ogg)
  - `sfx/footstep_wood_02.ogg` → `sfx/footstep_wood_02.mp3` Oculus Audio Pack 1 (FEETHmn_ShoeWoodWalk_OS_02.ogg)
  - `sfx/footstep_wood_03.ogg` → `sfx/footstep_wood_03.mp3` Oculus Audio Pack 1 (FEETHmn_ShoeWoodWalk_OS_03.ogg)
  - `sfx/footstep_stone_01.ogg` → `sfx/footstep_stone_01.mp3` (`FEETHmn_ShoeConcreteWalk_OS_01.ogg`)
  - `sfx/footstep_stone_02.ogg` → `sfx/footstep_stone_02.mp3` (`FEETHmn_ShoeConcreteWalk_OS_02.ogg`)
  - `sfx/footstep_stone_03.ogg` → `sfx/footstep_stone_03.mp3` (`FEETHmn_ShoeConcreteWalk_OS_04.ogg`)
  - `sfx/footstep_dirt_01.ogg` → `sfx/footstep_dirt_01.mp3` (`FEETHmn_ShoeDirtWalk_OS_01.ogg`)
  - `sfx/footstep_dirt_02.ogg` → `sfx/footstep_dirt_02.mp3` (`FEETHmn_ShoeDirtWalk_OS_02.ogg`)
  - `sfx/footstep_dirt_03.ogg` → `sfx/footstep_dirt_03.mp3` (`FEETHmn_ShoeDirtWalk_OS_03.ogg`)
  - `sfx/footstep_grass_01.ogg` → `sfx/footstep_grass_01.mp3` (`FEETHmn_ShoeGrassWalk_OS_01.ogg`)
  - `sfx/footstep_grass_02.ogg` → `sfx/footstep_grass_02.mp3` (`FEETHmn_ShoeGrassWalk_OS_02.ogg`)
  - `sfx/star_belltree_up.ogg` → `sfx/star_belltree_up.mp3` (`UIMisc_BelltreeUp_OS_01.ogg`)
  - `sfx/star_belltree_down.ogg` → `sfx/star_belltree_down.mp3` (`UIMisc_BelltreeDown_OS_01.ogg`)

### 3. OLPC Berklee Sound Library via `Tonejs/audio` (CC BY 3.0)
- **GitHub Repository:** https://github.com/Tonejs/audio (`berklee/`)
- **License File Checked:** https://raw.githubusercontent.com/Tonejs/audio/master/berklee/README.md (`Files from the OLPC Berklee Sound Library ... Licensed under CC BY 3.0`)
- **License:** Creative Commons Attribution 3.0 Unported (https://creativecommons.org/licenses/by/3.0/)
- **Credit Line:**
  > Acoustic bell and chime samples from the OLPC Berklee Sound Library (Berklee College of Music, http://wiki.laptop.org/go/Sound_samples), redistributed via `Tonejs/audio` (https://github.com/Tonejs/audio) under CC BY 3.0.
- **Included Files (5):**
  - `sfx/bell_deep_bowl.mp3` (`berklee/bowl_bell.mp3`)
  - `sfx/bell_rope_toll.mp3` (`berklee/bell-rope1.mp3`)
  - `sfx/star_chime_single.mp3` (`berklee/chimes-singlenote.mp3`)
  - `sfx/star_chime_harmonic.mp3` (`berklee/chimesmajthird.mp3`)
  - `sfx/star_chime_shimmer.mp3` (`berklee/chime_1.mp3`)

---

## Public Domain / CC0 1.0 Sources (No Attribution Required, Listed for Provenance)

### 4. `code4fukui/sound-cc0` (CC0 1.0 Universal / Unlicense)
- **GitHub Repository:** https://github.com/code4fukui/sound-cc0
- **License Checked:** `README.md` (CC0 1.0 Universal), `sounds.csv` (`CC0`), `LICENSE` (The Unlicense)
- **Upstream Source:** `File:Bienenkorbglocke.1133.Hz.ogg` by Membeth via Wikimedia Commons (CC0 1.0)
- **Included Files (1):**
  - `sfx/church_bell_bronze.mp3` (MP3 conversion of `bell1.wav`)

### 5. `Boyquotes/kenney-rpg-audio-for-godot` — Kenney RPG Audio (CC0 1.0 Universal)
- **GitHub Repository:** https://github.com/Boyquotes/kenney-rpg-audio-for-godot
- **License Checked:** Repository license `CC0-1.0` (Kenney Assets, https://kenney.nl)
- **Included Files (4):**
  - `sfx/paper_page_flip_01.ogg` → `sfx/paper_page_flip_01.mp3` (`addons/kenney rpg audio/book_flip_1.ogg`)
  - `sfx/canvas_cloth_unroll.ogg` → `sfx/canvas_cloth_unroll.mp3` (`addons/kenney rpg audio/cloth_1.ogg`)

### 6. `Robj1925/free-sfx-library` — Verified CC0 Upstream Packs (CC0 1.0 Universal)
- **GitHub Repository:** https://github.com/Robj1925/free-sfx-library
- **License Checked:** `LICENSE` & `LICENSE-NOTES.md` (every upstream pack license verified CC0 1.0 Universal in `licenses/<source>/`)
- **Included Files (10):**
  - **Wyzowl `sfx-kit`** (https://github.com/wyzowl/sfx-kit, CC0 1.0):
    - `sfx/water_drop_01.wav` (`sounds/sfx-kit/everyday-props/props-drip.wav`)
    - `sfx/paper_slide.wav` (`sounds/sfx-kit/foley/foley-paper-slide.wav`)
  - **Red Eclipse Ambience by garsipal** (https://github.com/orgs/redeclipse/discussions/1347, CC0 1.0):
    - `sfx/wind_soft_loop.ogg` → `sfx/wind_soft_loop.mp3` (`sounds/redeclipse-ambience/eerie_wind.ogg`)
    - `sfx/water_drops_ambience.ogg` → `sfx/water_drops_ambience.mp3` (`sounds/redeclipse-ambience/water_drops.ogg`)
  - **`lavender-cc0-sounds` (`40-cc0-water-splash-slime-sfx`)** (CC0 1.0):
    - `sfx/water_bubble_soft.ogg` → `sfx/water_bubble_soft.mp3` (`sounds/lavender-cc0-sounds/40-cc0-water-splash-slime-sfx/bubble_01.ogg`)
  - **`barty-motion-graphics`** (https://github.com/Barty-Bart/motion-graphics, `cabled_mess` via Freesound https://freesound.org/people/cabled_mess/sounds/349504/, CC0 1.0):
    - `sfx/star_triangle_resonance.ogg` → `sfx/star_triangle_resonance.mp3` (`sounds/barty-motion-graphics/ding/fs-349504-triangle-open-04.ogg`)
