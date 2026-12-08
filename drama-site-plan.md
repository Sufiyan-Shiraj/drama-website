# Drama Ranking Website: Build Plan for Antigravity

A personal website for ranking and exploring dramas. Two views over one shared dataset.

**The list is ever-expanding.** About 35 dramas are finished today, but the collection also holds a growing watchlist (dramas still to watch), and both will keep growing. Nothing in the design may assume a fixed or small number of dramas.

**Build order: Phase 1 (Classic view) first. Phase 2 (Journey view) only after Phase 1 is solid.**

---

## Files in this package

- `drama-site-plan.md`: this plan.
- `seed/dramas.json`: seed data for the database (dramas plus the full option lists with colors and order).
- `seed/images/`: 33 cover images, referenced by each drama's `cover` field (`images/<id>.<ext>`).
- `assets/banner.jpg`: the page banner, 1500 x 600.
- `reference/`: screenshots of the current Notion setup (ranking page, card gallery, a drama's page, the watch-order table). Match this layout and these properties.

## Core principles

- **A real database, editable on the site.** All drama data (properties, notes, option lists, ranking order, saved views, cover images) lives in a hosted database and is edited directly on the website. Notion is no longer where dramas are added; a Notion import stays available.
- **Stack (chosen by the owner):** Tauri 2 with a Rust backend and a React frontend (Vite, TypeScript). Hosted data, login and image storage come from Supabase (Postgres, Auth, Storage, row-level security), which has a free tier and means no server to run. Supabase is what lets the public website and the app share one database.
- **Public site, owner-only editing.** Anyone can view the site without signing in, like the current public Notion page. Only the owner can edit. There is no login button or link anywhere on the public site: the owner opens `/login` directly and signs in with Google (Supabase Auth, Google provider). Writes are allowed only for the owner's own Google email address, set as a single allowed email in the database rules. Any other Google account that finds `/login` is signed straight back out and can change nothing. Edit controls (add, edit, delete, drag to reorder, manage options, change cover) appear only after the owner signs in.
- **One source of truth.** Classic and Journey views read the same database, so they never drift apart.
- **Journey scenes stay as files in the repo**, one folder per drama keyed by the drama's id, because they are hand-made (art, audio, lyrics, scene config). A drama with no scene folder gets the default scene.
- **One React codebase, two targets.**
  - **Public website:** the React app built as a normal static site, hosted anywhere, so anyone can view it with nothing to install. It is also an installable PWA (manifest, service worker, offline browsing) so phones can add it to the home screen. Touch-friendly, mobile-first layout.
  - **Tauri 2 app:** the same React frontend wrapped by Tauri, with a Rust backend, for the owner. Targets: **desktop (Windows, macOS, Linux) and mobile (Android, iOS), all supported.** Build and design for every platform from the start, so nothing is Android-only or desktop-only. Building the macOS and iOS apps needs a Mac with Xcode, and publishing on iOS needs an Apple developer account.
  - Both targets read and write the same Supabase database, so an edit shows up everywhere.
  - Keep the React code platform-neutral. Native features go through one small adapter module with a web implementation and a Tauri implementation, so the web build never breaks.
- **What the Rust side does (Tauri app only):**
  - Local SQLite cache of the data and images for offline use, refreshed from Supabase when online. Offline browsing is required; queued offline edits that sync later are optional.
  - CSV export, JSON backup and Notion CSV import parsing, with native open and save dialogs.
  - Cover image processing: decode jpg, png, webp and avif, and generate thumbnails.
  - Google sign-in through the system browser with a deep link back into the app (OAuth with PKCE), then the same single-owner email rule.
  - Anything the web build also needs (sorting, filtering, search, grouping) stays in TypeScript, not Rust.
- **Works on desktop and mobile** screen sizes in both targets.

---

## Phase 1: Classic view (Notion replacement)

A faithful port of the existing Notion database called "Drama Ranking", with a few improvements listed below. Real data is supplied with this plan: `dramas.json` (33 dramas) and `images/` (33 cover images), converted from the Notion export. Use them as the seed data.

**Page header:** title "Drama Ranking" with the banner image kept (the banner can be changed from the page). No profile picture.

### Data model (mirrors the Notion properties exactly)

| JSON key | Notion name | Type | Notes |
|---|---|---|---|
| `title` | Name | text | |
| `type` | Type | single-select | T-Drama, K-Drama, C-Drama |
| `rating` | Rating | number | 0 to 10, one decimal, shown with a progress ring like Notion. Optional (unwatched dramas have none) |
| `genres` | Genres | multi-select | colored tags |
| `tags` | Tags | multi-select | colored tags |
| `cast` | Cast | multi-select | colored tags, about 53 names today |
| `director` | Director | text | comma-separated names |
| `writer` | Writer | text | comma-separated names |
| `releaseDate` | Release Date | date | stored as `YYYY-MM-DD`, shown like "September 19, 2020" |
| `totalEpisodes` | Total Episodes | **text** | must stay text: some values are "24+3" and "40+1" |
| `whereToWatch` | Where to Watch | multi-select | |
| `clickToWatch` | Click to Watch | URL | |
| `releaseStatus` | Release Status | status | grouped options: Upcoming (to-do), On-going (in progress), Finished Aired (complete) |
| `watchStatus` | Watch Status | single-select | Dropped, Not Started, In Progress, Finished |
| `availableInDramaKey` | Available in DramaKey | checkbox | |
| `watchOrder` | Watch Order | number | optional; 1 is the first drama watched |
| `note` | Note | short rich text | bold and links supported |
| `cover` | page cover / image | image path | one image used for both the card and the detail page |

**Database tables:**

- `dramas`: one row per drama, with the fields above plus `rank_position` (a sortable position, empty for unranked dramas). Multi-select values can be text arrays or join tables.
- `options`: managed option lists (property, label, color, sort order).
- `properties`: definitions of custom properties added later.
- `views`: saved views (layout, filters, sorts, grouping, visible properties and their order) stored as JSON.
- `settings`: banner image and other site-wide settings.

### Property types and managed options

- Select, multi-select and status properties draw from a **defined set of options**, so nothing is retyped. In the edit form the picker lists existing options and allows creating a new one on the spot.
- A **manage options** screen per property: add, rename, recolor, reorder, delete. Renaming updates every drama that uses the option. Deleting asks first and removes it from all dramas.
- Option colors use the Notion palette (default, gray, brown, orange, yellow, green, blue, purple, pink, red). `dramas.json` already carries each option's name, color and order (read from the owner's Notion screenshots, so a few colors may be slightly off). Options marked `colorGuessed` had no screenshot and got an automatic color. Colors stay editable, and new options get an automatic color. Status options keep their groups (to-do, in progress, complete).
- **Add a property** like Notion does, with types: text, number, select, multi-select, date, checkbox, URL, status. Properties can be renamed, reordered, hidden, and deleted.

### Views

Two main views as tabs (as in Notion), plus the ability to create more:

1. **Ranking** (card gallery), grouped by Watch Status with collapsible group headers (today "Finished" and "Not Started"), sorted by rank.
2. **Watch Order** (table), sorted by Watch Order, with columns Name, Genres, Rating, Release Date, Total Episodes, Where to Watch, Director, Writer, Click to Watch, and the rest.

Every view saves its own layout (gallery or table), filters, sorts, grouping, visible properties, and property order. Saved views can be created, renamed, duplicated, and deleted.

### Card gallery settings

- **Card image = the drama's cover image.** (In Notion the cover does not show on cards. Here it must, so adding a cover also sets the card image.) Settings: image fit (crop or contain) and card size (small, medium, large).
- **Choose which properties appear on cards and in what order**, per view, by toggling and dragging. Default for Ranking: title, rating ring, type, cast, genres, tags, total episodes, Available in DramaKey, note.
- Optional rank badge (#1, #2, ...) on each card in the Ranking view.
- The note shows as rendered rich text (clickable links), clamped to two lines.

### Table view settings

Show/hide, reorder and resize columns; click a header to sort; toggle wrapping of long cells; keep the title column fixed while scrolling sideways.

### Sorting, filtering, searching, grouping

All of these work on **every property**:

- **Sort:** multi-level, ascending or descending.
- **Filter:** operators that match the property type: text contains / is / is empty; number =, >, <, between; select is / is not / is any of; multi-select contains any / contains all / does not contain; date before / after / between; checkbox is checked / not checked; empty / not empty. Filters can be grouped with AND / OR.
- **Search:** one box that searches across all text fields, including cast and notes.
- **Group by** any select, multi-select, status, or checkbox property.

### Detail page

Opens as a side panel or a full page. It shows the cover at the top (change or reposition it), then all properties in an editable list (icon, label, value, as in Notion). Every field edits in place and saves automatically.

### Rich text (notes)

- Formatting: bold, italic, underline, strikethrough, inline code, bullet lists.
- **Links:** select a word or a whole sentence, press Ctrl/Cmd+K or use the toolbar link button, paste a URL. Clicking the linked text opens the URL in a new tab. Links can be edited or removed. Pasted URLs become links automatically. (One note in the data already contains a bare URL.)
- Suggested editor: TipTap (ProseMirror). Store the note as TipTap JSON or as Markdown.

### Images

- **Add or change a cover** from an upload or a URL. Supported formats: jpg, png, webp, avif (the supplied data already includes 5 avif files).
- Uploads go to the database's file storage. Generate smaller thumbnails for cards and load images lazily.
- The banner (`assets/banner.jpg`, 1500 x 600) is also replaceable and is stored in `settings`.

### Database, login, import and export

- **Editing:** every change on the site (properties, notes, option lists, covers, rank order, views) saves to the database automatically and shows up on every device.
- **Login:** see Core principles. Enforce it with a row-level security policy that checks the signed-in user's email equals the owner email, not just by hiding buttons. Visitors read only.
- **First-time load:** a seed script loads the attached `dramas.json` and images into the database (creates option lists, inserts dramas, uploads covers, sets rank positions).
- **Export to CSV:** choose all dramas or only the current filtered view, and visible columns or all columns. Multi-values are joined with ", ". Use the same column headers as the Notion CSV so the file round-trips into Notion.
- **Export JSON backup** (with an images zip) as a one-click "Export everything", and an import for restoring it.
- **Import a Notion export** (the CSV, or the whole zip): merge by title. Update existing dramas, add new ones, never delete. Show a preview of what will be added and changed before applying.

### Scalability requirements

- **The list keeps growing:** it holds both watched and to-watch dramas, and both will keep growing. Nothing may assume a fixed or small count.
- **Rank survives growth:** rank is a stored position (a fractional order key), so inserting a drama at #12 or dragging one to a new spot never requires rewriting every row. Rank can be changed by dragging in the Ranking view. Unrated dramas are unranked and sit in the Not Started group.
- **Adding a drama is one small action** (one form submit or one new record). Adding the 200th is as easy as the 34th.
- **Performance:** paginated or virtualized rows and cards, fast search and filters with hundreds of entries, lazy-loaded images (with generated thumbnails for cards).
- **Data layout:** one row per drama with a stable `id` (slug). Scene data, audio and lyrics stay in the repo, not in the database.
- **Migrations:** use versioned SQL migrations so fields can be added later without breaking existing data, exports or imports.
- **Imports are additive** and never wipe existing data.

### Seed data (attached)

- `dramas.json` (seed file for the database): 33 dramas (30 Finished, 3 Not Started; 30 rated). The `options` block holds the full Notion option lists, including options no drama uses yet: 3 types, 29 genres, 22 tags, 53 cast names, 8 streaming platforms, 3 release statuses, 4 watch statuses.
- `drama-images.zip`: 33 cover images, `images/<id>.<ext>`, referenced by each drama's `cover`.
- One empty row and one template page in Notion were skipped.
- The Notion Review section was dropped; it is not needed.
- `rankOrder` (loaded into the database as each drama's rank position) was seeded by rating, highest first. Dramas with equal ratings were ordered by their position in the Ranking screenshots, then by watch order, so the order among ties may need adjusting by dragging.

### Phase 1 done when

- The public website works as an installable PWA with offline browsing, and the Tauri app builds and runs on desktop (Windows, macOS, Linux) and mobile (Android, iOS), with Google sign-in working on every target.
- Every Notion property exists, displays correctly, and keeps the same value types (including text episode counts like "24+3").
- Ranking (cards) and Watch Order (table) views reproduce the Notion layout, and new views can be created.
- Card properties are selectable and orderable, and the cover image is the card image.
- Sort, filter, search, and group work on every property.
- Select, multi-select and status options are managed in one place and picked from a list.
- Notes support bold and links on selected text.
- The owner can log in and edit everything, edits persist across devices, and visitors see a read-only site.
- CSV and JSON export work, a Notion export imports without losing data, and the round trip is lossless.

---

## Phase 2: Journey view

A scroll-driven, cinematic way to move through the dramas. Not a 3D world: a 2.5D parallax film strip.

### Experience

- A **Start button** enters the journey (also unlocks audio, since browsers block autoplay).
- Each drama is its own **scene** with its own look, particles, color overlay, and soundtrack.
- **One frame per drama by default:** a single composed hero shot with the characters, setting, palette, particles, soundtrack, and the drama's data. Scrolling moves from one drama's frame to the next through the entrance and exit bridges.
- **Extra frames are optional and can be added later**, one drama at a time, whenever the owner knows good spoiler-free moments (up to 5 or 6, where characters start apart and come together). The number of frames per drama is flexible, from 1 to 6, and nothing else in the design depends on it.
- **Data shown in frames:** rank, title, short note, genres and tags (on the opening frame, clickable), cast (on a later frame). Director, writers, and other detail fields stay in Classic view only.

### Parallax and mouse movement

- Each frame is drawn about 10% larger than the viewport, so roughly 80-90% is visible and about 5% of margin exists on every side.
- Mouse movement shifts layers at different speeds (foreground more, background less) to give depth.
- Layers per frame: background, midground, characters (transparent cutouts), foreground particles.
- On mobile, use slow auto-drift or device tilt instead of mouse.

### Ordering

The journey order is switchable at any time, with a small control on screen ("Order: Ranking | Genre: All"):

- Ranking, best to worst (**default**)
- Ranking, worst to best
- Viewing order (starts with When I Fly Towards You)
- Reverse viewing order
- Genre filter, combined with any order. Clicking a genre tag in a scene restarts the journey through only that genre.

Because any drama can follow any other, scenes must not depend on their neighbors.

**Scaling the journey:** Only watched (ranked) dramas appear in the journey by default; the watchlist can be added with a toggle. With a long list, the journey must load scenes lazily (only the current scene plus the next one or two), unload scenes it has passed, and offer a "jump to" menu or rank slider so nobody has to scroll through 100 dramas to reach #80.

### Entrances and exits (bridge states)

Every scene has an **entrance** and an **exit**. Each one starts from or ends in a shared **bridge state**: white-out, black, mist, or golden light.

- Exit: the scene dissolves into its bridge state.
- Entrance: the scene emerges from a bridge state.
- If an exit bridge and the next entrance bridge don't match, use a quick cross-dissolve.

Example, Pursuit of Jade: the entrance is a heavy blizzard white-out that thins to reveal the male lead buried in snow as the female lead finds him. The exit is snow drifting back across the frame until everything is white.

### Audio

- One soundtrack per drama, crossfaded between scenes.
- Global mute toggle.
- Note: the songs are copyrighted and the site is public, so prefer embedding (for example from YouTube) over hosting the audio files. Crossfading is harder with embeds, so expect simpler fades.

### Lyrics

- Chinese lyrics displayed vertically (`writing-mode: vertical-rl`) on the left or right edge, with the English translation alongside.
- Time-synced per song using a small LRC-style file written per drama. Scraping subtitles is optional and only worth it for select dramas.

### Scene data (one folder per drama in the repo, keyed by drama id)

Drama details (title, rank, genres, cast, notes) come from the database. The scene config below lives in `scenes/<drama-id>/scene.json` next to that drama's art, audio and lyrics.

```json
{
  "scene": {
    "palette": ["#..", "#.."],
    "particles": "snow",
    "overlay": { "color": "#2a4a7a", "opacity": 0.25 },
    "music": "audio/pursuit-of-jade.mp3",
    "lyrics": "lyrics/pursuit-of-jade.lrc",
    "entrance": { "effect": "blizzard-whiteout", "bridge": "white" },
    "exit": { "effect": "snow-burial", "bridge": "white" },
    "frames": [
      { "layers": [], "characters": [], "dataShown": ["rank", "title", "genres"] }
    ]
  }
}
```

### Suggested technology

- GSAP ScrollTrigger for scroll-linked animation.
- Canvas layer for particles (snow, petals, embers, fireflies).
- CSS blend modes for color overlays.
- Web Audio or HTML audio for crossfades.

### How scenes get made (scene briefs)

Do **not** hand Antigravity whole dramas. One drama is roughly 16 to 27 hours of video (24 to 40 episodes of about 40 minutes), which is not practical to process. Even if it could, "the best moments" and "no major spoilers" are judgment calls that only the owner can make, and the scene still needs designed art (cutouts, backgrounds), not raw video frames.

Instead, the owner fills in a short **scene brief** per drama (about 10 minutes, since the owner already knows the story) and Antigravity builds the scene from it, one drama at a time, with the owner reviewing each before the next.

A brief with only the hero frame is enough to start. Scene brief template (save as `scenes/<drama-id>/brief.md`):

```
Drama / id:
Mood in three words:
Setting, season, time of day, color palette:
Weather / particles (snow, petals, rain, embers, fireflies, none):
Soundtrack: song title, artist, source link or file
Characters: name, one-line look (hair, costume), reference image file
Entrance: bridge (white / black / mist / gold) and what we see
Hero frame: one or two lines on where each character stands and what the shot shows
Extra frames (optional, add later): one spoiler-free line each, up to 5 more
Exit: bridge and what we see
Data shown on the hero frame (rank, title, genres, tags, cast, note)
```

Optional helpers:

- Give a few posters or stills per drama as **visual reference only** for color and mood; final art follows the copyright note below.
- Subtitle files (`.srt`, plain text) can be given to Antigravity to suggest candidate beats or to help with lyrics timing. These are suggestions only; the owner picks the final frames.

### Content strategy

Per-drama art is the biggest time cost, and the list keeps growing, so custom scenes can never be required. Build **2-3 fully polished scenes first** (First Frost, As Beautiful as You, Pursuit of Jade) and give every other drama an auto-generated default scene (title card, palette, particles) until it gets the full treatment. A new drama should appear in the journey the moment it is added to the data, even without custom art; the default scene can use the drama's existing cover image as its backdrop. Official stills are copyrighted; use self-made cutouts, illustrated versions, or silhouettes.

### Phase 2 done when

- Start button, scroll journey, and order switcher work.
- Three polished scenes transition into each other in any order without breaking.
- Mute, lyrics, particles, and mouse parallax work on desktop; auto-drift or tilt on mobile.
- Dramas without custom scenes still appear using the default scene.

---

## Open items

- App icon for the home screen and the Tauri app (a placeholder is used until then).
- Build machines: macOS and iOS builds need a Mac, and Android builds need Android Studio. Confirm what is available, and build the other targets first if there is no Mac yet.
- Confirm the order of dramas with equal ratings (drag to fix in the Ranking view).
- The owner's Gmail address for the single-owner allow-list.
- Copyright on a public site: embed audio rather than host it, and use official stills sparingly (the Notion page already shows posters publicly, but a public site makes the choice visible).
