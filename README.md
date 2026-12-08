# Drama Ranking

Personal drama ranking catalogue and watch-order database built with **React**, **TypeScript**, **Vite**, **Tailwind CSS**, **Supabase**, and **Tauri 2** (installable PWA + Windows/macOS/Linux desktop app).

Currently implements **Phase 1 (Classic view)**:
- **Ranking gallery** with Sticky Cinema Stage, drag-and-drop ranking (`@dnd-kit`), rich TipTap notes, and full/thumb drama stills.
- **Watch Order table** with resizable/reorderable columns, inline Notion-style multi-select pills, and tags across both views.
- **Filter / Sort / Group / Search** engine supporting nested `AND` / `OR` filter groups and instant client-side filtering.
- **Jade** (dark emerald-teal) and **Matcha** (light sage-cream) palettes with View Transitions cross-dissolve (`src/hooks/useTheme.ts`, `src/styles/theme.css`).
- **Owner-gated editing** via Google OAuth (`Supabase Auth` + PostgreSQL RLS): public visitors see a clean read-only gallery/table without admin clutter, while the signed-in owner can edit records, reorder ranks, upload covers/banners, and manage options/properties.
- **Offline support & portability**: PWA Service Worker + IndexedDB snapshot (`web`) and SQLite cache (`Tauri`), plus CSV, JSON, ZIP media backup, and Notion CSV import/export.
- **Desktop Settings & Self-Updater**: `/settings` (`Ctrl+,` or `Ctrl+Shift+S`) and `/login` (`Ctrl+Shift+L`) with deep-link OAuth (`dramaranking://auth/callback`) and signed in-app desktop updates.

---

## Tech Stack

- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, `@tiptap/react`, `@dnd-kit/*`, `@tanstack/react-virtual`, `lucide-react`
- **Backend / Data:** Supabase (PostgreSQL, Row Level Security, Auth PKCE, Storage `media` bucket)
- **Desktop Wrapper:** Tauri 2 + Rust (`src-tauri/`) with `rusqlite` offline cache, `image` WebP thumbnailer, native file dialogs, deep-link handler, `tauri-plugin-updater`, and `tauri-plugin-process`

---

## Quick Start

### 1. Environment variables
Copy `.env.example` to `.env` and fill in your Supabase project values:

```bash
cp .env.example .env
```

> `vite.config.ts` reads `VITE_*` and `NEXT_PUBLIC_*` prefixes and embeds the owner email from `VITE_OWNER_EMAIL` or `ADMIN_EMAILS` into `__OWNER_EMAIL__`. Never commit `.env`.

### 2. Database schema & seed
1. Run `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL editor (creates tables, RLS policies, and storage setup).
2. Add your Google OAuth provider in Supabase Authentication and whitelist redirect URLs:
   - Web local/prod URLs (e.g. `http://localhost:5173`)
   - Desktop deep link: `dramaranking://auth/callback`
3. Install dependencies and seed initial dramas/media:

```bash
npm install
npm run seed
```

### 3. Run locally

```bash
# Web / PWA dev server (http://localhost:5173)
npm run dev

# Desktop app (Vite + Rust/Tauri dev window)
npm run tauri dev
```

### 4. Typecheck & build

```bash
npm run typecheck
npm run build
```

---

## Keyboard Shortcuts

- `/` — Focus search bar
- `Ctrl+,` or `Ctrl+Shift+S` — Open **Settings** (`/settings`)
- `Ctrl+Shift+L` — Open **Owner Login** (`/login`)

---

## Project Layout

```text
.
├── .github/workflows/release.yml   # Tagged Tauri desktop builds + updater latest.json feed
├── assets/                         # Hero banner source imagery
├── public/                         # PWA icons and manifest assets
├── seed/                           # Initial Notion export (dramas.json), covers, and seed.mjs
├── src/
│   ├── components/                 # RankingGallery, WatchOrderTable, HeroBanner, ViewToolbar, modals
│   ├── hooks/                      # useAuth, useDramaStore, useTheme
│   ├── lib/                        # Supabase client, colors, formatters, viewEngine, exportImport
│   ├── pages/                      # HomePage, DramaDetailPage, LoginPage, SettingsPage
│   ├── platform/                   # Web (IndexedDB/Canvas) and Tauri (SQLite/Rust) adapters
│   └── state/updates.ts            # Desktop updater state store (check, download progress, relaunch)
├── src-tauri/                      # Rust Tauri backend (see src-tauri/README.md)
└── supabase/migrations/            # PostgreSQL schema and owner RLS policies
```

See [src-tauri/README.md](src-tauri/README.md) for desktop internals and signed auto-updater setup.
