/**
 * ==========================================================================
 * LYRICSCARD — Studio Controller (v2.1)
 * Worker Omni-Search · Fixed Firefox Share/Clipboard · Auto-Save · PWA
 * ==========================================================================
 */

(() => {
  "use strict";

  const { PRESETS, SEARCH, RENDERER } = window.LyricsCard;
  const {
    CONFIG,
    TEMPLATES,
    RATIOS,
    FONTS,
    PALETTES,
    SAMPLES,
    DEFAULT_STATE,
    getRatioById,
    cleanLyricsText,
  } = PRESETS;

  const $ = (id) => document.getElementById(id);

  const EMPTY_COVER_PLACEHOLDER = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
      <rect width="64" height="64" rx="8" fill="#1b1e24"/>
      <path d="M26 42V24l15-3v17" stroke="#6c7280" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="23" cy="42" r="4" fill="#6c7280"/>
      <circle cx="38" cy="38" r="4" fill="#6c7280"/>
    </svg>`,
  )}`;

  // ------------------------------------------------------------------------
  // HELPERS
  // ------------------------------------------------------------------------
  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function debounce(fn, ms) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  }

  function safeGetJson(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function safeSetJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function isEditableTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      el.isContentEditable
    );
  }

  function fileToResizedDataUrl(file, maxEdge = 800) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read file"));
      reader.onload = () => {
        const rawUrl = reader.result;
        const img = new Image();
        img.onload = () => {
          const w = img.naturalWidth || img.width;
          const h = img.naturalHeight || img.height;
          if (!w || !h) {
            resolve(rawUrl);
            return;
          }
          const scale = Math.min(1, maxEdge / Math.max(w, h));
          const tw = Math.max(1, Math.round(w * scale));
          const th = Math.max(1, Math.round(h * scale));
          const off = document.createElement("canvas");
          off.width = tw;
          off.height = th;
          const ctx = off.getContext("2d");
          ctx.drawImage(img, 0, 0, tw, th);
          try {
            resolve(off.toDataURL("image/jpeg", 0.9));
          } catch {
            resolve(rawUrl);
          }
        };
        img.onerror = () => resolve(rawUrl);
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  // ------------------------------------------------------------------------
  // STUDIO CONTROLLER
  // ------------------------------------------------------------------------
  class LyricsCardApp {
    constructor() {
      this.state = this.loadState();
      this.workspace = this.loadWorkspaceTheme();

      this.coverImg = null;
      this.coverLoadToken = 0;
      this.extractedPalettes = [];
      this.sampleIndex = 0;
      this.renderQueued = false;
      this.exporting = false;

      this.searchToken = 0;
      this.searchResults = [];
      this.highlightedIndex = -1;
      this.pickerLines = [];
      this.pickedIndices = new Set();

      this.activeModal = null;
      this.modalTrigger = null;
      this.deferredInstallPrompt = null;
      this.resetArmed = false;
      this.resetTimer = null;

      this.cacheDom();
      this.buildStaticGrids();
      this.applyWorkspaceTheme();
      this.syncControlsFromState();
      this.bindEvents();
      this.setupPwa();

      this.loadActiveCover({ autoApplyPalette: false });

      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => this.scheduleRender());
      }
    }

    // ----------------------------------------------------------------------
    // 1. PERSISTENCE
    // ----------------------------------------------------------------------
    loadWorkspaceTheme() {
      try {
        return localStorage.getItem(CONFIG.workspaceStorageKey) === "light"
          ? "light"
          : "dark";
      } catch {
        return "dark";
      }
    }

    loadState() {
      const saved = safeGetJson(CONFIG.stateStorageKey);
      if (!saved || typeof saved !== "object") {
        return {
          ...DEFAULT_STATE,
          spotlightLines: [...DEFAULT_STATE.spotlightLines],
        };
      }
      const merged = { ...DEFAULT_STATE, ...saved };
      merged.spotlightLines = Array.isArray(saved.spotlightLines)
        ? saved.spotlightLines.filter((n) => Number.isInteger(n) && n >= 0)
        : [];
      return merged;
    }

    persistState() {
      if (safeSetJson(CONFIG.stateStorageKey, this.state)) return;
      const slim = { ...this.state, coverSrc: DEFAULT_STATE.coverSrc };
      safeSetJson(CONFIG.stateStorageKey, slim);
    }

    // ----------------------------------------------------------------------
    // 2. DOM CACHE
    // ----------------------------------------------------------------------
    cacheDom() {
      this.dom = {
        root: document.documentElement,
        themeColorMeta: $("themeColorMeta"),

        // Topbar & Omni-Search
        omniWrap: $("omniWrap"),
        omniInput: $("omniInput"),
        omniSpinner: $("omniSpinner"),
        omniClearBtn: $("omniClearBtn"),
        searchDropdown: $("searchDropdown"),
        searchStatusText: $("searchStatusText"),
        searchResultsList: $("searchResultsList"),

        workspaceThemeBtn: $("workspaceThemeBtn"),
        wsIconSun: $("wsIconSun"),
        wsIconMoon: $("wsIconMoon"),
        helpBtn: $("helpBtn"),
        copyBtn: $("copyBtn"),
        shareBtn: $("shareBtn"),
        downloadBtn: $("downloadBtn"),
        downloadBtnText: $("downloadBtnText"),

        // Inspector Tabs
        tabBtns: Array.from(document.querySelectorAll(".tab-btn[data-tab]")),
        tabPanels: {
          content: $("tab-content"),
          style: $("tab-style"),
          layout: $("tab-layout"),
        },

        // Tab 1: Content
        lyricsPickerBox: $("lyricsPickerBox"),
        lyricsPickerTitle: $("lyricsPickerTitle"),
        closeLyricsPickerBtn: $("closeLyricsPickerBtn"),
        lyricsPickerList: $("lyricsPickerList"),
        lyricsPickerCount: $("lyricsPickerCount"),
        clearPickedLinesBtn: $("clearPickedLinesBtn"),

        fetchLyricsBtn: $("fetchLyricsBtn"),
        webLyricsBtn: $("webLyricsBtn"),
        songInput: $("songInput"),
        artistInput: $("artistInput"),
        albumInput: $("albumInput"),
        coverThumb: $("coverThumb"),
        uploadCoverBtn: $("uploadCoverBtn"),
        removeCoverBtn: $("removeCoverBtn"),
        coverFileInput: $("coverFileInput"),
        coverUrlInput: $("coverUrlInput"),
        cleanLyricsBtn: $("cleanLyricsBtn"),
        sampleCardBtn: $("sampleCardBtn"),
        lyricsInput: $("lyricsInput"),
        spotlightSection: $("spotlightSection"),
        clearSpotlightBtn: $("clearSpotlightBtn"),
        spotlightList: $("spotlightList"),

        // Tab 2: Style
        templateGrid: $("templateGrid"),
        bgModeBtns: Array.from(document.querySelectorAll("[data-bg-mode]")),
        extractedPaletteBlock: $("extractedPaletteBlock"),
        autoMatchCoverBtn: $("autoMatchCoverBtn"),
        extractedSwatches: $("extractedSwatches"),
        presetSwatches: $("presetSwatches"),
        bgColorInput: $("bgColorInput"),
        bgColor2Input: $("bgColor2Input"),
        textColorInput: $("textColorInput"),
        fontGrid: $("fontGrid"),
        alignBtns: Array.from(document.querySelectorAll("[data-align]")),
        fontSizeRange: $("fontSizeRange"),
        fontSizeVal: $("fontSizeVal"),
        lineHeightRange: $("lineHeightRange"),
        lineHeightVal: $("lineHeightVal"),

        // Tab 3: Layout & Export
        ratioGrid: $("ratioGrid"),
        paddingRange: $("paddingRange"),
        paddingVal: $("paddingVal"),
        radiusRange: $("radiusRange"),
        radiusVal: $("radiusVal"),
        blurSliderField: $("blurSliderField"),
        blurRange: $("blurRange"),
        blurVal: $("blurVal"),
        grainRange: $("grainRange"),
        grainVal: $("grainVal"),
        toggleCover: $("toggleCover"),
        togglePlayerBar: $("togglePlayerBar"),
        toggleQuotes: $("toggleQuotes"),
        toggleOuterFrame: $("toggleOuterFrame"),
        creditModeBtns: Array.from(
          document.querySelectorAll("[data-credit-mode]"),
        ),
        customCreditField: $("customCreditField"),
        customCreditInput: $("customCreditInput"),
        exportFormatBtns: Array.from(
          document.querySelectorAll("[data-export-format]"),
        ),
        exportScaleBtns: Array.from(
          document.querySelectorAll("[data-export-scale]"),
        ),
        resetCardBtn: $("resetCardBtn"),
        installBtns: Array.from(
          document.querySelectorAll("#installAppBtn, [data-install-app]"),
        ),

        // Stage
        stageArea: $("stageArea"),
        cardCanvas: $("cardCanvas"),
        dimBadge: $("dimBadge"),
        stageAutoColorBtn: $("stageAutoColorBtn"),
        stageShuffleBtn: $("stageShuffleBtn"),

        // Modal & Toast
        backdrop: $("backdrop"),
        helpModal: $("helpModal"),
        toastRegion: $("toastRegion"),
        srAnnouncer: $("srAnnouncer"),
      };
    }

    // ----------------------------------------------------------------------
    // 3. BUILD DYNAMIC INSPECTOR GRIDS
    // ----------------------------------------------------------------------
    buildStaticGrids() {
      if (this.dom.templateGrid) {
        this.dom.templateGrid.innerHTML = TEMPLATES.map(
          (tpl) => `
          <button type="button" class="template-card" role="radio" aria-checked="false" data-template="${tpl.id}" title="${escapeHtml(tpl.desc)}">
            <span class="template-thumb">${tpl.thumbSvg}</span>
            <span>${escapeHtml(tpl.name)}</span>
          </button>
        `,
        ).join("");
      }

      if (this.dom.presetSwatches) {
        this.dom.presetSwatches.innerHTML = PALETTES.map(
          (pal) => `
          <button
            type="button"
            class="swatch-btn"
            data-preset-palette="${pal.id}"
            title="${escapeHtml(pal.name)}"
            aria-label="${escapeHtml(pal.name)} color palette"
            style="background: linear-gradient(135deg, ${pal.bgColor}, ${pal.bgColor2});"
          ></button>
        `,
        ).join("");
      }

      if (this.dom.fontGrid) {
        this.dom.fontGrid.innerHTML = FONTS.map(
          (f) => `
          <button type="button" class="font-card" role="radio" aria-checked="false" data-font="${f.id}">
            <span class="font-card-sample" style="font-family:${escapeHtml(f.family)}; font-style:${f.italic ? "italic" : "normal"};">${escapeHtml(f.sample)}</span>
            <span class="font-card-meta">${escapeHtml(f.name)}</span>
          </button>
        `,
        ).join("");
      }

      if (this.dom.ratioGrid) {
        this.dom.ratioGrid.innerHTML = RATIOS.map(
          (r) => `
          <button type="button" class="ratio-btn" role="radio" aria-checked="false" data-ratio="${r.id}">
            <span class="ratio-glyph" style="width:${r.glyphW}px; height:${r.glyphH}px;" aria-hidden="true"></span>
            <span class="ratio-title">${escapeHtml(r.label)}</span>
            <span class="ratio-sub">${escapeHtml(r.sub)}</span>
          </button>
        `,
        ).join("");
      }
    }

    // ----------------------------------------------------------------------
    // 4. WORKSPACE THEME & CONTROL SYNC
    // ----------------------------------------------------------------------
    applyWorkspaceTheme() {
      const isLight = this.workspace === "light";
      this.dom.root.setAttribute("data-workspace", isLight ? "light" : "dark");
      this.dom.themeColorMeta?.setAttribute(
        "content",
        isLight ? "#f4f3ef" : "#0d0e11",
      );

      if (this.dom.wsIconSun) this.dom.wsIconSun.hidden = isLight;
      if (this.dom.wsIconMoon) this.dom.wsIconMoon.hidden = !isLight;

      try {
        localStorage.setItem(CONFIG.workspaceStorageKey, this.workspace);
      } catch {}
    }

    syncControlsFromState() {
      const s = this.state;

      if (this.dom.songInput) this.dom.songInput.value = s.song || "";
      if (this.dom.artistInput) this.dom.artistInput.value = s.artist || "";
      if (this.dom.albumInput) this.dom.albumInput.value = s.album || "";
      if (this.dom.lyricsInput) this.dom.lyricsInput.value = s.lyrics || "";
      if (this.dom.coverUrlInput)
        this.dom.coverUrlInput.value = s.coverUrl || "";
      this.syncCoverThumb();
      this.renderSpotlightList();

      this.dom.templateGrid
        ?.querySelectorAll("[data-template]")
        .forEach((btn) => {
          const active = btn.dataset.template === s.template;
          btn.classList.toggle("is-active", active);
          btn.setAttribute("aria-checked", String(active));
        });

      this.dom.bgModeBtns.forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.bgMode === s.bgMode);
      });
      if (this.dom.blurSliderField) {
        this.dom.blurSliderField.hidden =
          s.bgMode !== "blur" && s.template !== "glass";
      }

      if (this.dom.bgColorInput) this.dom.bgColorInput.value = s.bgColor;
      if (this.dom.bgColor2Input) this.dom.bgColor2Input.value = s.bgColor2;
      if (this.dom.textColorInput) this.dom.textColorInput.value = s.textColor;
      this.syncActiveSwatches();

      this.dom.fontGrid?.querySelectorAll("[data-font]").forEach((btn) => {
        const active = btn.dataset.font === s.fontId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });

      this.dom.alignBtns.forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.align === s.align);
      });

      if (this.dom.fontSizeRange)
        this.dom.fontSizeRange.value = String(s.fontSize);
      if (this.dom.fontSizeVal)
        this.dom.fontSizeVal.textContent = `${s.fontSize}px`;
      if (this.dom.lineHeightRange)
        this.dom.lineHeightRange.value = String(s.lineHeight);
      if (this.dom.lineHeightVal)
        this.dom.lineHeightVal.textContent = `${Number(s.lineHeight).toFixed(2)}×`;

      this.dom.ratioGrid?.querySelectorAll("[data-ratio]").forEach((btn) => {
        const active = btn.dataset.ratio === s.ratio;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
      });

      if (this.dom.paddingRange)
        this.dom.paddingRange.value = String(s.padding);
      if (this.dom.paddingVal)
        this.dom.paddingVal.textContent = `${s.padding}px`;
      if (this.dom.radiusRange) this.dom.radiusRange.value = String(s.radius);
      if (this.dom.radiusVal) this.dom.radiusVal.textContent = `${s.radius}px`;
      if (this.dom.blurRange) this.dom.blurRange.value = String(s.blur);
      if (this.dom.blurVal) this.dom.blurVal.textContent = `${s.blur}px`;
      if (this.dom.grainRange) this.dom.grainRange.value = String(s.grain);
      if (this.dom.grainVal) this.dom.grainVal.textContent = `${s.grain}%`;

      if (this.dom.toggleCover)
        this.dom.toggleCover.checked = Boolean(s.showCover);
      if (this.dom.togglePlayerBar)
        this.dom.togglePlayerBar.checked = Boolean(s.showPlayerBar);
      if (this.dom.toggleQuotes)
        this.dom.toggleQuotes.checked = Boolean(s.showQuotes);
      if (this.dom.toggleOuterFrame)
        this.dom.toggleOuterFrame.checked = Boolean(s.showOuterFrame);

      this.dom.creditModeBtns.forEach((btn) => {
        btn.classList.toggle(
          "is-active",
          btn.dataset.creditMode === s.creditMode,
        );
      });
      if (this.dom.customCreditField) {
        this.dom.customCreditField.hidden = s.creditMode !== "custom";
      }
      if (this.dom.customCreditInput) {
        this.dom.customCreditInput.value = s.customCredit || "";
      }

      this.dom.exportFormatBtns.forEach((btn) => {
        btn.classList.toggle(
          "is-active",
          btn.dataset.exportFormat === s.exportFormat,
        );
      });
      this.dom.exportScaleBtns.forEach((btn) => {
        btn.classList.toggle(
          "is-active",
          Number(btn.dataset.exportScale) === Number(s.exportScale),
        );
      });
    }

    syncCoverThumb() {
      if (!this.dom.coverThumb) return;
      if (this.state.coverSrc) {
        this.dom.coverThumb.src = SEARCH.proxyCoverUrl(this.state.coverSrc);
        this.dom.coverThumb.style.opacity = "1";
      } else {
        this.dom.coverThumb.src = EMPTY_COVER_PLACEHOLDER;
        this.dom.coverThumb.style.opacity = "0.75";
      }
    }

    syncActiveSwatches() {
      const bg1 = String(this.state.bgColor || "").toLowerCase();
      const bg2 = String(this.state.bgColor2 || "").toLowerCase();

      this.dom.presetSwatches
        ?.querySelectorAll("[data-preset-palette]")
        .forEach((btn) => {
          const pal = PALETTES.find((p) => p.id === btn.dataset.presetPalette);
          const match =
            pal &&
            pal.bgColor.toLowerCase() === bg1 &&
            pal.bgColor2.toLowerCase() === bg2;
          btn.classList.toggle("is-active", Boolean(match));
        });

      this.dom.extractedSwatches
        ?.querySelectorAll("[data-extracted-idx]")
        .forEach((btn) => {
          const pal = this.extractedPalettes[Number(btn.dataset.extractedIdx)];
          const match =
            pal &&
            pal.bgColor.toLowerCase() === bg1 &&
            pal.bgColor2.toLowerCase() === bg2;
          btn.classList.toggle("is-active", Boolean(match));
        });
    }

    // ----------------------------------------------------------------------
    // 5. COVER IMAGE LOADING & AUTO COLOR EXTRACTION
    // ----------------------------------------------------------------------
    async loadActiveCover({ autoApplyPalette = false } = {}) {
      const token = ++this.coverLoadToken;
      this.syncCoverThumb();

      if (!this.state.coverSrc) {
        this.coverImg = null;
        this.extractedPalettes = [];
        this.renderExtractedSwatches();
        this.scheduleRender();
        return;
      }

      const img = await RENDERER.loadCoverImage(this.state.coverSrc);
      if (token !== this.coverLoadToken) return;

      this.coverImg = img;
      if (img && !img._tainted) {
        this.extractedPalettes = RENDERER.extractPaletteFromImage(img);
        this.renderExtractedSwatches();

        if (autoApplyPalette && this.extractedPalettes.length) {
          this.applyPalette(this.extractedPalettes[0]);
        }
      } else {
        this.extractedPalettes = [];
        this.renderExtractedSwatches();
        if (img && img._tainted) {
          this.toast(
            "Remote cover blocks export — upload, paste (Ctrl+V), or search the track instead.",
            3800,
          );
        }
      }

      this.scheduleRender();
    }

    renderExtractedSwatches() {
      if (!this.dom.extractedPaletteBlock || !this.dom.extractedSwatches)
        return;

      if (!this.extractedPalettes.length) {
        this.dom.extractedPaletteBlock.hidden = true;
        this.dom.extractedSwatches.innerHTML = "";
        return;
      }

      this.dom.extractedPaletteBlock.hidden = false;
      this.dom.extractedSwatches.innerHTML = this.extractedPalettes
        .map(
          (pal, idx) => `
          <button
            type="button"
            class="swatch-btn"
            data-extracted-idx="${idx}"
            title="${escapeHtml(pal.name)}"
            aria-label="${escapeHtml(pal.name)}"
            style="background: linear-gradient(135deg, ${pal.bgColor}, ${pal.bgColor2});"
          ></button>
        `,
        )
        .join("");

      this.syncActiveSwatches();
    }

    applyPalette(pal) {
      if (!pal) return;
      this.state.bgColor = pal.bgColor;
      this.state.bgColor2 = pal.bgColor2;
      this.state.textColor = pal.textColor;

      if (this.dom.bgColorInput) this.dom.bgColorInput.value = pal.bgColor;
      if (this.dom.bgColor2Input) this.dom.bgColor2Input.value = pal.bgColor2;
      if (this.dom.textColorInput)
        this.dom.textColorInput.value = pal.textColor;

      this.syncActiveSwatches();
      this.commitChange();
    }

    async importCoverFile(file) {
      if (!file || !file.type.startsWith("image/")) {
        this.toast("Please choose a valid image file (PNG, JPG, WebP).");
        return;
      }
      try {
        const dataUrl = await fileToResizedDataUrl(file, 800);
        this.state.coverSrc = dataUrl;
        this.state.coverUrl = "";
        this.state.showCover = true;
        if (this.dom.coverUrlInput) this.dom.coverUrlInput.value = "";
        if (this.dom.toggleCover) this.dom.toggleCover.checked = true;

        await this.loadActiveCover({ autoApplyPalette: true });
        this.persistState();
        this.toast("Cover updated & palette matched.");
      } catch {
        this.toast("Could not load that image.");
      }
    }

    // ----------------------------------------------------------------------
    // 6. OMNI-SEARCH, LINK DROP & LYRICS PICKER
    // ----------------------------------------------------------------------
    setSearchLoading(loading) {
      if (this.dom.omniSpinner) this.dom.omniSpinner.hidden = !loading;
    }

    openSearchDropdown() {
      if (!this.dom.searchDropdown) return;
      this.dom.searchDropdown.hidden = false;
      this.dom.omniInput?.setAttribute("aria-expanded", "true");
    }

    closeSearchDropdown() {
      if (!this.dom.searchDropdown) return;
      this.dom.searchDropdown.hidden = true;
      this.dom.omniInput?.setAttribute("aria-expanded", "false");
      this.highlightedIndex = -1;
    }

    async runOmniSearch(rawInput) {
      const query = String(rawInput || "").trim();
      if (this.dom.omniClearBtn) this.dom.omniClearBtn.hidden = !query;

      if (!query || (query.length < 2 && !/^https?:\/\//i.test(query))) {
        this.closeSearchDropdown();
        this.setSearchLoading(false);
        return;
      }

      const token = ++this.searchToken;
      this.setSearchLoading(true);

      const res = await SEARCH.searchTracks(query, { limit: 10 });
      if (token !== this.searchToken) return;

      this.setSearchLoading(false);
      this.searchResults = res.tracks || [];
      this.highlightedIndex = this.searchResults.length ? 0 : -1;

      if (this.searchResults.length === 1 && this.searchResults[0].autoSelect) {
        this.selectTrack(this.searchResults[0]);
        if (res.notice) this.toast(res.notice, 3600);
        return;
      }

      if (this.dom.searchStatusText) {
        this.dom.searchStatusText.textContent = res.statusLabel || "Results";
      }

      if (this.dom.searchResultsList) {
        if (!this.searchResults.length) {
          this.dom.searchResultsList.innerHTML = `<div class="search-state">${escapeHtml(
            res.notice || "No matching songs found.",
          )}</div>`;
        } else {
          this.dom.searchResultsList.innerHTML = this.searchResults
            .map(
              (t, idx) => `
              <button type="button" class="search-item${idx === 0 ? " is-highlighted" : ""}" role="option" data-result-idx="${idx}">
                ${
                  t.thumbUrl
                    ? `<img class="search-thumb" src="${escapeHtml(t.thumbUrl)}" alt="" loading="lazy">`
                    : `<span class="search-thumb" aria-hidden="true"></span>`
                }
                <span class="search-meta">
                  <span class="search-title">${escapeHtml(t.song)}</span>
                  <span class="search-sub">${escapeHtml(t.album ? `${t.artist} · ${t.album}` : t.artist || "Unknown artist")}</span>
                </span>
                <span class="search-tag">${escapeHtml(t.source || "Track")}</span>
              </button>
            `,
            )
            .join("");
        }
      }

      this.openSearchDropdown();
    }

    async selectTrack(track) {
      if (!track) return;
      this.closeSearchDropdown();

      this.state.song = track.song || "";
      this.state.artist = track.artist || "";
      this.state.album = track.album || "";
      this.state.durationSec = track.durationSec || null;

      if (track.artworkUrl) {
        this.state.coverSrc = track.artworkUrl;
        this.state.coverUrl = track.artworkUrl;
        this.state.showCover = true;
      }

      if (this.dom.omniInput)
        this.dom.omniInput.value = `${track.song} — ${track.artist}`.trim();
      if (this.dom.omniClearBtn) this.dom.omniClearBtn.hidden = false;

      this.syncControlsFromState();
      this.switchTab("content");

      this.loadActiveCover({ autoApplyPalette: Boolean(track.artworkUrl) });
      this.persistState();

      await this.lookupLyricsForCurrentTrack(track.durationSec || null);
    }

    async lookupLyricsForCurrentTrack(durationSec = null) {
      const song = String(this.state.song || "").trim();
      const artist = String(this.state.artist || "").trim();
      if (!song) {
        this.toast("Enter a song title first to look up lyrics.");
        return;
      }

      if (this.dom.fetchLyricsBtn) {
        this.dom.fetchLyricsBtn.disabled = true;
        this.dom.fetchLyricsBtn.textContent = "Searching…";
      }

      try {
        const res = await SEARCH.fetchLyrics({
          song,
          artist,
          album: this.state.album,
          durationSec: durationSec || this.state.durationSec,
        });

        if (res.found && res.lines.length) {
          this.openLyricsPicker(
            res.lines,
            `${res.matchedTrack || song} — tap up to ${CONFIG.maxPickedLines} lines`,
          );
          this.toast(`Lyrics loaded (${res.source})! Tap lines to add them.`);
        } else if (res.instrumental) {
          this.closeLyricsPicker();
          this.toast("This track is instrumental — type a custom quote below.");
        } else {
          this.closeLyricsPicker();
          this.toast(
            "Not in open lyrics databases — click Web Search or paste lyrics below.",
            3600,
          );
        }
      } finally {
        if (this.dom.fetchLyricsBtn) {
          this.dom.fetchLyricsBtn.disabled = false;
          this.dom.fetchLyricsBtn.textContent = "Find Lyrics";
        }
      }
    }

    openLyricsPicker(lines, titleText) {
      this.pickerLines = lines;
      this.pickedIndices = new Set();

      if (this.dom.lyricsPickerTitle)
        this.dom.lyricsPickerTitle.textContent = titleText;
      if (this.dom.lyricsPickerBox) this.dom.lyricsPickerBox.hidden = false;
      this.renderLyricsPickerList();
    }

    closeLyricsPicker() {
      this.pickerLines = [];
      this.pickedIndices.clear();
      if (this.dom.lyricsPickerBox) this.dom.lyricsPickerBox.hidden = true;
      if (this.dom.lyricsPickerList) this.dom.lyricsPickerList.innerHTML = "";
    }

    renderLyricsPickerList() {
      if (!this.dom.lyricsPickerList) return;

      this.dom.lyricsPickerList.innerHTML = this.pickerLines
        .map((line, idx) => {
          const selected = this.pickedIndices.has(idx);
          return `
            <button type="button" class="lyric-pick-line${selected ? " is-selected" : ""}" data-pick-line="${idx}">
              <span class="lyric-check" aria-hidden="true">${selected ? "✓" : ""}</span>
              <span>${escapeHtml(line)}</span>
            </button>
          `;
        })
        .join("");

      if (this.dom.lyricsPickerCount) {
        this.dom.lyricsPickerCount.textContent = `${this.pickedIndices.size} / ${CONFIG.maxPickedLines} selected`;
      }
    }

    togglePickedLyricLine(idx) {
      if (!Number.isInteger(idx) || idx < 0 || idx >= this.pickerLines.length)
        return;

      if (this.pickedIndices.has(idx)) {
        this.pickedIndices.delete(idx);
      } else {
        if (this.pickedIndices.size >= CONFIG.maxPickedLines) {
          this.toast(
            `You can select up to ${CONFIG.maxPickedLines} lines at once.`,
          );
          return;
        }
        this.pickedIndices.add(idx);
      }

      this.renderLyricsPickerList();

      if (this.pickedIndices.size > 0) {
        const ordered = Array.from(this.pickedIndices)
          .sort((a, b) => a - b)
          .map((i) => this.pickerLines[i]);
        this.state.lyrics = ordered.join("\n");
        this.state.spotlightLines = [];
        if (this.dom.lyricsInput)
          this.dom.lyricsInput.value = this.state.lyrics;
        this.renderSpotlightList();
        this.commitChange();
      }
    }

    // ----------------------------------------------------------------------
    // 7. LINE SPOTLIGHT SELECTOR
    // ----------------------------------------------------------------------
    getTrimmedParagraphs() {
      const safe = String(this.state.lyrics || "").trim();
      if (!safe) return [];
      return safe.replace(/\r\n?/g, "\n").split("\n");
    }

    renderSpotlightList() {
      if (!this.dom.spotlightList || !this.dom.spotlightSection) return;

      const paragraphs = this.getTrimmedParagraphs();
      const nonEmpty = paragraphs
        .map((text, idx) => ({ text: text.trim(), idx }))
        .filter((item) => item.text.length > 0);

      const validSet = new Set(nonEmpty.map((i) => i.idx));
      this.state.spotlightLines = (this.state.spotlightLines || []).filter(
        (i) => validSet.has(i),
      );

      this.dom.spotlightSection.hidden = nonEmpty.length <= 1;
      if (this.dom.clearSpotlightBtn) {
        this.dom.clearSpotlightBtn.hidden =
          this.state.spotlightLines.length === 0;
      }

      if (nonEmpty.length <= 1) {
        this.dom.spotlightList.innerHTML = "";
        return;
      }

      const spotSet = new Set(this.state.spotlightLines);
      this.dom.spotlightList.innerHTML = nonEmpty
        .map((item) => {
          const active = spotSet.has(item.idx);
          return `
            <button type="button" class="spotlight-row${active ? " is-spotlit" : ""}" data-spot-idx="${item.idx}" aria-pressed="${active}">
              <svg class="spotlight-star" width="13" height="13" viewBox="0 0 24 24" fill="${active ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
              </svg>
              <span class="spotlight-text">${escapeHtml(item.text)}</span>
            </button>
          `;
        })
        .join("");
    }

    toggleSpotlightLine(paraIdx) {
      const set = new Set(this.state.spotlightLines || []);
      if (set.has(paraIdx)) set.delete(paraIdx);
      else set.add(paraIdx);
      this.state.spotlightLines = Array.from(set).sort((a, b) => a - b);
      this.renderSpotlightList();
      this.commitChange();
    }

    // ----------------------------------------------------------------------
    // 8. CANVAS RENDERING & HIGH-DPI EXPORT (DEADLOCK-FREE FIREFOX SHARE)
    // ----------------------------------------------------------------------
    scheduleRender() {
      if (this.renderQueued) return;
      this.renderQueued = true;
      requestAnimationFrame(() => {
        this.renderQueued = false;
        const dims = RENDERER.renderPreview(
          this.dom.cardCanvas,
          this.state,
          this.coverImg,
        );
        if (this.dom.dimBadge) {
          const scale = Number(this.state.exportScale) || 2;
          const fmt = String(this.state.exportFormat || "png").toUpperCase();
          this.dom.dimBadge.textContent = `${dims.width} × ${dims.height} · ${scale}× ${fmt}`;
        }
      });
    }

    commitChange() {
      this.scheduleRender();
      this.debouncedPersist();
    }

    checkExportSafety() {
      if (this.state.showCover && this.coverImg && this.coverImg._tainted) {
        this.toast(
          "This external cover image blocks browser export. Upload, paste (Ctrl+V), or search the track instead.",
          4200,
        );
        return false;
      }
      return true;
    }

    async downloadCard() {
      if (this.exporting || !this.checkExportSafety()) return;
      this.exporting = true;
      if (this.dom.downloadBtn) this.dom.downloadBtn.disabled = true;
      if (this.dom.downloadBtnText)
        this.dom.downloadBtnText.textContent = "Exporting…";

      try {
        const res = await RENDERER.exportCardBlob(this.state, this.coverImg);
        const url = URL.createObjectURL(res.blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = res.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        this.toast(
          `Exported ${res.width}×${res.height} ${res.ext.toUpperCase()}`,
        );
      } catch {
        this.toast(
          "Export failed — try removing external cover URLs or lowering scale.",
        );
      } finally {
        this.exporting = false;
        if (this.dom.downloadBtn) this.dom.downloadBtn.disabled = false;
        if (this.dom.downloadBtnText)
          this.dom.downloadBtnText.textContent = "Export";
      }
    }

    async copyCardToClipboard({ fromShareFallback = false } = {}) {
      if (this.exporting || !this.checkExportSafety()) return;

      if (!navigator.clipboard || typeof window.ClipboardItem === "undefined") {
        this.toast(
          fromShareFallback
            ? "Browser share & image copy unavailable — downloading card instead."
            : "Image clipboard isn't supported here — downloading card instead.",
        );
        await this.downloadCard();
        return;
      }

      this.exporting = true;
      try {
        // Pass Promise<Blob> directly so Firefox/Safari preserve transient user activation
        const blobPromise = RENDERER.exportCardBlob(this.state, this.coverImg, {
          forcePng: true,
        }).then((r) => r.blob);

        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blobPromise }),
          ]);
        } catch {
          // Fallback for browsers requiring a resolved Blob
          const resolvedBlob = await blobPromise;
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": resolvedBlob }),
          ]);
        }

        this.toast(
          fromShareFallback
            ? "PNG copied to clipboard (native Share is mobile-only)."
            : "PNG card copied to clipboard.",
        );
      } catch {
        this.toast(
          "Clipboard copy blocked by browser — click Export to save PNG.",
          3400,
        );
      } finally {
        this.exporting = false;
      }
    }

    async shareCard() {
      if (this.exporting || !this.checkExportSafety()) return;

      // Desktop Firefox & browsers without Web Share API go straight to clipboard PNG copy
      if (
        typeof navigator.share !== "function" ||
        typeof navigator.canShare !== "function"
      ) {
        await this.copyCardToClipboard({ fromShareFallback: true });
        return;
      }

      this.exporting = true;
      let shouldFallbackCopy = false;

      try {
        const res = await RENDERER.exportCardBlob(this.state, this.coverImg);
        const file = new File([res.blob], res.filename, { type: res.mime });

        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: this.state.song || "LyricsCard",
            text: this.state.artist
              ? `${this.state.song} — ${this.state.artist}`
              : this.state.song,
            files: [file],
          });
          this.toast("Card shared!");
        } else {
          shouldFallbackCopy = true;
        }
      } catch (err) {
        if (err && err.name !== "AbortError") {
          shouldFallbackCopy = true;
        }
      } finally {
        this.exporting = false;
      }

      if (shouldFallbackCopy) {
        await this.copyCardToClipboard({ fromShareFallback: true });
      }
    }

    // ----------------------------------------------------------------------
    // 9. TABS, SAMPLES, MODALS & TOASTS
    // ----------------------------------------------------------------------
    switchTab(tabId) {
      if (!this.dom.tabPanels[tabId]) return;
      this.dom.tabBtns.forEach((btn) => {
        const active = btn.dataset.tab === tabId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      Object.entries(this.dom.tabPanels).forEach(([id, panel]) => {
        if (panel) panel.hidden = id !== tabId;
      });
    }

    cycleSampleCard() {
      this.sampleIndex = (this.sampleIndex + 1) % SAMPLES.length;
      const sample = SAMPLES[this.sampleIndex];
      this.closeLyricsPicker();

      this.state = {
        ...this.state,
        song: sample.song,
        artist: sample.artist,
        album: sample.album,
        durationSec: sample.durationSec || null,
        lyrics: sample.lyrics,
        spotlightLines: [...sample.spotlightLines],
        template: sample.template,
        bgMode: sample.bgMode,
        bgColor: sample.bgColor,
        bgColor2: sample.bgColor2,
        textColor: sample.textColor,
        fontId: sample.fontId,
        align: sample.align,
        coverSrc: sample.coverSrc,
        coverUrl: "",
        showCover: true,
      };

      this.syncControlsFromState();
      this.loadActiveCover({ autoApplyPalette: false });
      this.persistState();
      this.toast(`Loaded sample: ${sample.song}`);
    }

    openModal(modalEl, triggerEl = document.activeElement) {
      if (!modalEl) return;
      this.activeModal = modalEl;
      this.modalTrigger = triggerEl instanceof HTMLElement ? triggerEl : null;

      this.dom.backdrop?.classList.add("is-open");
      this.dom.backdrop?.setAttribute("aria-hidden", "false");
      modalEl.classList.add("is-open");
      modalEl.setAttribute("aria-hidden", "false");
      requestAnimationFrame(() => modalEl.focus({ preventScroll: true }));
    }

    closeModal() {
      if (!this.activeModal) return;
      this.activeModal.classList.remove("is-open");
      this.activeModal.setAttribute("aria-hidden", "true");
      this.dom.backdrop?.classList.remove("is-open");
      this.dom.backdrop?.setAttribute("aria-hidden", "true");

      const prev = this.modalTrigger;
      this.activeModal = null;
      this.modalTrigger = null;
      if (prev && prev.isConnected) prev.focus({ preventScroll: true });
    }

    toast(message, duration = 2800) {
      if (!this.dom.toastRegion) return;
      while (this.dom.toastRegion.children.length >= 2) {
        this.dom.toastRegion.firstElementChild.remove();
      }
      const el = document.createElement("div");
      el.className = "toast";
      el.textContent = message;
      this.dom.toastRegion.appendChild(el);
      requestAnimationFrame(() => el.classList.add("is-visible"));
      setTimeout(() => {
        el.classList.remove("is-visible");
        setTimeout(() => el.remove(), 180);
      }, duration);

      if (this.dom.srAnnouncer) {
        this.dom.srAnnouncer.textContent = message;
      }
    }

    // ----------------------------------------------------------------------
    // 10. EVENT BINDINGS & PWA
    // ----------------------------------------------------------------------
    bindEvents() {
      this.debouncedPersist = debounce(() => this.persistState(), 350);
      const debouncedSearch = debounce((val) => this.runOmniSearch(val), 360);
      const debouncedUrlLoad = debounce((url) => {
        const clean = String(url || "").trim();
        this.state.coverUrl = clean;
        this.state.coverSrc = clean;
        if (clean) {
          this.state.showCover = true;
          if (this.dom.toggleCover) this.dom.toggleCover.checked = true;
        }
        this.loadActiveCover({ autoApplyPalette: Boolean(clean) });
        this.persistState();
      }, 450);

      // Omni-Search input & instant link drop
      this.dom.omniInput?.addEventListener("input", (e) => {
        const val = e.target.value;
        if (this.dom.omniClearBtn) this.dom.omniClearBtn.hidden = !val.trim();
        if (/https?:\/\/[^\s]+/i.test(val)) {
          this.runOmniSearch(val);
        } else {
          debouncedSearch(val);
        }
      });

      this.dom.omniInput?.addEventListener("keydown", (e) => {
        if (this.dom.searchDropdown?.hidden) {
          if (e.key === "Enter" && this.dom.omniInput.value.trim()) {
            e.preventDefault();
            this.runOmniSearch(this.dom.omniInput.value);
          }
          return;
        }

        if (e.key === "ArrowDown" && this.searchResults.length) {
          e.preventDefault();
          this.highlightedIndex =
            (this.highlightedIndex + 1) % this.searchResults.length;
          this.updateSearchHighlight();
        } else if (e.key === "ArrowUp" && this.searchResults.length) {
          e.preventDefault();
          this.highlightedIndex =
            (this.highlightedIndex - 1 + this.searchResults.length) %
            this.searchResults.length;
          this.updateSearchHighlight();
        } else if (e.key === "Enter" && this.highlightedIndex >= 0) {
          e.preventDefault();
          this.selectTrack(this.searchResults[this.highlightedIndex]);
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.closeSearchDropdown();
        }
      });

      this.dom.omniClearBtn?.addEventListener("click", () => {
        if (this.dom.omniInput) {
          this.dom.omniInput.value = "";
          this.dom.omniInput.focus();
        }
        this.dom.omniClearBtn.hidden = true;
        this.closeSearchDropdown();
      });

      this.dom.searchResultsList?.addEventListener("click", (e) => {
        const item = e.target.closest("[data-result-idx]");
        if (!item) return;
        const idx = Number(item.dataset.resultIdx);
        if (this.searchResults[idx]) this.selectTrack(this.searchResults[idx]);
      });

      document.addEventListener("click", (e) => {
        if (this.dom.omniWrap && !this.dom.omniWrap.contains(e.target)) {
          this.closeSearchDropdown();
        }
      });

      // Topbar buttons
      this.dom.workspaceThemeBtn?.addEventListener("click", () => {
        this.workspace = this.workspace === "light" ? "dark" : "light";
        this.applyWorkspaceTheme();
      });
      this.dom.helpBtn?.addEventListener("click", (e) => {
        this.openModal(this.dom.helpModal, e.currentTarget);
      });
      this.dom.downloadBtn?.addEventListener("click", () =>
        this.downloadCard(),
      );
      this.dom.copyBtn?.addEventListener("click", () =>
        this.copyCardToClipboard(),
      );
      this.dom.shareBtn?.addEventListener("click", () => this.shareCard());

      // Inspector tabs
      this.dom.tabBtns.forEach((btn) => {
        btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
      });

      // Content inputs
      this.dom.songInput?.addEventListener("input", (e) => {
        this.state.song = e.target.value;
        this.commitChange();
      });
      this.dom.artistInput?.addEventListener("input", (e) => {
        this.state.artist = e.target.value;
        this.commitChange();
      });
      this.dom.albumInput?.addEventListener("input", (e) => {
        this.state.album = e.target.value;
        this.commitChange();
      });
      this.dom.lyricsInput?.addEventListener("input", (e) => {
        this.state.lyrics = e.target.value;
        this.renderSpotlightList();
        this.commitChange();
      });

      // Lyrics tools
      this.dom.fetchLyricsBtn?.addEventListener("click", () =>
        this.lookupLyricsForCurrentTrack(),
      );
      this.dom.webLyricsBtn?.addEventListener("click", () => {
        const song = String(this.state.song || "").trim();
        if (!song) {
          this.toast("Enter a song title first.");
          return;
        }
        const url = SEARCH.buildWebLyricsSearchUrl(song, this.state.artist);
        window.open(url, "_blank", "noopener,noreferrer");
      });

      this.dom.closeLyricsPickerBtn?.addEventListener("click", () =>
        this.closeLyricsPicker(),
      );
      this.dom.clearPickedLinesBtn?.addEventListener("click", () => {
        this.pickedIndices.clear();
        this.renderLyricsPickerList();
      });
      this.dom.lyricsPickerList?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-pick-line]");
        if (btn) this.togglePickedLyricLine(Number(btn.dataset.pickLine));
      });

      this.dom.cleanLyricsBtn?.addEventListener("click", () => {
        const cleaned = cleanLyricsText(this.state.lyrics);
        if (cleaned === this.state.lyrics) {
          this.toast("Lyrics already look clean.");
          return;
        }
        this.state.lyrics = cleaned;
        this.state.spotlightLines = [];
        if (this.dom.lyricsInput) this.dom.lyricsInput.value = cleaned;
        this.renderSpotlightList();
        this.commitChange();
        this.toast("Stripped tags, timestamps & extra spaces.");
      });

      this.dom.sampleCardBtn?.addEventListener("click", () =>
        this.cycleSampleCard(),
      );
      this.dom.stageShuffleBtn?.addEventListener("click", () =>
        this.cycleSampleCard(),
      );

      // Spotlight punchlines
      this.dom.spotlightList?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-spot-idx]");
        if (btn) this.toggleSpotlightLine(Number(btn.dataset.spotIdx));
      });
      this.dom.clearSpotlightBtn?.addEventListener("click", () => {
        this.state.spotlightLines = [];
        this.renderSpotlightList();
        this.commitChange();
      });

      // Cover artwork controls
      this.dom.uploadCoverBtn?.addEventListener("click", () =>
        this.dom.coverFileInput?.click(),
      );
      this.dom.coverFileInput?.addEventListener("change", (e) => {
        const file = e.target.files?.[0];
        if (file) this.importCoverFile(file);
        e.target.value = "";
      });
      this.dom.removeCoverBtn?.addEventListener("click", () => {
        this.state.coverSrc = "";
        this.state.coverUrl = "";
        if (this.dom.coverUrlInput) this.dom.coverUrlInput.value = "";
        this.loadActiveCover({ autoApplyPalette: false });
        this.persistState();
        this.toast("Cover artwork cleared.");
      });
      this.dom.coverUrlInput?.addEventListener("input", (e) =>
        debouncedUrlLoad(e.target.value),
      );

      // Drag & drop cover image onto stage
      let dragDepth = 0;
      this.dom.stageArea?.addEventListener("dragenter", (e) => {
        e.preventDefault();
        dragDepth += 1;
        this.dom.stageArea.classList.add("is-dragging");
      });
      this.dom.stageArea?.addEventListener("dragover", (e) => {
        e.preventDefault();
      });
      this.dom.stageArea?.addEventListener("dragleave", () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0) this.dom.stageArea.classList.remove("is-dragging");
      });
      this.dom.stageArea?.addEventListener("drop", (e) => {
        e.preventDefault();
        dragDepth = 0;
        this.dom.stageArea.classList.remove("is-dragging");
        const file = e.dataTransfer?.files?.[0];
        if (file) this.importCoverFile(file);
      });

      // Global clipboard image paste (Ctrl/Cmd + V)
      window.addEventListener("paste", (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
          if (item.type && item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              this.importCoverFile(file);
              return;
            }
          }
        }
      });

      // Style tab controls
      this.dom.templateGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-template]");
        if (!btn) return;
        this.state.template = btn.dataset.template;
        if (this.state.template === "glass" && this.coverImg) {
          this.state.bgMode = "blur";
        }
        this.syncControlsFromState();
        this.commitChange();
      });

      this.dom.bgModeBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.bgMode = btn.dataset.bgMode;
          this.syncControlsFromState();
          this.commitChange();
        });
      });

      this.dom.extractedSwatches?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-extracted-idx]");
        if (!btn) return;
        const pal = this.extractedPalettes[Number(btn.dataset.extractedIdx)];
        if (pal) this.applyPalette(pal);
      });

      const autoMatchHandler = () => {
        if (!this.extractedPalettes.length) {
          this.toast("Upload or search an album cover to extract its colors.");
          return;
        }
        const currentBg = this.state.bgColor.toLowerCase();
        const curIdx = this.extractedPalettes.findIndex(
          (p) => p.bgColor.toLowerCase() === currentBg,
        );
        const nextIdx = (curIdx + 1) % this.extractedPalettes.length;
        this.applyPalette(this.extractedPalettes[nextIdx]);
        this.toast(`Matched: ${this.extractedPalettes[nextIdx].name}`);
      };
      this.dom.autoMatchCoverBtn?.addEventListener("click", autoMatchHandler);
      this.dom.stageAutoColorBtn?.addEventListener("click", autoMatchHandler);

      this.dom.presetSwatches?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-preset-palette]");
        if (!btn) return;
        const pal = PALETTES.find((p) => p.id === btn.dataset.presetPalette);
        if (pal) this.applyPalette(pal);
      });

      this.dom.bgColorInput?.addEventListener("input", (e) => {
        this.state.bgColor = e.target.value;
        this.syncActiveSwatches();
        this.commitChange();
      });
      this.dom.bgColor2Input?.addEventListener("input", (e) => {
        this.state.bgColor2 = e.target.value;
        this.syncActiveSwatches();
        this.commitChange();
      });
      this.dom.textColorInput?.addEventListener("input", (e) => {
        this.state.textColor = e.target.value;
        this.commitChange();
      });

      this.dom.fontGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-font]");
        if (!btn) return;
        this.state.fontId = btn.dataset.font;
        this.syncControlsFromState();
        this.commitChange();
      });

      this.dom.alignBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.align = btn.dataset.align;
          this.syncControlsFromState();
          this.commitChange();
        });
      });

      this.dom.fontSizeRange?.addEventListener("input", (e) => {
        this.state.fontSize = Number(e.target.value);
        if (this.dom.fontSizeVal)
          this.dom.fontSizeVal.textContent = `${this.state.fontSize}px`;
        this.commitChange();
      });

      this.dom.lineHeightRange?.addEventListener("input", (e) => {
        this.state.lineHeight = Number(e.target.value);
        if (this.dom.lineHeightVal) {
          this.dom.lineHeightVal.textContent = `${this.state.lineHeight.toFixed(2)}×`;
        }
        this.commitChange();
      });

      // Layout & Export controls
      this.dom.ratioGrid?.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ratio]");
        if (!btn) return;
        this.state.ratio = getRatioById(btn.dataset.ratio).id;
        this.syncControlsFromState();
        this.commitChange();
      });

      this.dom.paddingRange?.addEventListener("input", (e) => {
        this.state.padding = Number(e.target.value);
        if (this.dom.paddingVal)
          this.dom.paddingVal.textContent = `${this.state.padding}px`;
        this.commitChange();
      });
      this.dom.radiusRange?.addEventListener("input", (e) => {
        this.state.radius = Number(e.target.value);
        if (this.dom.radiusVal)
          this.dom.radiusVal.textContent = `${this.state.radius}px`;
        this.commitChange();
      });
      this.dom.blurRange?.addEventListener("input", (e) => {
        this.state.blur = Number(e.target.value);
        if (this.dom.blurVal)
          this.dom.blurVal.textContent = `${this.state.blur}px`;
        this.commitChange();
      });
      this.dom.grainRange?.addEventListener("input", (e) => {
        this.state.grain = Number(e.target.value);
        if (this.dom.grainVal)
          this.dom.grainVal.textContent = `${this.state.grain}%`;
        this.commitChange();
      });

      this.dom.toggleCover?.addEventListener("change", (e) => {
        this.state.showCover = e.target.checked;
        this.commitChange();
      });
      this.dom.togglePlayerBar?.addEventListener("change", (e) => {
        this.state.showPlayerBar = e.target.checked;
        this.commitChange();
      });
      this.dom.toggleQuotes?.addEventListener("change", (e) => {
        this.state.showQuotes = e.target.checked;
        this.commitChange();
      });
      this.dom.toggleOuterFrame?.addEventListener("change", (e) => {
        this.state.showOuterFrame = e.target.checked;
        this.commitChange();
      });

      this.dom.creditModeBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.creditMode = btn.dataset.creditMode;
          this.syncControlsFromState();
          this.commitChange();
        });
      });
      this.dom.customCreditInput?.addEventListener("input", (e) => {
        this.state.customCredit = e.target.value;
        this.commitChange();
      });

      this.dom.exportFormatBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.exportFormat = btn.dataset.exportFormat;
          this.syncControlsFromState();
          this.commitChange();
        });
      });
      this.dom.exportScaleBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          this.state.exportScale = Number(btn.dataset.exportScale);
          this.syncControlsFromState();
          this.commitChange();
        });
      });

      // 2-step inline Reset Card
      this.dom.resetCardBtn?.addEventListener("click", () => {
        if (!this.resetArmed) {
          this.resetArmed = true;
          this.dom.resetCardBtn.textContent = "Click Again to Confirm Reset";
          clearTimeout(this.resetTimer);
          this.resetTimer = setTimeout(() => {
            this.resetArmed = false;
            if (this.dom.resetCardBtn) {
              this.dom.resetCardBtn.textContent = "Reset Card to Defaults";
            }
          }, 3200);
          return;
        }

        clearTimeout(this.resetTimer);
        this.resetArmed = false;
        this.dom.resetCardBtn.textContent = "Reset Card to Defaults";
        this.closeLyricsPicker();

        this.state = {
          ...DEFAULT_STATE,
          spotlightLines: [...DEFAULT_STATE.spotlightLines],
        };
        if (this.dom.omniInput) this.dom.omniInput.value = "";
        if (this.dom.omniClearBtn) this.dom.omniClearBtn.hidden = true;
        this.syncControlsFromState();
        this.loadActiveCover({ autoApplyPalette: false });
        this.persistState();
        this.toast("Card reset to defaults.");
      });

      // Modal close wiring
      this.dom.backdrop?.addEventListener("click", () => this.closeModal());
      document.querySelectorAll("[data-close-modal]").forEach((btn) => {
        btn.addEventListener("click", () => this.closeModal());
      });

      // Safe keyboard shortcuts
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (this.activeModal) {
            e.preventDefault();
            this.closeModal();
            return;
          }
          if (!this.dom.searchDropdown?.hidden) {
            this.closeSearchDropdown();
          }
          return;
        }

        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === "s") {
          e.preventDefault();
          this.downloadCard();
          return;
        }
        if (mod && e.shiftKey && e.key.toLowerCase() === "c") {
          e.preventDefault();
          this.copyCardToClipboard();
          return;
        }

        if (isEditableTarget(e.target) || this.activeModal || mod || e.altKey)
          return;

        if (e.key === "/") {
          e.preventDefault();
          this.dom.omniInput?.focus();
          this.dom.omniInput?.select();
        } else if (e.key === "?") {
          e.preventDefault();
          this.openModal(this.dom.helpModal, this.dom.helpBtn);
        }
      });
    }

    updateSearchHighlight() {
      const items =
        this.dom.searchResultsList?.querySelectorAll("[data-result-idx]");
      if (!items) return;
      items.forEach((el, idx) => {
        const active = idx === this.highlightedIndex;
        el.classList.toggle("is-highlighted", active);
        if (active) el.scrollIntoView({ block: "nearest" });
      });
    }

    setupPwa() {
      window.addEventListener("beforeinstallprompt", (e) => {
        e.preventDefault();
        this.deferredInstallPrompt = e;
        this.dom.installBtns.forEach((btn) => {
          btn.hidden = false;
        });
      });

      this.dom.installBtns.forEach((btn) => {
        btn.addEventListener("click", async () => {
          if (!this.deferredInstallPrompt) return;
          this.deferredInstallPrompt.prompt();
          await this.deferredInstallPrompt.userChoice;
          this.deferredInstallPrompt = null;
          this.dom.installBtns.forEach((b) => {
            b.hidden = true;
          });
        });
      });

      if ("serviceWorker" in navigator) {
        window.addEventListener("load", () => {
          navigator.serviceWorker.register("./sw.js").catch(() => {});
        });
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      window.lyricsCardApp = new LyricsCardApp();
    });
  } else {
    window.lyricsCardApp = new LyricsCardApp();
  }
})();
