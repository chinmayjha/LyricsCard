<p align="center">
  <a href="https://lyrics.chinmayjha.tech/">
    <img src="./assets/icons/readme-banner.svg" alt="LyricsCard — Music Quote & Lyrics Card Studio" width="100%" />
  </a>
</p>

<p align="center">
  <strong>A fast, zero-watermark studio for Spotify-style and editorial lyrics cards.</strong><br/>
  Search songs or drop Spotify, Apple Music, and YouTube links · Tap-to-pick real lyrics · Auto cover color extraction · Native HTML5 Canvas PNG/JPG export.
</p>

<p align="center">
  <a href="https://lyrics.chinmayjha.tech/"><strong>Open Studio</strong></a> ·
  <a href="#features">Features</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#running-locally">Run Locally</a>
</p>

---

## Features

* **Omni-Search & Platform Link Drop (Zero API Keys)**
  * Search any song or artist—or paste a **Spotify**, **Apple Music**, **YouTube**, or **YouTube Music** link directly into the top search bar.
  * Automatically pulls crisp `600×600` CORS-safe album artwork (via Apple iTunes Search/Lookup) and fetches real lyrics from **LRCLIB**.
* **Effortless Lyrics Workflow**
  * **Tap-to-Select Picker:** Click up to 8 lines directly from the fetched song lyrics to build your card in chronological order.
  * **Smart Paste Cleaner:** One click strips `[Chorus]`, `[Verse 1]`, and `[01:24.10]` LRC timestamps from pasted lyrics.
  * **Spotlight Punchlines:** Highlight your favorite line(s) while softly dimming surrounding lines for an editorial look.
* **5 Studio Templates & 5 Social Aspect Ratios**
  * Switch cleanly between **Classic**, **Frosted Glass**, **Editorial Poster**, **Polaroid Print**, and **Vinyl Sleeve**.
  * Export in **Auto**, **1:1 Square**, **4:5 Instagram Feed**, **9:16 Story / Status**, or **16:9 X / Landscape**.
* **Automatic Cover Color Extraction & Unicode Typography**
  * Sampling the album cover generates 4 WCAG-readable palettes (*Cover Deep*, *Cover Vibrant*, *Cover Studio Dark*, *Cover Soft Light*) automatically.
  * Supports drag-and-drop cover upload, global `Ctrl+V` clipboard image paste, 6 curated font styles (including full **Hindi / Devanagari** support via `Noto Sans Devanagari`), optional playback bar, editorial quote glyph, and adjustable film grain.
* **Pixel-Identical Native Canvas Export (Zero `html2canvas`)**
  * Live preview and `1×` / `2×` / `3×` PNG/JPG exports share a single HTML5 Canvas 2D renderer—no font drift, no clipped corners, no forced watermarks. Includes 1-click **Copy PNG to Clipboard** and mobile **Native Share**.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `/` | Focus Song / Link Omni-Search |
| `Ctrl / Cmd + S` | Export Card (`PNG` / `JPG`) |
| `Ctrl / Cmd + Shift + C` | Copy PNG directly to clipboard |
| `Ctrl / Cmd + V` | Paste album artwork from clipboard |
| `?` | Open Shortcuts & Tips modal |
| `Esc` | Close active modal or search dropdown |

---

## Architecture

* **Zero External JS Libraries:** Pure vanilla JavaScript, CSS3, and HTML5 Canvas 2D—no bundler, no Bootstrap, no `html2canvas`.
* **100% Client-Side Privacy:** Song artwork, uploaded photos, and saved drafts stay in your browser (`localStorage`).
* **Offline-First PWA (`sw.js`):** Pre-caches the studio shell and runtime-caches Google Fonts so manual card creation works offline.

---

## Project Structure

```text
.
├── index.html                   # Instant studio shell, Omni-Search, inspector & SEO
├── 404.html                     # Theme-synced custom error page
├── sw.js                        # Root-scoped offline-first Service Worker
├── robots.txt                   # Search crawler directives
├── sitemap.xml                  # Canonical XML sitemap
├── config/
│   └── manifest.json            # Installable PWA metadata
└── assets/
    ├── css/
    │   └── styles.css           # Dark Charcoal & Studio Paper workbench styles
    ├── js/
    │   ├── presets.js           # 5 templates, 5 ratios, 6 fonts (w/ Devanagari) & samples
    │   ├── search.js            # Spotify/Apple/YouTube link resolver + iTunes + LRCLIB
    │   ├── renderer.js          # Pure Canvas 2D engine, palette extractor & 1×/2×/3× export
    │   └── app.js               # Studio controller, paste/drop cover, auto-save & shortcuts
    └── icons/
        ├── favicon.svg          # Vector brand mark
        ├── favicon.png          # 512x512 PWA / Apple touch icon
        ├── og-image.svg         # Source 1200x630 social preview card
        ├── og-image.png         # Exported Open Graph image
        └── readme-banner.svg    # GitHub hero banner
```

---

## Running Locally

No build step required. Serve the repository root over local HTTP:

```bash
git clone [https://github.com/chinmayjha/lyricscard.git](https://github.com/chinmayjha/lyricscard.git)
cd lyricscard

# Option 1: Python
python3 -m http.server 8080

# Option 2: Node.js
npx serve .
```

Open `http://localhost:8080` in your browser.

---

## License

Released under the [MIT License](./LICENSE).

Built by [Chinmay Jha](https://chinmayjha.tech).