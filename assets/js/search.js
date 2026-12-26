/**
 * ==========================================================================
 * LYRICSCARD — Hybrid Omni-Search (Edge-Cached Spotify + Browser iTunes Backup)
 * Primary: Cloudflare Worker (Spotify Search, Link Resolver, Lyrics, Cover CORS)
 * Automatic Fallback: Direct Browser iTunes (IN + US) + Direct LRCLIB
 * ==========================================================================
 */

(() => {
  "use strict";

  window.LyricsCard = window.LyricsCard || {};

  const { CONFIG } = window.LyricsCard.PRESETS;
  const API_BASE = String(CONFIG.apiBaseUrl || "").replace(/\/+$/, "");

  const PROXY_COVER_SUFFIXES = [
    "scdn.co",
    "spotifycdn.com",
    "dzcdn.net",
    "ytimg.com",
    "googleusercontent.com",
  ];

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
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol === "https:" &&
        PROXY_COVER_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))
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

  async function fetchJson(url, timeoutMs = 4500) {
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

  function jsonpRequest(baseUrl, params = {}, timeoutMs = 7000) {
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

  async function itunesRequest(endpoint, params) {
    const qs = new URLSearchParams(params).toString();
    try {
      return await fetchJson(`${endpoint}?${qs}`, 5500);
    } catch {
      return await jsonpRequest(endpoint, params, 7000);
    }
  }

  function upgradeItunesArt(url, size = 600) {
    if (!url) return "";
    return String(url)
      .replace(/\/\d+x\d+bb\.(jpg|jpeg|png|webp)/i, `/${size}x${size}bb.$1`)
      .replace(/^http:\/\//i, "https://");
  }

  function normalizeItunesItem(item, source = "Catalog", autoSelect = false) {
    if (!item?.trackName) return null;
    const art = item.artworkUrl100 || item.artworkUrl60 || "";
    return {
      id: `it_${item.trackId}`,
      song: item.trackName.trim(),
      artist: (item.artistName || "").trim(),
      album: (item.collectionName || "").trim(),
      thumbUrl: upgradeItunesArt(art, 120),
      artworkUrl: upgradeItunesArt(art, 600),
      durationSec: item.trackTimeMillis
        ? Math.round(item.trackTimeMillis / 1000)
        : null,
      source,
      autoSelect,
    };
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

  function rankItunesTracks(tracks, query) {
    const q = String(query || "")
      .toLowerCase()
      .trim();
    const scored = dedupeTracks(tracks).map((t) => {
      let score = 0;
      const songL = t.song.toLowerCase();
      const combined = `${songL} ${(t.artist || "").toLowerCase()}`;

      if (songL === q) score += 20;
      else if (songL.startsWith(q)) score += 12;
      else if (combined.includes(q)) score += 6;

      if (
        /\b(?:karaoke|tribute|ringtone|lullaby|8-bit|8 bit)\b/i.test(
          `${t.song} ${t.artist} ${t.album}`,
        )
      ) {
        score -= 15;
      }
      return { track: t, score };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => s.track);
  }

  // ------------------------------------------------------------------------
  // 2. DIRECT BROWSER FALLBACKS (ZERO DATACENTER RATE LIMITS)
  // ------------------------------------------------------------------------
  async function browserItunesSearch(term, limit = 10) {
    const clean = stripTrackNoise(term);
    if (!clean) return [];

    const pages = await Promise.all(
      ["IN", "US"].map((country) =>
        itunesRequest("https://itunes.apple.com/search", {
          term: clean,
          media: "music",
          entity: "song",
          country,
          limit: "12",
        }).catch(() => null),
      ),
    );

    const combined = [];
    for (const page of pages) {
      for (const item of page?.results || []) {
        const norm = normalizeItunesItem(item, "Catalog", false);
        if (norm) combined.push(norm);
      }
    }
    return rankItunesTracks(combined, clean).slice(0, limit);
  }

  async function browserAppleLookup(lookupId, isAlbum) {
    try {
      const params = isAlbum
        ? { id: lookupId, entity: "song", limit: "12" }
        : { id: lookupId };
      const data = await itunesRequest(
        "https://itunes.apple.com/lookup",
        params,
      );
      const tracks = (data?.results || [])
        .filter((r) => r.wrapperType === "track" && r.kind === "song")
        .map((item) => normalizeItunesItem(item, "Apple Music", !isAlbum))
        .filter(Boolean);
      return dedupeTracks(tracks);
    } catch {
      return [];
    }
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
        7500,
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
  // 3. PUBLIC API: SPOTIFY-FIRST HYBRID SEARCH & LINK RESOLUTION
  // ------------------------------------------------------------------------
  async function searchTracks(rawInput, { limit = 10 } = {}) {
    const query = String(rawInput || "").trim();
    if (!query) {
      return { statusLabel: "", tracks: [], notice: null };
    }

    const urlMatch = query.match(/https?:\/\/[^\s]+/i);

    // 1. Platform Link Drop (Spotify track/album, Apple Music, YouTube, Short Links)
    if (urlMatch && API_BASE) {
      try {
        const data = await fetchJson(
          `${API_BASE}/resolve?url=${encodeURIComponent(urlMatch[0])}`,
          8500,
        );

        if (data) {
          if (Array.isArray(data.tracks) && data.tracks.length > 0) {
            return {
              statusLabel: data.statusLabel || "Link Matches",
              tracks: data.tracks.slice(0, limit),
              notice: data.notice || null,
            };
          }

          if (data.appleLookupId) {
            const tracks = await browserAppleLookup(
              data.appleLookupId,
              Boolean(data.appleIsAlbum),
            );
            if (tracks.length) {
              return {
                statusLabel: data.statusLabel || "Apple Music",
                tracks,
                notice: null,
              };
            }
          }

          if (data.suggestedQuery) {
            const matches = await browserItunesSearch(
              data.suggestedQuery,
              limit,
            );
            if (matches.length) {
              if (matches.length === 1) matches[0].autoSelect = true;
              return {
                statusLabel: data.statusLabel || "Link Matches",
                tracks: matches,
                notice: null,
              };
            }
            const fallback = data.track || data.fallbackTrack;
            if (fallback) {
              fallback.autoSelect = true;
              return {
                statusLabel: data.statusLabel || "Track",
                tracks: [fallback],
                notice: null,
              };
            }
          }

          if (data.notice) {
            return {
              statusLabel: "Link Info",
              tracks: [],
              notice: data.notice,
            };
          }
        }
      } catch (err) {
        console.warn(
          "[LyricsCard] Worker link resolve fallback:",
          err?.message || err,
        );
      }
    }

    // 2. Text Search: Try Edge-Cached Spotify via Worker first
    let spotifyTracks = [];
    if (API_BASE) {
      try {
        const data = await fetchJson(
          `${API_BASE}/search?q=${encodeURIComponent(query)}`,
          4200,
        );
        if (Array.isArray(data?.tracks) && data.tracks.length > 0) {
          spotifyTracks = data.tracks;
        }
      } catch (err) {
        console.warn(
          "[LyricsCard] Worker search fallback:",
          err?.message || err,
        );
      }
    }

    if (spotifyTracks.length >= 3) {
      return {
        statusLabel: "Spotify Matches",
        tracks: spotifyTracks.slice(0, limit),
        notice: null,
      };
    }

    // 3. Automatic Browser iTunes Backup (if Spotify returned <3 results or is cooling down)
    try {
      const itunesTracks = await browserItunesSearch(query, limit);
      const merged = dedupeTracks([...spotifyTracks, ...itunesTracks]).slice(
        0,
        limit,
      );
      return {
        statusLabel: spotifyTracks.length
          ? "Spotify & Catalog Matches"
          : merged.length
            ? "Song Matches"
            : "No Matches",
        tracks: merged,
        notice: merged.length
          ? null
          : "No songs matched that query. Try adding the artist name, or type lyrics manually.",
      };
    } catch {
      return {
        statusLabel: spotifyTracks.length
          ? "Spotify Matches"
          : "Offline or Unavailable",
        tracks: spotifyTracks.slice(0, limit),
        notice: spotifyTracks.length
          ? null
          : "Couldn't reach the music catalog right now. You can still type or paste lyrics manually.",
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
          7000,
        );
        if (
          data &&
          data.found &&
          Array.isArray(data.lines) &&
          data.lines.length
        ) {
          return {
            found: true,
            lines: data.lines,
            instrumental: false,
            source: data.source || "Lyrics API",
            matchedTrack: data.matchedTrack || cleanSong,
            matchedArtist: data.matchedArtist || cleanArtist,
          };
        }
      } catch {}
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
