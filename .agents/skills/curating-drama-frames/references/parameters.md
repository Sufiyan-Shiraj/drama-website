# Scoring Parameters, Anchors & Diagnostic Tuning

Every candidate frame receives normalized sub-scores (`0.0` to `1.0`) weighted by `params.json`.

## 1. Visual & Spatial Parameters

| Key | Measures | Purpose |
| :--- | :--- | :--- |
| `sharpness` | Center & rule-of-thirds Laplacian variance | Rejects motion blur and soft camera pans |
| `clean_frame` | Tonal spread + border uniformity | Drops black/white transitions, intro cards, flat solids |
| `lighting` | Dynamic range + localized highlight glow (`P98 - P50`) | Rewards atmospheric contrast (snow lanterns, neon windows) |
| `color_harmony` | HSV saturation balance + warm/cool complementary split + optional `target_hue_deg` bonus | Surfaces genre-aligned color palettes (e.g. cold jade dusk + amber glow) |
| `subtitle_cleanliness` | Absence of crisp high-contrast horizontal text edges in `subtitle_band` | Eliminates burned-in C-drama subtitles |
| `negative_space` | Calm low-edge visual regions in upper / side zones | Ensures breathing room for world typography & vertical Chinese lyrics |
| `pose_calm` | Inverse optical delta across `[t - 0.18s, t + 0.18s]` | Picks steady poised glances and scenery over mid-word speech blur |
| `shot_scale` | Haar subject scale (`establishing_or_duo` / `duo_focus` / `environmental_duo` / `establishing_only`) | Prefers atmospheric wide shots, romantic duos, or medium-wide two-shots showing faces + surroundings |
| `depth_separation` | Sharp center subject variance vs softer peripheral backdrop + foreground parallax suitability | Helps pick frames that separate cleanly into foreground characters + backdrop world layers |

---

## 2. Automatic `suggested_anchors` Output

`curate_frames.py` measures edge quietness & contrast across 6 zones (`upper-left`, `upper-right`, `mid-left`, `mid-right`, `lower-left`, `lower-right`) and emits the best `(x, y)` anchor points in `report.json` so diegetic title, genre tags, and notes in `scenes/<id>/scene.json` can sit cleanly on natural surfaces (sky, wall, cupboard, window ledge) without covering faces.

---

## 3. Diagnostic Iteration Table

Inspect `contact_sheet.jpg` once per round and adjust `params.json`:

| Symptom on contact sheet | Parameter change for next pass |
| :--- | :--- |
| Subtitles appear higher because video has `2.35:1` black bars | Shift `subtitle_band: [0.70, 0.88]`, raise `weights.subtitle_cleanliness` to `2.2–2.5` |
| Snowy night outdoor shots (`The First Frost`) rejected as too dark | Set `min_mean_luma: 18`, keep `weights.lighting: 1.6`, set `target_hue_deg: 205` (cool dusk slate) |
| Golden sunset/office shots (`As Beautiful As You`) look washed | Set `target_hue_deg: 32` (warm amber), raise `weights.color_harmony: 1.8` |
| Static indoors dialogue fills top 12 | Set `prefer_shot_mode: "establishing_or_duo"`, raise `weights.depth_separation: 1.5`, lower `max_per_episode: 2` |
| Awkward blinks / mouth mid-syllable | Run `refine --window-sec 4 --step-sec 0.25` with `weights.pose_calm: 1.8` |
| Blurry close-ups beat environmental two-shots with scenery | Set `prefer_shot_mode: "environmental_duo"`, drop `weights.depth_separation` to `0.2`, raise `weights.sharpness: 1.5`, `weights.shot_scale: 2.8`, `max_mean_luma: 165` |
| Quick edit jumps to adjacent close-up during `refine` | Tighten `--window-sec 1.25` around the wide shot timestamp, or scan `0.4s` frames with face-crop strip to verify open eyes & eye contact |
