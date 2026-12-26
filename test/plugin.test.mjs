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

test("episodes use TVDB-style layout and skip specials", async () => {
  globalThis.kino = {
    config: { get: () => "https://metadata.example/configured/manifest.json" },
    tmdb: async () => ({ imdb_id: "tt9876543" }),
    fetch: async (url) => {
      assert.equal(url, "https://metadata.example/configured/meta/series/tt9876543.json");
      return { ok: true, status: 200, json: async () => ({ meta: { videos: [
        { id: "tt9876543:0:1", season: 0, episode: 1, title: "Special" },
        { id: "tt9876543:1:2", season: 1, episode: 2, title: "Episode two" },
      ] } }) };
    },
    log: () => {},
    error: (code, message, extra) => Object.assign(new Error(message), { code, ...extra }),
  };
  const result = await episodes(JSON.stringify({ kind: "series", tmdbId: 123 }));
  assert.equal(result.episodes.length, 1);
  assert.equal(JSON.parse(result.episodes[0].ref).episode, 2);
  assert.equal(JSON.parse(result.episodes[0].ref).sourceId, "tt9876543:1:2");
});

test("episodes preserve the metadata addon's four seasons and IMDb-compatible ids", async () => {
  const counts = [25, 25, 16, 19];
  const videos = counts.flatMap((count, seasonIndex) => Array.from({ length: count }, (_, index) => ({
    id: `tmdb:123:${seasonIndex + 1}:${index + 1}`,
    season: seasonIndex + 1,
    episode: index + 1,
    title: `S${seasonIndex + 1} E${index + 1}`,
  })));
  let metadataUrl = "";
  globalThis.kino = {
    config: { get: () => "https://metadata.example/manifest.json" },
    tmdb: async () => ({ imdb_id: "tt9876543" }),
    fetch: async (url) => {
      metadataUrl = url;
      return { ok: true, status: 200, json: async () => ({ meta: { videos } }) };
    },
    log: () => {},
    error: (code, message, extra) => Object.assign(new Error(message), { code, ...extra }),
  };
  const result = await episodes(JSON.stringify({ kind: "series", tmdbId: 123 }));
  assert.equal(metadataUrl, "https://metadata.example/meta/series/tt9876543.json");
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
  assert.equal(result.label, "1080p Español");
  assert.deepEqual(result.headers, { Referer: "https://animeav1.example/" });
  assert.equal(result.subtitles[0].lang, "es");
  assert.equal(result.alternatives.length, 1);
  assert.equal(result.alternatives[0].label, "720p Japanese");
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
