// Minimal, tolerant .xlsx value reader (cells only). Used by import-cards instead of exceljs's reader,
// which crashes on comments/threaded notes written by Excel, LibreOffice or Google Sheets.
// jszip ships with exceljs.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';

export type Cell = string | number | null;
export type Grid = Cell[][]; // grid[row][col], 0-based

const unxml = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
// Concatenate every <t> run (rich text has several); skip phonetic <rPh> runs.
const texts = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unxml(m[1])).join('');
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

function colIndex(ref: string) {
  let n = 0;
  for (const ch of ref.match(/^[A-Z]+/)![0]) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

export async function readXlsx(path: string): Promise<Map<string, Grid>> {
  const zip = await JSZip.loadAsync(readFileSync(path));
  const file = (p: string) => zip.file(p)?.async('string') ?? Promise.resolve('');
  const shared = [...(await file('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const rels = new Map<string, string>();
  for (const m of (await file('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], 'Id'), target = attr(m[0], 'Target');
    if (id && target) rels.set(id, target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  }
  const out = new Map<string, Grid>();
  for (const m of (await file('xl/workbook.xml')).matchAll(/<sheet\b[^>]*>/g)) {
    const name = unxml(attr(m[0], 'name') ?? ''), rid = attr(m[0], 'r:id');
    const xml = await file(rels.get(rid ?? '') ?? '');
    const grid: Grid = [];
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r');
      if (!ref) continue;
      const t = attr(c[1], 't'), body = c[2] ?? '';
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let val: Cell = null;
      if (t === 's') val = v !== undefined ? shared[+v] ?? null : null;
      else if (t === 'inlineStr') val = texts(body);
      else if (t === 'str' || t === 'e') val = v !== undefined ? unxml(v) : null;
      else if (t === 'b') val = v === '1' ? 1 : 0;
      else if (v !== undefined) val = Number(v);
      const row = +ref.match(/\d+$/)![0] - 1;
      (grid[row] ??= [])[colIndex(ref)] = val === '' ? null : val;
    }
    out.set(name, grid);
  }
  return out;
}
