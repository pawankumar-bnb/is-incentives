// Loads every dataset named in public/data/sources.json. A source can be a file
// in this site (kept fresh by the Metabase sync job) or any public CSV link,
// such as a Metabase public question link ending in .csv.

import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyTable, parseCsv, type Table } from './csv';

export type DatasetKey = 'policy' | 'team' | 'meetings' | 'monthly' | 'weekly' | 'ecVisits';
export const DATASET_KEYS: DatasetKey[] = ['policy', 'team', 'meetings', 'monthly', 'weekly', 'ecVisits'];

export interface SourceConfig {
  label: string;
  url: string;
  metabaseCard: number | null;
}

export interface Config {
  programStart: string | null;
  refreshMinutes: number;
  showLeaderboard: boolean;
  datasets: Record<DatasetKey, SourceConfig>;
}

export interface DatasetStatus {
  key: DatasetKey;
  label: string;
  url: string;
  metabaseCard: number | null;
  status: 'ok' | 'empty' | 'error';
  rows: number;
  columns: string[];
  error?: string;
}

export interface SyncMeta {
  syncedAt: string;
  source: string;
  datasets?: Record<string, { rows: number; ok: boolean; error?: string }>;
}

export interface Loaded {
  config: Config;
  tables: Record<DatasetKey, Table>;
  statuses: DatasetStatus[];
  meta: SyncMeta | null;
  loadedAt: Date;
}

const BASE = import.meta.env.BASE_URL;

function resolve(url: string): { href: string; local: boolean } {
  if (/^https?:\/\//i.test(url)) return { href: url, local: false };
  return { href: `${BASE}${url.replace(/^\.?\//, '')}`, local: true };
}

async function fetchText(url: string): Promise<string> {
  const { href, local } = resolve(url);
  const bust = local ? `${href.includes('?') ? '&' : '?'}v=${Date.now()}` : '';
  const res = await fetch(href + bust, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function loadAll(): Promise<Loaded> {
  const config = JSON.parse(await fetchText('data/sources.json')) as Config;
  const entries = await Promise.all(
    DATASET_KEYS.map(async (key) => {
      const src = config.datasets[key];
      if (!src?.url) {
        return { key, table: emptyTable(), status: { key, label: src?.label ?? key, url: '', metabaseCard: null, status: 'empty', rows: 0, columns: [] } as DatasetStatus };
      }
      try {
        const table = parseCsv(await fetchText(src.url));
        // Count rows with real content (a month label alone is a placeholder row).
        const rows = key === 'policy' ? table.raw.length : table.rows.filter((r) => Object.values(r).filter(Boolean).length > 1).length;
        return {
          key,
          table,
          status: { key, label: src.label, url: src.url, metabaseCard: src.metabaseCard, status: rows ? 'ok' : 'empty', rows, columns: table.headers.filter(Boolean) } as DatasetStatus,
        };
      } catch (e) {
        return {
          key,
          table: emptyTable(),
          status: { key, label: src.label, url: src.url, metabaseCard: src.metabaseCard, status: 'error', rows: 0, columns: [], error: (e as Error).message } as DatasetStatus,
        };
      }
    }),
  );
  let meta: SyncMeta | null = null;
  try {
    meta = JSON.parse(await fetchText('data/_meta.json'));
  } catch {
    meta = null;
  }
  const tables = Object.fromEntries(entries.map((e) => [e.key, e.table])) as Record<DatasetKey, Table>;
  return { config, tables, statuses: entries.map((e) => e.status), meta, loadedAt: new Date() };
}

/** Loads data, then reloads every `refreshMinutes` and whenever the tab regains focus. */
export function useLiveData() {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    try {
      setData(await loadAll());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const minutes = data?.config.refreshMinutes ?? 10;
  useEffect(() => {
    const id = window.setInterval(refresh, Math.max(1, minutes) * 60_000);
    let last = Date.now();
    const onFocus = () => {
      if (Date.now() - last > 60_000) {
        last = Date.now();
        refresh();
      }
    };
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh, minutes]);

  return { data, error, refreshing, refresh };
}
