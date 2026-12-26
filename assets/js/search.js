/**
 * ==========================================================================
 * LYRICSCARD — Worker-Backed Omni-Search, Platform Links, Lyrics & Cover Proxy
 * Primary: Cloudflare Worker (Spotify + Deezer + Multi-Region iTunes + LRCLIB/lyrics.ovh)
 * Fallback: Direct browser multi-region iTunes JSONP + LRCLIB
 * ==========================================================================
 */

(() => {
  "use strict";

  window.LyricsCard = window.LyricsCard || {};

  const { CONFIG } = window.LyricsCard.PRESETS;
  const API_BASE = String(CONFIG.apiBaseUrl || "").replace(/\/+$/, "");

  const PROXY_COVER_HOSTS = new Set([
    "i.scdn.co",
    "mosaic.scdn.co",
    "image-cdn-ak.spotifycdn.com",
    "image-cdn-fa.spotifycdn.com",
    "is1-ssl.mzstatic.com",
    "is2-ssl.mzstatic.com",
    "is3-ssl.mzstatic.com",
    "is4-ssl.mzstatic.com",
    "is5-ssl.mzstatic.com",
    "e-cdns-images.dzcdn.net",
    "cdn-images.dzcdn.net",
    "e-cdn-images.dzcdn.net",
    "i.ytimg.com",
    "lh3.googleusercontent.com",
  ]);

  let jsonpSeq = 0;

  // ------------------------------------------------------------------------
  // 1. COVER PROXY & HELPERS
  // ------------------------------------------------------------------------
  function proxyCoverUrl(rawUrl) {
    const clean = String(rawUrl || "").trim();
    if (
      !clean ||
      !API_BASE ||
      clean.startsWith("data:") ||
      clean.startsWith("blob:")
    ) {
      return clean;
    }
    if (clean.startsWith(`${API_BASE}/cover`)) return clean;

    try {
      const parsed = new URL(clean);
      if (
        parsed.protocol === "https:" &&
        PROXY_COVER_HOSTS.has(parsed.hostname.toLowerCase())
      ) {
        return `${API_BASE}/cover?url=${encodeURIComponent(parsed.toString())}`;
      }
    } catch {}
    return clean;
  }

  function stripTrackNoise(str) {
    return String(str || "")
      .replace(/\s*[\(\[]\s*from\s+["'“”]?[^)\]]+["'“”]?\s*[\)\]]/gi, "")
      .replace(/\s*[-–—]\s*from\s+["'“”]?[^-–—]+$/gi, "")
      .replace(
        /\s*[\(\[](?:official\s*(?:music\s*)?video|official\s*audio|lyric(?:s)?\s*video|visualizer|audio|hd|4k|hq|full\s*song|full\s*video|video\s*song|live|remaster(?:ed)?(?:\s*\d{4})?|feat\.?[^)\]]*|ft\.?[^)\]]*|explicit|clean|version)[\)\]]/gi,
        "",
      )
      .replace(/\s*\|\s*.*$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  async function fetchJson(url, timeoutMs = 9500) {
    const controller =
      typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller ? controller.signal : undefined,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function jsonpRequest(baseUrl, params = {}, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
      const cbName = `__lcJsonp_${++jsonpSeq}_${Date.now()}`;
      const query = new URLSearchParams({ ...params, callback: cbName });
      const script = document.createElement("script");
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        if (script.parentNode) script.parentNode.removeChild(script);
        try {
          delete window[cbName];
        } catch {
          window[cbName] = undefined;
        }
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("Request timed out"));
      }, timeoutMs);

      window[cbName] = (payload) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(payload);
      };

      script.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("Network error"));
      };

      script.src = `${baseUrl}?${query.toString()}`;
      script.async = true;
      document.head.appendChild(script);
    });
  }

  function upgradeItunesArt(url, size = 600) {
    if (!url) return "";
    return String(url)
      .replace(/\/\d+x\d+bb\.(jpg|jpeg|png|webp)/i, `/${size}x${size}bb.$1`)
      .replace(/^http:\/\//i, "https://");
  }

  function dedupeTracks(tracks) {
    const seen = new Set();
    const out = [];
    for (const t of tracks) {
      if (!t || !t.song) continue;
      const key = `${t.song.toLowerCase()}|${(t.artist || "").toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
    return out;
  }

  // ------------------------------------------------------------------------
  // 2. DIRECT BROWSER FALLBACKS (USED ONLY IF WORKER IS UNREACHABLE)
  // ------------------------------------------------------------------------
  async function fallbackItunesMultiRegion(term, limit = 10) {
    const regions = ["IN", "US"];
    const pages = await Promise.all(
      regions.map((country) =>
        jsonpRequest("https://itunes.apple.com/search", {
          term,
          media: "music",
          entity: "song",
          country,
          limit: "10",
        }).catch(() => null),
      ),
    );

    const combined = [];
    for (const page of pages) {
      for (const item of page?.results || []) {
        if (!item?.trackName) continue;
        const art = item.artworkUrl100 || item.artworkUrl60 || "";
        combined.push({
          id: `it_${item.trackId}`,
          song: item.trackName.trim(),
          artist: (item.artistName || "").trim(),
          album: (item.collectionName || "").trim(),
          thumbUrl: upgradeItunesArt(art, 120),
          artworkUrl: upgradeItunesArt(art, 600),
          durationSec: item.trackTimeMillis
            ? Math.round(item.trackTimeMillis / 1000)
            : null,
          source: "iTunes",
          autoSelect: false,
        });
      }
    }
    return dedupeTracks(combined).slice(0, limit);
  }

  async function fallbackDirectLyrics(song, artist) {
    const cleanSong = stripTrackNoise(song);
    const primaryArtist = String(artist || "")
      .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]
      .trim();
    if (!cleanSong) return { found: false, lines: [], instrumental: false };

    try {
      const q = `${cleanSong} ${primaryArtist}`.trim();
      const records = await fetchJson(
        `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
        8000,
      );
      if (Array.isArray(records) && records.length) {
        const match =
          records.find(
            (r) => !r.instrumental && (r.plainLyrics || r.syncedLyrics),
          ) || records[0];
        if (match?.instrumental && !match.plainLyrics && !match.syncedLyrics) {
          return { found: false, lines: [], instrumental: true };
        }
        const raw = match?.plainLyrics || match?.syncedLyrics || "";
        const lines = raw
          .replace(/\r\n?/g, "\n")
          .replace(/\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g, "")
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        if (lines.length) {
          return {
            found: true,
            lines,
            instrumental: false,
            source: "LRCLIB",
            matchedTrack: match.trackName || cleanSong,
            matchedArtist: match.artistName || primaryArtist,
          };
        }
      }
    } catch {}

    return { found: false, lines: [], instrumental: false };
  }

  // ------------------------------------------------------------------------
  // 3. PUBLIC API: OMNI-SEARCH & LYRICS FETCH
  // ------------------------------------------------------------------------
  async function searchTracks(rawInput, { limit = 10 } = {}) {
    const query = String(rawInput || "").trim();
    if (!query) {
      return { statusLabel: "", tracks: [], notice: null };
    }

    // Primary: Cloudflare Worker (Spotify + Deezer + Multi-Region iTunes + Short Links)
    if (API_BASE) {
      try {
        const data = await fetchJson(
          `${API_BASE}/search?q=${encodeURIComponent(query)}`,
          10000,
        );
        if (data && Array.isArray(data.tracks)) {
          return {
            statusLabel:
              data.statusLabel ||
              (data.tracks.length ? "Matches" : "No Matches"),
            tracks: data.tracks.slice(0, limit),
            notice: data.notice || null,
          };
        }
      } catch {
        // Fall through cleanly to direct browser fallback below
      }
    }

    // Fallback: Direct multi-region iTunes JSONP
    try {
      const tracks = await fallbackItunesMultiRegion(
        stripTrackNoise(query),
        limit,
      );
      return {
        statusLabel: tracks.length ? "Catalog Matches" : "No Matches",
        tracks,
        notice: tracks.length
          ? null
          : "No songs matched that query. Try adding the artist name, or type lyrics manually.",
      };
    } catch {
      return {
        statusLabel: "Offline or Unavailable",
        tracks: [],
        notice:
          "Couldn't reach the music catalog right now. You can still type or paste lyrics manually.",
      };
    }
  }

  async function fetchLyrics({
    song = "",
    artist = "",
    album = "",
    durationSec = null,
  } = {}) {
    const cleanSong = String(song || "").trim();
    const cleanArtist = String(artist || "").trim();
    if (!cleanSong) {
      return { found: false, lines: [], instrumental: false };
    }

    // Primary: Cloudflare Worker (LRCLIB + lyrics.ovh waterfall)
    if (API_BASE) {
      try {
        const params = new URLSearchParams({
          song: cleanSong,
          artist: cleanArtist,
        });
        if (album) params.set("album", album);
        if (durationSec && Number.isFinite(durationSec)) {
          params.set("duration", String(durationSec));
        }

        const data = await fetchJson(
          `${API_BASE}/lyrics?${params.toString()}`,
          10000,
        );
        if (data && typeof data.found === "boolean") {
          return {
            found: data.found,
            lines: Array.isArray(data.lines) ? data.lines : [],
            instrumental: Boolean(data.instrumental),
            source: data.source || "Lyrics API",
            matchedTrack: data.matchedTrack || cleanSong,
            matchedArtist: data.matchedArtist || cleanArtist,
          };
        }
      } catch {
        // Fall through cleanly
      }
    }

    return fallbackDirectLyrics(cleanSong, cleanArtist);
  }

  function buildWebLyricsSearchUrl(song, artist) {
    const q =
      `${stripTrackNoise(song)} ${String(artist || "").trim()} lyrics`.trim();
    return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  }

  window.LyricsCard.SEARCH = {
    proxyCoverUrl,
    searchTracks,
    fetchLyrics,
    stripTrackNoise,
    buildWebLyricsSearchUrl,
  };
})();
