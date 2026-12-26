/**
 * ==========================================================================
 * LYRICSCARD — Parallel Omni-Search (Worker + Direct Browser iTunes/Deezer)
 * Never stalls or returns blank when datacenter IPs are rate-limited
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
  // DIRECT BROWSER CATALOGS (USES VISITOR'S OWN IP — ZERO DATACENTER BLOCKS)
  // ------------------------------------------------------------------------
  async function browserItunesSearch(term) {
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
    return combined;
  }

  async function browserAppleLookup(lookupId, isAlbum) {
    try {
      const params = isAlbum
        ? { id: lookupId, entity: "song", limit: "12" }
        : { id: lookupId };
      const data = await jsonpRequest(
        "https://itunes.apple.com/lookup",
        params,
      );
      return dedupeTracks(
        (data?.results || [])
          .filter((r) => r.wrapperType === "track" && r.kind === "song")
          .map((item) => {
            const art = item.artworkUrl100 || item.artworkUrl60 || "";
            return {
              id: `am_${item.trackId}`,
              song: item.trackName.trim(),
              artist: (item.artistName || "").trim(),
              album: (item.collectionName || "").trim(),
              thumbUrl: upgradeItunesArt(art, 120),
              artworkUrl: upgradeItunesArt(art, 600),
              durationSec: item.trackTimeMillis
                ? Math.round(item.trackTimeMillis / 1000)
                : null,
              source: "Apple Music",
              autoSelect: !isAlbum,
            };
          }),
      );
    } catch {
      return [];
    }
  }

  async function browserDeezerSearch(term) {
    try {
      const data = await jsonpRequest("https://api.deezer.com/search", {
        q: term,
        limit: "10",
        output: "jsonp",
      });
      const list = Array.isArray(data?.data) ? data.data : [];
      return list.map((item) => ({
        id: `dz_${item.id}`,
        song: (item.title || "").trim(),
        artist: (item.artist?.name || "").trim(),
        album: (item.album?.title || "").trim(),
        thumbUrl: item.album?.cover_medium || item.album?.cover || "",
        artworkUrl: item.album?.cover_xl || item.album?.cover_big || "",
        durationSec: item.duration || null,
        source: "Deezer",
        autoSelect: false,
      }));
    } catch {
      return [];
    }
  }

  async function browserCatalogSearch(term, limit = 10) {
    const clean = stripTrackNoise(term);
    if (!clean) return [];
    const [it, dz] = await Promise.all([
      browserItunesSearch(clean),
      browserDeezerSearch(clean),
    ]);
    return dedupeTracks([...it, ...dz]).slice(0, limit);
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
  // PUBLIC API: PARALLEL OMNI-SEARCH & LINK RESOLUTION
  // ------------------------------------------------------------------------
  async function searchTracks(rawInput, { limit = 10 } = {}) {
    const query = String(rawInput || "").trim();
    if (!query) {
      return { statusLabel: "", tracks: [], notice: null };
    }

    const isUrl = /https?:\/\/[^\s]+/i.test(query);

    // 1. Platform URL Mode: Worker expands/parses link, browser finishes catalog if needed
    if (isUrl && API_BASE) {
      try {
        const data = await fetchJson(
          `${API_BASE}/search?q=${encodeURIComponent(query)}`,
          8000,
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
            const matches = await browserCatalogSearch(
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
            if (data.fallbackTrack) {
              return {
                statusLabel: data.statusLabel || "Track",
                tracks: [data.fallbackTrack],
                notice: null,
              };
            }
          }
        }
      } catch (err) {
        console.warn(
          "[LyricsCard] Link resolution fallback:",
          err?.message || err,
        );
      }
    }

    // 2. Text Search Mode: Run Worker (Spotify) + Browser (iTunes IN/US + Deezer) IN PARALLEL
    const workerPromise = API_BASE
      ? fetchJson(
          `${API_BASE}/search?q=${encodeURIComponent(query)}`,
          3500,
        ).catch(() => null)
      : Promise.resolve(null);

    const browserPromise = browserCatalogSearch(query, limit);

    const [workerData, browserTracks] = await Promise.all([
      workerPromise,
      browserPromise,
    ]);
    const workerTracks = Array.isArray(workerData?.tracks)
      ? workerData.tracks
      : [];
    const merged = dedupeTracks([...workerTracks, ...browserTracks]).slice(
      0,
      limit,
    );

    return {
      statusLabel: workerTracks.length
        ? workerData.statusLabel || "Spotify & Catalog Matches"
        : merged.length
          ? "Song Matches"
          : "No Matches",
      tracks: merged,
      notice: merged.length
        ? null
        : "No songs matched that query. Try adding the artist name, or type lyrics manually.",
    };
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
          6500,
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
