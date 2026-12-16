// @ts-check
// Le o export do Letterboxd (.zip ou CSVs soltos) no proprio navegador, tambem dentro de um worker de
// modulo: sem DOM, sem rede, sem console e sem armazenamento. Nomes de arquivo, conteudo e historico
// ficam so na memoria da pagina, e as mensagens de erro nao repetem nada disso.
//
// Do .zip so os quatro CSVs usados sao descompactados (watched, diary, ratings e profile); o indice
// do ZIP e lido antes, e o resto (reviews, comentarios, listas, curtidas, deleted/, orphaned/,
// __MACOSX/) nem e aberto. Do profile.csv fica so o Username.

import { Inflate } from "../../vendor/fflate.js";
import { CsvError, MAX_CSV_COLUMNS, MAX_CSV_ROWS, parseCsv } from "./csv.js";

export const EXPORT_FILES = /** @type {const} */ (["watched", "ratings", "diary", "profile"]);
/** @typedef {(typeof EXPORT_FILES)[number]} ExportFile */

// pastas do export que nao entram na conta: registros apagados ou orfaos, listas (cada lista vira um
// CSV com o nome dela, que pode ser "watched") e curtidas; __MACOSX e o lixo que o macOS poe no .zip
const IGNORED_FOLDERS = new Set(["deleted", "orphaned", "lists", "likes", "__macosx"]);
const ZIP_TYPES = new Set(["application/zip", "application/x-zip-compressed", "application/x-zip"]);

const MB = 1024 * 1024;

/**
 * Limites da leitura. Um export real do Letterboxd fica muito abaixo deles (alguns MB, poucas dezenas
 * de arquivos, linhas na casa dos milhares); passar deles indica outro arquivo, um ZIP malformado ou
 * uma bomba de compressao. Os tamanhos sao conferidos antes de alocar a memoria e de novo durante a
 * descompressao (um ZIP que mente o tamanho para no primeiro bloco que passa do declarado); linhas e
 * colunas, durante a leitura do CSV.
 * - entries: entradas no indice do .zip, ou arquivos escolhidos de uma vez (20 mil)
 * - zipBytes: tamanho do .zip, compactado (64 MB)
 * - fileBytes: cada CSV lido, descompactado (16 MB)
 * - selectedBytes: os CSVs lidos somados, descompactados (32 MB)
 * - rows: linhas de dados por CSV, sem o cabecalho (100 mil)
 * - columns: campos em um registro do CSV (200)
 */
export const EXPORT_LIMITS = Object.freeze({
  entries: 20_000,
  zipBytes: 64 * MB,
  fileBytes: 16 * MB,
  selectedBytes: 32 * MB,
  rows: MAX_CSV_ROWS,
  columns: MAX_CSV_COLUMNS,
});

/** @typedef {{ entries: number, zipBytes: number, fileBytes: number, selectedBytes: number, rows: number, columns: number }} ExportLimits */
/** @typedef {{ limits?: Partial<ExportLimits> }} ExportOptions */

/**
 * @typedef {{
 *   watched?: Record<string, string>[],
 *   ratings?: Record<string, string>[],
 *   diary?: Record<string, string>[],
 *   profile?: Record<string, string>[],
 *   files: string[],
 * }} ExportData
 * `files` lista os CSVs lidos pelo nome canonico ("watched.csv", ...), na ordem de EXPORT_FILES;
 * `profile` traz no maximo uma linha, so com o Username.
 */

/**
 * @typedef {"damaged" | "unsupported" | "ambiguous" | "limit" | "unreadable"} ExportErrorCode
 * damaged: arquivo danificado, cortado ou que nao e ZIP; unsupported: ZIP com senha, dividido em
 * partes ou com compressao que o navegador nao abre; ambiguous: mais de um export, ou dois arquivos
 * para o mesmo papel; limit: passou de EXPORT_LIMITS; unreadable: o navegador nao abriu o arquivo.
 */

/** Erro de leitura com mensagem pronta para a tela, em portugues e sem nada do conteudo ou dos nomes. */
export class ExportError extends Error {
  /**
   * @param {ExportErrorCode} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = "ExportError";
    /** @type {ExportErrorCode} */
    this.code = code;
  }
}

/**
 * Escolhe, entre caminhos de um zip, o arquivo `name`.csv mais proximo da raiz, ignorando as pastas
 * deleted/, orphaned/, lists/, likes/ e __MACOSX/. Nao confere ambiguidade: readExportZip, que usa as
 * mesmas pastas, recusa dois exports no mesmo .zip.
 * @param {string[]} paths
 * @param {string} name
 */
export function pickExportPath(paths, name) {
  const target = `${name}.csv`;
  const candidates = paths.filter((path) => {
    const parts = splitPath(path);
    return parts.length > 0 && parts[parts.length - 1].toLowerCase() === target && !inIgnoredFolder(parts);
  });
  candidates.sort((a, b) => splitPath(a).length - splitPath(b).length);
  return candidates[0];
}

/**
 * Le o conteudo de um zip do export. Os CSVs vem da raiz do .zip ou, sem eles na raiz, da unica pasta
 * mais rasa que os tenha (o export compactado de novo dentro de uma pasta). Duas pastas no mesmo nivel
 * ou dois arquivos para o mesmo papel sao recusados, para nao misturar exports.
 * @param {Uint8Array} bytes
 * @param {ExportOptions} [options] limites menores que EXPORT_LIMITS (testes, aparelhos fracos)
 * @returns {ExportData}
 * @throws {ExportError}
 */
export function readExportZip(bytes, options = {}) {
  const limits = resolveLimits(options);
  const zip = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (zip.length > limits.zipBytes) throw zipTooBig(limits);

  const folders = /** @type {Folders<number>} */ (new Map());
  for (const { at, path } of centralDirectory(zip, limits)) {
    const parts = splitPath(path);
    const base = parts.length ? parts[parts.length - 1].toLowerCase() : "";
    const role = EXPORT_FILES.find((name) => base === `${name}.csv`);
    const directory = path.endsWith("/") || path.endsWith("\\");
    if (role && !directory && !inIgnoredFolder(parts)) addCandidate(folders, parts, role, at);
  }
  const folder = chooseFolder(folders, "zip");
  if (!folder) return { files: [] };

  // tudo conferido antes de descompactar qualquer coisa
  const entries = EXPORT_FILES.flatMap((role) => {
    const at = folder.byRole.get(role)?.[0];
    return at === undefined ? [] : [zipEntry(zip, at, role, limits)];
  });
  const total = entries.reduce((sum, entry) => sum + entry.size, 0);
  if (total > limits.selectedBytes) throw selectedTooBig(limits);

  /** @type {ExportData} */
  const data = { files: [] };
  for (const entry of entries) {
    const text = new TextDecoder().decode(extract(zip, entry));
    data[entry.role] = rowsOf(entry.role, text, limits);
    data.files.push(`${entry.role}.csv`);
  }
  return data;
}

/**
 * Le arquivos escolhidos pelo usuario: um .zip do export ou os CSVs dele (com os nomes do export,
 * com ou sem prefixo, como "2024-diary.csv"). Os tamanhos sao conferidos antes de ler qualquer arquivo;
 * arquivos que nao sao do export sao ignorados sem leitura.
 * @param {File[]} files
 * @param {ExportOptions} [options]
 * @returns {Promise<ExportData>}
 * @throws {ExportError}
 */
export async function readExportFiles(files, options = {}) {
  const limits = resolveLimits(options);
  const list = Array.from(files);
  if (list.length > limits.entries) {
    throw new ExportError(
      "limit",
      `Foram escolhidos mais de ${formatCount(limits.entries)} arquivos de uma vez. Envie só o .zip do export ou os CSVs dele.`,
    );
  }
  const zips = list.filter(isZip);
  const folders = /** @type {Folders<{ file: File, prefix: string }>} */ (new Map());
  for (const file of list) {
    if (isZip(file)) continue;
    const parts = splitPath(file.webkitRelativePath || file.name);
    const match = looseRole(parts);
    if (match) addCandidate(folders, parts, match.role, { file, prefix: match.prefix });
  }

  if (zips.length > 1) throw new ExportError("ambiguous", "Envie um .zip por vez: cada .zip é um export.");
  if (zips.length) {
    if (folders.size) {
      throw new ExportError("ambiguous", "Envie o .zip do export ou os CSVs soltos, não os dois juntos.");
    }
    const [zip] = zips;
    if (zip.size > limits.zipBytes) throw zipTooBig(limits);
    return readExportZip(new Uint8Array(await guardRead(() => zip.arrayBuffer())), { limits });
  }

  const folder = chooseFolder(folders, "files");
  if (!folder) return { files: [] };
  const chosen = EXPORT_FILES.flatMap((role) => {
    const item = folder.byRole.get(role)?.[0];
    return item ? [{ role, ...item }] : [];
  });
  if (new Set(chosen.map((item) => item.prefix)).size > 1) {
    throw new ExportError(
      "ambiguous",
      "Os CSVs escolhidos têm prefixos diferentes no nome, como se viessem de mais de um export. Envie os arquivos de um único export.",
    );
  }
  let total = 0;
  for (const { role, file } of chosen) {
    if (file.size > limits.fileBytes) throw fileTooBig(role, limits);
    total += file.size;
  }
  if (total > limits.selectedBytes) throw selectedTooBig(limits);

  /** @type {ExportData} */
  const data = { files: [] };
  for (const { role, file } of chosen) {
    data[role] = rowsOf(role, await guardRead(() => file.text()), limits);
    data.files.push(`${role}.csv`);
  }
  return data;
}

// ---------------------------------------------------------------------------------------------
// Escolha dos arquivos

/**
 * Arquivos do export por pasta: profundidade e, para cada papel, os candidatos encontrados.
 * @template T
 * @typedef {Map<string, { depth: number, byRole: Map<ExportFile, T[]> }>} Folders
 */

/** @param {string} path */
function splitPath(path) {
  return path.replaceAll("\\", "/").split("/").filter((part) => part !== "" && part !== ".");
}

/** @param {string[]} parts caminho ja dividido; o ultimo item e o nome do arquivo */
function inIgnoredFolder(parts) {
  return parts.slice(0, -1).some((part) => IGNORED_FOLDERS.has(part.toLowerCase()));
}

/**
 * CSV solto: o nome do export, com ou sem prefixo separado por hifen.
 * @param {string[]} parts
 * @returns {{ role: ExportFile, prefix: string } | undefined}
 */
function looseRole(parts) {
  if (!parts.length || inIgnoredFolder(parts)) return undefined;
  const base = parts[parts.length - 1].toLowerCase();
  for (const role of EXPORT_FILES) {
    if (base === `${role}.csv`) return { role, prefix: "" };
    if (base.endsWith(`-${role}.csv`)) return { role, prefix: base.slice(0, -`-${role}.csv`.length) };
  }
  return undefined;
}

/** @param {File} file */
function isZip(file) {
  const name = file.name.toLowerCase();
  return name.endsWith(".zip") || (!name.endsWith(".csv") && ZIP_TYPES.has(file.type));
}

/**
 * @template T
 * @param {Folders<T>} folders
 * @param {string[]} parts
 * @param {ExportFile} role
 * @param {T} item
 */
function addCandidate(folders, parts, role, item) {
  const key = parts.slice(0, -1).join("/");
  let folder = folders.get(key);
  if (!folder) {
    folder = { depth: parts.length - 1, byRole: new Map() };
    folders.set(key, folder);
  }
  const items = folder.byRole.get(role);
  if (items) items.push(item);
  else folder.byRole.set(role, [item]);
}

/**
 * A pasta mais rasa com arquivos do export (a raiz, quando tem algum). Duas pastas nesse nivel ou dois
 * arquivos para o mesmo papel sao ambiguos.
 * @template T
 * @param {Folders<T>} folders
 * @param {"zip" | "files"} from
 */
function chooseFolder(folders, from) {
  if (!folders.size) return undefined;
  const depth = Math.min(...[...folders.values()].map((folder) => folder.depth));
  const shallow = [...folders.values()].filter((folder) => folder.depth === depth);
  if (shallow.length > 1) {
    throw new ExportError(
      "ambiguous",
      from === "zip"
        ? "O .zip tem mais de um export, em pastas diferentes. Envie um export por vez."
        : "Os arquivos escolhidos estão em pastas diferentes, como se fossem de mais de um export. Envie um export por vez.",
    );
  }
  const [folder] = shallow;
  for (const [role, items] of folder.byRole) {
    if (items.length > 1) {
      throw new ExportError(
        "ambiguous",
        from === "zip"
          ? `O .zip tem mais de um ${role}.csv na mesma pasta. Baixe o export de novo no Letterboxd.`
          : `Há mais de um ${role}.csv entre os arquivos escolhidos. Envie os CSVs de um único export.`,
      );
    }
  }
  return folder;
}

// ---------------------------------------------------------------------------------------------
// ZIP: so o indice (diretorio central) e os quatro CSVs escolhidos sao lidos

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_END = 0x06054b50;
const SIG_END64 = 0x06064b50;
const SIG_LOCATOR64 = 0x07064b50;
const FLAG_ENCRYPTED = 0x1;
const FLAG_UTF8 = 0x800;
const STORED = 0;
const DEFLATE = 8;
const SATURATED = 0xffffffff;
// pedacos dados ao Inflate: cada um rende no maximo ~1032 vezes o tamanho em texto, o que limita o
// quanto um ZIP mentiroso descompacta alem do declarado antes de ser barrado
const INFLATE_CHUNK = 16 * 1024;

/** @param {Uint8Array} b @param {number} p */
const u16 = (b, p) => b[p] | (b[p + 1] << 8);
/** @param {Uint8Array} b @param {number} p */
const u32 = (b, p) => (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
/** @param {Uint8Array} b @param {number} p */
const u64 = (b, p) => u32(b, p) + u32(b, p + 4) * 0x1_0000_0000;

/**
 * Entradas do diretorio central: posicao do cabecalho e caminho. Confere o numero de entradas antes
 * de percorre-las e os limites de cada leitura.
 * @param {Uint8Array} zip
 * @param {ExportLimits} limits
 * @returns {{ at: number, path: string }[]}
 */
function centralDirectory(zip, limits) {
  const end = findEnd(zip);
  if (end < 0) throw damagedZip();
  let disk = u16(zip, end + 4);
  let directoryDisk = u16(zip, end + 6);
  let count = u16(zip, end + 10);
  let size = u32(zip, end + 12);
  let offset = u32(zip, end + 16);
  if (count === 0xffff || size === SATURATED || offset === SATURATED) {
    const locator = end - 20;
    if (locator >= 0 && u32(zip, locator) === SIG_LOCATOR64) {
      if (u32(zip, locator + 16) > 1) throw multipart();
      const at = u64(zip, locator + 8);
      if (at + 56 > locator || u32(zip, at) !== SIG_END64) throw damagedZip();
      disk = u32(zip, at + 16);
      directoryDisk = u32(zip, at + 20);
      count = u64(zip, at + 32);
      size = u64(zip, at + 40);
      offset = u64(zip, at + 48);
    }
  }
  if (disk !== 0 || directoryDisk !== 0) throw multipart();
  if (count > limits.entries) {
    throw new ExportError(
      "limit",
      `O .zip tem mais de ${formatCount(limits.entries)} arquivos. O export do Letterboxd tem bem menos: confira se este é o arquivo certo.`,
    );
  }
  // cada entrada ocupa pelo menos 46 bytes, e o diretorio precisa caber no arquivo
  if (offset + size > zip.length || count * 46 > size) throw damagedZip();

  const limit = offset + size;
  /** @type {{ at: number, path: string }[]} */
  const entries = [];
  let p = offset;
  for (let i = 0; i < count; i++) {
    if (p + 46 > limit || u32(zip, p) !== SIG_CENTRAL) throw damagedZip();
    const nameLength = u16(zip, p + 28);
    const next = p + 46 + nameLength + u16(zip, p + 30) + u16(zip, p + 32);
    if (next > limit) throw damagedZip();
    const name = zip.subarray(p + 46, p + 46 + nameLength);
    entries.push({ at: p, path: decodeName(name, (u16(zip, p + 8) & FLAG_UTF8) !== 0) });
    p = next;
  }
  return entries;
}

/**
 * Fim do diretorio central, procurado de tras para frente (o comentario do zip tem ate 64 KB).
 * @param {Uint8Array} zip
 */
function findEnd(zip) {
  const stop = Math.max(0, zip.length - 22 - 0xffff);
  for (let p = zip.length - 22; p >= stop; p--) {
    if (u32(zip, p) === SIG_END && p + 22 + u16(zip, p + 20) <= zip.length) return p;
  }
  return -1;
}

/**
 * @param {Uint8Array} raw
 * @param {boolean} utf8
 */
function decodeName(raw, utf8) {
  if (utf8) return new TextDecoder().decode(raw);
  let name = "";
  for (let i = 0; i < raw.length; i++) name += String.fromCharCode(raw[i]);
  return name;
}

/**
 * Le e confere o cabecalho de um CSV escolhido, sem descompactar nada.
 * @param {Uint8Array} zip
 * @param {number} at posicao do cabecalho no diretorio central
 * @param {ExportFile} role
 * @param {ExportLimits} limits
 * @returns {{ role: ExportFile, method: number, crc: number, compressed: number, size: number, start: number }}
 */
function zipEntry(zip, at, role, limits) {
  const flags = u16(zip, at + 8);
  const method = u16(zip, at + 10);
  const crc = u32(zip, at + 16);
  let compressed = u32(zip, at + 20);
  let size = u32(zip, at + 24);
  let local = u32(zip, at + 42);
  const nameLength = u16(zip, at + 28);
  if (size === SATURATED || compressed === SATURATED || local === SATURATED) {
    // ZIP64: os valores saturados vem no campo extra 0x0001, nesta ordem
    const extra = zip64Extra(zip, at + 46 + nameLength, u16(zip, at + 30));
    let q = extra.start;
    const take = () => {
      if (q + 8 > extra.end) throw damagedZip();
      q += 8;
      return u64(zip, q - 8);
    };
    if (size === SATURATED) size = take();
    if (compressed === SATURATED) compressed = take();
    if (local === SATURATED) local = take();
  }
  if (flags & FLAG_ENCRYPTED) {
    throw new ExportError("unsupported", "O .zip está protegido por senha. Envie o export do Letterboxd sem senha.");
  }
  if (method !== STORED && method !== DEFLATE) {
    throw new ExportError(
      "unsupported",
      `O ${role}.csv do .zip usa um tipo de compressão que esta página não abre. Envie o .zip baixado do Letterboxd ou os CSVs soltos.`,
    );
  }
  if (size > limits.fileBytes) throw fileTooBig(role, limits);
  if (local + 30 > zip.length || u32(zip, local) !== SIG_LOCAL) throw damagedEntry(role);
  const start = local + 30 + u16(zip, local + 26) + u16(zip, local + 28);
  if (start + compressed > zip.length) throw damagedEntry(role);
  if (method === STORED && compressed !== size) throw damagedEntry(role);
  return { role, method, crc, compressed, size, start };
}

/**
 * @param {Uint8Array} zip
 * @param {number} start
 * @param {number} length
 */
function zip64Extra(zip, start, length) {
  const end = start + length;
  for (let p = start; p + 4 <= end; p += 4 + u16(zip, p + 2)) {
    if (u16(zip, p) === 1) return { start: p + 4, end: Math.min(end, p + 4 + u16(zip, p + 2)) };
  }
  throw damagedZip();
}

/**
 * Descompacta uma entrada ja conferida, sem passar do tamanho declarado, e confere o CRC-32.
 * @param {Uint8Array} zip
 * @param {ReturnType<typeof zipEntry>} entry
 */
function extract(zip, entry) {
  const { role, method, crc, compressed, size, start } = entry;
  /** @type {Uint8Array} */
  let out;
  if (method === STORED) {
    out = zip.subarray(start, start + size);
  } else {
    const target = new Uint8Array(size);
    out = target;
    let written = 0;
    const inflater = new Inflate({}, (/** @type {Uint8Array} */ chunk) => {
      if (written + chunk.length > size) throw damagedEntry(role);
      target.set(chunk, written);
      written += chunk.length;
    });
    try {
      const stop = start + compressed;
      for (let p = start; ; p += INFLATE_CHUNK) {
        const next = Math.min(p + INFLATE_CHUNK, stop);
        inflater.push(zip.subarray(p, next), next === stop);
        if (next === stop) break;
      }
    } catch (error) {
      if (error instanceof ExportError) throw error;
      throw damagedEntry(role);
    }
    if (written !== size) throw damagedEntry(role);
  }
  if (crc32(out) !== crc) throw damagedEntry(role);
  return out;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/** @param {Uint8Array} bytes */
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---------------------------------------------------------------------------------------------
// CSV, limites e mensagens

/**
 * @param {ExportFile} role
 * @param {string} text
 * @param {ExportLimits} limits
 */
function rowsOf(role, text, limits) {
  /** @type {Record<string, string>[]} */
  let rows;
  try {
    rows = parseCsv(text, { maxRows: limits.rows, maxColumns: limits.columns });
  } catch (error) {
    if (!(error instanceof CsvError)) throw error;
    if (error.code === "rows") {
      throw new ExportError("limit", `O ${role}.csv tem mais de ${formatCount(limits.rows)} linhas, acima do limite desta página.`);
    }
    if (error.code === "columns") {
      throw new ExportError(
        "limit",
        `O ${role}.csv tem mais de ${formatCount(limits.columns)} colunas em uma linha: não parece um CSV do Letterboxd.`,
      );
    }
    throw new ExportError("damaged", `O ${role}.csv termina no meio de um campo entre aspas: o arquivo parece cortado ou danificado.`);
  }
  if (role !== "profile") return rows;
  // o perfil traz nome, e-mail, bio...: so o Username segue adiante
  const first = rows[0];
  const key = first && Object.keys(first).find((name) => name.toLowerCase() === "username");
  return first && key !== undefined ? [{ Username: first[key] }] : [];
}

/**
 * @template T
 * @param {() => Promise<T>} read
 * @returns {Promise<T>}
 */
async function guardRead(read) {
  try {
    return await read();
  } catch {
    throw new ExportError(
      "unreadable",
      "O navegador não conseguiu abrir um dos arquivos escolhidos. Confira se ele ainda está no mesmo lugar e tente de novo.",
    );
  }
}

/**
 * @param {ExportOptions} options
 * @returns {ExportLimits}
 */
function resolveLimits(options) {
  /** @type {ExportLimits} */
  const limits = { ...EXPORT_LIMITS };
  for (const key of /** @type {(keyof ExportLimits)[]} */ (Object.keys(limits))) {
    const value = options?.limits?.[key];
    if (typeof value === "number" && value >= 0) limits[key] = value;
  }
  return limits;
}

/** @param {number} value */
function formatCount(value) {
  return new Intl.NumberFormat("pt-BR").format(value);
}

/** @param {number} bytes */
function formatSize(bytes) {
  if (bytes >= MB) return `${formatCount(Math.round(bytes / MB))} MB`;
  if (bytes >= 1024) return `${formatCount(Math.round(bytes / 1024))} KB`;
  return `${formatCount(bytes)} bytes`;
}

function damagedZip() {
  return new ExportError(
    "damaged",
    "O .zip parece danificado, incompleto ou não é um ZIP. Baixe o export de novo no Letterboxd e tente outra vez.",
  );
}

/** @param {ExportFile} role */
function damagedEntry(role) {
  return new ExportError(
    "damaged",
    `O ${role}.csv dentro do .zip está danificado. Baixe o export de novo no Letterboxd e tente outra vez.`,
  );
}

function multipart() {
  return new ExportError("unsupported", "O .zip está dividido em partes. Envie o export do Letterboxd em um .zip só.");
}

/** @param {ExportLimits} limits */
function zipTooBig(limits) {
  return new ExportError(
    "limit",
    `O .zip passa de ${formatSize(limits.zipBytes)}. O export do Letterboxd costuma ser bem menor: confira se este é o arquivo certo.`,
  );
}

/**
 * @param {ExportFile} role
 * @param {ExportLimits} limits
 */
function fileTooBig(role, limits) {
  return new ExportError(
    "limit",
    `O ${role}.csv passa de ${formatSize(limits.fileBytes)} sem compressão, acima do limite desta página.`,
  );
}

/** @param {ExportLimits} limits */
function selectedTooBig(limits) {
  return new ExportError(
    "limit",
    `Os CSVs do export passam de ${formatSize(limits.selectedBytes)} somados, sem compressão, acima do limite desta página.`,
  );
}
