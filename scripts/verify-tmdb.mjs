#!/usr/bin/env node
/**
 * TMDB connectivity + endpoint verification.
 * Usage: npm run verify:tmdb
 * Reads TMDB_ACCESS_TOKEN from .env.local (or the process environment).
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function loadEnv(file) {
  const path = resolve(process.cwd(), file);
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    if (process.env[m[1]] !== undefined) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[m[1]] = value;
  }
}

loadEnv(".env.local");

const token = process.env.TMDB_ACCESS_TOKEN;
if (!token) {
  console.error("✖ TMDB_ACCESS_TOKEN is missing. Add it to .env.local.");
  process.exit(1);
}

const BASE = "https://api.themoviedb.org/3";
const checks = [
  ["trending/all/day", "/trending/all/day", { page: 1 }],
  ["trending/all/week", "/trending/all/week", { page: 1 }],
  ["movie/popular", "/movie/popular", { page: 1 }],
  ["movie/top_rated", "/movie/top_rated", { page: 1 }],
  ["movie/now_playing", "/movie/now_playing", { page: 1 }],
  ["movie/upcoming", "/movie/upcoming", { page: 1 }],
  ["tv/popular", "/tv/popular", { page: 1 }],
  ["tv/top_rated", "/tv/top_rated", { page: 1 }],
  ["tv/on_the_air", "/tv/on_the_air", { page: 1 }],
  ["tv/airing_today", "/tv/airing_today", { page: 1 }],
  ["search/multi", "/search/multi", { query: "matrix", page: 1 }],
  ["search/movie", "/search/movie", { query: "matrix", page: 1 }],
  ["search/tv", "/search/tv", { query: "breaking", page: 1 }],
  ["search/person", "/search/person", { query: "nolan", page: 1 }],
  ["genre/movie/list", "/genre/movie/list", {}],
  ["genre/tv/list", "/genre/tv/list", {}],
  ["discover/movie", "/discover/movie", { with_genres: 878, sort_by: "popularity.desc", "vote_count.gte": 100 }],
  ["discover/tv", "/discover/tv", { with_genres: 18, sort_by: "popularity.desc", "vote_count.gte": 100 }],
  [
    "movie/550 (details)",
    "/movie/550",
    {
      append_to_response: "credits,videos,recommendations,similar,external_ids,images,release_dates",
      include_image_language: "en,null",
    },
  ],
  [
    "tv/1399 (details)",
    "/tv/1399",
    {
      append_to_response: "credits,videos,recommendations,similar,external_ids,images,content_ratings",
      include_image_language: "en,null",
    },
  ],
  ["tv/1399/season/1", "/tv/1399/season/1", {}],
  ["tv/1399/season/1/episode/1", "/tv/1399/season/1/episode/1", {}],
  ["person/525 (combined credits)", "/person/525", { append_to_response: "combined_credits,external_ids,images" }],
  ["movie/550/credits", "/movie/550/credits", {}],
  ["movie/550/videos", "/movie/550/videos", {}],
  ["movie/550/recommendations", "/movie/550/recommendations", {}],
  ["movie/550/similar", "/movie/550/similar", {}],
  ["movie/550/external_ids", "/movie/550/external_ids", {}],
  ["movie/550/images", "/movie/550/images", { include_image_language: "en,null" }],
  ["movie/550/release_dates", "/movie/550/release_dates", {}],
  ["tv/1399/credits", "/tv/1399/credits", {}],
  ["tv/1399/videos", "/tv/1399/videos", {}],
  ["tv/1399/recommendations", "/tv/1399/recommendations", {}],
  ["tv/1399/similar", "/tv/1399/similar", {}],
  ["tv/1399/external_ids", "/tv/1399/external_ids", {}],
  ["tv/1399/images", "/tv/1399/images", {}],
  ["tv/1399/content_ratings", "/tv/1399/content_ratings", {}],
];

let failed = 0;
const started = Date.now();

for (const [name, path, params] of checks) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    let count = "";
    if (Array.isArray(body.results)) count = `${body.results.length} results`;
    else if (Array.isArray(body.episodes)) count = `${body.episodes.length} episodes`;
    else if (Array.isArray(body.genres)) count = `${body.genres.length} genres`;
    else if (body.title || body.name) count = `"${body.title || body.name}"`;
    else if (body.id) count = `id ${body.id}`;
    console.log(`✔ ${name.padEnd(34)} ${String(Date.now() - t0).padStart(5)}ms  ${count}`);
  } catch (err) {
    failed++;
    console.log(`✖ ${name.padEnd(34)} ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log(`\n${checks.length - failed}/${checks.length} endpoints OK in ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(failed ? 1 : 0);
