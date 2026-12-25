/**
 * ==========================================================================
 * LYRICSCARD — Templates, Aspect Ratios, Typography, Palettes & Samples
 * ==========================================================================
 */

(() => {
  "use strict";

  window.LyricsCard = window.LyricsCard || {};

  // ------------------------------------------------------------------------
  // 1. STORAGE & CONFIG CONSTANTS
  // ------------------------------------------------------------------------
  const CONFIG = {
    stateStorageKey: "lyricscard_state_v2",
    workspaceStorageKey: "lyricscard_workspace_v2",
    brandCredit: "lyrics.chinmayjha.tech",
    maxPickedLines: 8,
  };

  // ------------------------------------------------------------------------
  // 2. PROCEDURAL VECTOR COVER GENERATOR (Zero External Hotlinks / CORS-Free)
  // ------------------------------------------------------------------------
  function createArtworkDataUrl({
    bg1 = "#1e293b",
    bg2 = "#0f172a",
    accent = "#38bdf8",
    accent2 = "#f59e0b",
    motif = "orb",
  } = {}) {
    let shapes = "";
    if (motif === "vinyl") {
      shapes = `
        <circle cx="300" cy="300" r="210" fill="#111215" stroke="${accent}" stroke-opacity="0.35" stroke-width="4"/>
        <circle cx="300" cy="300" r="150" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="2"/>
        <circle cx="300" cy="300" r="108" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="2"/>
        <circle cx="300" cy="300" r="68" fill="${accent}"/>
        <circle cx="300" cy="300" r="16" fill="#111215"/>
      `;
    } else if (motif === "dusk") {
      shapes = `
        <circle cx="300" cy="250" r="138" fill="${accent}"/>
        <rect x="0" y="340" width="600" height="260" fill="${bg2}" fill-opacity="0.72"/>
        <rect x="110" y="378" width="380" height="10" rx="5" fill="${accent}" fill-opacity="0.45"/>
        <rect x="165" y="408" width="270" height="8" rx="4" fill="${accent2}" fill-opacity="0.35"/>
        <rect x="215" y="436" width="170" height="6" rx="3" fill="${accent}" fill-opacity="0.25"/>
      `;
    } else if (motif === "minimal") {
      shapes = `
        <rect x="86" y="86" width="428" height="428" rx="28" fill="none" stroke="${accent}" stroke-opacity="0.4" stroke-width="4"/>
        <circle cx="240" cy="270" r="130" fill="${accent}" fill-opacity="0.75"/>
        <circle cx="360" cy="340" r="110" fill="${accent2}" fill-opacity="0.65"/>
      `;
    } else {
      shapes = `
        <circle cx="190" cy="210" r="185" fill="${accent}" fill-opacity="0.72"/>
        <circle cx="425" cy="395" r="200" fill="${accent2}" fill-opacity="0.64"/>
        <circle cx="300" cy="300" r="95" fill="#ffffff" fill-opacity="0.1"/>
      `;
    }

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bg1}"/>
            <stop offset="100%" stop-color="${bg2}"/>
          </linearGradient>
        </defs>
        <rect width="600" height="600" fill="url(#g)"/>
        ${shapes}
      </svg>
    `.trim();

    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  // ------------------------------------------------------------------------
  // 3. FIVE CARD TEMPLATES
  // ------------------------------------------------------------------------
  const TEMPLATES = [
    {
      id: "classic",
      name: "Classic",
      desc: "Clean streaming-style floating lyric card",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="36" height="28" rx="4" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-opacity="0.35"/>
          <rect x="8" y="8" width="7" height="7" rx="1.5" fill="currentColor" fill-opacity="0.75"/>
          <rect x="17" y="9" width="14" height="2" rx="1" fill="currentColor" fill-opacity="0.7"/>
          <rect x="17" y="12.5" width="9" height="1.5" rx="0.75" fill="currentColor" fill-opacity="0.4"/>
          <rect x="8" y="19" width="26" height="2.4" rx="1.2" fill="currentColor" fill-opacity="0.85"/>
          <rect x="8" y="23.5" width="20" height="2.4" rx="1.2" fill="currentColor" fill-opacity="0.6"/>
        </svg>
      `,
    },
    {
      id: "glass",
      name: "Glass",
      desc: "Frosted translucent card over blurred artwork",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="40" height="32" rx="4" fill="currentColor" fill-opacity="0.08"/>
          <circle cx="13" cy="11" r="7" fill="currentColor" fill-opacity="0.24"/>
          <circle cx="32" cy="25" r="8" fill="currentColor" fill-opacity="0.18"/>
          <rect x="7" y="6" width="30" height="24" rx="4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-opacity="0.55"/>
          <rect x="11" y="12" width="22" height="2.2" rx="1" fill="currentColor" fill-opacity="0.85"/>
          <rect x="11" y="16.5" width="16" height="2.2" rx="1" fill="currentColor" fill-opacity="0.55"/>
          <rect x="11" y="24" width="22" height="1.5" rx="0.75" fill="currentColor" fill-opacity="0.4"/>
        </svg>
      `,
    },
    {
      id: "editorial",
      name: "Editorial",
      desc: "Magazine poster typography with gallery credits",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="4" y="3" width="36" height="30" rx="3" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-opacity="0.35"/>
          <rect x="9" y="8" width="26" height="2.8" rx="1.2" fill="currentColor" fill-opacity="0.88"/>
          <rect x="9" y="13" width="22" height="2.8" rx="1.2" fill="currentColor" fill-opacity="0.75"/>
          <rect x="9" y="18" width="15" height="2.8" rx="1.2" fill="currentColor" fill-opacity="0.55"/>
          <line x1="9" y1="24.5" x2="35" y2="24.5" stroke="currentColor" stroke-opacity="0.3"/>
          <rect x="9" y="27.5" width="14" height="1.8" rx="0.9" fill="currentColor" fill-opacity="0.55"/>
        </svg>
      `,
    },
    {
      id: "polaroid",
      name: "Polaroid",
      desc: "Matte instant-film print with lyric caption",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="9" y="3" width="26" height="30" rx="2.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-opacity="0.5"/>
          <rect x="12" y="6" width="20" height="15" rx="1.5" fill="currentColor" fill-opacity="0.55"/>
          <rect x="13" y="24" width="18" height="2" rx="1" fill="currentColor" fill-opacity="0.8"/>
          <rect x="16" y="28" width="12" height="1.6" rx="0.8" fill="currentColor" fill-opacity="0.5"/>
        </svg>
      `,
    },
    {
      id: "vinyl",
      name: "Vinyl",
      desc: "Record sleeve header with peeking vinyl disc",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="36" height="28" rx="4" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-opacity="0.35"/>
          <circle cx="23" cy="13" r="6" fill="currentColor" fill-opacity="0.45"/>
          <rect x="11" y="7" width="12" height="12" rx="1.5" fill="currentColor" fill-opacity="0.85"/>
          <rect x="10" y="22.5" width="24" height="2.2" rx="1" fill="currentColor" fill-opacity="0.8"/>
          <rect x="10" y="26.5" width="17" height="2" rx="1" fill="currentColor" fill-opacity="0.5"/>
        </svg>
      `,
    },
  ];

  // ------------------------------------------------------------------------
  // 4. FIVE SOCIAL CANVAS ASPECT RATIOS
  // ------------------------------------------------------------------------
  const RATIOS = [
    {
      id: "auto",
      label: "Auto",
      sub: "Card",
      width: 1080,
      height: null, // Computed dynamically from lyric length
      glyphW: 15,
      glyphH: 13,
    },
    {
      id: "square",
      label: "1:1",
      sub: "Post",
      width: 1080,
      height: 1080,
      glyphW: 15,
      glyphH: 15,
    },
    {
      id: "portrait",
      label: "4:5",
      sub: "Feed",
      width: 1080,
      height: 1350,
      glyphW: 13,
      glyphH: 16,
    },
    {
      id: "story",
      label: "9:16",
      sub: "Story",
      width: 1080,
      height: 1920,
      glyphW: 10,
      glyphH: 17,
    },
    {
      id: "wide",
      label: "16:9",
      sub: "X / Web",
      width: 1600,
      height: 900,
      glyphW: 18,
      glyphH: 11,
    },
  ];

  // ------------------------------------------------------------------------
  // 5. SIX TYPOGRAPHY PRESETS (ALL INCLUDE NOTO SANS DEVANAGARI FALLBACK)
  // ------------------------------------------------------------------------
  const FONTS = [
    {
      id: "jakarta",
      name: "Modern Sans",
      sample: "Midnight",
      family:
        '"Plus Jakarta Sans", "Noto Sans Devanagari", -apple-system, BlinkMacSystemFont, sans-serif',
      weight: 700,
      italic: false,
      letterSpacing: -0.02,
      lineScale: 1.0,
    },
    {
      id: "grotesk",
      name: "Studio Grotesk",
      sample: "Starlight",
      family:
        '"Space Grotesk", "Noto Sans Devanagari", -apple-system, BlinkMacSystemFont, sans-serif',
      weight: 700,
      italic: false,
      letterSpacing: -0.025,
      lineScale: 0.98,
    },
    {
      id: "serif",
      name: "Editorial Serif",
      sample: "Solitude",
      family: '"Playfair Display", "Noto Sans Devanagari", Georgia, serif',
      weight: 700,
      italic: false,
      letterSpacing: -0.01,
      lineScale: 1.04,
    },
    {
      id: "italic",
      name: "Poetic Italic",
      sample: "Nostalgia",
      family: '"Playfair Display", "Noto Sans Devanagari", Georgia, serif',
      weight: 600,
      italic: true,
      letterSpacing: 0,
      lineScale: 1.06,
    },
    {
      id: "mono",
      name: "Liner Mono",
      sample: "TRACK_04",
      family:
        '"JetBrains Mono", "Noto Sans Devanagari", ui-monospace, monospace',
      weight: 600,
      italic: false,
      letterSpacing: -0.03,
      lineScale: 1.02,
    },
    {
      id: "devanagari",
      name: "Devanagari",
      sample: "सफर · Hindi",
      family: '"Noto Sans Devanagari", "Plus Jakarta Sans", sans-serif',
      weight: 700,
      italic: false,
      letterSpacing: 0,
      lineScale: 1.12,
    },
  ];

  // ------------------------------------------------------------------------
  // 6. CURATED EDITORIAL COLOR PALETTES (10 TASTEFUL PAIRS)
  // ------------------------------------------------------------------------
  const PALETTES = [
    {
      id: "obsidian",
      name: "Obsidian Slate",
      bgColor: "#1b202b",
      bgColor2: "#0d1017",
      textColor: "#f8fafc",
    },
    {
      id: "forest",
      name: "Deep Pine",
      bgColor: "#14342b",
      bgColor2: "#091b16",
      textColor: "#ecfdf5",
    },
    {
      id: "crimson",
      name: "Velvet Wine",
      bgColor: "#5c1728",
      bgColor2: "#290912",
      textColor: "#fff1f2",
    },
    {
      id: "cobalt",
      name: "Midnight Blue",
      bgColor: "#172e5c",
      bgColor2: "#0b1630",
      textColor: "#eff6ff",
    },
    {
      id: "amber",
      name: "Warm Terracotta",
      bgColor: "#7a3418",
      bgColor2: "#381508",
      textColor: "#fff7ed",
    },
    {
      id: "violet",
      name: "Dusk Plum",
      bgColor: "#3b1d5e",
      bgColor2: "#180b29",
      textColor: "#f5f3ff",
    },
    {
      id: "teal",
      name: "Ocean Slate",
      bgColor: "#13424d",
      bgColor2: "#082026",
      textColor: "#ecfeff",
    },
    {
      id: "paper",
      name: "Warm Cream",
      bgColor: "#f3ede2",
      bgColor2: "#e2d6c3",
      textColor: "#1c1917",
    },
    {
      id: "mist",
      name: "Powder Sky",
      bgColor: "#c8d9ee",
      bgColor2: "#9fb9db",
      textColor: "#0f172a",
    },
    {
      id: "blush",
      name: "Muted Rose",
      bgColor: "#eed5d9",
      bgColor2: "#d8b2b9",
      textColor: "#261217",
    },
  ];

  // ------------------------------------------------------------------------
  // 7. CURATED SAMPLE CARDS (Instant Inspiration + Hindi/Devanagari Demo)
  // ------------------------------------------------------------------------
  const SAMPLES = [
    {
      song: "After Hours",
      artist: "Late Night Radio",
      album: "City Lights · 2024",
      lyrics:
        "We kept the headlights low along the coast,\nChasing the quiet songs we loved the most.\nSome nights stay bright long after they are gone,\nHolding their rhythm till the morning comes.",
      spotlightLines: [2],
      template: "classic",
      bgMode: "gradient",
      bgColor: "#1d2738",
      bgColor2: "#0c111a",
      textColor: "#f8fafc",
      fontId: "jakarta",
      align: "left",
      coverSrc: createArtworkDataUrl({
        bg1: "#1d2d44",
        bg2: "#0b1320",
        accent: "#38bdf8",
        accent2: "#f59e0b",
        motif: "dusk",
      }),
    },
    {
      song: "अधूरी शाम",
      artist: "सफर बैंड",
      album: "ख़ामोशियाँ · Acoustic",
      lyrics:
        "ख़ामोशियों में भी एक धुन बाकी है,\nगुज़रे हुए लम्हों की खुश्बू बाकी है।\nजो कह न सके हम उन सर्द रातों में,\nवो हर एक लफ़्ज़ इस गीत में बाकी है।",
      spotlightLines: [0, 3],
      template: "editorial",
      bgMode: "gradient",
      bgColor: "#5c1728",
      bgColor2: "#260911",
      textColor: "#fff1f2",
      fontId: "devanagari",
      align: "left",
      coverSrc: createArtworkDataUrl({
        bg1: "#6b1b2e",
        bg2: "#280912",
        accent: "#fb7185",
        accent2: "#fbbf24",
        motif: "minimal",
      }),
    },
    {
      song: "Velvet Static",
      artist: "The Paper Kites Club",
      album: "Side B Pressing",
      lyrics:
        "Spin the record slower when the rain begins,\nLet the needle find where the chorus lives.\nEvery scratch is proof we played it loud.",
      spotlightLines: [2],
      template: "vinyl",
      bgMode: "gradient",
      bgColor: "#14342b",
      bgColor2: "#081713",
      textColor: "#ecfdf5",
      fontId: "grotesk",
      align: "left",
      coverSrc: createArtworkDataUrl({
        bg1: "#184539",
        bg2: "#091b16",
        accent: "#34d399",
        accent2: "#a7f3d0",
        motif: "vinyl",
      }),
    },
    {
      song: "Sunday Polaroid",
      artist: "Warm Tape Ensemble",
      album: "Analog Memories",
      lyrics:
        "Coffee cooling by the open window sill,\nHalf a verse written on a grocery bill.\nNothing to prove and nowhere else to be.",
      spotlightLines: [],
      template: "polaroid",
      bgMode: "solid",
      bgColor: "#e8dfd1",
      bgColor2: "#d6c8b4",
      textColor: "#1c1917",
      fontId: "serif",
      align: "center",
      coverSrc: createArtworkDataUrl({
        bg1: "#b45309",
        bg2: "#451a03",
        accent: "#fbbf24",
        accent2: "#f87171",
        motif: "orb",
      }),
    },
    {
      song: "Neon Rain",
      artist: "Midnight Cassette",
      album: "Transmission 09",
      lyrics:
        "Every streetlamp blurs into a golden line,\nHeadphones turned up just to bend the time.\nPlay it back once more before the night fades out.",
      spotlightLines: [1],
      template: "glass",
      bgMode: "blur",
      bgColor: "#172e5c",
      bgColor2: "#0b1630",
      textColor: "#f8fafc",
      fontId: "italic",
      align: "left",
      coverSrc: createArtworkDataUrl({
        bg1: "#2563eb",
        bg2: "#1e1b4b",
        accent: "#ec4899",
        accent2: "#38bdf8",
        motif: "orb",
      }),
    },
  ];

  // ------------------------------------------------------------------------
  // 8. DEFAULT STUDIO STATE
  // ------------------------------------------------------------------------
  const firstSample = SAMPLES[0];

  const DEFAULT_STATE = {
    song: firstSample.song,
    artist: firstSample.artist,
    album: firstSample.album,
    lyrics: firstSample.lyrics,
    coverSrc: firstSample.coverSrc,
    coverUrl: "",
    spotlightLines: [...firstSample.spotlightLines],

    template: firstSample.template,
    bgMode: firstSample.bgMode,
    bgColor: firstSample.bgColor,
    bgColor2: firstSample.bgColor2,
    textColor: firstSample.textColor,

    fontId: firstSample.fontId,
    align: firstSample.align,
    fontSize: 44,
    lineHeight: 1.35,

    ratio: "square",
    padding: 64,
    radius: 32,
    blur: 42,
    grain: 18,

    showCover: true,
    showPlayerBar: false,
    showQuotes: false,
    showOuterFrame: true,

    creditMode: "none", // "none" | "brand" | "custom"
    customCredit: "",

    exportFormat: "png", // "png" | "jpg"
    exportScale: 2, // 1 | 2 | 3
  };

  // ------------------------------------------------------------------------
  // 9. HELPERS
  // ------------------------------------------------------------------------
  function getTemplateById(id) {
    return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
  }

  function getRatioById(id) {
    return RATIOS.find((r) => r.id === id) || RATIOS[1];
  }

  function getFontById(id) {
    return FONTS.find((f) => f.id === id) || FONTS[0];
  }

  /**
   * Relative luminance contrast helper (WCAG) for automatic readable text color.
   */
  function pickReadableText(hexColor) {
    const clean = String(hexColor || "#111111").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#f8fafc";
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;

    const toLinear = (c) =>
      c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    const L =
      0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    return L > 0.42 ? "#141518" : "#f8fafc";
  }

  /**
   * Strip [Chorus], [Verse 1], LRC timestamps [01:23.45], and noisy blank lines.
   */
  function cleanLyricsText(raw) {
    if (!raw) return "";
    const lines = String(raw)
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) =>
        line
          .replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, "") // LRC timestamps
          .replace(/^\s*\[[^\]]{1,40}\]\s*$/g, "") // [Verse 1], [Chorus], etc.
          .replace(
            /^\s*\((?:chorus|verse|bridge|intro|outro|hook|pre-chorus)[^)]*\)\s*$/gi,
            "",
          )
          .trim(),
      );

    // Collapse multiple consecutive blank lines to at most one, trim outer empties
    const cleaned = [];
    for (const line of lines) {
      if (line === "") {
        if (cleaned.length > 0 && cleaned[cleaned.length - 1] !== "") {
          cleaned.push("");
        }
      } else {
        cleaned.push(line);
      }
    }
    while (cleaned.length && cleaned[cleaned.length - 1] === "") cleaned.pop();
    return cleaned.join("\n");
  }

  window.LyricsCard.PRESETS = {
    CONFIG,
    TEMPLATES,
    RATIOS,
    FONTS,
    PALETTES,
    SAMPLES,
    DEFAULT_STATE,
    createArtworkDataUrl,
    getTemplateById,
    getRatioById,
    getFontById,
    pickReadableText,
    cleanLyricsText,
  };
})();
