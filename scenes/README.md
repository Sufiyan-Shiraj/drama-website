# Journey Scene Folders (`scenes/`)

Each subfolder corresponds to a drama's `id` or slugified title (e.g. `the-first-frost`, `as-beautiful-as-you`, `pursuit-of-jade`).

Dramas **without** a custom folder automatically receive a default Journey scene using their cover artwork, mood-matched particles, palette, and ambient score.

## Optional customization per drama
- `brief.md` — Mood, lighting, entrance/exit bridges, character blocking, and frame notes.
- `scene.json` — Parallax layers, palette, particles (`snow`, `petals`, `rain`, `embers`, `fireflies`, `none`), optional `music.youtubeId` or local `music.audioSrc`, and `lyrics` path.
- `lyrics/*.lrc` — Timestamped bilingual lines formatted as `[mm:ss.xx] 中文歌词 | English translation`.
