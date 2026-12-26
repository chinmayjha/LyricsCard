/**
 * ==========================================================================
 * LYRICSCARD — Pure High-DPI HTML5 Canvas 2D Rendering & Export Engine (v2.1)
 * 5 Templates · Worker CORS Cover Proxy · Auto Palette · Real Duration Bar
 * ==========================================================================
 */

(() => {
  "use strict";

  window.LyricsCard = window.LyricsCard || {};

  const { CONFIG, getRatioById, getFontById, pickReadableText } =
    window.LyricsCard.PRESETS;

  const imageCache = new Map();
  let grainTileCanvas = null;

  // ------------------------------------------------------------------------
  // 1. COLOR MATH & PALETTE EXTRACTION FROM ALBUM COVER
  // ------------------------------------------------------------------------
  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) =>
      clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function hexToRgb(hex) {
    const clean = String(hex || "#1e2430").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return { r: 30, g: 36, b: 48 };
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }

  function hexAlpha(hex, alpha) {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
  }

  function shiftRgb(rgb, factor) {
    return {
      r: clamp(rgb.r * factor, 0, 255),
      g: clamp(rgb.g * factor, 0, 255),
      b: clamp(rgb.b * factor, 0, 255),
    };
  }

  function mixRgb(a, b, t) {
    return {
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t,
    };
  }

  function getSaturation(r, g, b) {
    const max = Math.max(r, g, b) / 255;
    const min = Math.min(r, g, b) / 255;
    if (max === min) return 0;
    const l = (max + min) / 2;
    return (max - min) / (l > 0.5 ? 2 - max - min : max + min);
  }

  function getLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }

  function rgbDist(a, b) {
    return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
  }

  function formatTime(totalSec) {
    const sec = Math.max(0, Math.round(Number(totalSec) || 0));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function extractPaletteFromImage(img) {
    if (!img || !img.naturalWidth || img._tainted) return [];

    try {
      const size = 48;
      const off = document.createElement("canvas");
      off.width = size;
      off.height = size;
      const ctx = off.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, size, size);

      const { data } = ctx.getImageData(0, 0, size, size);
      const buckets = new Map();

      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 180) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const key = `${Math.round(r / 24) * 24},${Math.round(g / 24) * 24},${Math.round(b / 24) * 24}`;
        let entry = buckets.get(key);
        if (!entry) {
          entry = { r: 0, g: 0, b: 0, count: 0 };
          buckets.set(key, entry);
        }
        entry.r += r;
        entry.g += g;
        entry.b += b;
        entry.count += 1;
      }

      const ranked = Array.from(buckets.values())
        .map((e) => {
          const r = e.r / e.count;
          const g = e.g / e.count;
          const b = e.b / e.count;
          const sat = getSaturation(r, g, b);
          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const midBonus = 1 - Math.abs(lum - 0.45);
          const score = e.count * (0.65 + sat * 1.65) * (0.55 + midBonus * 0.7);
          return { r, g, b, count: e.count, sat, lum, score };
        })
        .sort((a, b) => b.score - a.score);

      if (!ranked.length) return [];

      const dominant = ranked[0];
      const secondary =
        ranked.find((c) => rgbDist(c, dominant) > 58) ||
        ranked[Math.min(1, ranked.length - 1)] ||
        shiftRgb(dominant, 0.55);

      const vibrant =
        [...ranked].sort(
          (a, b) => b.sat * Math.sqrt(b.count) - a.sat * Math.sqrt(a.count),
        )[0] || dominant;

      const deep1 =
        dominant.lum > 0.52
          ? shiftRgb(dominant, 0.48)
          : shiftRgb(dominant, 0.72);
      const deep2 = shiftRgb(secondary, 0.36);
      const deepHex1 = rgbToHex(deep1.r, deep1.g, deep1.b);
      const deepHex2 = rgbToHex(deep2.r, deep2.g, deep2.b);

      const vib1 = vibrant.lum > 0.72 ? shiftRgb(vibrant, 0.75) : vibrant;
      const vib2 = shiftRgb(dominant, 0.42);
      const vibHex1 = rgbToHex(vib1.r, vib1.g, vib1.b);
      const vibHex2 = rgbToHex(vib2.r, vib2.g, vib2.b);

      const dark1 = mixRgb(dominant, { r: 16, g: 18, b: 24 }, 0.62);
      const dark2 = mixRgb(secondary, { r: 9, g: 11, b: 15 }, 0.76);
      const darkHex1 = rgbToHex(dark1.r, dark1.g, dark1.b);
      const darkHex2 = rgbToHex(dark2.r, dark2.g, dark2.b);

      const soft1 = mixRgb(dominant, { r: 246, g: 243, b: 238 }, 0.78);
      const soft2 = mixRgb(secondary, { r: 230, g: 224, b: 214 }, 0.74);
      const softHex1 = rgbToHex(soft1.r, soft1.g, soft1.b);
      const softHex2 = rgbToHex(soft2.r, soft2.g, soft2.b);

      return [
        {
          id: "cover-deep",
          name: "Cover Deep",
          bgColor: deepHex1,
          bgColor2: deepHex2,
          textColor: pickReadableText(deepHex1),
        },
        {
          id: "cover-vibrant",
          name: "Cover Vibrant",
          bgColor: vibHex1,
          bgColor2: vibHex2,
          textColor: pickReadableText(vibHex1),
        },
        {
          id: "cover-midnight",
          name: "Cover Studio Dark",
          bgColor: darkHex1,
          bgColor2: darkHex2,
          textColor: "#f8fafc",
        },
        {
          id: "cover-soft",
          name: "Cover Soft Light",
          bgColor: softHex1,
          bgColor2: softHex2,
          textColor: pickReadableText(softHex1),
        },
      ];
    } catch {
      return [];
    }
  }

  // ------------------------------------------------------------------------
  // 2. SAFE CORS IMAGE LOADER (WORKER /cover PROXY -> DIRECT CORS -> FALLBACK)
  // ------------------------------------------------------------------------
  function loadCoverImage(src) {
    const clean = String(src || "").trim();
    if (!clean) return Promise.resolve(null);

    if (imageCache.has(clean)) {
      return Promise.resolve(imageCache.get(clean));
    }

    const isLocalData = clean.startsWith("data:") || clean.startsWith("blob:");
    const proxyFn = window.LyricsCard.SEARCH?.proxyCoverUrl;
    const proxied = !isLocalData && proxyFn ? proxyFn(clean) : clean;

    const candidates = [];
    if (isLocalData) {
      candidates.push({ url: clean, cors: false, tainted: false });
    } else {
      if (proxied && proxied !== clean) {
        candidates.push({ url: proxied, cors: true, tainted: false });
      }
      candidates.push({ url: clean, cors: true, tainted: false });
      candidates.push({ url: clean, cors: false, tainted: true });
    }

    return new Promise((resolve) => {
      let idx = 0;

      const tryNext = () => {
        if (idx >= candidates.length) {
          resolve(null);
          return;
        }
        const cand = candidates[idx++];
        const img = new Image();
        img.decoding = "async";
        if (cand.cors) img.crossOrigin = "anonymous";

        img.onload = () => {
          img._tainted = cand.tainted;
          if (imageCache.size > 24) {
            const firstKey = imageCache.keys().next().value;
            imageCache.delete(firstKey);
          }
          imageCache.set(clean, img);
          resolve(img);
        };

        img.onerror = () => tryNext();
        img.src = cand.url;
      };

      tryNext();
    });
  }

  // ------------------------------------------------------------------------
  // 3. CANVAS PRIMITIVES (ROUNDED RECT, COVER CROP, FILM GRAIN, BLUR)
  // ------------------------------------------------------------------------
  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawCoverFit(ctx, img, x, y, w, h, radius = 0) {
    ctx.save();
    if (radius > 0) {
      roundRectPath(ctx, x, y, w, h, radius);
      ctx.clip();
    } else {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    }

    const iw = img.naturalWidth || img.width || 1;
    const ih = img.naturalHeight || img.height || 1;
    const scale = Math.max(w / iw, h / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) / 2;

    ctx.drawImage(img, dx, dy, dw, dh);
    ctx.restore();
  }

  function getGrainTile() {
    if (grainTileCanvas) return grainTileCanvas;
    const size = 160;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const gctx = c.getContext("2d");
    const imgData = gctx.createImageData(size, size);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    gctx.putImageData(imgData, 0, 0);
    grainTileCanvas = c;
    return grainTileCanvas;
  }

  function drawGrain(ctx, x, y, w, h, radius, grainPct) {
    const amount = Number(grainPct) || 0;
    if (amount <= 0) return;
    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
    const pattern = ctx.createPattern(getGrainTile(), "repeat");
    if (pattern) {
      ctx.globalAlpha = clamp((amount / 100) * 0.24, 0, 0.16);
      ctx.fillStyle = pattern;
      ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }

  function drawBackdrop(
    ctx,
    state,
    img,
    x,
    y,
    w,
    h,
    radius,
    forceBlur = false,
  ) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, radius);
    ctx.clip();

    const mode = forceBlur ? "blur" : state.bgMode;

    if (mode === "blur" && img) {
      ctx.fillStyle = state.bgColor;
      ctx.fillRect(x, y, w, h);

      const blurPx = clamp(Number(state.blur) || 42, 6, 96);
      const overscan = Math.max(blurPx * 1.5, Math.max(w, h) * 0.08);
      ctx.save();
      if ("filter" in ctx) {
        ctx.filter = `blur(${blurPx}px) saturate(1.22)`;
      }
      drawCoverFit(
        ctx,
        img,
        x - overscan,
        y - overscan,
        w + overscan * 2,
        h + overscan * 2,
        0,
      );
      ctx.restore();

      const textLum = getLuminance(state.textColor);
      ctx.fillStyle =
        textLum > 0.45 ? "rgba(8, 10, 14, 0.42)" : "rgba(250, 248, 244, 0.46)";
      ctx.fillRect(x, y, w, h);
    } else if (mode === "solid") {
      ctx.fillStyle = state.bgColor;
      ctx.fillRect(x, y, w, h);
    } else {
      const grad = ctx.createLinearGradient(x, y, x + w * 0.9, y + h);
      grad.addColorStop(0, state.bgColor);
      grad.addColorStop(1, state.bgColor2 || state.bgColor);
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      const bloom = ctx.createRadialGradient(
        x + w * 0.18,
        y + h * 0.14,
        0,
        x + w * 0.18,
        y + h * 0.14,
        Math.max(w, h) * 0.72,
      );
      bloom.addColorStop(0, "rgba(255, 255, 255, 0.08)");
      bloom.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = bloom;
      ctx.fillRect(x, y, w, h);
    }

    ctx.restore();
  }

  // ------------------------------------------------------------------------
  // 4. TYPOGRAPHY & MULTI-LINE TEXT WRAPPING (WITH LETTER SPACING & SPOTLIGHT)
  // ------------------------------------------------------------------------
  function makeFontString(
    fontObj,
    sizePx,
    weightOverride = null,
    italicOverride = null,
  ) {
    const italic = italicOverride !== null ? italicOverride : fontObj.italic;
    const weight = weightOverride !== null ? weightOverride : fontObj.weight;
    return `${italic ? "italic " : ""}${weight} ${Math.round(sizePx)}px ${fontObj.family}`;
  }

  function applyLetterSpacing(ctx, fontObj) {
    if ("letterSpacing" in ctx) {
      ctx.letterSpacing = fontObj.letterSpacing || "0px";
    }
  }

  function resetLetterSpacing(ctx) {
    if ("letterSpacing" in ctx) {
      ctx.letterSpacing = "0px";
    }
  }

  function wrapLyrics(ctx, rawText, maxWidth, fontObj, fontSize, spotlightSet) {
    const safeText =
      String(rawText || "").trim() || "Your favorite lyric goes here…";
    const paragraphs = safeText.replace(/\r\n?/g, "\n").split("\n");
    const hasSpotlight = spotlightSet && spotlightSet.size > 0;

    ctx.save();
    ctx.font = makeFontString(fontObj, fontSize);
    applyLetterSpacing(ctx, fontObj);

    const wrapped = [];

    paragraphs.forEach((para, paraIdx) => {
      const trimmed = para.trim();
      if (!trimmed) {
        wrapped.push({ text: "", isBlank: true, spotlit: false, paraIdx });
        return;
      }

      const isSpotlit = hasSpotlight ? spotlightSet.has(paraIdx) : true;
      const words = trimmed.split(/\s+/);
      let current = "";

      const flush = () => {
        if (current) {
          wrapped.push({
            text: current,
            isBlank: false,
            spotlit: isSpotlit,
            paraIdx,
          });
          current = "";
        }
      };

      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
          current = candidate;
        } else {
          flush();
          if (ctx.measureText(word).width > maxWidth) {
            let chunk = "";
            for (const ch of Array.from(word)) {
              if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
                wrapped.push({
                  text: chunk,
                  isBlank: false,
                  spotlit: isSpotlit,
                  paraIdx,
                });
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            current = chunk;
          } else {
            current = word;
          }
        }
      }
      flush();
    });

    ctx.restore();
    return wrapped;
  }

  function measureWrappedHeight(lines, lineStepPx) {
    let total = 0;
    for (const line of lines) {
      total += line.isBlank ? lineStepPx * 0.52 : lineStepPx;
    }
    return total;
  }

  function fitLyricsInBox(
    ctx,
    state,
    maxWidth,
    maxHeight,
    fontObj,
    baseFontSize,
  ) {
    const spotlightSet = new Set(
      Array.isArray(state.spotlightLines) ? state.spotlightLines : [],
    );
    let size = clamp(baseFontSize, 20, 84);
    const lineMult =
      clamp(Number(state.lineHeight) || 1.35, 1.1, 1.9) *
      (fontObj.lineScale || 1);

    for (let attempt = 0; attempt < 18; attempt++) {
      const lines = wrapLyrics(
        ctx,
        state.lyrics,
        maxWidth,
        fontObj,
        size,
        spotlightSet,
      );
      const step = size * lineMult;
      const totalH = measureWrappedHeight(lines, step);
      if (totalH <= maxHeight || size <= 20) {
        return { lines, fontSize: size, lineStep: step, totalHeight: totalH };
      }
      size = Math.max(20, size * 0.92);
    }

    const lines = wrapLyrics(
      ctx,
      state.lyrics,
      maxWidth,
      fontObj,
      size,
      spotlightSet,
    );
    const step = size * lineMult;
    return {
      lines,
      fontSize: size,
      lineStep: step,
      totalHeight: measureWrappedHeight(lines, step),
    };
  }

  function drawWrappedLyrics(
    ctx,
    layout,
    state,
    fontObj,
    x,
    startY,
    width,
    textColor,
  ) {
    const { lines, fontSize, lineStep } = layout;
    const hasSpotlight =
      Array.isArray(state.spotlightLines) && state.spotlightLines.length > 0;

    ctx.save();
    ctx.font = makeFontString(fontObj, fontSize);
    applyLetterSpacing(ctx, fontObj);
    ctx.textBaseline = "top";

    let alignX = x;
    if (state.align === "center") {
      ctx.textAlign = "center";
      alignX = x + width / 2;
    } else if (state.align === "right") {
      ctx.textAlign = "right";
      alignX = x + width;
    } else {
      ctx.textAlign = "left";
      alignX = x;
    }

    let y = startY;
    for (const line of lines) {
      if (line.isBlank) {
        y += lineStep * 0.52;
        continue;
      }

      ctx.fillStyle = textColor;
      ctx.globalAlpha = hasSpotlight && !line.spotlit ? 0.36 : 1;
      ctx.fillText(line.text, alignX, y);
      y += lineStep;
    }

    resetLetterSpacing(ctx);
    ctx.restore();
    return y;
  }

  function drawTruncatedText(ctx, text, x, y, maxWidth) {
    const str = String(text || "");
    if (!str) return;
    if (ctx.measureText(str).width <= maxWidth) {
      ctx.fillText(str, x, y);
      return;
    }
    let out = str;
    while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
      out = out.slice(0, -1);
    }
    ctx.fillText(`${out}…`, x, y);
  }

  // ------------------------------------------------------------------------
  // 5. SHARED CARD SUB-COMPONENTS (HEADER, REAL-DURATION PLAYER BAR, CREDIT)
  // ------------------------------------------------------------------------
  function getCreditText(state) {
    if (state.creditMode === "brand") return CONFIG.brandCredit;
    if (state.creditMode === "custom")
      return String(state.customCredit || "").trim();
    return "";
  }

  function drawTrackHeader(
    ctx,
    state,
    img,
    x,
    y,
    w,
    textColor,
    coverSize = 84,
  ) {
    const song = String(state.song || "").trim() || "Untitled Track";
    const artist = String(state.artist || "").trim() || "Artist";
    const album = String(state.album || "").trim();
    const showArt = Boolean(state.showCover && img);

    const uiFont = '"Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
    ctx.save();
    ctx.textBaseline = "middle";

    if (state.align === "center" && !showArt) {
      ctx.textAlign = "center";
      ctx.fillStyle = textColor;
      ctx.font = `700 30px ${uiFont}`;
      drawTruncatedText(ctx, song, x + w / 2, y + 22, w);

      ctx.globalAlpha = 0.7;
      ctx.font = `500 22px ${uiFont}`;
      const sub = album ? `${artist} · ${album}` : artist;
      drawTruncatedText(ctx, sub, x + w / 2, y + 54, w);
      ctx.restore();
      return 76;
    }

    let textX = x;
    let textW = w;
    const blockH = showArt ? coverSize : 68;

    if (showArt) {
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.24)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      drawCoverFit(
        ctx,
        img,
        x,
        y,
        coverSize,
        coverSize,
        Math.round(coverSize * 0.16),
      );
      ctx.restore();

      ctx.strokeStyle = hexAlpha(textColor, 0.14);
      ctx.lineWidth = 1.5;
      roundRectPath(
        ctx,
        x,
        y,
        coverSize,
        coverSize,
        Math.round(coverSize * 0.16),
      );
      ctx.stroke();

      textX = x + coverSize + 24;
      textW = w - coverSize - 24;
    }

    ctx.textAlign = "left";
    ctx.fillStyle = textColor;
    ctx.font = `700 30px ${uiFont}`;
    const midY = y + blockH / 2;
    drawTruncatedText(ctx, song, textX, midY - 15, textW);

    ctx.globalAlpha = 0.72;
    ctx.font = `500 21px ${uiFont}`;
    const sub = album ? `${artist} · ${album}` : artist;
    drawTruncatedText(ctx, sub, textX, midY + 17, textW);

    ctx.restore();
    return blockH;
  }

  function drawPlayerBar(ctx, x, y, w, textColor, durationSec = null) {
    ctx.save();
    const barY = y + 8;
    const barH = 6;
    const progress = 0.37;
    const total =
      Number.isFinite(durationSec) && durationSec > 15 ? durationSec : 214;
    const elapsed = Math.round(total * progress);

    ctx.fillStyle = hexAlpha(textColor, 0.2);
    roundRectPath(ctx, x, barY, w, barH, 3);
    ctx.fill();

    const fillW = w * progress;
    ctx.fillStyle = hexAlpha(textColor, 0.88);
    roundRectPath(ctx, x, barY, fillW, barH, 3);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x + fillW, barY + barH / 2, 7.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.fillStyle = hexAlpha(textColor, 0.56);
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText(formatTime(elapsed), x, barY + 15);
    ctx.textAlign = "right";
    ctx.fillText(formatTime(total), x + w, barY + 15);

    ctx.restore();
    return 44;
  }

  function drawCredit(ctx, creditText, x, y, w, align, textColor) {
    if (!creditText) return;
    ctx.save();
    ctx.font = '600 18px "JetBrains Mono", "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = hexAlpha(textColor, 0.5);
    ctx.textBaseline = "bottom";

    if (align === "center") {
      ctx.textAlign = "center";
      ctx.fillText(creditText, x + w / 2, y);
    } else if (align === "right") {
      ctx.textAlign = "right";
      ctx.fillText(creditText, x + w, y);
    } else {
      ctx.textAlign = "left";
      ctx.fillText(creditText, x, y);
    }
    ctx.restore();
  }

  function drawQuoteGlyph(ctx, x, y, w, align, textColor) {
    ctx.save();
    ctx.font = '700 112px "Playfair Display", Georgia, serif';
    ctx.fillStyle = hexAlpha(textColor, 0.16);
    ctx.textBaseline = "top";
    if (align === "center") {
      ctx.textAlign = "center";
      ctx.fillText("“", x + w / 2, y - 24);
    } else if (align === "right") {
      ctx.textAlign = "right";
      ctx.fillText("“", x + w, y - 24);
    } else {
      ctx.textAlign = "left";
      ctx.fillText("“", x - 4, y - 24);
    }
    ctx.restore();
  }

  // ------------------------------------------------------------------------
  // 6. DYNAMIC AUTO-HEIGHT MEASUREMENT & TEMPLATE RENDERERS
  // ------------------------------------------------------------------------
  function computeCanvasDimensions(ctx, state, img) {
    const ratio = getRatioById(state.ratio);
    if (ratio.height !== null) {
      return { width: ratio.width, height: ratio.height };
    }

    const width = ratio.width; // 1080
    const pad = clamp(Number(state.padding) || 64, 32, 120);
    const fontObj = getFontById(state.fontId);
    const creditText = getCreditText(state);

    if (state.template === "polaroid") {
      const outerPad = Math.round(pad * 0.9);
      const frameW = width - outerPad * 2;
      const framePad = Math.round(clamp(pad * 0.72, 34, 72));
      const innerW = frameW - framePad * 2;
      const photoH =
        state.showCover && img ? Math.round(Math.min(innerW * 0.72, 580)) : 0;
      const spotlightSet = new Set(state.spotlightLines || []);
      const fontSize = clamp((Number(state.fontSize) || 44) * 0.82, 24, 58);
      const lines = wrapLyrics(
        ctx,
        state.lyrics,
        innerW,
        fontObj,
        fontSize,
        spotlightSet,
      );
      const step =
        fontSize *
        (Number(state.lineHeight) || 1.35) *
        (fontObj.lineScale || 1);
      const textH = measureWrappedHeight(lines, step);
      const totalH =
        outerPad * 2 +
        framePad * 2 +
        photoH +
        (photoH ? 38 : 0) +
        (state.showQuotes ? 34 : 0) +
        textH +
        76 +
        (state.showPlayerBar ? 58 : 0) +
        (creditText ? 34 : 0);
      return { width, height: clamp(Math.round(totalH), 640, 2200) };
    }

    const innerW = width - pad * 2;
    const spotlightSet = new Set(state.spotlightLines || []);
    const fontSize = clamp(Number(state.fontSize) || 44, 26, 76);
    const lines = wrapLyrics(
      ctx,
      state.lyrics,
      innerW,
      fontObj,
      fontSize,
      spotlightSet,
    );
    const step =
      fontSize * (Number(state.lineHeight) || 1.35) * (fontObj.lineScale || 1);
    const textH = measureWrappedHeight(lines, step);

    let extraH = pad * 2 + 54;
    if (state.template === "vinyl") {
      extraH += state.showCover && img ? 270 : 96;
    } else if (state.template === "editorial") {
      extraH += 144;
    } else {
      extraH += state.showCover && img ? 116 : 94;
    }
    if (state.showQuotes) extraH += 36;
    if (state.showPlayerBar) extraH += 68;
    if (creditText) extraH += 44;

    return { width, height: clamp(Math.round(textH + extraH), 560, 2200) };
  }

  function getInnerCardRect(state, width, height) {
    const isAuto = state.ratio === "auto";
    const isPolaroid = state.template === "polaroid";
    const isGlass = state.template === "glass";
    const useFrame = !isAuto && (state.showOuterFrame || isPolaroid || isGlass);

    if (!useFrame) {
      return {
        framed: false,
        x: 0,
        y: 0,
        w: width,
        h: height,
        radius: isAuto ? clamp(Number(state.radius) || 32, 0, 64) : 0,
      };
    }

    const marginX = Math.round(width * (state.ratio === "wide" ? 0.14 : 0.085));
    const marginY = Math.round(
      height *
        (state.ratio === "story" ? 0.15 : state.ratio === "wide" ? 0.1 : 0.085),
    );

    return {
      framed: true,
      x: marginX,
      y: marginY,
      w: width - marginX * 2,
      h: height - marginY * 2,
      radius: clamp(Number(state.radius) || 32, 0, 64),
    };
  }

  function drawStageBackdrop(ctx, state, img, width, height) {
    if (state.bgMode === "blur" && img) {
      drawBackdrop(ctx, state, img, 0, 0, width, height, 0, true);
      return;
    }

    const c1 = hexToRgb(state.bgColor);
    const c2 = hexToRgb(state.bgColor2 || state.bgColor);
    const isLightCard = getLuminance(state.bgColor) > 0.52;
    const stage1 = isLightCard
      ? mixRgb(c1, { r: 210, g: 202, b: 190 }, 0.45)
      : shiftRgb(c1, 0.55);
    const stage2 = isLightCard
      ? mixRgb(c2, { r: 188, g: 180, b: 168 }, 0.52)
      : shiftRgb(c2, 0.35);

    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, rgbToHex(stage1.r, stage1.g, stage1.b));
    grad.addColorStop(1, rgbToHex(stage2.r, stage2.g, stage2.b));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    drawGrain(ctx, 0, 0, width, height, 0, state.grain);
  }

  // ------------------------------------------------------------------------
  // TEMPLATE 1: CLASSIC STREAMING CARD
  // ------------------------------------------------------------------------
  function renderClassic(ctx, state, img, width, height) {
    const rect = getInnerCardRect(state, width, height);
    const fontObj = getFontById(state.fontId);
    const pad =
      clamp(Number(state.padding) || 64, 32, 120) * (rect.framed ? 0.88 : 1);
    const creditText = getCreditText(state);

    if (rect.framed) {
      drawStageBackdrop(ctx, state, img, width, height);
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
      ctx.shadowBlur = 54;
      ctx.shadowOffsetY = 24;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius);
      ctx.fillStyle = state.bgColor;
      ctx.fill();
      ctx.restore();
    }

    drawBackdrop(ctx, state, img, rect.x, rect.y, rect.w, rect.h, rect.radius);
    drawGrain(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius, state.grain);

    ctx.save();
    roundRectPath(
      ctx,
      rect.x + 0.75,
      rect.y + 0.75,
      rect.w - 1.5,
      rect.h - 1.5,
      rect.radius,
    );
    ctx.strokeStyle = hexAlpha(state.textColor, 0.12);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    const ix = rect.x + pad;
    const iw = rect.w - pad * 2;
    const headerH = drawTrackHeader(
      ctx,
      state,
      img,
      ix,
      rect.y + pad,
      iw,
      state.textColor,
      86,
    );

    const footerReserve =
      (state.showPlayerBar ? 62 : 0) + (creditText ? 36 : 0);
    const lyricsTop = rect.y + pad + headerH + (state.showQuotes ? 52 : 38);
    const availH = Math.max(
      120,
      rect.y + rect.h - pad - footerReserve - lyricsTop,
    );

    if (state.showQuotes) {
      drawQuoteGlyph(ctx, ix, lyricsTop - 36, iw, state.align, state.textColor);
    }

    const layout = fitLyricsInBox(
      ctx,
      state,
      iw,
      availH,
      fontObj,
      Number(state.fontSize) || 44,
    );
    const extraSpace = Math.max(0, availH - layout.totalHeight);
    const drawY =
      rect.framed || state.ratio !== "auto"
        ? lyricsTop + extraSpace * 0.4
        : lyricsTop;
    drawWrappedLyrics(
      ctx,
      layout,
      state,
      fontObj,
      ix,
      drawY,
      iw,
      state.textColor,
    );

    let bottomCursor = rect.y + rect.h - pad;
    if (creditText) {
      drawCredit(
        ctx,
        creditText,
        ix,
        bottomCursor,
        iw,
        state.align,
        state.textColor,
      );
      bottomCursor -= 34;
    }
    if (state.showPlayerBar) {
      drawPlayerBar(
        ctx,
        ix,
        bottomCursor - 42,
        iw,
        state.textColor,
        state.durationSec,
      );
    }
  }

  // ------------------------------------------------------------------------
  // TEMPLATE 2: FROSTED GLASS PLAYER
  // ------------------------------------------------------------------------
  function renderGlass(ctx, state, img, width, height) {
    const isAuto = state.ratio === "auto";
    const rect = getInnerCardRect(state, width, height);
    const fontObj = getFontById(state.fontId);
    const creditText = getCreditText(state);

    drawBackdrop(
      ctx,
      state,
      img,
      0,
      0,
      width,
      height,
      isAuto ? rect.radius : 0,
      Boolean(img),
    );
    drawGrain(ctx, 0, 0, width, height, isAuto ? rect.radius : 0, state.grain);

    const gx = isAuto ? 36 : rect.x;
    const gy = isAuto ? 36 : rect.y;
    const gw = isAuto ? width - 72 : rect.w;
    const gh = isAuto ? height - 72 : rect.h;
    const gRad = clamp(Number(state.radius) || 32, 12, 60);

    const isLightText = getLuminance(state.textColor) > 0.45;
    const glassFill = isLightText
      ? "rgba(14, 16, 22, 0.44)"
      : "rgba(255, 255, 255, 0.56)";
    const glassBorder = isLightText
      ? "rgba(255, 255, 255, 0.24)"
      : "rgba(20, 22, 26, 0.16)";

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 20;
    roundRectPath(ctx, gx, gy, gw, gh, gRad);
    ctx.fillStyle = glassFill;
    ctx.fill();
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, gx, gy, gw, gh, gRad);
    ctx.clip();
    const sheen = ctx.createLinearGradient(gx, gy, gx, gy + gh * 0.55);
    sheen.addColorStop(
      0,
      isLightText ? "rgba(255,255,255,0.14)" : "rgba(255,255,255,0.42)",
    );
    sheen.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sheen;
    ctx.fillRect(gx, gy, gw, gh);
    ctx.restore();

    ctx.save();
    roundRectPath(ctx, gx + 0.75, gy + 0.75, gw - 1.5, gh - 1.5, gRad);
    ctx.strokeStyle = glassBorder;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    const pad = clamp(Number(state.padding) || 64, 34, 108) * 0.86;
    const ix = gx + pad;
    const iw = gw - pad * 2;

    const headerH = drawTrackHeader(
      ctx,
      state,
      img,
      ix,
      gy + pad,
      iw,
      state.textColor,
      82,
    );
    const footerReserve =
      (state.showPlayerBar ? 64 : 0) + (creditText ? 34 : 0);

    const lyricsTop = gy + pad + headerH + (state.showQuotes ? 50 : 38);
    const availH = Math.max(110, gy + gh - pad - footerReserve - lyricsTop);

    if (state.showQuotes) {
      drawQuoteGlyph(ctx, ix, lyricsTop - 36, iw, state.align, state.textColor);
    }

    const layout = fitLyricsInBox(
      ctx,
      state,
      iw,
      availH,
      fontObj,
      Number(state.fontSize) || 44,
    );
    const extra = Math.max(0, availH - layout.totalHeight);
    drawWrappedLyrics(
      ctx,
      layout,
      state,
      fontObj,
      ix,
      lyricsTop + extra * 0.42,
      iw,
      state.textColor,
    );

    let bottomCursor = gy + gh - pad;
    if (creditText) {
      drawCredit(
        ctx,
        creditText,
        ix,
        bottomCursor,
        iw,
        state.align,
        state.textColor,
      );
      bottomCursor -= 32;
    }
    if (state.showPlayerBar) {
      drawPlayerBar(
        ctx,
        ix,
        bottomCursor - 42,
        iw,
        state.textColor,
        state.durationSec,
      );
    }
  }

  // ------------------------------------------------------------------------
  // TEMPLATE 3: EDITORIAL MAGAZINE POSTER
  // ------------------------------------------------------------------------
  function renderEditorial(ctx, state, img, width, height) {
    const rect = getInnerCardRect(state, width, height);
    const fontObj = getFontById(state.fontId);
    const pad =
      clamp(Number(state.padding) || 64, 36, 120) * (rect.framed ? 0.9 : 1);
    const creditText = getCreditText(state);

    if (rect.framed) {
      drawStageBackdrop(ctx, state, img, width, height);
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.4)";
      ctx.shadowBlur = 50;
      ctx.shadowOffsetY = 22;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius);
      ctx.fillStyle = state.bgColor;
      ctx.fill();
      ctx.restore();
    }

    drawBackdrop(ctx, state, img, rect.x, rect.y, rect.w, rect.h, rect.radius);
    drawGrain(
      ctx,
      rect.x,
      rect.y,
      rect.w,
      rect.h,
      rect.radius,
      Math.max(16, state.grain),
    );

    const ix = rect.x + pad;
    const iw = rect.w - pad * 2;
    const topY = rect.y + pad;

    ctx.save();
    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.fillStyle = hexAlpha(state.textColor, 0.56);
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    const artistUpper = (
      String(state.artist || "ARTIST").trim() || "ARTIST"
    ).toUpperCase();
    drawTruncatedText(ctx, artistUpper, ix, topY, iw * 0.65);

    if (state.album) {
      ctx.textAlign = "right";
      drawTruncatedText(
        ctx,
        String(state.album).trim().toUpperCase(),
        ix + iw,
        topY,
        iw * 0.33,
      );
    }

    ctx.strokeStyle = hexAlpha(state.textColor, 0.2);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ix, topY + 32);
    ctx.lineTo(ix + iw, topY + 32);
    ctx.stroke();
    ctx.restore();

    const colophonH =
      92 + (state.showPlayerBar ? 54 : 0) + (creditText ? 30 : 0);
    const lyricsTop = topY + (state.showQuotes ? 86 : 62);
    const availH = Math.max(120, rect.y + rect.h - pad - colophonH - lyricsTop);

    if (state.showQuotes) {
      drawQuoteGlyph(ctx, ix, lyricsTop - 38, iw, state.align, state.textColor);
    }

    const layout = fitLyricsInBox(
      ctx,
      state,
      iw,
      availH,
      fontObj,
      (Number(state.fontSize) || 44) * 1.06,
    );
    const extra = Math.max(0, availH - layout.totalHeight);
    drawWrappedLyrics(
      ctx,
      layout,
      state,
      fontObj,
      ix,
      lyricsTop + extra * 0.36,
      iw,
      state.textColor,
    );

    let footerBottom = rect.y + rect.h - pad;
    if (creditText) {
      drawCredit(
        ctx,
        creditText,
        ix,
        footerBottom,
        iw,
        "right",
        state.textColor,
      );
      footerBottom -= 28;
    }

    const colY = footerBottom - 68;
    ctx.save();
    ctx.strokeStyle = hexAlpha(state.textColor, 0.2);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ix, colY - 18);
    ctx.lineTo(ix + iw, colY - 18);
    ctx.stroke();
    ctx.restore();

    drawTrackHeader(ctx, state, img, ix, colY, iw, state.textColor, 68);

    if (state.showPlayerBar) {
      drawPlayerBar(ctx, ix, colY - 68, iw, state.textColor, state.durationSec);
    }
  }

  // ------------------------------------------------------------------------
  // TEMPLATE 4: POLAROID INSTANT FILM PRINT (RESPECTS PADDING, QUOTES & BAR)
  // ------------------------------------------------------------------------
  function renderPolaroid(ctx, state, img, width, height) {
    const fontObj = getFontById(state.fontId);
    const creditText = getCreditText(state);
    const pad = clamp(Number(state.padding) || 64, 32, 120);

    drawBackdrop(ctx, state, img, 0, 0, width, height, 0);
    drawGrain(ctx, 0, 0, width, height, 0, state.grain);

    const isAuto = state.ratio === "auto";
    const isWide = state.ratio === "wide";

    let frameW;
    let frameH;
    if (isAuto) {
      const outerPad = Math.round(pad * 0.9);
      frameW = width - outerPad * 2;
      frameH = height - outerPad * 2;
    } else {
      frameW = Math.min(width * (isWide ? 0.5 : 0.84), 880);
      frameH = Math.min(height * 0.86, isWide ? height * 0.88 : frameW * 1.28);
    }

    const fx = (width - frameW) / 2;
    const fy = (height - frameH) / 2;
    const framePad = Math.round(
      clamp(pad * 0.72, 34, Math.min(76, frameW * 0.11)),
    );
    const innerW = frameW - framePad * 2;
    const printBg = "#faf7f2";
    const printInk = "#1c1917";
    const printRad = Math.min(20, Number(state.radius) || 12);

    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 22;
    roundRectPath(ctx, fx, fy, frameW, frameH, printRad);
    ctx.fillStyle = printBg;
    ctx.fill();
    ctx.restore();

    drawGrain(ctx, fx, fy, frameW, frameH, printRad, Math.max(14, state.grain));

    const showArt = Boolean(state.showCover && img);
    const photoH = showArt
      ? Math.round(Math.min(innerW * 0.72, isAuto ? 580 : frameH * 0.46))
      : 0;
    const photoX = fx + framePad;
    const photoY = fy + framePad;

    if (showArt) {
      drawCoverFit(ctx, img, photoX, photoY, innerW, photoH, 4);
      ctx.save();
      ctx.strokeStyle = "rgba(28, 25, 23, 0.1)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(photoX, photoY, innerW, photoH);
      ctx.restore();
    }

    const chinTop =
      (showArt ? photoY + photoH + 30 : photoY + 12) +
      (state.showQuotes ? 34 : 0);
    const metaReserve =
      52 + (state.showPlayerBar ? 58 : 0) + (creditText ? 28 : 0);
    const availH = Math.max(84, fy + frameH - framePad - metaReserve - chinTop);

    if (state.showQuotes) {
      drawQuoteGlyph(ctx, photoX, chinTop - 32, innerW, state.align, printInk);
    }

    const layout = fitLyricsInBox(
      ctx,
      state,
      innerW,
      availH,
      fontObj,
      (Number(state.fontSize) || 44) * 0.78,
    );
    const extra = Math.max(0, availH - layout.totalHeight);
    drawWrappedLyrics(
      ctx,
      layout,
      state,
      fontObj,
      photoX,
      chinTop + extra * 0.35,
      innerW,
      printInk,
    );

    let bottomCursor = fy + frameH - framePad;
    if (creditText) {
      drawCredit(
        ctx,
        creditText,
        photoX,
        bottomCursor + Math.round(framePad * 0.42),
        innerW,
        state.align,
        printInk,
      );
      bottomCursor -= 10;
    }

    // Track stamp
    ctx.save();
    ctx.textBaseline = "bottom";
    ctx.fillStyle = printInk;
    ctx.font = '700 22px "Space Grotesk", "Noto Sans Devanagari", sans-serif';
    const songStr =
      String(state.song || "Untitled Track").trim() || "Untitled Track";
    const artistStr = String(state.artist || "Artist").trim() || "Artist";

    if (state.align === "center") {
      ctx.textAlign = "center";
      drawTruncatedText(
        ctx,
        `${songStr} — ${artistStr}`,
        photoX + innerW / 2,
        bottomCursor,
        innerW,
      );
    } else if (state.align === "right") {
      ctx.textAlign = "right";
      drawTruncatedText(
        ctx,
        `${songStr} — ${artistStr}`,
        photoX + innerW,
        bottomCursor,
        innerW,
      );
    } else {
      ctx.textAlign = "left";
      drawTruncatedText(
        ctx,
        `${songStr} — ${artistStr}`,
        photoX,
        bottomCursor,
        innerW,
      );
    }
    ctx.restore();

    if (state.showPlayerBar) {
      drawPlayerBar(
        ctx,
        photoX,
        bottomCursor - 76,
        innerW,
        printInk,
        state.durationSec,
      );
    }
  }

  // ------------------------------------------------------------------------
  // TEMPLATE 5: VINYL RECORD SLEEVE (WRAPS METADATA CLEANLY AT HIGH PADDING)
  // ------------------------------------------------------------------------
  function renderVinyl(ctx, state, img, width, height) {
    const rect = getInnerCardRect(state, width, height);
    const fontObj = getFontById(state.fontId);
    const pad =
      clamp(Number(state.padding) || 64, 34, 114) * (rect.framed ? 0.88 : 1);
    const creditText = getCreditText(state);

    if (rect.framed) {
      drawStageBackdrop(ctx, state, img, width, height);
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.44)";
      ctx.shadowBlur = 52;
      ctx.shadowOffsetY = 22;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius);
      ctx.fillStyle = state.bgColor;
      ctx.fill();
      ctx.restore();
    }

    drawBackdrop(ctx, state, img, rect.x, rect.y, rect.w, rect.h, rect.radius);
    drawGrain(ctx, rect.x, rect.y, rect.w, rect.h, rect.radius, state.grain);

    const ix = rect.x + pad;
    const iw = rect.w - pad * 2;
    const topY = rect.y + pad;

    const showArt = Boolean(state.showCover && img);
    const sleeveSize = showArt ? Math.min(196, Math.round(rect.w * 0.23)) : 0;
    let headerBlockH = 74;

    if (showArt) {
      const discR = sleeveSize * 0.47;
      const discCx = ix + sleeveSize + discR * 0.48;
      const discCy = topY + sleeveSize / 2;

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#111216";
      ctx.beginPath();
      ctx.arc(discCx, discCy, discR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 1.2;
      for (const ratio of [0.88, 0.76, 0.64, 0.52]) {
        ctx.beginPath();
        ctx.arc(discCx, discCy, discR * ratio, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = state.bgColor2 || state.bgColor;
      ctx.beginPath();
      ctx.arc(discCx, discCy, discR * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexAlpha(state.textColor, 0.3);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#0a0b0e";
      ctx.beginPath();
      ctx.arc(discCx, discCy, discR * 0.075, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
      ctx.shadowBlur = 20;
      ctx.shadowOffsetX = 6;
      ctx.shadowOffsetY = 8;
      drawCoverFit(ctx, img, ix, topY, sleeveSize, sleeveSize, 8);
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = hexAlpha(state.textColor, 0.16);
      ctx.lineWidth = 1.5;
      roundRectPath(ctx, ix, topY, sleeveSize, sleeveSize, 8);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.fillRect(ix + 10, topY, 2, sleeveSize);
      ctx.restore();

      const metaX = discCx + discR + 24;
      const metaW = ix + iw - metaX;
      const sub = state.album
        ? `${state.artist || "Artist"} · ${state.album}`
        : state.artist || "Artist";

      ctx.save();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";

      if (metaW >= 165) {
        ctx.font = '600 15px "JetBrains Mono", monospace';
        ctx.fillStyle = hexAlpha(state.textColor, 0.55);
        ctx.fillText("SIDE A · 33 RPM", metaX, discCy - 36);

        ctx.font =
          '700 30px "Space Grotesk", "Noto Sans Devanagari", sans-serif';
        ctx.fillStyle = state.textColor;
        drawTruncatedText(
          ctx,
          state.song || "Untitled Track",
          metaX,
          discCy - 4,
          metaW,
        );

        ctx.font =
          '500 21px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
        ctx.fillStyle = hexAlpha(state.textColor, 0.72);
        drawTruncatedText(ctx, sub, metaX, discCy + 28, metaW);
        headerBlockH = sleeveSize;
      } else {
        // Stack metadata cleanly below sleeve when card padding is very tight
        const stackY = topY + sleeveSize + 30;
        ctx.font =
          '700 28px "Space Grotesk", "Noto Sans Devanagari", sans-serif';
        ctx.fillStyle = state.textColor;
        drawTruncatedText(ctx, state.song || "Untitled Track", ix, stackY, iw);

        ctx.font =
          '500 20px "Plus Jakarta Sans", "Noto Sans Devanagari", sans-serif';
        ctx.fillStyle = hexAlpha(state.textColor, 0.72);
        drawTruncatedText(ctx, sub, ix, stackY + 32, iw);
        headerBlockH = sleeveSize + 76;
      }
      ctx.restore();
    } else {
      headerBlockH = drawTrackHeader(
        ctx,
        state,
        null,
        ix,
        topY,
        iw,
        state.textColor,
        0,
      );
    }

    const ruleY = topY + headerBlockH + 26;
    ctx.save();
    ctx.strokeStyle = hexAlpha(state.textColor, 0.16);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(ix, ruleY);
    ctx.lineTo(ix + iw, ruleY);
    ctx.stroke();
    ctx.restore();

    const footerReserve =
      (state.showPlayerBar ? 60 : 0) + (creditText ? 34 : 0);
    const lyricsTop = ruleY + (state.showQuotes ? 48 : 34);
    const availH = Math.max(
      110,
      rect.y + rect.h - pad - footerReserve - lyricsTop,
    );

    if (state.showQuotes) {
      drawQuoteGlyph(ctx, ix, lyricsTop - 36, iw, state.align, state.textColor);
    }

    const layout = fitLyricsInBox(
      ctx,
      state,
      iw,
      availH,
      fontObj,
      Number(state.fontSize) || 44,
    );
    const extra = Math.max(0, availH - layout.totalHeight);
    drawWrappedLyrics(
      ctx,
      layout,
      state,
      fontObj,
      ix,
      lyricsTop + extra * 0.38,
      iw,
      state.textColor,
    );

    let bottomCursor = rect.y + rect.h - pad;
    if (creditText) {
      drawCredit(
        ctx,
        creditText,
        ix,
        bottomCursor,
        iw,
        state.align,
        state.textColor,
      );
      bottomCursor -= 32;
    }
    if (state.showPlayerBar) {
      drawPlayerBar(
        ctx,
        ix,
        bottomCursor - 42,
        iw,
        state.textColor,
        state.durationSec,
      );
    }
  }

  // ------------------------------------------------------------------------
  // 7. UNIFIED DRAW PIPELINE & HIGH-DPI EXPORT
  // ------------------------------------------------------------------------
  function drawCard(
    ctx,
    state,
    coverImg,
    width,
    height,
    opaqueBgForJpg = false,
  ) {
    ctx.clearRect(0, 0, width, height);

    if (opaqueBgForJpg) {
      ctx.fillStyle = state.bgColor || "#111216";
      ctx.fillRect(0, 0, width, height);
    }

    switch (state.template) {
      case "glass":
        renderGlass(ctx, state, coverImg, width, height);
        break;
      case "editorial":
        renderEditorial(ctx, state, coverImg, width, height);
        break;
      case "polaroid":
        renderPolaroid(ctx, state, coverImg, width, height);
        break;
      case "vinyl":
        renderVinyl(ctx, state, coverImg, width, height);
        break;
      case "classic":
      default:
        renderClassic(ctx, state, coverImg, width, height);
        break;
    }
  }

  function renderPreview(canvas, state, coverImg) {
    if (!canvas) return { width: 1080, height: 1080 };
    const ctx = canvas.getContext("2d");
    const dims = computeCanvasDimensions(ctx, state, coverImg);

    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawCard(ctx, state, coverImg, dims.width, dims.height, false);
    ctx.restore();

    return dims;
  }

  function buildExportFilename(state, ext) {
    const slug = (str) =>
      String(str || "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 32);

    const songSlug = slug(state.song) || "lyrics-card";
    const artistSlug = slug(state.artist);
    return artistSlug
      ? `${songSlug}-${artistSlug}.${ext}`
      : `${songSlug}.${ext}`;
  }

  async function exportCardBlob(state, coverImg, { forcePng = false } = {}) {
    const measureCanvas = document.createElement("canvas");
    const measureCtx = measureCanvas.getContext("2d");
    const dims = computeCanvasDimensions(measureCtx, state, coverImg);

    const requestedScale = clamp(Number(state.exportScale) || 2, 1, 3);
    const maxEdge = Math.max(dims.width, dims.height);
    const safeScale =
      maxEdge * requestedScale > 4200
        ? Math.max(1, Math.floor(4200 / maxEdge))
        : requestedScale;

    const outW = Math.round(dims.width * safeScale);
    const outH = Math.round(dims.height * safeScale);

    const off = document.createElement("canvas");
    off.width = outW;
    off.height = outH;
    const ctx = off.getContext("2d");

    const isJpg = !forcePng && state.exportFormat === "jpg";
    const mime = isJpg ? "image/jpeg" : "image/png";
    const ext = isJpg ? "jpg" : "png";

    ctx.save();
    ctx.scale(safeScale, safeScale);
    drawCard(ctx, state, coverImg, dims.width, dims.height, isJpg);
    ctx.restore();

    const blob = await new Promise((resolve, reject) => {
      try {
        off.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))),
          mime,
          isJpg ? 0.94 : 1.0,
        );
      } catch (err) {
        reject(err);
      }
    });

    return {
      blob,
      width: outW,
      height: outH,
      mime,
      ext,
      filename: buildExportFilename(state, ext),
    };
  }

  window.LyricsCard.RENDERER = {
    loadCoverImage,
    extractPaletteFromImage,
    renderPreview,
    exportCardBlob,
  };
})();
