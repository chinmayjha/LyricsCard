/**
 * ==========================================================================
 * LYRICSCARD — Studio Presets, Editorial Typography, Mesh Palettes & Migration
 * Version 3.0 — Album-Driven Warm Monochrome Studio
 * ==========================================================================
 */

(() => {
  "use strict";

  window.LyricsCard = window.LyricsCard || {};

  // ------------------------------------------------------------------------
  // 1. STUDIO & API CONFIG
  // ------------------------------------------------------------------------
  const CONFIG = {
    apiBaseUrl: "https://lyricscard-api.chinmayjha2021.workers.dev",
    stateStorageKey: "lyricscard_state_v2",
    workspaceStorageKey: "lyricscard_workspace_v2",
    brandCredit: "lyrics.chinmayjha.tech",
    maxPickedLines: 8,
    maxHistorySteps: 30,
  };

  // ------------------------------------------------------------------------
  // 2. MINIMAL ARCHIVAL SLEEVE GENERATOR (CORS-FREE STARTER ARTWORK)
  // ------------------------------------------------------------------------
  function createArtworkDataUrl({
    bg1 = "#1c2838",
    bg2 = "#0f151e",
    accent = "#c8a97e",
    accent2 = "#5b7c99",
    motif = "sleeve",
  } = {}) {
    let art = "";
    if (motif === "sleeve") {
      art = `
        <circle cx="300" cy="300" r="218" fill="${accent2}" fill-opacity="0.22"/>
        <circle cx="300" cy="300" r="146" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="2"/>
        <circle cx="300" cy="300" r="92" fill="${accent}" fill-opacity="0.88"/>
        <circle cx="300" cy="300" r="18" fill="${bg2}"/>
        <line x1="64" y1="518" x2="536" y2="518" stroke="${accent}" stroke-opacity="0.32" stroke-width="1.5"/>
        <line x1="64" y1="82" x2="210" y2="82" stroke="${accent}" stroke-opacity="0.32" stroke-width="1.5"/>
      `;
    } else {
      art = `
        <rect x="76" y="76" width="448" height="448" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
        <circle cx="300" cy="300" r="168" fill="${accent2}" fill-opacity="0.45"/>
        <circle cx="300" cy="300" r="78" fill="${accent}" fill-opacity="0.82"/>
      `;
    }

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600">
        <defs>
          <linearGradient id="sg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bg1}"/>
            <stop offset="100%" stop-color="${bg2}"/>
          </linearGradient>
        </defs>
        <rect width="600" height="600" fill="url(#sg)"/>
        ${art}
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
      desc: "Floating lyric card with track header",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="36" height="28" rx="3" fill="currentColor" fill-opacity="0.1" stroke="currentColor" stroke-opacity="0.35"/>
          <rect x="8" y="8" width="7" height="7" rx="1" fill="currentColor" fill-opacity="0.72"/>
          <rect x="17" y="9" width="14" height="2" rx="1" fill="currentColor" fill-opacity="0.68"/>
          <rect x="17" y="12.5" width="9" height="1.5" rx="0.75" fill="currentColor" fill-opacity="0.38"/>
          <rect x="8" y="19" width="26" height="2.2" rx="1" fill="currentColor" fill-opacity="0.85"/>
          <rect x="8" y="23.5" width="20" height="2.2" rx="1" fill="currentColor" fill-opacity="0.55"/>
        </svg>
      `,
    },
    {
      id: "glass",
      name: "Glass",
      desc: "Frosted translucent card over soft blurred art",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="2" y="2" width="40" height="32" rx="3" fill="currentColor" fill-opacity="0.06"/>
          <circle cx="13" cy="11" r="7" fill="currentColor" fill-opacity="0.22"/>
          <circle cx="32" cy="25" r="8" fill="currentColor" fill-opacity="0.16"/>
          <rect x="7" y="6" width="30" height="24" rx="3" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-opacity="0.52"/>
          <rect x="11" y="12" width="22" height="2" rx="1" fill="currentColor" fill-opacity="0.84"/>
          <rect x="11" y="16.5" width="16" height="2" rx="1" fill="currentColor" fill-opacity="0.52"/>
          <rect x="11" y="24" width="22" height="1.5" rx="0.75" fill="currentColor" fill-opacity="0.36"/>
        </svg>
      `,
    },
    {
      id: "editorial",
      name: "Editorial",
      desc: "Print poster layout with gallery colophon",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="4" y="3" width="36" height="30" rx="2" fill="currentColor" fill-opacity="0.1" stroke="currentColor" stroke-opacity="0.35"/>
          <rect x="9" y="8" width="26" height="2.5" rx="1" fill="currentColor" fill-opacity="0.86"/>
          <rect x="9" y="13" width="22" height="2.5" rx="1" fill="currentColor" fill-opacity="0.7"/>
          <rect x="9" y="18" width="15" height="2.5" rx="1" fill="currentColor" fill-opacity="0.5"/>
          <line x1="9" y1="24.5" x2="35" y2="24.5" stroke="currentColor" stroke-opacity="0.3"/>
          <rect x="9" y="27.5" width="14" height="1.8" rx="0.9" fill="currentColor" fill-opacity="0.55"/>
        </svg>
      `,
    },
    {
      id: "polaroid",
      name: "Polaroid",
      desc: "Matte archival film frame with caption",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="9" y="3" width="26" height="30" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-opacity="0.48"/>
          <rect x="12" y="6" width="20" height="15" rx="1" fill="currentColor" fill-opacity="0.52"/>
          <rect x="13" y="24" width="18" height="2" rx="1" fill="currentColor" fill-opacity="0.8"/>
          <rect x="16" y="28" width="12" height="1.5" rx="0.75" fill="currentColor" fill-opacity="0.48"/>
        </svg>
      `,
    },
    {
      id: "vinyl",
      name: "Vinyl",
      desc: "Record sleeve header with peeking LP disc",
      thumbSvg: `
        <svg viewBox="0 0 44 36" width="44" height="36" fill="none" aria-hidden="true">
          <rect x="4" y="4" width="36" height="28" rx="3" fill="currentColor" fill-opacity="0.1" stroke="currentColor" stroke-opacity="0.35"/>
          <circle cx="23" cy="13" r="6" fill="currentColor" fill-opacity="0.44"/>
          <rect x="11" y="7" width="12" height="12" rx="1" fill="currentColor" fill-opacity="0.82"/>
          <rect x="10" y="22.5" width="24" height="2" rx="1" fill="currentColor" fill-opacity="0.8"/>
          <rect x="10" y="26.5" width="17" height="2" rx="1" fill="currentColor" fill-opacity="0.48"/>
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
      sub: "Fit",
      width: 1080,
      height: null,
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
  // 5. SIX EDITORIAL TYPOGRAPHY PRESETS (+ LEGACY V2 ID MIGRATION)
  // ------------------------------------------------------------------------
  const FONTS = [
    {
      id: "inter",
      name: "Clean Sans",
      sample: "Midnight",
      family:
        '"Inter", "Noto Sans Devanagari", -apple-system, BlinkMacSystemFont, sans-serif',
      loadSpec: '700 44px "Inter"',
      weight: 700,
      italic: false,
      letterSpacing: "-0.02em",
      sizeScale: 1.0,
      lineScale: 1.0,
    },
    {
      id: "instrument",
      name: "Editorial Serif",
      sample: "Solitude",
      family: '"Instrument Serif", "Noto Sans Devanagari", Georgia, serif',
      loadSpec: '400 48px "Instrument Serif"',
      weight: 400, // Instrument Serif native weight is 400
      italic: false,
      letterSpacing: "0.005em",
      sizeScale: 1.2,
      lineScale: 0.94,
    },
    {
      id: "italic",
      name: "Poetic Italic",
      sample: "Nostalgia",
      family: '"Playfair Display", "Noto Sans Devanagari", Georgia, serif',
      loadSpec: 'italic 600 44px "Playfair Display"',
      weight: 600,
      italic: true,
      letterSpacing: "0px",
      sizeScale: 1.02,
      lineScale: 1.04,
    },
    {
      id: "syne",
      name: "Bold Display",
      sample: "Starlight",
      family: '"Syne", "Noto Sans Devanagari", -apple-system, sans-serif',
      loadSpec: '700 44px "Syne"',
      weight: 700,
      italic: false,
      letterSpacing: "-0.025em",
      sizeScale: 0.94,
      lineScale: 1.02,
    },
    {
      id: "mono",
      name: "Liner Notes",
      sample: "SIDE A · 04",
      family:
        '"IBM Plex Mono", "Noto Sans Devanagari", ui-monospace, monospace',
      loadSpec: '500 40px "IBM Plex Mono"',
      weight: 500,
      italic: false,
      letterSpacing: "-0.02em",
      sizeScale: 0.84,
      lineScale: 1.1,
    },
    {
      id: "devanagari",
      name: "Devanagari",
      sample: "सफर · Hindi",
      family: '"Noto Sans Devanagari", "Inter", sans-serif',
      loadSpec: '700 44px "Noto Sans Devanagari"',
      weight: 700,
      italic: false,
      letterSpacing: "0px",
      sizeScale: 0.98,
      lineScale: 1.14,
    },
  ];

  const LEGACY_FONT_MAP = {
    jakarta: "inter",
    grotesk: "syne",
    serif: "instrument",
  };

  // ------------------------------------------------------------------------
  // 6. ANALOG RECORD-SLEEVE COLOR PALETTES (EACH WITH 4-COLOR MESH STOPS)
  // ------------------------------------------------------------------------
  const PALETTES = [
    {
      id: "midnight-blue",
      name: "Midnight Pressing",
      bgColor: "#172233",
      bgColor2: "#0d131d",
      meshColors: ["#223854", "#131c2b", "#3d556e", "#0c1119"],
      textColor: "#f3f5f8",
    },
    {
      id: "warm-ink",
      name: "Darkroom Ink",
      bgColor: "#1b1a18",
      bgColor2: "#100f0e",
      meshColors: ["#2d2925", "#171614", "#443a31", "#0e0d0c"],
      textColor: "#f4f1ea",
    },
    {
      id: "oxblood",
      name: "Oxblood Vinyl",
      bgColor: "#4f1722",
      bgColor2: "#21090e",
      meshColors: ["#722232", "#3a1019", "#8c3b32", "#1a070b"],
      textColor: "#fbf1f2",
    },
    {
      id: "pine-sleeve",
      name: "Forest Sleeve",
      bgColor: "#173128",
      bgColor2: "#0b1914",
      meshColors: ["#234a3c", "#12261f", "#3f5d47", "#0a1511"],
      textColor: "#eef6f2",
    },
    {
      id: "terracotta",
      name: "Burnt Clay",
      bgColor: "#6e331e",
      bgColor2: "#2f140b",
      meshColors: ["#8f4528", "#4d2214", "#a8663a", "#260f08"],
      textColor: "#fbf5ef",
    },
    {
      id: "espresso",
      name: "Warm Espresso",
      bgColor: "#33251d",
      bgColor2: "#17100c",
      meshColors: ["#523b2d", "#261b15", "#6e513c", "#130d0a"],
      textColor: "#f7f1e8",
    },
    {
      id: "dusk-plum",
      name: "Dusk Indigo",
      bgColor: "#2d1f42",
      bgColor2: "#140e21",
      meshColors: ["#483166", "#231736", "#5e3f63", "#110b1c"],
      textColor: "#f5f2fa",
    },
    {
      id: "archival-paper",
      name: "Archival Paper",
      bgColor: "#f1ece2",
      bgColor2: "#dfd6c7",
      meshColors: ["#f6f2ea", "#e3dacb", "#e8dfd0", "#d4c8b5"],
      textColor: "#191816",
    },
    {
      id: "slate-mist",
      name: "Washed Denim",
      bgColor: "#cfd8e3",
      bgColor2: "#aebdce",
      meshColors: ["#dbe3ec", "#bcc9d9", "#c8d2dc", "#9fb0c4"],
      textColor: "#141a22",
    },
    {
      id: "linen-rose",
      name: "Faded Rose",
      bgColor: "#e8d6d4",
      bgColor2: "#cfb6b3",
      meshColors: ["#f0e1df", "#d8c0bd", "#e2cbc3", "#c4a8a5"],
      textColor: "#241718",
    },
  ];

  // ------------------------------------------------------------------------
  // 7. ONE-TAP QUICK-PICK REAL TRACKS (SHOWN WHEN SEARCH BAR IS EMPTY)
  // ------------------------------------------------------------------------
  const QUICK_PICKS = [
    {
      label: "Blinding Lights",
      sub: "The Weeknd",
      query: "Blinding Lights The Weeknd",
    },
    {
      label: "Choo Lo",
      sub: "The Local Train",
      query: "Choo Lo The Local Train",
    },
    { label: "Yellow", sub: "Coldplay", query: "Yellow Coldplay" },
    {
      label: "Kun Faya Kun",
      sub: "A.R. Rahman",
      query: "Kun Faya Kun A.R. Rahman",
    },
  ];

  // ------------------------------------------------------------------------
  // 8. REMIX LOOK RECIPES (SHUFFLES VISUAL STYLE ONLY — KEEPS YOUR SONG)
  // ------------------------------------------------------------------------
  const REMIX_RECIPES = [
    {
      name: "Fluid Mesh Classic",
      template: "classic",
      bgMode: "mesh",
      fontId: "inter",
      align: "left",
      showQuotes: false,
      showPlayerBar: false,
      showOuterFrame: true,
      paletteSlot: 0,
    },
    {
      name: "Editorial Print",
      template: "editorial",
      bgMode: "mesh",
      fontId: "instrument",
      align: "left",
      showQuotes: true,
      showPlayerBar: false,
      showOuterFrame: true,
      paletteSlot: 1,
    },
    {
      name: "Frosted Listening",
      template: "glass",
      bgMode: "blur",
      fontId: "italic",
      align: "left",
      showQuotes: false,
      showPlayerBar: true,
      showOuterFrame: true,
      paletteSlot: 2,
    },
    {
      name: "Vinyl Liner Notes",
      template: "vinyl",
      bgMode: "gradient",
      fontId: "mono",
      align: "left",
      showQuotes: false,
      showPlayerBar: false,
      showOuterFrame: true,
      paletteSlot: 0,
    },
    {
      name: "Archival Polaroid",
      template: "polaroid",
      bgMode: "mesh",
      fontId: "instrument",
      align: "center",
      showQuotes: false,
      showPlayerBar: false,
      showOuterFrame: true,
      paletteSlot: 3,
    },
    {
      name: "Bold Poster",
      template: "editorial",
      bgMode: "solid",
      fontId: "syne",
      align: "center",
      showQuotes: false,
      showPlayerBar: true,
      showOuterFrame: false,
      paletteSlot: 1,
    },
  ];

  // ------------------------------------------------------------------------
  // 9. DEFAULT STUDIO STATE (CLASSIC PUBLIC-DOMAIN STARTER — NO FAKE BANDS)
  // ------------------------------------------------------------------------
  const starterPalette = PALETTES[0];

  const DEFAULT_STATE = {
    song: "Blue Skies",
    artist: "Irving Berlin",
    album: "1926 Standard",
    durationSec: 192,
    lyrics:
      "Blue skies smiling at me,\nNothing but blue skies do I see.\nBluebirds singing a song,\nNothing but bluebirds all day long.",
    coverSrc: createArtworkDataUrl({
      bg1: "#1d2d42",
      bg2: "#0e1520",
      accent: "#d6b88d",
      accent2: "#5a7ea3",
      motif: "sleeve",
    }),
    coverUrl: "",
    spotlightLines: [1],

    template: "classic",
    bgMode: "mesh",
    bgColor: starterPalette.bgColor,
    bgColor2: starterPalette.bgColor2,
    meshColors: [...starterPalette.meshColors],
    textColor: starterPalette.textColor,

    fontId: "instrument",
    align: "left",
    fontSize: 44,
    lineHeight: 1.35,
    dualLineMode: false,

    ratio: "square",
    padding: 64,
    radius: 26,
    blur: 42,
    grain: 16,
    coverFocus: "center",
    playbackPos: 0.37,

    showCover: true,
    showPlayerBar: false,
    showQuotes: false,
    showOuterFrame: true,

    creditMode: "brand",
    customCredit: "",

    exportFormat: "png",
    exportScale: 2,
  };

  // ------------------------------------------------------------------------
  // 10. LOOKUP, CONTRAST, TEXT CLEANER & SAFE STATE MIGRATION HELPERS
  // ------------------------------------------------------------------------
  function getTemplateById(id) {
    return TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
  }

  function getRatioById(id) {
    return RATIOS.find((r) => r.id === id) || RATIOS[1];
  }

  function getFontById(id) {
    const mapped = LEGACY_FONT_MAP[id] || id;
    return FONTS.find((f) => f.id === mapped) || FONTS[0];
  }

  function pickReadableText(hexColor) {
    const clean = String(hexColor || "#111111").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#f4f1ea";
    const r = parseInt(clean.slice(0, 2), 16) / 255;
    const g = parseInt(clean.slice(2, 4), 16) / 255;
    const b = parseInt(clean.slice(4, 6), 16) / 255;

    const toLinear = (c) =>
      c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    const L =
      0.2126 * toLinear(r) +
      0.7152 * toLinear(g) +
      0.722 * 0 +
      0.0722 * toLinear(b);
    return L > 0.42 ? "#191816" : "#f4f1ea";
  }

  function cleanLyricsText(raw) {
    if (!raw) return "";
    const lines = String(raw)
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) =>
        line
          .replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, "")
          .replace(/^\s*\[[^\]]{1,40}\]\s*$/g, "")
          .replace(
            /^\s*\((?:chorus|verse|bridge|intro|outro|hook|pre-chorus|interlude)[^)]*\)\s*$/gi,
            "",
          )
          .trim(),
      );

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

  function migrateState(saved) {
    if (!saved || typeof saved !== "object") {
      return {
        ...DEFAULT_STATE,
        meshColors: [...DEFAULT_STATE.meshColors],
        spotlightLines: [...DEFAULT_STATE.spotlightLines],
      };
    }

    const merged = { ...DEFAULT_STATE, ...saved };

    // Remap retired v2 font IDs
    merged.fontId = getFontById(merged.fontId).id;
    merged.template = getTemplateById(merged.template).id;
    merged.ratio = getRatioById(merged.ratio).id;

    if (!["mesh", "solid", "gradient", "blur"].includes(merged.bgMode)) {
      merged.bgMode = "mesh";
    }
    if (!["top", "center", "bottom"].includes(merged.coverFocus)) {
      merged.coverFocus = "center";
    }
    if (!["none", "brand", "custom"].includes(merged.creditMode)) {
      merged.creditMode = "brand";
    }

    const pos = Number(merged.playbackPos);
    merged.playbackPos = Number.isFinite(pos)
      ? Math.min(0.95, Math.max(0.05, pos))
      : 0.37;
    merged.dualLineMode = Boolean(merged.dualLineMode);

    merged.spotlightLines = Array.isArray(saved.spotlightLines)
      ? saved.spotlightLines.filter((n) => Number.isInteger(n) && n >= 0)
      : [];

    if (!Array.isArray(merged.meshColors) || merged.meshColors.length < 4) {
      merged.meshColors = [
        merged.bgColor || DEFAULT_STATE.bgColor,
        merged.bgColor2 || DEFAULT_STATE.bgColor2,
        merged.bgColor || DEFAULT_STATE.bgColor,
        merged.bgColor2 || DEFAULT_STATE.bgColor2,
      ];
    } else {
      merged.meshColors = merged.meshColors.slice(0, 4);
    }

    return merged;
  }

  window.LyricsCard.PRESETS = {
    CONFIG,
    TEMPLATES,
    RATIOS,
    FONTS,
    PALETTES,
    QUICK_PICKS,
    REMIX_RECIPES,
    DEFAULT_STATE,
    createArtworkDataUrl,
    getTemplateById,
    getRatioById,
    getFontById,
    pickReadableText,
    cleanLyricsText,
    migrateState,
  };
})();
