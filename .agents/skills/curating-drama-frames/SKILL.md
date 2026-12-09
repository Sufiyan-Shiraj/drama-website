---
name: curating-drama-frames
description: >-
  Use when extracting, scoring, or iteratively curating the best cinematography
  still frames from local C-drama video folders using drama genres/tags,
  low-token web research, ffmpeg/OpenCV depth & anchor detection, and
  self-updating parameter presets for 3D Journey scenes.
metadata:
  category: technique
  triggers: drama frames, cdrama, ffmpeg, curate frames, first frost, journey scene
---

# Curating Drama Frames

## Overview

Finds genuine, iconic, emotionally resonant stills from local C-drama video files while using **minimal LLM tokens** and **continuously updating its own parameters and learnings** across runs.

Combines three signals:
1. **Metadata + Fan Lore (`genres`, `tags`, quick online search)** — know *what visual moments people remember* before opening a single video.
2. **Zero-Token Local Computer Vision (`scripts/curate_frames.py`)** — scans target episodes cleanly with FFmpeg + OpenCV (`4x3` dense contact sheets, subtitle rejection, depth separation, spatial surface anchor coordinates).
3. **Self-Updating Skill Memory (`references/learnings.md` + `examples/`)** — records proven fixes and saves tuned presets so each drama starts smarter than the last.

## Token Discipline (Critical)

- **Max 1–2 concise web searches** per drama — extract iconic non-spoiler visual beats & episode ranges, never scrape walls of text.
- **Inspect dense `contact_sheet.jpg` grids (`read_file`), NOT individual candidate files**, during Rounds 1–2 (1 image read = 12 candidates).
- **Inspect full-res individual PNG exports ONLY** for final 2–4 candidates to verify expressions, subtle subtitles, and real 3D anchor surfaces (cupboard, wall, glass window, snow slope, sky).
- **Keep learning notes compact** (bullet metrics, not long essays).

## Iterative Workflow

### 1. Gather Context & Web Cues (Low Token)
- Read the drama's `genres`, `tags`, `note`, and `cast` from [seed/dramas.json](../../../../seed/dramas.json) (or Supabase).
- Check [references/learnings.md](references/learnings.md) for existing genre/aspect lessons before setting parameters.
- Run **1–2 targeted web searches** (`"<Title> iconic cinematography scenes episodes"`) to identify memorable spoiler-free visual beats (e.g., snow snowfall reunion, neon diner glass, bridge golden hour) and narrow down which episodes contain them.
- If the local files are `.mkv` (or contain embedded soft subtitles via `ffprobe`), grep the embedded English/Chinese SRT tracks with `ffmpeg -map 0:s:0 -f srt pipe:1` to pinpoint exact scene timestamps (e.g. noodle shop, rain, confession) at zero image-token cost.

### 2. Round 1 — Targeted Coarse Scan
Point `--episodes` at the episodes flagged in Step 1 (or sample `step-sec 18` if scanning full folders):

```powershell
python .agents/skills/curating-drama-frames/scripts/curate_frames.py scan `
  --input-dir "<CDramaFolder>" `
  --episodes "01,03,07,14,19" `
  --params ".agents/skills/curating-drama-frames/examples/first_frost_params.json" `
  --out-dir "<ScratchDir>/round1"
```

- Open `<ScratchDir>/round1/contact_sheet.jpg` with `read_file` and check `report.json` (`suggested_anchors`, `depth_separation`, metric breakdowns).
- Diagnose concrete flaws (subtitles slipping past threshold, dark snow frames underrated, faces obscured, tight claustrophobic framing).

### 3. Iterate Parameters & Refine (`±4s @ 0.25s`)
- Update `params_r2.json` using [references/parameters.md](references/parameters.md) and re-run `scan` into `<ScratchDir>/round2`.
- Inspect `<ScratchDir>/round2/contact_sheet.jpg` once to confirm real improvement.
- Run `refine` on the top 4–8 winners to pull crisp sub-second stills (`ffmpeg` lossless PNGs + `refine_sheet.jpg`):

```powershell
python .agents/skills/curating-drama-frames/scripts/curate_frames.py refine `
  --report "<ScratchDir>/round2/report.json" `
  --top 6 `
  --out-dir "<ScratchDir>/refined"
```

### 4. Output Real Assets + Spatial Anchors + OST Sync for Journey View
- Use `read_file` on the top 2–4 lossless `refined/exports/*.png` frames (and verify eyes-open eye contact / expressions via a `0.4s` face-crop strip when selecting subtle dialogue beats).
- Map real character depth layers (extracted cutout or soft-depth plane — never cartoon vector figures; keep seated/reflective tabletop compositions intact so reflections stay aligned) and pick borderless spatial `worldObjects` anchor `(x, y, z)` positions on real surfaces in the shot (wall, window frame, table reflection, sky) using `suggested_anchors` from `refined_report.json` while keeping clear of `LyricsRail` margins (`x <= 84%`, `y <= 78%`).
- Sync the drama's OST (`youtubeId` verified embeddable + matching track length via `oembed`, paired with full bilingual `.lrc` timestamps in `scenes/<id>/lyrics/`).

### 5. Self-Update the Skill (Mandatory After Every Run)
Every curation session MUST fold back what worked:
1. Save winning parameters if a new genre/visual style succeeded:
   ```powershell
   python .agents/skills/curating-drama-frames/scripts/curate_frames.py save-preset `
     --params "<ScratchDir>/params_r2.json" `
     --name "<drama-or-mood>-preset"
   ```
2. Append **3–5 crisp bullet points** to [references/learnings.md](references/learnings.md) recording: drama/genre, subtitle band / exposure insights, what parameter change lifted visual quality, and anchor-surface takeaways.

## References & Files
- [references/parameters.md](references/parameters.md) — Scoring rubric, spatial anchor detection, diagnostic fixes.
- [references/learnings.md](references/learnings.md) — Living log updated automatically after curation sessions.
- [examples/first_frost_params.json](examples/first_frost_params.json) — Starting preset for winter moody romance.
- [scripts/curate_frames.py](scripts/curate_frames.py) — Episode filter, multi-parameter CV scorer, anchor finder, contact sheet & preset CLI.
