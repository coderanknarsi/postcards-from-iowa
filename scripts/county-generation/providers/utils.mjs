// Shared provider helpers: stable candidate IDs, disk HTTP caching, bounded timeouts/retries, HTML stripping.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HTTP_USER_AGENT } from '../config.mjs';

export function stableCandidateId(provider, uniqueKey) {
  const digest = crypto
    .createHash('sha256')
    .update(`${provider}:${String(uniqueKey)}`)
    .digest('hex')
    .slice(0, 12);
  return `cand_${provider}_${digest}`;
}

export function stripHtml(value = '') {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function cachedFetchJson(url, { cacheDir, cacheKey, minDelayMs = 250, timeoutMs = 15_000, maxRetries = 2, headers = {} } = {}) {
  const hash = crypto.createHash('sha256').update(cacheKey || url).digest('hex').slice(0, 20);
  const cachePath = cacheDir ? path.join(cacheDir, `${hash}.json`) : null;
  if (cachePath && fs.existsSync(cachePath)) {
    try {
      return JSON.parse(fs.readFileSync(cachePath, 'utf8'));
    } catch {
      // Corrupted cache entry — re-fetch
    }
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    if (minDelayMs > 0 || attempt > 0) {
      await sleep(minDelayMs + attempt * 1400);
    }
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': HTTP_USER_AGENT, ...headers },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status === 503) {
        lastErr = new Error(`HTTP ${res.status} rate/service limit for ${url}`);
        continue;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      const data = await res.json();
      if (cachePath) {
        fs.mkdirSync(path.dirname(cachePath), { recursive: true });
        fs.writeFileSync(cachePath, JSON.stringify(data), 'utf8');
      }
      return data;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error(`Failed to fetch ${url}`);
}

/**
 * Simple CSV parser handling quoted fields.
 */
export function parseSimpleCsv(csvText) {
  const lines = String(csvText ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
  if (lines.length < 2) return [];
  const splitRow = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitRow(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitRow(line);
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}
