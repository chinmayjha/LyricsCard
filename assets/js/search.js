/**
 * ==========================================================================
 * LYRICSCARD — Omni-Search, Platform Link Resolver & LRCLIB Lyrics Fetcher
 * Zero API keys · Zero backend · CORS-safe artwork & lyrics
 * ==========================================================================
 */

(() => {
  "use strict";

  window.LyricsCard = window.LyricsCard || {};

  let jsonpSeq = 0;

  // ------------------------------------------------------------------------
  // 1. NETWORK HELPERS (JSONP FOR ITUNES + TIMED FETCH FOR OEMBED / LRCLIB)
  // ------------------------------------------------------------------------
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

  async function fetchJson(url, timeoutMs = 8000) {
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
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      return await res.json();
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // ------------------------------------------------------------------------
  // 2. STRING & ARTWORK NORMALIZATION HELPERS
  // ------------------------------------------------------------------------
  function upgradeArtworkUrl(url, size = 600) {
    if (!url) return "";
    return String(url)
      .replace(/\/\d+x\d+bb\.(jpg|jpeg|png|webp)/i, `/${size}x${size}bb.$1`)
      .replace(/^http:\/\//i, "https://");
  }

  function stripTrackNoise(str) {
    return String(str || "")
      .replace(
        /\s*[\(\[](?:official\s*(?:music\s*)?video|official\s*audio|lyric(?:s)?\s*video|visualizer|audio|hd|4k|hq|full\s*song|full\s*video|video\s*song|live|remaster(?:ed)?(?:\s*\d{4})?|feat\.?[^)\]]*|ft\.?[^)\]]*|explicit|clean|version)[\)\]]/gi,
        "",
      )
      .replace(/\s*\|\s*.*$/g, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function cleanChannelName(name) {
    return String(name || "")
      .replace(/\s*-\s*Topic$/i, "")
      .replace(/VEVO$/i, "")
      .replace(/\s+Official$/i, "")
      .trim();
  }

  function normalizeItunesTrack(item, source = "iTunes", autoSelect = false) {
    if (!item || !item.trackName) return null;
    const thumb = item.artworkUrl100 || item.artworkUrl60 || "";
    return {
      id: String(item.trackId || `${item.trackName}-${item.artistName}`),
      song: item.trackName.trim(),
      artist: (item.artistName || "").trim(),
      album: (item.collectionName || "").trim(),
      thumbUrl: upgradeArtworkUrl(thumb, 120),
      artworkUrl: upgradeArtworkUrl(thumb, 600),
      durationSec: item.trackTimeMillis
        ? Math.round(item.trackTimeMillis / 1000)
        : null,
      source,
      autoSelect,
    };
  }

  function deduplicateTracks(tracks) {
    const seen = new Set();
    const out = [];
    for (const t of tracks) {
      if (!t) continue;
      const key = `${t.song.toLowerCase()}|${t.artist.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(t);
    }
    return out;
  }

  // ------------------------------------------------------------------------
  // 3. LINK / QUERY DETECTOR
  // ------------------------------------------------------------------------
  function detectInputKind(raw) {
    const input = String(raw || "").trim();
    if (!input) return { kind: "empty", raw: "" };

    // Extract first URL if the user pasted a share message like "Listen to X https://..."
    const urlMatch = input.match(/https?:\/\/[^\s]+/i);
    if (!urlMatch) {
      return { kind: "query", query: input };
    }

    const rawUrl = urlMatch[0];
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return { kind: "query", query: input };
    }

    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname;

    // Short redirect links that block browser CORS redirects
    if (
      host === "spotify.link" ||
      host === "spoti.fi" ||
      host === "apple.co" ||
      host === "music.apple.co"
    ) {
      return { kind: "shortlink", url: rawUrl, host };
    }

    // Spotify track URL (supports optional /intl-xx/ prefix)
    if (host === "open.spotify.com") {
      const trackMatch = path.match(
        /(?:\/intl-[a-z-]+)?\/track\/([a-zA-Z0-9]+)/i,
      );
      if (trackMatch) {
        return {
          kind: "spotify",
          trackId: trackMatch[1],
          cleanUrl: `https://open.spotify.com/track/${trackMatch[1]}`,
        };
      }
      return {
        kind: "unsupported_link",
        platform: "Spotify",
        notice:
          "Paste a specific Spotify track link (open.spotify.com/track/...), or search the song name directly.",
      };
    }

    // Apple Music song or album URL
    if (host === "music.apple.com" || host === "itunes.apple.com") {
      const trackParam = parsed.searchParams.get("i");
      if (trackParam && /^\d+$/.test(trackParam)) {
        return { kind: "apple", lookupId: trackParam, isAlbum: false };
      }
      const songMatch = path.match(/\/song\/[^/]+\/(\d+)/i);
      if (songMatch) {
        return { kind: "apple", lookupId: songMatch[1], isAlbum: false };
      }
      const albumMatch = path.match(/\/album\/[^/]+\/(\d+)/i);
      if (albumMatch) {
        return { kind: "apple", lookupId: albumMatch[1], isAlbum: true };
      }
      return {
        kind: "unsupported_link",
        platform: "Apple Music",
        notice:
          "Paste a specific Apple Music song or album link, or type the track name directly.",
      };
    }

    // YouTube & YouTube Music
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtu.be"
    ) {
      let videoId = null;
      if (host === "youtu.be") {
        videoId = path.replace(/^\/+/, "").split("/")[0];
      } else if (parsed.searchParams.get("v")) {
        videoId = parsed.searchParams.get("v");
      } else {
        const altMatch = path.match(
          /\/(?:shorts|embed|live)\/([a-zA-Z0-9_-]{6,})/i,
        );
        if (altMatch) videoId = altMatch[1];
      }

      if (videoId) {
        return {
          kind: "youtube",
          videoId,
          cleanUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
        };
      }
    }

    return { kind: "query", query: input };
  }

  // ------------------------------------------------------------------------
  // 4. PLATFORM RESOLVERS (ITUNES, APPLE MUSIC, SPOTIFY, YOUTUBE)
  // ------------------------------------------------------------------------
  async function queryItunes(term, limit = 6, source = "iTunes") {
    const cleanTerm = String(term || "").trim();
    if (!cleanTerm) return [];
    const data = await jsonpRequest("https://itunes.apple.com/search", {
      term: cleanTerm,
      media: "music",
      entity: "song",
      limit: String(limit),
    });
    const list = Array.isArray(data?.results) ? data.results : [];
    return deduplicateTracks(
      list.map((r) => normalizeItunesTrack(r, source, false)),
    );
  }

  async function resolveAppleLink(lookupId, isAlbum) {
    const params = isAlbum
      ? { id: lookupId, entity: "song", limit: "12" }
      : { id: lookupId };
    const data = await jsonpRequest("https://itunes.apple.com/lookup", params);
    const list = Array.isArray(data?.results) ? data.results : [];
    const songs = list
      .filter((r) => r.wrapperType === "track" && r.kind === "song")
      .map((r) => normalizeItunesTrack(r, "Apple Music", !isAlbum));

    const tracks = deduplicateTracks(songs);
    if (!tracks.length) {
      return {
        kind: "apple",
        statusLabel: "Apple Music",
        tracks: [],
        notice:
          "Could not find that Apple Music track. Try searching the song name instead.",
      };
    }

    return {
      kind: "apple",
      statusLabel: isAlbum ? "Apple Music Album Tracks" : "Apple Music Track",
      tracks,
      notice: null,
    };
  }

  async function resolveSpotifyLink(cleanUrl) {
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(cleanUrl)}`;
    const meta = await fetchJson(oembedUrl);
    const rawTitle = String(meta?.title || "").trim();
    if (!rawTitle) {
      return {
        kind: "spotify",
        statusLabel: "Spotify",
        tracks: [],
        notice:
          "Could not read that Spotify link. Try typing the song and artist name.",
      };
    }

    const searchTitle = stripTrackNoise(rawTitle);
    const matches = await queryItunes(searchTitle, 6, "Spotify");

    if (matches.length === 1) {
      matches[0].autoSelect = true;
    }

    if (matches.length > 0) {
      return {
        kind: "spotify",
        statusLabel: `Spotify · "${searchTitle}"`,
        tracks: matches,
        notice: null,
      };
    }

    // Fallback if track isn't on iTunes catalog
    return {
      kind: "spotify",
      statusLabel: "Spotify Track",
      tracks: [
        {
          id: cleanUrl,
          song: searchTitle,
          artist: "",
          album: "",
          thumbUrl: meta?.thumbnail_url || "",
          artworkUrl: meta?.thumbnail_url || "",
          durationSec: null,
          source: "Spotify",
          autoSelect: true,
        },
      ],
      notice: null,
    };
  }

  async function resolveYouTubeLink(cleanUrl) {
    const noembedUrl = `https://noembed.com/embed?url=${encodeURIComponent(cleanUrl)}`;
    const meta = await fetchJson(noembedUrl);
    const rawTitle = String(meta?.title || "").trim();
    const rawAuthor = cleanChannelName(meta?.author_name || "");

    if (!rawTitle) {
      return {
        kind: "youtube",
        statusLabel: "YouTube",
        tracks: [],
        notice:
          "Could not load metadata for that YouTube link. Try searching the song name.",
      };
    }

    // Split "Artist - Song Title" if formatted with a dash separator
    const cleanedTitle = stripTrackNoise(rawTitle);
    let parsedArtist = rawAuthor;
    let parsedSong = cleanedTitle;

    const dashParts = cleanedTitle.split(/\s+[-–—]\s+/);
    if (dashParts.length >= 2) {
      parsedArtist = dashParts[0].trim();
      parsedSong = dashParts.slice(1).join(" - ").trim();
    }

    const queryTerm = `${parsedSong} ${parsedArtist}`.trim();
    let matches = await queryItunes(queryTerm, 6, "YouTube");
    if (!matches.length && parsedSong !== queryTerm) {
      matches = await queryItunes(parsedSong, 6, "YouTube");
    }

    if (matches.length === 1) {
      matches[0].autoSelect = true;
    }

    if (matches.length > 0) {
      return {
        kind: "youtube",
        statusLabel: `YouTube · "${parsedSong}"`,
        tracks: matches,
        notice: null,
      };
    }

    // Fallback for covers, unreleased tracks, or independent YouTube uploads
    return {
      kind: "youtube",
      statusLabel: "YouTube Upload",
      tracks: [
        {
          id: cleanUrl,
          song: parsedSong || cleanedTitle,
          artist: parsedArtist || rawAuthor,
          album: "YouTube",
          thumbUrl: meta?.thumbnail_url || "",
          artworkUrl: "", // YouTube thumbnails block canvas CORS; user can drop custom art
          durationSec: null,
          source: "YouTube",
          autoSelect: true,
        },
      ],
      notice:
        "Loaded track title from YouTube. Drop or upload square cover art if you'd like artwork.",
    };
  }

  // ------------------------------------------------------------------------
  // 5. UNIFIED OMNI-SEARCH ENTRY POINT
  // ------------------------------------------------------------------------
  async function searchTracks(rawInput, { limit = 6 } = {}) {
    const info = detectInputKind(rawInput);

    if (info.kind === "empty") {
      return { kind: "empty", statusLabel: "", tracks: [], notice: null };
    }

    if (info.kind === "shortlink") {
      return {
        kind: "shortlink",
        statusLabel: "Short Link Detected",
        tracks: [],
        notice:
          "Shortened links (spotify.link / apple.co) can't be expanded in-browser. Paste the full track URL or type the song name instead.",
      };
    }

    if (info.kind === "unsupported_link") {
      return {
        kind: "unsupported_link",
        statusLabel: info.platform,
        tracks: [],
        notice: info.notice,
      };
    }

    try {
      if (info.kind === "apple") {
        return await resolveAppleLink(info.lookupId, info.isAlbum);
      }
      if (info.kind === "spotify") {
        return await resolveSpotifyLink(info.cleanUrl);
      }
      if (info.kind === "youtube") {
        return await resolveYouTubeLink(info.cleanUrl);
      }

      // Standard song / artist search
      const tracks = await queryItunes(info.query, limit, "iTunes");
      return {
        kind: "query",
        statusLabel: tracks.length ? "Song Matches" : "No Matches",
        tracks,
        notice: tracks.length
          ? null
          : "No songs matched that search. Try adding the artist name, or type your lyrics manually.",
      };
    } catch {
      return {
        kind: info.kind,
        statusLabel: "Offline or Unavailable",
        tracks: [],
        notice:
          "Couldn't reach the music catalog right now. You can still type or paste lyrics manually.",
      };
    }
  }

  // ------------------------------------------------------------------------
  // 6. LRCLIB KEYLESS LYRICS FETCHER (EXACT GET + CLEANED SEARCH FALLBACK)
  // ------------------------------------------------------------------------
  function extractLyricsLines(record) {
    if (!record) return { lines: [], rawText: "" };

    let sourceText = "";
    if (record.plainLyrics && record.plainLyrics.trim()) {
      sourceText = record.plainLyrics;
    } else if (record.syncedLyrics && record.syncedLyrics.trim()) {
      sourceText = record.syncedLyrics.replace(
        /\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/g,
        "",
      );
    }

    const lines = sourceText
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    return {
      lines,
      rawText: lines.join("\n"),
    };
  }

  function pickBestLrcRecord(records, cleanSong, cleanArtist) {
    if (!Array.isArray(records) || !records.length) return null;
    const targetSong = cleanSong.toLowerCase();
    const targetArtist = cleanArtist.toLowerCase();

    const withLyrics = records.filter(
      (r) =>
        !r.instrumental &&
        ((r.plainLyrics && r.plainLyrics.trim()) ||
          (r.syncedLyrics && r.syncedLyrics.trim())),
    );
    if (!withLyrics.length) return records[0];

    // Prefer exact or close title + artist match
    let best = withLyrics[0];
    let bestScore = -1;

    for (const r of withLyrics) {
      let score = 0;
      const rTrack = String(r.trackName || "").toLowerCase();
      const rArtist = String(r.artistName || "").toLowerCase();

      if (rTrack === targetSong) score += 6;
      else if (rTrack.includes(targetSong) || targetSong.includes(rTrack))
        score += 3;

      if (targetArtist) {
        if (rArtist === targetArtist) score += 5;
        else if (
          rArtist.includes(targetArtist) ||
          targetArtist.includes(rArtist)
        )
          score += 3;
      }

      if (r.plainLyrics) score += 1;

      if (score > bestScore) {
        bestScore = score;
        best = r;
      }
    }

    return best;
  }

  async function fetchLyrics({
    song = "",
    artist = "",
    album = "",
    durationSec = null,
  } = {}) {
    const cleanSong = stripTrackNoise(song);
    const cleanArtist = String(artist || "").trim();
    if (!cleanSong) {
      return { found: false, lines: [], rawText: "", instrumental: false };
    }

    // Step 1: Try exact /api/get when both song and artist are known
    if (cleanArtist) {
      try {
        const params = new URLSearchParams({
          track_name: cleanSong,
          artist_name: cleanArtist,
        });
        if (album) params.set("album_name", album);
        if (durationSec && Number.isFinite(durationSec)) {
          params.set("duration", String(durationSec));
        }

        const exact = await fetchJson(
          `https://lrclib.net/api/get?${params.toString()}`,
          7000,
        );
        if (exact) {
          if (exact.instrumental) {
            return {
              found: false,
              lines: [],
              rawText: "",
              instrumental: true,
              matchedTrack: exact.trackName || cleanSong,
              matchedArtist: exact.artistName || cleanArtist,
            };
          }
          const parsed = extractLyricsLines(exact);
          if (parsed.lines.length) {
            return {
              found: true,
              lines: parsed.lines,
              rawText: parsed.rawText,
              instrumental: false,
              source: "LRCLIB",
              matchedTrack: exact.trackName || cleanSong,
              matchedArtist: exact.artistName || cleanArtist,
            };
          }
        }
      } catch {
        // Fall through to broader /api/search
      }
    }

    // Step 2: Broad /api/search query fallback (handles remasters, feat., slight title differences)
    try {
      const q = `${cleanSong} ${cleanArtist}`.trim();
      const results = await fetchJson(
        `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`,
        8000,
      );
      const best = pickBestLrcRecord(results, cleanSong, cleanArtist);
      if (best) {
        if (best.instrumental && !best.plainLyrics && !best.syncedLyrics) {
          return {
            found: false,
            lines: [],
            rawText: "",
            instrumental: true,
            matchedTrack: best.trackName || cleanSong,
            matchedArtist: best.artistName || cleanArtist,
          };
        }
        const parsed = extractLyricsLines(best);
        if (parsed.lines.length) {
          return {
            found: true,
            lines: parsed.lines,
            rawText: parsed.rawText,
            instrumental: false,
            source: "LRCLIB",
            matchedTrack: best.trackName || cleanSong,
            matchedArtist: best.artistName || cleanArtist,
          };
        }
      }
    } catch {
      // Handled cleanly below
    }

    return { found: false, lines: [], rawText: "", instrumental: false };
  }

  window.LyricsCard.SEARCH = {
    detectInputKind,
    searchTracks,
    fetchLyrics,
    stripTrackNoise,
  };
})();
