import test from "node:test";
import assert from "node:assert/strict";
import { search, episodes, resolve } from "../plugin.js";

test("search returns TMDB titles with stable refs and image paths", async () => {
  globalThis.kino = {
    tmdb: async () => ({ results: [
      { id: 123, media_type: "tv", name: "KonoSuba", poster_path: "/poster.jpg", first_air_date: "2016-01-13" },
      { id: 456, media_type: "person", name: "Ignored" },
    ] }),
  };
  const result = await search({ q: "KonoSuba" });
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].ids, { tmdb: 123 });
  assert.equal(JSON.parse(result[0].ref).tmdbId, 123);
  assert.equal(result[0].poster, "https://image.tmdb.org/t/p/w342/poster.jpg");
});

test("episodes use TVDB season layout and IMDb-compatible AnimeAV1 ids", async () => {
  const counts = [25, 25, 16, 19];
  const videos = counts.flatMap((count, seasonIndex) => Array.from({ length: count }, (_, index) => ({
    seasonNumber: seasonIndex + 1,
    number: index + 1,
    name: `S${seasonIndex + 1} E${index + 1}`,
  })));
  const requests = [];
  globalThis.kino = {
    config: { get: (key) => key === "tvdbApiKey" ? "test-key" : "" },
    tmdb: async () => ({ imdb_id: "tt9876543", tvdb_id: 777 }),
    fetch: async (url, options) => {
      requests.push({ url, options });
      if (url.endsWith("/login")) return { ok: true, status: 200, json: async () => ({ data: { token: "test-token" } }) };
      return { ok: true, status: 200, json: async () => ({ data: { episodes: videos } }) };
    },
    log: () => {},
    error: (code, message, extra) => Object.assign(new Error(message), { code, ...extra }),
  };
  const result = await episodes(JSON.stringify({ kind: "series", tmdbId: 123 }));
  assert.equal(requests[0].url, "https://api4.thetvdb.com/v4/login");
  assert.deepEqual(JSON.parse(requests[0].options.body), { apikey: "test-key" });
  assert.equal(requests[1].url, "https://api4.thetvdb.com/v4/series/777/episodes/default/spa?page=0");
  assert.equal(requests[1].options.headers.Authorization, "Bearer test-token");
  assert.equal(result.episodes.length, 85);
  assert.deepEqual([...new Set(result.episodes.map((episode) => episode.season))], [1, 2, 3, 4]);
  assert.equal(JSON.parse(result.episodes[41].ref).sourceId, "tt9876543:2:17");
});

test("resolve requests Stremio and combines deduplicated playable sources", async () => {
  const requests = [];
  globalThis.kino = {
    fetch: async (url, options) => {
      requests.push({ url, options });
      return {
        ok: true,
        status: 200,
        json: async () => ({ streams: [
          { url: "https://media.example/a.m3u8", name: "1080p Español", behaviorHints: { proxyHeaders: { request: { Referer: "https://animeav1.example/" } } }, subtitles: [{ lang: "spa", url: "https://media.example/es.vtt" }] },
          { url: "https://media.example/b.m3u8", title: "720p Japanese" },
          { url: "https://media.example/a.m3u8", name: "duplicate" },
          { infoHash: "not-playable-torrent", name: "P2P" },
        ] }),
      };
    },
    log: () => {},
    error: (code, message, extra) => Object.assign(new Error(message), { code, ...extra }),
  };
  const result = await resolve(JSON.stringify({ kind: "movie", tmdbId: 123 }));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://5ckvjqa72l.apps.bot-hosting.cloud/stream/movie/tmdb:123.json");
  assert.equal(requests[0].options.timeoutMs, 20000);
  assert.equal(result.url, "https://media.example/a.m3u8");
  assert.equal(result.label, "1080p · Latino");
  assert.deepEqual(result.headers, { Referer: "https://animeav1.example/" });
  assert.equal(result.subtitles[0].lang, "es");
  assert.equal(result.alternatives.length, 1);
  assert.equal(result.alternatives[0].label, "720p · Japonés");
});

test("resolve encodes series type, id, season and episode for the addon's route", async () => {
  let requestedUrl = "";
  globalThis.kino = {
    fetch: async (url) => {
      requestedUrl = url;
      return { ok: true, status: 200, json: async () => ({ streams: [{ url: "https://media.example/ep.m3u8", name: "1080p" }] }) };
    },
    log: () => {},
    error: (code, message, extra) => Object.assign(new Error(message), { code, ...extra }),
  };
  await resolve(JSON.stringify({ kind: "series", tmdbId: 456, season: 2, episode: 3, sourceId: "tt5555555:4:3" }));
  assert.equal(requestedUrl, "https://5ckvjqa72l.apps.bot-hosting.cloud/stream/series/tt5555555:4:3.json");
});
