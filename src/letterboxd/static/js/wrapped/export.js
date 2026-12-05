// @ts-check
// Le o export do Letterboxd (.zip ou CSVs soltos) no proprio navegador. Nada e enviado para fora.

import { strFromU8, unzipSync } from "../../vendor/fflate.js";
import { parseCsv } from "./csv.js";

export const EXPORT_FILES = /** @type {const} */ (["watched", "ratings", "diary", "profile"]);
const IGNORED_FOLDERS = new Set(["deleted", "orphaned"]);

/**
 * @typedef {{
 *   watched?: Record<string, string>[],
 *   ratings?: Record<string, string>[],
 *   diary?: Record<string, string>[],
 *   profile?: Record<string, string>[],
 *   files: string[],
 * }} ExportData
 */

/**
 * Escolhe, entre caminhos de um zip, o arquivo `name`.csv mais proximo da raiz,
 * ignorando as pastas deleted/ e orphaned/ do export.
 * @param {string[]} paths
 * @param {string} name
 */
export function pickExportPath(paths, name) {
  const target = `${name}.csv`;
  const candidates = paths.filter((path) => {
    const parts = path.split("/").filter(Boolean);
    const base = parts[parts.length - 1]?.toLowerCase();
    return base === target && !parts.slice(0, -1).some((p) => IGNORED_FOLDERS.has(p.toLowerCase()));
  });
  candidates.sort((a, b) => a.split("/").length - b.split("/").length);
  return candidates[0];
}

/**
 * Le o conteudo de um zip do export.
 * @param {Uint8Array} bytes
 * @returns {ExportData}
 */
export function readExportZip(bytes) {
  const entries = unzipSync(bytes, {
    filter: (file) => file.name.toLowerCase().endsWith(".csv"),
  });
  const paths = Object.keys(entries);
  /** @type {ExportData} */
  const data = { files: [] };
  for (const name of EXPORT_FILES) {
    const path = pickExportPath(paths, name);
    if (!path) continue;
    data[name] = parseCsv(strFromU8(entries[path]));
    data.files.push(path);
  }
  return data;
}

/**
 * Le arquivos escolhidos pelo usuario (um .zip e/ou CSVs com os nomes do export).
 * @param {File[]} files
 * @returns {Promise<ExportData>}
 */
export async function readExportFiles(files) {
  /** @type {ExportData} */
  const data = { files: [] };
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".zip")) {
      const fromZip = readExportZip(new Uint8Array(await file.arrayBuffer()));
      for (const name of EXPORT_FILES) if (fromZip[name]) data[name] = fromZip[name];
      data.files.push(...fromZip.files.map((f) => `${file.name} › ${f}`));
      continue;
    }
    const name = EXPORT_FILES.find((n) => lower === `${n}.csv` || lower.endsWith(`-${n}.csv`));
    if (name) {
      data[name] = parseCsv(await file.text());
      data.files.push(file.name);
    }
  }
  return data;
}
