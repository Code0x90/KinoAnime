const ADDON_BASE = "https://5ckvjqa72l.apps.bot-hosting.cloud";
const MAX_ALTERNATIVES = 8;
const REQUEST_TIMEOUT_MS = 20000;
const TVDB_BASE = "https://api4.thetvdb.com/v4";

function diagnostic(event, fields = {}) {
  if (typeof kino !== "undefined" && typeof kino.log === "function") {
    kino.log("[kino-animeav1] " + event, fields);
  } else if (typeof console !== "undefined" && typeof console.info === "function") {
    console.info("[kino-animeav1] " + event, fields);
  }
}

function encodeRef(value) {
  return JSON.stringify(value);
}

function decodeRef(value) {
  try {
    const parsed = JSON.parse(String(value));
    if (parsed && (parsed.kind === "movie" || parsed.kind === "series") && Number.isInteger(Number(parsed.tmdbId))) return parsed;
  } catch {
    // Report a short user-facing error below.
  }
  throw kino.error("not_found", "invalid title reference", {
    userMessage: "No reconozco este título. Vuelve a buscarlo.",
  });
}

function toItem(result, kind) {
  const tmdbId = Number(result?.id);
  const title = String((kind === "movie" ? result?.title : result?.name) || "").trim();
  if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !title) return null;
  const item = {
    id: (kind === "movie" ? "m" : "s") + tmdbId,
    ref: encodeRef({ kind, tmdbId }),
    title: title.slice(0, 200),
    kind,
    ids: { tmdb: tmdbId },
  };
  const date = result.release_date || result.first_air_date || "";
  if (/^\d{4}/.test(date)) item.year = Number(String(date).slice(0, 4));
  if (result.poster_path) item.poster = "https://image.tmdb.org/t/p/w342" + result.poster_path;
  if (result.backdrop_path) item.backdrop = "https://image.tmdb.org/t/p/w780" + result.backdrop_path;
  if (result.overview) item.description = String(result.overview).slice(0, 1000);
  return item;
}

function normalizeLanguage(value) {
  const raw = String(value || "").trim();
  const short = raw.toLowerCase();
  const known = { spa: "es", eng: "en", por: "pt", fre: "fr", fra: "fr", ger: "de", deu: "de", jpn: "ja", ita: "it" };
  return known[short] || (short.length <= 20 ? short : "und") || "und";
}

function subtitleFormat(url) {
  const match = String(url || "").split(/[?#]/, 1)[0].match(/\.(vtt|srt|ass|ssa)$/i);
  return match ? match[1].toLowerCase() : undefined;
}

function normalizeSubtitles(subtitles) {
  if (!Array.isArray(subtitles)) return undefined;
  const result = [];
  const seen = new Set();
  for (const subtitle of subtitles) {
    if (!subtitle?.url || seen.has(subtitle.url)) continue;
    seen.add(subtitle.url);
    const entry = { lang: normalizeLanguage(subtitle.lang || subtitle.language), url: subtitle.url };
    const format = subtitle.format || subtitleFormat(subtitle.url);
    if (["vtt", "srt", "ass", "ssa"].includes(String(format || "").toLowerCase())) entry.format = String(format).toLowerCase();
    result.push(entry);
    if (result.length === 30) break;
  }
  return result.length ? result : undefined;
}

function normalizeHeaders(stream) {
  const candidate = stream?.behaviorHints?.proxyHeaders?.request || stream?.headers;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return undefined;
  const headers = {};
  for (const [key, value] of Object.entries(candidate).slice(0, 20)) {
    if (typeof value === "string") headers[key] = value;
  }
  return Object.keys(headers).length ? headers : undefined;
}

function streamLabel(stream, index) {
  const detail = [stream.name, stream.title, stream.description]
    .filter((value) => typeof value === "string" && value.trim())
    .map((value) => value.trim())
    .join(" · ");
  return (detail || "Fuente " + (index + 1)).replace(/[\r\n\t]+/g, " ").slice(0, 48);
}

function sourceChoiceLabel(stream, index) {
  const text = [stream?.name, stream?.title, stream?.description].filter((value) => typeof value === "string").join(" ");
  const quality = text.match(/\b(\d{3,4}p)\b/i)?.[1]?.toLowerCase() || "Calidad " + (index + 1);
  const language = /latino|español|dub/i.test(text) ? "Latino" : /japon[eé]s|japanese|\bsub\b/i.test(text) ? "Japonés" : "Audio";
  return quality + " · " + language;
}

async function fetchAddonStreams(kind, id) {
  const encodedId = id.split(":").map((part) => encodeURIComponent(part)).join(":");
  const url = ADDON_BASE + "/stream/" + kind + "/" + encodedId + ".json";
  const response = await kino.fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs: REQUEST_TIMEOUT_MS,
  });
  if (!response.ok) {
    diagnostic("addon.http_error", { status: response.status });
    throw kino.error("unavailable", "Stremio addon HTTP " + response.status, {
      userMessage: "El addon AnimeAV1 respondió con un error. Inténtalo de nuevo más tarde.",
    });
  }
  const payload = await response.json();
  return Array.isArray(payload?.streams) ? payload.streams : [];
}

async function tvdbRequest(path, options = {}) {
  const response = await kino.fetch(TVDB_BASE + path, {
    method: options.method || "GET",
    headers: {
      Accept: "application/json",
      ...(options.token ? { Authorization: "Bearer " + options.token } : {}),
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    timeoutMs: REQUEST_TIMEOUT_MS,
  });
  if (!response.ok) {
    diagnostic("tvdb.http_error", { status: response.status, route: path.split("?")[0] });
    throw kino.error(response.status === 401 ? "auth_required" : "unavailable", "TVDB HTTP " + response.status, {
      userMessage: response.status === 401
        ? "TVDB rechazó la clave API. Revisa la clave y el PIN en los ajustes."
        : "TVDB no respondió correctamente. Inténtalo de nuevo más tarde.",
    });
  }
  return response.json();
}

async function fetchTvdbEpisodes(tvdbId) {
  const apiKey = String(kino.config?.get("tvdbApiKey") || "").trim();
  const pin = String(kino.config?.get("tvdbPin") || "").trim();
  if (!apiKey) {
    throw kino.error("auth_required", "configure TVDB API key", {
      userMessage: "Añade tu clave API de TVDB en los ajustes de AnimeAV1 para Kino.",
    });
  }
  const loginBody = { apikey: apiKey };
  if (pin) loginBody.pin = pin;
  const login = await tvdbRequest("/login", { method: "POST", body: loginBody });
  const token = login?.data?.token;
  if (typeof token !== "string" || !token) {
    throw kino.error("auth_required", "TVDB login returned no token", {
      userMessage: "TVDB no entregó un token. Revisa la clave API y el PIN.",
    });
  }

  const episodes = [];
  for (let page = 0; page < 20; page += 1) {
    const payload = await tvdbRequest(`/series/${Number(tvdbId)}/episodes/default/spa?page=${page}`, { token });
    const batch = payload?.data?.episodes;
    if (!Array.isArray(batch) || !batch.length) break;
    episodes.push(...batch);
    if (batch.length < 500) break;
  }
  return episodes;
}

export async function search(query = {}) {
  const q = String(query.q || "").trim();
  if (q.length < 2) return [];
  diagnostic("search.start", { queryLength: q.length });
  const data = await kino.tmdb("/search/multi", {
    query: q,
    include_adult: false,
    language: "es-ES",
  });
  const wanted = query.type === "movie" ? "movie" : query.type === "series" ? "tv" : null;
  const items = [];
  for (const result of data?.results || []) {
    if (result.media_type !== "movie" && result.media_type !== "tv") continue;
    if (wanted && result.media_type !== wanted) continue;
    const item = toItem(result, result.media_type === "movie" ? "movie" : "series");
    if (item) items.push(item);
  }
  diagnostic("search.complete", { resultCount: Math.min(items.length, 40) });
  return items.slice(0, 40);
}

export async function episodes(refText) {
  const ref = decodeRef(refText);
  if (ref.kind !== "series") return { episodes: [] };
  diagnostic("episodes.start", { tmdbId: ref.tmdbId });
  let imdbId = "";
  let tvdbId = 0;
  try {
    const external = await kino.tmdb("/tv/" + Number(ref.tmdbId) + "/external_ids");
    if (typeof external?.imdb_id === "string" && /^tt\d{5,10}$/.test(external.imdb_id)) imdbId = external.imdb_id;
    tvdbId = Number(external?.tvdb_id) || 0;
  } catch (error) {
    diagnostic("tmdb.external_id_failed", { code: error?.code || "unknown" });
  }
  diagnostic("episodes.id_mapping", { hasImdbId: Boolean(imdbId), hasTvdbId: tvdbId > 0 });
  if (!tvdbId) {
    throw kino.error("not_found", "TMDB series has no TVDB id", {
      userMessage: "TMDB no tiene una correspondencia TVDB para esta serie.",
    });
  }
  const sourceVideos = await fetchTvdbEpisodes(tvdbId);

  const list = [];
  for (const video of sourceVideos) {
    const season = Number(video?.seasonNumber);
    const number = Number(video?.number);
    if (!Number.isInteger(season) || season < 1) continue;
    if (!Number.isInteger(number) || number < 1) continue;
    list.push({
      season,
      number,
      title: String(video.name || ("Episodio " + number)).slice(0, 200),
      ref: encodeRef({
        kind: "series",
        tmdbId: ref.tmdbId,
        imdbId: imdbId || undefined,
        season,
        episode: number,
        // Nuvio keeps episode layout and stream compatibility IDs separate.
        // AnimeAV1 declares IMDb and TMDB ids; prefer IMDb for its stream request.
        sourceId: (imdbId || ("tmdb:" + Number(ref.tmdbId))) + ":" + season + ":" + number,
      }),
    });
  }

  const seasonCount = new Set(list.map((episode) => episode.season)).size;
  diagnostic("episodes.complete", { tmdbId: ref.tmdbId, episodeCount: list.length });
  diagnostic("episodes.seasons", { seasonCount });
  if (!list.length) {
    throw kino.error("not_found", "no episodes", { userMessage: "No encontré episodios para esta serie." });
  }
  return { episodes: list };
}

export async function resolve(refText) {
  const ref = decodeRef(refText);
  const kind = ref.kind === "movie" ? "movie" : "series";
  let id = "tmdb:" + Number(ref.tmdbId);
  if (kind === "series") {
    if (!Number.isInteger(ref.season) || !Number.isInteger(ref.episode)) {
      throw kino.error("invalid_request", "series ref needs season and episode", {
        userMessage: "Elige un episodio antes de reproducir la serie.",
      });
    }
    id = typeof ref.sourceId === "string" && ref.sourceId
      ? ref.sourceId
      : id + ":" + ref.season + ":" + ref.episode;
  }
  diagnostic("resolve.start", { tmdbId: Number(ref.tmdbId), kind, season: ref.season || null, episode: ref.episode || null });

  let sourceStreams;
  try {
    sourceStreams = await fetchAddonStreams(kind, id);
  } catch (error) {
    diagnostic("resolve.request_failed", { code: error?.code || "unknown" });
    if (error?.code) throw error;
    throw kino.error("network", "AnimeAV1 request failed", {
      userMessage: "No pude conectar con el addon AnimeAV1.",
    });
  }

  const seen = new Set();
  const copies = [];
  for (const source of sourceStreams) {
    // Kino supports direct HTTP(S) video streams; skip torrents and indirect embeds.
    if (typeof source?.url !== "string" || !/^https?:\/\//i.test(source.url) || seen.has(source.url)) continue;
    seen.add(source.url);
    copies.push({
      url: source.url,
      label: sourceChoiceLabel(source, copies.length),
      headers: normalizeHeaders(source),
      subtitles: normalizeSubtitles(source.subtitles),
      mime: source.mimeType || source.mime,
    });
  }
  diagnostic("resolve.sources.complete", { receivedCount: sourceStreams.length, playableCount: copies.length });
  if (!copies.length) {
    throw kino.error("unavailable", "no playable AnimeAV1 streams", {
      userMessage: sourceStreams.length
        ? "El addon devolvió fuentes que Kino no puede reproducir directamente."
        : "AnimeAV1 no encontró fuentes para este título o episodio.",
    });
  }

  const qualityRank = (label) => Number(label.match(/\b(\d{3,4})p\b/i)?.[1] || 0);
  const languageRank = (label) => label.endsWith("Japonés") ? 0 : label.endsWith("Latino") ? 1 : 2;
  copies.sort((a, b) => qualityRank(b.label) - qualityRank(a.label) || languageRank(a.label) - languageRank(b.label));
  const primary = copies[0];
  const result = { url: primary.url, label: primary.label };
  if (primary.headers) result.headers = primary.headers;
  if (primary.subtitles) result.subtitles = primary.subtitles;
  if (primary.mime) result.mime = primary.mime;
  result.alternatives = copies.slice(1, MAX_ALTERNATIVES + 1).map((copy) => {
    const alternative = { url: copy.url, label: copy.label };
    if (copy.headers) alternative.headers = copy.headers;
    if (copy.subtitles) alternative.subtitles = copy.subtitles;
    if (copy.mime) alternative.mime = copy.mime;
    return alternative;
  });
  diagnostic("resolve.complete", { primaryLabel: primary.label, alternativeCount: result.alternatives.length });
  return result;
}
