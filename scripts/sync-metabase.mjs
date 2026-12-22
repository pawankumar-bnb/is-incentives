#!/usr/bin/env node
// Pulls every dataset that has a "metabaseCard" in public/data/sources.json from
// Metabase and writes it as CSV into public/data/, ready for the build.
//
// Needs:  METABASE_URL       e.g. https://metabase.example.com
//         METABASE_API_KEY   a Metabase API key (Admin → Settings → Authentication → API keys)
//   or    METABASE_USERNAME + METABASE_PASSWORD  (older Metabase without API keys)
//
// A dataset that fails keeps its previous file, so a Metabase hiccup never wipes the site.

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'public', 'data');
const base = (process.env.METABASE_URL ?? '').replace(/\/+$/, '');
const apiKey = process.env.METABASE_API_KEY ?? '';
const user = process.env.METABASE_USERNAME ?? '';
const pass = process.env.METABASE_PASSWORD ?? '';

const siteUrl = (process.env.SITE_URL ?? '').replace(/\/+$/, '');

async function fetchLiveCopy(url) {
  if (!siteUrl) return null;
  try {
    const res = await fetch(`${siteUrl}/${url.replace(/^\.?\//, '')}?v=${Date.now()}`);
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

const warn = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : `⚠ ${msg}`);

async function authHeaders() {
  if (apiKey) return { 'x-api-key': apiKey };
  if (user && pass) {
    const res = await fetch(`${base}/api/session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: user, password: pass }),
    });
    if (!res.ok) throw new Error(`Metabase login failed: HTTP ${res.status}`);
    const { id } = await res.json();
    return { 'X-Metabase-Session': id };
  }
  throw new Error('Set METABASE_API_KEY, or METABASE_USERNAME and METABASE_PASSWORD.');
}

async function main() {
  const sources = JSON.parse(await readFile(join(dataDir, 'sources.json'), 'utf8'));
  const wanted = Object.entries(sources.datasets).filter(([, d]) => d.metabaseCard != null && d.metabaseCard !== '');
  if (!base || wanted.length === 0) {
    console.log(base ? 'No dataset has a metabaseCard yet; nothing to sync.' : 'METABASE_URL is not set; skipping the Metabase sync.');
    return;
  }
  const headers = await authHeaders();
  const meta = { syncedAt: new Date().toISOString(), source: 'metabase', datasets: {} };

  for (const [key, d] of wanted) {
    if (/^https?:/i.test(d.url)) {
      warn(`${key}: url is an external link, so the synced copy would not be used. Point url at data/<file>.csv.`);
      continue;
    }
    const target = join(root, 'public', d.url.replace(/^\.?\//, ''));
    try {
      const res = await fetch(`${base}/api/card/${d.metabaseCard}/query/csv`, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' },
        body: 'format_rows=false',
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      if (text.trim().startsWith('{')) throw new Error(`Metabase returned an error: ${text.slice(0, 200)}`);
      const rows = Math.max(0, text.trim().split(/\r?\n/).length - 1);
      // An emptied team list would empty the whole site, so keep the last good one instead.
      if (key === 'team' && !/@/.test(text)) throw new Error('the team list came back with no people in it');
      await writeFile(target, text.endsWith('\n') ? text : `${text}\n`);
      meta.datasets[key] = { rows, ok: true };
      console.log(`✓ ${key}: question #${d.metabaseCard} → ${d.url} (${rows} rows)`);
    } catch (e) {
      meta.datasets[key] = { rows: 0, ok: false, error: String(e.message ?? e) };
      // Keep what the live site already shows rather than deploying an empty file.
      const live = await fetchLiveCopy(d.url);
      if (live) {
        await writeFile(target, live);
        meta.datasets[key].rows = Math.max(0, live.trim().split(/\r?\n/).length - 1);
        meta.datasets[key].stale = true;
      }
      warn(`${key}: question #${d.metabaseCard} failed; ${live ? 'kept the copy from the live site' : 'kept the file in the repo'}. ${e.message ?? e}`);
    }
  }

  await writeFile(join(dataDir, '_meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  const failed = Object.values(meta.datasets).filter((x) => !x.ok).length;
  if (failed === wanted.length) {
    console.error('Every Metabase question failed. Check METABASE_URL and the API key.');
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exitCode = 1;
});
