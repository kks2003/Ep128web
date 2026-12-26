#!/usr/bin/env node
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import https from 'node:https';
import tls from 'node:tls';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const outDir = path.join(repoRoot, 'web', 'catalog');
const outFile = path.join(outDir, 'programs.json');
const outShellFile = path.join(repoRoot, 'web', 'shell', 'catalog.json');

const baseUrl = 'https://tvc.homeserver.hu/html/';
const localHtmlDirs = [
  path.join(repoRoot, '..', 'TVCWEB', 'html'),
  'c:/Users/kks/Documents/Antigravity/TVCWEB/html'
];
const pageNames = Array.from('0123456789abcdefghijklmnopqrstuvwxyz');

function stripTags(value) {
  return String(value || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripHtml(value) {
  return unescapeHtml(stripTags(value)).replace(/\s+/g, ' ').trim();
}

function normalizeUrl(value, pageUrl) {
  if (!value) return '';
  const url = value.trim();
  if (/^(https?:)?\/\//i.test(url)) return url.replace(/^http:/i, 'https:');
  return new URL(url, pageUrl).href;
}

function parseDate(str) {
  if (!str) return '';
  const value = String(str).trim();

  const dayMonthYear = value.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dayMonthYear) {
    return `${dayMonthYear[3]}-${dayMonthYear[2].padStart(2, '0')}-${dayMonthYear[1].padStart(2, '0')}`;
  }

  const yearMonthDay = value.match(/^(\d{4})[.-](\d{1,2})[.-](\d{1,2})$/);
  if (yearMonthDay) {
    return `${yearMonthDay[1]}-${yearMonthDay[2].padStart(2, '0')}-${yearMonthDay[3].padStart(2, '0')}`;
  }

  return value;
}

function fileTypeFromName(name) {
  const file = String(name || '').toLowerCase();
  if (/\.zip$/i.test(file)) return 'zip';
  if (/(\.cas|\.com|\.bas|\.prg)$/i.test(file)) return 'cas';
  if (/(\.dsk|\.img)$/i.test(file)) return 'dsk';
  if (/(\.wav|\.tap|\.tzx|\.cdt)$/i.test(file)) return 'wav';
  if (/(\.rom|\.bin)$/i.test(file)) return 'rom';
  return 'ismeretlen';
}

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unescapeHtml(value) {
  return String(value).replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (all, hex, dec, name) =>
    name ? ENTITIES[name.toLowerCase()] ?? all : String.fromCodePoint(hex ? parseInt(hex, 16) : +dec));
}

// The words the emulator picks the machine and the cards by (CATALOG_TAGS in
// web/shell/ep128.js), from the settings of the version's emulator link
// (#m=machine&s=slots&fx=2dfx), or without a link from its requirements
function versionTags(link, needs) {
  const words = [];
  const q = new URLSearchParams(link.split('#')[1] || '');
  const machine = q.get('m') || '';
  const slots = (q.get('s') || '').split(',');
  if (/vtdos/.test(machine)) words.push('DOS');
  if (slots.includes('6') || /\bUPM\b/i.test(needs)) words.push('UPM');
  if (slots.includes('5') || /256k\+\+/i.test(needs)) words.push('256k++');
  if (q.get('fx') === '1' || /\b2dfx\b/i.test(needs)) words.push('2dfx');
  // (the VT-DOS machine is a 64k+ already)
  if (!words.includes('DOS') && (machine === 'tvc64p-22' || /64k\+(?!\+)/i.test(needs))) words.push('64k+');
  return words;
}

// The versions of a program on the pages made by TVC-weboldal (from the
// TVC-tár data): one card per program, an .actions block per version.
// null: the card is in the older format, with one download in it
function cardVersions(chunk, title) {
  const blocks = chunk.split(/<div class="actions">/i).slice(1);
  if (!blocks.some((b) => /class="version"|#m=[^"]*&amp;url=/i.test(b))) return null;
  const versions = [];
  for (const block of blocks) {
    const href = (block.match(/href="([^"]+)" class="download-btn"/i) || [])[1];
    if (!href) continue;
    const name = unescapeHtml(stripTags((block.match(/<span class="version"><b>([\s\S]*?)<\/b>/i) || [])[1]));
    const needs = unescapeHtml((block.match(/<small>Kell hozzá:([^<]*)<\/small>/i) || [])[1] || '');
    const link = unescapeHtml((block.match(/href="([^"]+)" class="download-btn emu-btn"/i) || [])[1] || '');
    let full = name && name !== 'Alapváltozat' ? `${title} (${name})` : title;
    for (const word of versionTags(link, needs)) {
      const known = new RegExp(`(^|[^a-z0-9])${word.replace(/\+/g, '\\+')}([^a-z0-9+]|$)`, 'i');
      if (!known.test(full)) full += ` (${word})`;
    }
    versions.push({ title: full, fileName: decodeURIComponent(unescapeHtml(href).split('/').pop()) });
  }
  return versions;
}

function collectPageEntries(html, pageUrl) {
  const entries = [];
  const seen = new Set();

  // 1. Try structured .game-item cards first
  const gameItemChunks = html.split(/class=["']game-item["']/i).slice(1);
  if (gameItemChunks.length > 0) {
    for (const chunk of gameItemChunks) {
      const titleMatch = chunk.match(/<h2>\s*([^<]+)\s*<\/h2>/i);
      if (!titleMatch) continue;
      const title = stripHtml(titleMatch[1]);

      const tipusMatch = chunk.match(/<span class=["']meta-label["']>\s*Típus:\s*<\/span>\s*<span class=["']meta-value["']>\s*([^<]+)\s*<\/span>/i);
      const category = tipusMatch ? stripHtml(tipusMatch[1]) : 'Játék';

      const yearSpanMatch = chunk.match(/<div class=["']game-header["']>[\s\S]*?<span>\s*([^<]+)\s*<\/span>/i);
      const rawYear = yearSpanMatch ? stripHtml(yearSpanMatch[1]) : '';
      const date = (rawYear && rawYear !== '????') ? parseDate(rawYear) : '';

      const imgMatch = chunk.match(/class=["']main-thumb["'][^>]*src=["']([^"']+)["']|src=["']([^"']+)["'][^>]*class=["']main-thumb["']/i);
      const rawImg = imgMatch ? (imgMatch[1] || imgMatch[2]) : '';
      const imageUrl = rawImg ? normalizeUrl(rawImg, pageUrl) : '';

      const dlMatch = chunk.match(/href=["']([^"']+)["'][^>]*class=["']download-btn["']|class=["']download-btn["'][^>]*href=["']([^"']+)["']/i);
      const rawDl = dlMatch ? (dlMatch[1] || dlMatch[2]) : '';
      if (!rawDl) continue;
      const versions = cardVersions(chunk, title) ||
                       [{ title, fileName: rawDl.split('/').pop() || (title + '.zip') }];

      const descMatch = chunk.match(/<div class=["']description["']>\s*([\s\S]*?)\s*<\/div>/i);
      const description = descMatch ? stripHtml(descMatch[1]) : `TVC ${category}`;

      for (const version of versions) {
        const downloadUrl = 'https://tvc.homeserver.hu/dl.php?file=' + encodeURIComponent(version.fileName);
        const key = `${downloadUrl}|${version.title}`;
        if (seen.has(key)) continue;
        seen.add(key);

        entries.push({
          title: version.title,
          description,
          image_url: imageUrl,
          download_url: downloadUrl,
          file_name: version.fileName,
          type: category,
          date
        });
      }
    }
    return entries;
  }

  // 2. Generic fallback only if no .game-item cards exist
  const pageImg = (html.match(/<img\b[^>]*src=(['"])(.*?)\1[^>]*>/i) || [])[2] || '';
  const pageDate = (html.match(/\b(\d{4}[.-]\d{2}[.-]\d{2}|\d{1,2}\.\d{1,2}\.\d{4})\b/) || [])[1] || '';
  const links = [...html.matchAll(/<a\b[^>]*href=(['"])(.*?)\1[^>]*>([\s\S]*?)<\/a>/gi)];

  for (const match of links) {
    const href = normalizeUrl(match[2], pageUrl);
    const text = stripHtml(match[3]);
    const urlLower = href.toLowerCase();

    if (!/(\.zip|\.cas|\.wav|\.tap|\.dsk|\.img|\.bin|\.rom)(\?.*)?$/i.test(urlLower)) continue;

    const fileName = href.split('/').pop() || 'program.zip';
    const label = text || fileName || 'Program';
    const downloadUrl = 'https://tvc.homeserver.hu/dl.php?file=' + encodeURIComponent(fileName);
    const key = `${downloadUrl}|${label}`;
    if (seen.has(key)) continue;
    seen.add(key);

    entries.push({
      title: label.replace(/\.[^.]+$/i, '').trim() || 'Program',
      description: text || 'TVC program',
      image_url: pageImg ? normalizeUrl(pageImg, pageUrl) : '',
      download_url: downloadUrl,
      file_name: fileName,
      type: fileTypeFromName(href),
      date: parseDate(pageDate)
    });
  }

  return entries;
}

function decodeHtml(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1250').decode(buf);
  }
}

// tvc.homeserver.hu sends its certificate without the ZeroSSL intermediate,
// so the intermediate is added to the trusted roots: the connection is still
// fully verified
const trustedCAs = [
  ...tls.rootCertificates,
  readFileSync(path.join(__dirname, 'certs', 'zerossl-ecc-dv-ssl-ca2.pem'), 'utf8')
];

function download(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { ca: trustedCAs, headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}

async function loadPageHtml(pageChar) {
  const pageFileName = `tvc_programok_${pageChar}.html`;

  // Check local directories first for speed and offline stability
  for (const dir of localHtmlDirs) {
    const localPath = path.join(dir, pageFileName);
    if (existsSync(localPath)) {
      const buf = readFileSync(localPath);
      return { html: decodeHtml(buf), pageUrl: baseUrl + pageFileName };
    }
  }

  // Fallback to fetch over network
  const url = new URL(pageFileName, baseUrl).href;
  const buf = await download(url);
  return { html: decodeHtml(buf), pageUrl: url };
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  mkdirSync(path.dirname(outShellFile), { recursive: true });

  const programs = [];
  const seen = new Set();
  let pagesLoaded = 0;

  for (const pageChar of pageNames) {
    try {
      const { html, pageUrl } = await loadPageHtml(pageChar);
      pagesLoaded++;
      const entries = collectPageEntries(html, pageUrl);

      for (const entry of entries) {
        const key = `${entry.download_url}|${entry.title}`;
        if (seen.has(key)) continue;
        seen.add(key);
        programs.push(entry);
      }
    } catch (e) {
      // Missing page is expected on some letters
    }
  }

  // a failed download must not wipe the catalog: with no pages, or with far
  // fewer programs than before, nothing is written (FORCE=1 overrides)
  let previous = 0;
  try { previous = JSON.parse(readFileSync(outFile, 'utf8')).length; } catch { }
  if (!pagesLoaded || !programs.length) {
    throw new Error('No catalog page could be loaded from ' + baseUrl);
  }
  if (programs.length < previous / 2 && process.env.FORCE !== '1') {
    throw new Error(`Only ${programs.length} programs (${pagesLoaded} pages), ` +
                    `the catalog had ${previous}: not written (FORCE=1 writes it)`);
  }

  const jsonStr = JSON.stringify(programs, null, 2) + '\n';
  writeFileSync(outFile, jsonStr, 'utf8');
  writeFileSync(outShellFile, jsonStr, 'utf8');
  console.log(`Wrote ${programs.length} catalog entries to ${outFile} and ${outShellFile}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
