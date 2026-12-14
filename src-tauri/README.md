# Drama Ranking — Desktop Shell (`src-tauri`)

Tauri 2 + Rust wrapper around the React frontend for native desktop offline caching, file dialogs, image thumbnails, OAuth deep linking, and signed self-updates.

## Rust Modules

- `src/lib.rs` — App bootstrap, deep-link listener (`dramaranking://`), single-instance handoff (`PendingDeepLink`), `updates_on` flag check, and command registration.
- `src/cache.rs` — Local SQLite snapshot (`drama_cache.db` in app data dir) exposed via `load_cached_dataset` and `save_cached_dataset`.
- `src/files.rs` — Native open/save dialogs (`open_file_dialog`, `save_file_dialog`) using `tauri-plugin-dialog`.
- `src/images.rs` — Native cover decoder (`jpeg`, `png`, `webp`) resizing to 640px wide WebP thumbnails (`process_cover_thumbnail`).
- `src/main.rs` — Windows/desktop entry point calling `drama_ranking_lib::run()`.

## Development

```bash
npm run tauri dev
```

Prerequisites on Windows:
- Rust toolchain (`rustc` / `cargo` via `rustup`, target `x86_64-pc-windows-msvc`)
- Visual Studio C++ Build Tools + Windows 10/11 SDK
- Edge WebView2 Runtime

## How Self-Updates & Signing Keypairs Work

`drama-ranking` uses **`tauri-plugin-updater`** + **`tauri-plugin-process`** (following the pattern in `.github/workflows/release.yml` and `src/state/updates.ts`):

1. **Why a keypair is needed:** Tauri refuses to install unsigned updates to protect users from tampered binaries.
2. **Generate a keypair once** (keep the private key secret; never commit it):

   ```bash
   npx tauri signer generate -w ~/.tauri/drama-ranking.key
   ```

   This prints:
   - A **public key** (`pubkey`) safe to store in config/GitHub variables
   - A **private key** + optional **password** for signing releases

3. **Add GitHub repository settings** (Settings → Secrets and variables → Actions):
   - **Variable:** `DRAMA_UPDATER_PUBKEY` = your generated public key string
   - **Variable (optional):** `DRAMA_UPDATES_URL` (defaults automatically to `https://github.com/<owner>/<repo>/releases/download/updater/latest.json`)
   - **Secret:** `TAURI_SIGNING_PRIVATE_KEY` = contents of `drama-ranking.key`
   - **Secret (if you set a password):** `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`

4. **Dev vs Release behavior:**
   - Local `npm run tauri dev` builds omit `plugins.updater.pubkey`, so `updates_on` returns `false` and **Settings → Desktop Updates** cleanly notes that self-updates are inactive on unsigned dev builds.
   - Pushing a git tag like `v0.1.1` triggers `.github/workflows/release.yml`, injects `src-tauri/tauri.updates.conf.json` with `DRAMA_UPDATER_PUBKEY`, builds & signs the installer + `.sig` + `latest.json`, and uploads `latest.json` to the `updater` release feed.
   - Installed release builds click **Check for updates** → **Update & restart** (or accept the popup) to download, verify the signature, install, and relaunch into the new version.

## Android APK Self-Updates & Signing

Android builds cannot use `tauri-plugin-updater` (desktop-only), so on Android (`os === "android"`):
- **Settings → App Updates** and `UpdatePromptModal` check `https://api.github.com/repos/Sufiyan-Shiraj/drama-website/releases/latest` (with CDN fallback to `updater/latest.json`) against the installed app version.
- When a newer tagged GitHub Release attaches a signed `.apk` asset matching the device ABI (e.g. `Drama-Ranking-0.1.1-arm64.apk`), tapping **Download & install** streams the APK in-app via `DramaAndroidBridge` in `MainActivity.kt`, requests `REQUEST_INSTALL_PACKAGES` if needed, and launches Android's Package Installer via `FileProvider`.
- **Local automatic signing:** Copy `src-tauri/gen/android/keystore.properties.example` to `src-tauri/gen/android/keystore.properties` (gitignored) and fill in your keystore path, alias, and passwords; `app/build.gradle.kts` will automatically sign `npx tauri android build --apk --target aarch64`.
- **GitHub Actions CI signing:** Add `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD` in repository Actions Secrets so `.github/workflows/release.yml` automatically builds and attaches the signed `.apk` to tagged releases.
- Make sure future Android APKs uploaded to GitHub Releases are signed with the same Android keystore so Android allows upgrading in place.
