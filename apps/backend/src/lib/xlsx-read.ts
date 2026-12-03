import { inflateRawSync } from "node:zlib";

/**
 * Reads the cell text of every sheet in an .xlsx file. Dependency-free (zip + XML), like the
 * writer in `xlsx.ts`. Only what the roster import needs: text, numbers and booleans as text.
 * No formulas, styles or dates. Zip64 archives are not supported (Excel only writes them for
 * very large files).
 */

export type Sheet = { name: string; rows: string[][] };

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

function unzip(buf: Buffer): Map<string, Buffer> {
  // The end-of-central-directory record sits in the last 64 KB + 22 bytes (it may carry a comment).
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a valid .xlsx file (no zip directory).");

  const files = new Map<string, Buffer>();
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== CENTRAL_SIG) throw new Error("Corrupt .xlsx file (bad directory entry).");
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    if (buf.readUInt32LE(localOffset) !== LOCAL_SIG) throw new Error("Corrupt .xlsx file (bad file header).");
    const dataStart = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const data = buf.subarray(dataStart, dataStart + compSize);
    if (method === 0) files.set(name, data);
    else if (method === 8) files.set(name, inflateRawSync(data));
    else throw new Error(`Unsupported compression in .xlsx file (method ${method}).`);
  }
  return files;
}

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" };
function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|lt|gt|quot|apos|amp);/g, (_m, e: string) => {
    if (e.startsWith("#x")) return String.fromCodePoint(parseInt(e.slice(2), 16));
    if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
    return ENTITIES[e] ?? "";
  });
}

function sharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  return [...xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((si) =>
    decodeXml([...(si[1] ?? "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1] ?? "").join("")),
  );
}

/** "AB12" → column index 27 (A = 0). */
function columnIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.replace(/\d+/g, "").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseSheet(xml: string, strings: string[]): string[][] {
  const rows: string[][] = [];
  for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = c[1] ?? "";
    const body = c[2] ?? "";
    const ref = /\br="([^"]+)"/.exec(attrs)?.[1];
    if (!ref) continue;
    const type = /\bt="([^"]+)"/.exec(attrs)?.[1] ?? "n";
    let value = "";
    if (type === "inlineStr") {
      value = decodeXml([...body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1] ?? "").join(""));
    } else {
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      if (v === undefined) continue;
      if (type === "s") value = strings[Number(v)] ?? "";
      else if (type === "b") value = v === "1" ? "TRUE" : "FALSE";
      else value = decodeXml(v);
    }
    const r = Number(/\d+/.exec(ref)?.[0] ?? 1) - 1;
    const col = columnIndex(ref);
    const row = (rows[r] ??= []);
    row[col] = value;
  }
  // Fill the gaps so every row is a dense array.
  return rows.map((row) => Array.from(row, (v) => v ?? ""));
}

/** Every sheet in workbook order, with its cell text. */
export function readXlsx(buf: Buffer): Sheet[] {
  const files = unzip(buf);
  const text = (name: string) => files.get(name)?.toString("utf8");

  const strings = sharedStrings(text("xl/sharedStrings.xml"));
  const rels = new Map<string, string>();
  for (const r of (text("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(r[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(r[0])?.[1];
    if (id && target) rels.set(id, target.replace(/^\//, "").replace(/^(?!xl\/)/, "xl/"));
  }

  const sheets: Sheet[] = [];
  for (const s of (text("xl/workbook.xml") ?? "").matchAll(/<sheet\b[^>]*>/g)) {
    const name = decodeXml(/\bname="([^"]*)"/.exec(s[0])?.[1] ?? "");
    const rid = /\br:id="([^"]+)"/.exec(s[0])?.[1] ?? "";
    const path = rels.get(rid);
    const xml = path ? text(path) : undefined;
    if (xml !== undefined) sheets.push({ name, rows: parseSheet(xml, strings) });
  }
  if (!sheets.length) throw new Error("The .xlsx file has no sheets.");
  return sheets;
}
