// Leitura e validacao do export do Letterboxd no navegador (rodar com: node --test tests/js/)
// Tudo aqui e sintetico e pequeno. Os ZIPs comuns saem do zipSync da fflate; os casos que nenhuma
// ferramenta gera de proposito (tamanho ou CRC mentiroso, senha, compressao rara, ZIP64, nomes
// repetidos, barra invertida) sao montados byte a byte por `makeZip`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { crc32 } from "node:zlib";

import { Inflate, deflateSync, strToU8, zipSync } from "../../src/letterboxd/static/vendor/fflate.js";
import { CsvError, MAX_CSV_COLUMNS, MAX_CSV_ROWS, parseCsv } from "../../src/letterboxd/static/js/wrapped/csv.js";
import {
  EXPORT_FILES,
  EXPORT_LIMITS,
  ExportError,
  pickExportPath,
  readExportFiles,
  readExportZip,
} from "../../src/letterboxd/static/js/wrapped/export.js";

// aparece em nomes de pasta, de arquivo e no conteudo; nunca pode aparecer numa mensagem de erro
const SECRET = "cinefila-secreta";
const PRIVATE_STRINGS = [SECRET, "cinefila", "Akira", "Tom & Jerry", "ana@example.com", "boxd.it", "Recife"];
const EXPORT_DIR = `letterboxd-${SECRET}-2024-12-01-10-00-utc`;

// ---------------------------------------------------------------------------------------------
// Export sintetico: aspas, virgulas e quebras dentro de campos, BOM, CRLF, titulo hostil, sessao
// repetida (que nao pode sumir) e um perfil com dados pessoais (dos quais so o Username fica)

const WATCHED =
  "Date,Name,Year,Letterboxd URI\r\n" +
  '2023-07-23,"Crouching Tiger, Hidden Dragon",2000,https://boxd.it/a1\r\n' +
  "2023-07-23,Akira,1988,https://boxd.it/a2\r\n" +
  '2023-07-24,"</script><img src=x onerror=""window.__xss=1"">",2021,https://boxd.it/a3\r\n';
const WATCHED_ROWS = [
  { Date: "2023-07-23", Name: "Crouching Tiger, Hidden Dragon", Year: "2000", "Letterboxd URI": "https://boxd.it/a1" },
  { Date: "2023-07-23", Name: "Akira", Year: "1988", "Letterboxd URI": "https://boxd.it/a2" },
  { Date: "2023-07-24", Name: '</script><img src=x onerror="window.__xss=1">', Year: "2021", "Letterboxd URI": "https://boxd.it/a3" },
];

const DIARY =
  "﻿Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n" +
  '2023-01-11,Akira,1988,https://boxd.it/d1,4.5,,"cinema, 35mm",2023-01-10\n' +
  '2023-01-11,Akira,1988,https://boxd.it/d1,4.5,,"cinema, 35mm",2023-01-10\n' +
  '2023-03-02,"Tom & Jerry ""<b>Live</b>""",2021,https://boxd.it/d2,3,Yes,"linha um\nlinha dois",2023-03-01\n';
const AKIRA_SESSION = {
  Date: "2023-01-11",
  Name: "Akira",
  Year: "1988",
  "Letterboxd URI": "https://boxd.it/d1",
  Rating: "4.5",
  Rewatch: "",
  Tags: "cinema, 35mm",
  "Watched Date": "2023-01-10",
};
const DIARY_ROWS = [
  AKIRA_SESSION,
  AKIRA_SESSION, // a mesma sessao duas vezes: a leitura nao deduplica
  {
    Date: "2023-03-02",
    Name: 'Tom & Jerry "<b>Live</b>"',
    Year: "2021",
    "Letterboxd URI": "https://boxd.it/d2",
    Rating: "3",
    Rewatch: "Yes",
    Tags: "linha um\nlinha dois",
    "Watched Date": "2023-03-01",
  },
];

const RATINGS = "Date,Name,Year,Letterboxd URI,Rating\n2023-01-12,Akira,1988,https://boxd.it/r1,4.5\n2023-03-02,Sem Ano,,https://boxd.it/r2,2";
const RATINGS_ROWS = [
  { Date: "2023-01-12", Name: "Akira", Year: "1988", "Letterboxd URI": "https://boxd.it/r1", Rating: "4.5" },
  { Date: "2023-03-02", Name: "Sem Ano", Year: "", "Letterboxd URI": "https://boxd.it/r2", Rating: "2" },
];

const PROFILE =
  "Date Joined,Username,Given Name,Family Name,Email Address,Location,Website,Bio,Pronoun,Favorite Films\n" +
  '2019-01-01,cinefila,Ana,Souza,ana@example.com,"Recife, PE",https://example.com,"Bio com ""aspas""\ne quebra",ela,"https://boxd.it/f1, https://boxd.it/f2"\n';

const EXPECTED = {
  watched: WATCHED_ROWS,
  ratings: RATINGS_ROWS,
  diary: DIARY_ROWS,
  profile: [{ Username: "cinefila" }],
  files: ["watched.csv", "ratings.csv", "diary.csv", "profile.csv"],
};

// o resto do export do Letterboxd, que nao e lido
const OTHERS = {
  "reviews.csv": `Date,Name,Review\n2023-01-11,Akira,"texto privado de ${SECRET}"\n`,
  "comments.csv": `Date,Content\n2023-01-11,comentario de ${SECRET}\n`,
  "watchlist.csv": "Date,Name\n2023-01-11,Akira\n",
  "deleted/diary.csv": "Date,Name,Watched Date\n2020-01-01,Apagado,2020-01-01\n",
  "orphaned/diary.csv": "Date,Name,Watched Date\n2020-01-01,Orfao,2020-01-01\n",
  "likes/films.csv": "Date,Name\n2020-01-01,Curtido\n",
  "lists/watched.csv": "Date,Name\n2020-01-01,Lista chamada watched\n",
};

/** @param {string} prefix pasta (com a barra) onde o export foi compactado */
function exportEntries(prefix = "") {
  const files = { "watched.csv": WATCHED, "ratings.csv": RATINGS, "diary.csv": DIARY, "profile.csv": PROFILE, ...OTHERS };
  return Object.fromEntries(Object.entries(files).map(([name, text]) => [`${prefix}${name}`, strToU8(text)]));
}

// ---------------------------------------------------------------------------------------------
// Ferramentas

const encoder = new TextEncoder();
/** @param {string | Uint8Array} value */
const bytesOf = (value) => (typeof value === "string" ? encoder.encode(value) : value);

/** @param {Uint8Array[]} chunks */
function concat(chunks) {
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let p = 0;
  for (const chunk of chunks) {
    out.set(chunk, p);
    p += chunk.length;
  }
  return out;
}

/**
 * @typedef {{
 *   name: string, data?: string | Uint8Array, method?: number, flags?: number, crc?: number,
 *   size?: number, body?: Uint8Array, descriptor?: boolean, localSignature?: number,
 * }} ZipEntry
 * `size` e `crc` declarados (padrao: os reais de `data`); `body` substitui os bytes gravados.
 */

/**
 * Monta um ZIP byte a byte.
 * @param {ZipEntry[]} entries
 * @param {{ zip64?: boolean, count?: number, disk?: number, comment?: string, directoryOffset?: number }} [options]
 */
function makeZip(entries, options = {}) {
  /** @type {Uint8Array[]} */
  const parts = [];
  /** @type {Uint8Array[]} */
  const central = [];
  let offset = 0;
  /** @param {Uint8Array} chunk */
  const push = (chunk) => {
    parts.push(chunk);
    offset += chunk.length;
  };
  for (const entry of entries) {
    const raw = bytesOf(entry.data ?? "");
    const method = entry.method ?? 8;
    const body = entry.body ?? (method === 8 ? deflateSync(raw) : raw);
    const crc = entry.crc ?? crc32(raw);
    const size = entry.size ?? raw.length;
    const name = encoder.encode(entry.name);
    const flags = (entry.flags ?? 0) | (entry.descriptor ? 0x8 : 0);
    const at = offset;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, entry.localSignature ?? 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, flags, true);
    local.setUint16(8, method, true);
    if (!entry.descriptor) {
      local.setUint32(14, crc, true);
      local.setUint32(18, body.length, true);
      local.setUint32(22, size, true);
    }
    local.setUint16(26, name.length, true);
    push(new Uint8Array(local.buffer));
    push(name);
    push(body);
    if (entry.descriptor) {
      const descriptor = new DataView(new ArrayBuffer(16));
      descriptor.setUint32(0, 0x08074b50, true);
      descriptor.setUint32(4, crc, true);
      descriptor.setUint32(8, body.length, true);
      descriptor.setUint32(12, size, true);
      push(new Uint8Array(descriptor.buffer));
    }

    let extra = new Uint8Array(0);
    if (options.zip64) {
      const view = new DataView(new ArrayBuffer(28));
      view.setUint16(0, 1, true);
      view.setUint16(2, 24, true);
      view.setBigUint64(4, BigInt(size), true);
      view.setBigUint64(12, BigInt(body.length), true);
      view.setBigUint64(20, BigInt(at), true);
      extra = new Uint8Array(view.buffer);
    }
    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, options.zip64 ? 45 : 20, true);
    header.setUint16(8, flags, true);
    header.setUint16(10, method, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, options.zip64 ? 0xffffffff : body.length, true);
    header.setUint32(24, options.zip64 ? 0xffffffff : size, true);
    header.setUint16(28, name.length, true);
    header.setUint16(30, extra.length, true);
    header.setUint32(42, options.zip64 ? 0xffffffff : at, true);
    central.push(new Uint8Array(header.buffer), name, extra);
  }

  const directoryStart = offset;
  for (const chunk of central) push(chunk);
  const directorySize = offset - directoryStart;
  const count = options.count ?? entries.length;
  if (options.zip64) {
    const recordAt = offset;
    const record = new DataView(new ArrayBuffer(56));
    record.setUint32(0, 0x06064b50, true);
    record.setBigUint64(4, 44n, true);
    record.setUint16(12, 45, true);
    record.setUint16(14, 45, true);
    record.setBigUint64(24, BigInt(count), true);
    record.setBigUint64(32, BigInt(count), true);
    record.setBigUint64(40, BigInt(directorySize), true);
    record.setBigUint64(48, BigInt(options.directoryOffset ?? directoryStart), true);
    push(new Uint8Array(record.buffer));
    const locator = new DataView(new ArrayBuffer(20));
    locator.setUint32(0, 0x07064b50, true);
    locator.setBigUint64(8, BigInt(recordAt), true);
    locator.setUint32(16, 1, true);
    push(new Uint8Array(locator.buffer));
  }
  const comment = encoder.encode(options.comment ?? "");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(4, options.disk ?? 0, true);
  end.setUint16(8, options.zip64 ? 0xffff : Math.min(count, 0xffff), true);
  end.setUint16(10, options.zip64 ? 0xffff : Math.min(count, 0xffff), true);
  end.setUint32(12, options.zip64 ? 0xffffffff : directorySize, true);
  end.setUint32(16, options.zip64 ? 0xffffffff : options.directoryOffset ?? directoryStart, true);
  end.setUint16(20, comment.length, true);
  push(new Uint8Array(end.buffer));
  push(comment);
  return concat(parts);
}

/** As entradas do export sintetico para `makeZip`, com o resto do export junto. */
function exportZipEntries(prefix = "") {
  return Object.entries(exportEntries(prefix)).map(([name, data]) => ({ name, data }));
}

/** @param {number} seed */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Arquivo como o navegador entrega (File), com contador de leituras. `size` pode mentir para provar
 * que o limite e conferido antes de ler.
 * @param {string} name
 * @param {string | Uint8Array} content
 * @param {{ path?: string, type?: string, size?: number, fail?: boolean }} [options]
 */
function fakeFile(name, content, options = {}) {
  const bytes = bytesOf(content);
  const reads = { count: 0 };
  const read = () => {
    reads.count++;
    if (options.fail) throw new Error(`NotReadableError: /home/${SECRET}/${name}`);
  };
  return {
    name,
    type: options.type ?? "",
    webkitRelativePath: options.path ?? "",
    size: options.size ?? bytes.length,
    reads,
    async text() {
      read();
      return new TextDecoder().decode(bytes);
    },
    async arrayBuffer() {
      read();
      return bytes.slice().buffer;
    },
  };
}

/** @param {import("../../src/letterboxd/static/js/wrapped/export.js").ExportData} data */
function asFiles(data) {
  return /** @type {File[]} */ (/** @type {unknown} */ (data));
}

/**
 * Validador para assert.throws/rejects: ExportError do tipo esperado, mensagem em portugues e sem
 * nenhum dado do usuario.
 * @param {string} code
 * @param {RegExp} [pattern]
 */
function exportError(code, pattern) {
  return (/** @type {unknown} */ error) => {
    assert.ok(error instanceof ExportError, `esperava ExportError, veio ${String(error)}`);
    assert.equal(error.name, "ExportError");
    assert.equal(error.code, code, error.message);
    if (pattern) assert.match(error.message, pattern);
    assertNoPrivateData(error.message);
    assert.equal(error.cause, undefined);
    return true;
  };
}

/** @param {string} text */
function assertNoPrivateData(text) {
  for (const value of PRIVATE_STRINGS) assert.ok(!text.includes(value), `vazou "${value}" em: ${text}`);
}

// garbage com cabecalho valido: falha se alguem tentar descompactar ou conferir o CRC
const GARBAGE = { body: Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0x00, 0x13, 0x37]), crc: 1, size: 64 };

// ---------------------------------------------------------------------------------------------
// ZIP valido

test("limites documentados e congelados", () => {
  assert.deepEqual(EXPORT_FILES, ["watched", "ratings", "diary", "profile"]);
  assert.deepEqual(EXPORT_LIMITS, {
    entries: 20_000,
    zipBytes: 64 * 1024 * 1024,
    fileBytes: 16 * 1024 * 1024,
    selectedBytes: 32 * 1024 * 1024,
    rows: MAX_CSV_ROWS,
    columns: MAX_CSV_COLUMNS,
  });
  assert.equal(MAX_CSV_ROWS, 100_000);
  assert.equal(MAX_CSV_COLUMNS, 200);
  assert.ok(Object.isFrozen(EXPORT_LIMITS));
  readExportZip(zipSync(exportEntries()), { limits: { rows: 5 } });
  assert.equal(EXPORT_LIMITS.rows, MAX_CSV_ROWS, "opcoes nao alteram os limites padrao");
});

test("ZIP do Letterboxd: os quatro CSVs da raiz, perfil so com Username, sem deduplicar", () => {
  const data = readExportZip(zipSync(exportEntries()));
  assert.deepEqual(data, EXPECTED);
  assert.deepEqual(Object.keys(data.profile?.[0] || {}), ["Username"]);
  const json = JSON.stringify(data);
  for (const value of ["ana@example.com", "Souza", "Recife", "Bio com", "texto privado", "Apagado", "Orfao", "Lista chamada"]) {
    assert.ok(!json.includes(value), `${value} nao deveria sair da leitura`);
  }
});

test("export compactado dentro de uma pasta (com __MACOSX e pastas internas) e lido da pasta", () => {
  const entries = {
    ...exportEntries(`${EXPORT_DIR}/`),
    [`__MACOSX/${EXPORT_DIR}/._watched.csv`]: strToU8("lixo do macOS"),
    [`__MACOSX/${EXPORT_DIR}/._diary.csv`]: strToU8("lixo do macOS"),
  };
  assert.deepEqual(readExportZip(zipSync(entries)), EXPECTED);
  assert.deepEqual(readExportZip(zipSync(exportEntries(`Downloads/exports/${EXPORT_DIR}/`))), EXPECTED);
});

test("a raiz tem preferencia e nada vem de outra pasta", () => {
  const entries = { ...exportEntries(), [`copia/diary.csv`]: strToU8("Date,Name\n1999-01-01,Copia\n") };
  assert.deepEqual(readExportZip(zipSync(entries)), EXPECTED);

  // a raiz so tem o watched.csv: o diary.csv da pasta nao e misturado a ele
  const partial = readExportZip(zipSync({ "watched.csv": strToU8(WATCHED), ...exportEntries(`${EXPORT_DIR}/`) }));
  assert.deepEqual(partial, { watched: WATCHED_ROWS, files: ["watched.csv"] });

  // a pasta mais rasa vence uma copia mais funda, sem misturar as duas
  const nested = readExportZip(zipSync({ "a/watched.csv": strToU8(WATCHED), ...exportEntries("a/b/") }));
  assert.deepEqual(nested, { watched: WATCHED_ROWS, files: ["watched.csv"] });
});

test("reviews, comentarios, listas, curtidas, deleted, orphaned e __MACOSX nem sao descompactados", () => {
  const selected = [
    { name: "watched.csv", data: WATCHED },
    { name: "ratings.csv", data: RATINGS },
    { name: "diary.csv", data: DIARY },
    { name: "profile.csv", data: PROFILE },
  ];
  const ignored = [
    { name: "reviews.csv", ...GARBAGE },
    { name: "comments.csv", ...GARBAGE, flags: 0x1 }, // com senha
    { name: "watchlist.csv", ...GARBAGE, method: 99 }, // AES
    { name: "deleted/diary.csv", ...GARBAGE },
    { name: "orphaned/diary.csv", ...GARBAGE },
    { name: "Deleted/watched.csv", ...GARBAGE },
    { name: "lists/watched.csv", ...GARBAGE },
    { name: "likes/films.csv", ...GARBAGE },
    { name: "__MACOSX/._diary.csv", ...GARBAGE },
    { name: "__MACOSX/diary.csv", ...GARBAGE },
    { name: "fotos/poster.jpg", ...GARBAGE, size: 0xfffffff0 },
  ];
  assert.deepEqual(readExportZip(makeZip([...ignored, ...selected])), EXPECTED);
  // o mesmo lixo num arquivo usado e detectado
  assert.throws(() => readExportZip(makeZip([{ name: "diary.csv", ...GARBAGE }])), exportError("damaged", /diary\.csv/));

  // sem a raiz para vencer: pastas ignoradas nao viram export nem disputam com a pasta do export
  for (const folder of ["deleted", "orphaned", "lists", "likes", "__MACOSX", `${EXPORT_DIR}/Deleted`]) {
    const only = makeZip([{ name: `${folder}/watched.csv`, ...GARBAGE }, { name: `${folder}/diary.csv`, ...GARBAGE }]);
    assert.deepEqual(readExportZip(only), { files: [] }, folder);
  }
  const sideBySide = [
    ...selected.map((entry) => ({ ...entry, name: `${EXPORT_DIR}/${entry.name}` })),
    { name: "lists/watched.csv", ...GARBAGE },
    { name: "__MACOSX/diary.csv", ...GARBAGE },
    { name: "deleted/ratings.csv", ...GARBAGE },
  ];
  assert.deepEqual(readExportZip(makeZip(sideBySide)), EXPECTED);
});

test("variantes validas: sem compressao, descritor de dados, ZIP64, UTF-8, barra invertida e maiusculas", () => {
  const variants = [
    { name: "watched.csv", data: WATCHED, method: 0 },
    { name: "ratings.csv", data: RATINGS, descriptor: true },
    { name: "diary.csv", data: DIARY, method: 0, descriptor: true },
    { name: "profile.csv", data: PROFILE },
  ];
  assert.deepEqual(readExportZip(makeZip(variants)), EXPECTED);
  assert.deepEqual(readExportZip(makeZip(variants, { zip64: true })), EXPECTED);
  assert.deepEqual(readExportZip(makeZip(variants, { comment: "comentario do zip" })), EXPECTED);

  const folder = "exportação 2024";
  const named = [
    { name: `${folder}/`, data: "" },
    { name: `${folder}/Watched.CSV`, data: WATCHED, flags: 0x800 },
    { name: `${folder}\\ratings.csv`, data: RATINGS, flags: 0x800 },
    { name: `${folder}/./diary.csv`, data: DIARY, flags: 0x800 },
    { name: `/${folder}/profile.csv`, data: PROFILE, flags: 0x800 },
  ];
  assert.deepEqual(readExportZip(makeZip(named)), EXPECTED);
});

test("ZIP sem os arquivos do export ou vazio volta sem dados", () => {
  assert.deepEqual(readExportZip(zipSync({ "reviews.csv": strToU8(OTHERS["reviews.csv"]) })), { files: [] });
  assert.deepEqual(readExportZip(zipSync({})), { files: [] });
  assert.deepEqual(readExportZip(zipSync({ "lists/watched.csv": strToU8("Date,Name\n") })), { files: [] });
});

test("pickExportPath ignora as pastas que nao sao lidas e aceita barra invertida", () => {
  assert.equal(pickExportPath(["lists/diary.csv", "likes/diary.csv", "__MACOSX/diary.csv", "export\\diary.csv"], "diary"), "export\\diary.csv");
  assert.equal(pickExportPath(["Deleted/watched.csv", "ORPHANED/watched.csv"], "watched"), undefined);
});

// ---------------------------------------------------------------------------------------------
// Ambiguidade: nunca misturar exports

test("dois exports em pastas no mesmo nivel sao recusados", () => {
  const two = { ...exportEntries("export-2023/"), ...exportEntries("export-2024/") };
  assert.throws(() => readExportZip(zipSync(two)), exportError("ambiguous", /mais de um export/));
  // papeis diferentes em pastas diferentes: a leitura antiga juntaria os dois
  const split = { "export-2023/watched.csv": strToU8(WATCHED), "export-2024/diary.csv": strToU8(DIARY) };
  assert.throws(() => readExportZip(zipSync(split)), exportError("ambiguous", /mais de um export/));
});

test("dois arquivos para o mesmo papel na mesma pasta sao recusados", () => {
  const repeated = [...exportZipEntries(), { name: "diary.csv", data: DIARY }];
  assert.throws(() => readExportZip(makeZip(repeated)), exportError("ambiguous", /mais de um diary\.csv/));
  const cased = [...exportZipEntries(`${EXPORT_DIR}/`), { name: `${EXPORT_DIR}/Diary.csv`, data: DIARY }];
  assert.throws(() => readExportZip(makeZip(cased)), exportError("ambiguous", /mais de um diary\.csv/));
});

// ---------------------------------------------------------------------------------------------
// Danificado ou fora do comum

test("arquivo que nao e ZIP, vazio ou cortado vira erro de arquivo danificado", () => {
  const zip = zipSync(exportEntries());
  for (const bytes of [
    new Uint8Array(0),
    strToU8(WATCHED),
    strToU8("%PDF-1.7\n%âãÏÓ\n1 0 obj\n"),
    zip.subarray(0, zip.length - 10),
    zip.subarray(0, Math.floor(zip.length / 2)),
  ]) {
    assert.throws(() => readExportZip(bytes), exportError("damaged", /danificado/));
  }
});

test("indice apontando para fora do arquivo ou cabecalho local trocado", () => {
  const entries = exportZipEntries();
  assert.throws(() => readExportZip(makeZip(entries, { directoryOffset: 1 << 30 })), exportError("damaged"));
  assert.throws(() => readExportZip(makeZip(entries, { directoryOffset: 1 << 30, zip64: true })), exportError("damaged"));
  const broken = entries.map((entry) => (entry.name === "watched.csv" ? { ...entry, localSignature: 0x12345678 } : entry));
  assert.throws(() => readExportZip(makeZip(broken)), exportError("damaged", /watched\.csv/));
});

test("dados corrompidos, cortados ou com CRC errado no CSV escolhido", () => {
  const deflated = deflateSync(strToU8(DIARY));
  const cases = [
    { name: "diary.csv", data: DIARY, body: deflated.slice(0, deflated.length - 6) }, // cortado
    { name: "diary.csv", data: DIARY, body: Uint8Array.from(deflated, (byte, i) => (i === 3 ? byte ^ 0xff : byte)) },
    { name: "diary.csv", data: DIARY, crc: (crc32(strToU8(DIARY)) ^ 1) >>> 0 },
    { name: "diary.csv", data: DIARY, method: 0, crc: 12345 },
    { name: "diary.csv", data: DIARY, method: 0, size: 10 }, // armazenado com tamanho diferente do gravado
    { name: "diary.csv", data: DIARY, size: strToU8(DIARY).length + 1 }, // declara um byte a mais
  ];
  for (const entry of cases) {
    assert.throws(() => readExportZip(makeZip([{ name: "watched.csv", data: WATCHED }, entry])), exportError("damaged", /diary\.csv/));
  }
});

test("ZIP que mente o tamanho para no primeiro pedaco que passa do declarado", () => {
  // conteudo incompressivel de 1 MB declarado como 1 KB: descompactar tudo exigiria ~64 pedacos
  const next = random(7);
  const real = Uint8Array.from({ length: 1024 * 1024 }, () => Math.floor(next() * 256));
  const body = deflateSync(real);
  const zip = makeZip([{ name: "diary.csv", data: real, body, size: 1024 }]);
  const push = Inflate.prototype.push;
  let calls = 0;
  let fed = 0;
  Inflate.prototype.push = function (/** @type {Uint8Array} */ chunk, /** @type {boolean} */ final) {
    calls++;
    fed += chunk.length;
    return push.call(this, chunk, final);
  };
  try {
    assert.throws(() => readExportZip(zip), exportError("damaged", /diary\.csv/));
  } finally {
    Inflate.prototype.push = push;
  }
  assert.ok(calls <= 2, `${calls} pedacos`);
  assert.ok(fed <= body.length / 16, `${fed} de ${body.length} bytes`);

  // bomba classica: 4 MB de zeros em poucos KB, declarados como 100 bytes
  const zeros = new Uint8Array(4 * 1024 * 1024);
  assert.throws(() => readExportZip(makeZip([{ name: "watched.csv", data: zeros, size: 100 }])), exportError("damaged", /watched\.csv/));
});

test("ZIP com senha, compressao rara ou dividido em partes nao e suportado", () => {
  const entries = exportZipEntries();
  const encrypted = entries.map((entry) => (entry.name === "diary.csv" ? { ...entry, flags: 0x1 } : entry));
  assert.throws(() => readExportZip(makeZip(encrypted)), exportError("unsupported", /senha/));
  for (const method of [12, 14, 93, 99]) {
    const rare = entries.map((entry) => (entry.name === "watched.csv" ? { ...entry, method, body: GARBAGE.body } : entry));
    assert.throws(() => readExportZip(makeZip(rare)), exportError("unsupported", /watched\.csv.*compressão/));
  }
  assert.throws(() => readExportZip(makeZip(entries, { disk: 1 })), exportError("unsupported", /partes/));
});

test("CSV cortado no meio de aspas dentro do ZIP", () => {
  const cut = 'Date,Name,Year\n2023-01-01,"Filme sem fim,2020\n';
  assert.throws(() => readExportZip(zipSync({ "diary.csv": strToU8(cut) })), exportError("damaged", /diary\.csv.*aspas/));
});

// ---------------------------------------------------------------------------------------------
// Limites

test("numero de entradas e conferido antes de percorrer o indice", () => {
  // o fim do indice promete 65.535 entradas num ZIP minusculo
  assert.throws(() => readExportZip(makeZip(exportZipEntries(), { count: 0xffff })), exportError("limit", /20\.000 arquivos/));
  assert.throws(() => readExportZip(makeZip(exportZipEntries(), { count: 2 ** 40, zip64: true })), exportError("limit"));
  assert.throws(() => readExportZip(zipSync(exportEntries()), { limits: { entries: 5 } }), exportError("limit", /mais de 5 arquivos/));
});

test("tamanho do ZIP compactado", () => {
  const zip = zipSync(exportEntries());
  assert.throws(() => readExportZip(zip, { limits: { zipBytes: zip.length - 1 } }), exportError("limit", /\.zip passa de/));
  assert.deepEqual(readExportZip(zip, { limits: { zipBytes: zip.length } }), EXPECTED);
});

test("tamanho declarado de cada CSV e da soma, antes de alocar ou descompactar", () => {
  // 4 GB declarados (sem ZIP64): recusado sem tentar alocar
  assert.throws(() => readExportZip(makeZip([{ name: "diary.csv", ...GARBAGE, size: 0xfffffff0 }])), exportError("limit", /diary\.csv passa de 16 MB/));
  assert.throws(
    () => readExportZip(makeZip([{ name: "diary.csv", data: DIARY, size: 2 ** 40 }], { zip64: true })),
    exportError("limit", /diary\.csv/),
  );
  // o lixo provaria a descompressao; o limite vem antes
  assert.throws(
    () => readExportZip(makeZip([{ name: "watched.csv", ...GARBAGE, size: 2048 }]), { limits: { fileBytes: 1024 } }),
    exportError("limit", /watched\.csv passa de 1 KB/),
  );
  const two = [
    { name: "watched.csv", ...GARBAGE, size: 700 },
    { name: "diary.csv", ...GARBAGE, size: 700 },
  ];
  assert.throws(() => readExportZip(makeZip(two), { limits: { fileBytes: 1000, selectedBytes: 1200 } }), exportError("limit", /somados/));
  const exact = strToU8(DIARY).length;
  assert.deepEqual(readExportZip(zipSync({ "diary.csv": strToU8(DIARY) }), { limits: { fileBytes: exact, selectedBytes: exact } }).diary, DIARY_ROWS);
});

test("linhas e colunas sao conferidas durante a leitura do CSV", () => {
  const zip = zipSync({ "diary.csv": strToU8(DIARY) });
  assert.deepEqual(readExportZip(zip, { limits: { rows: 3 } }).diary, DIARY_ROWS);
  assert.throws(() => readExportZip(zip, { limits: { rows: 2 } }), exportError("limit", /diary\.csv tem mais de 2 linhas/));
  assert.throws(() => readExportZip(zip, { limits: { columns: 7 } }), exportError("limit", /diary\.csv tem mais de 7 colunas/));

  const many = `Name\n${"x\n".repeat(MAX_CSV_ROWS)}`;
  assert.equal(parseCsv(many).length, MAX_CSV_ROWS);
  assert.throws(() => parseCsv(`${many}y\n`), (error) => error instanceof CsvError && error.code === "rows");
  // linhas em branco nao contam
  assert.equal(parseCsv(`Name\n\n , \n${"x\n".repeat(3)}`, { maxRows: 3 }).length, 3);

  const wide = Array.from({ length: MAX_CSV_COLUMNS }, (_, i) => `c${i}`).join(",");
  assert.equal(Object.keys(parseCsv(`${wide}\n1\n`)[0]).length, MAX_CSV_COLUMNS);
  assert.throws(() => parseCsv(`${wide},extra\n1\n`), (error) => error instanceof CsvError && error.code === "columns");
});

// ---------------------------------------------------------------------------------------------
// CSVs soltos e arquivos escolhidos

test("CSVs soltos dao o mesmo resultado do ZIP e o resto nao e lido", async () => {
  const files = [
    new File([WATCHED], "watched.csv", { type: "text/csv" }),
    new File([DIARY], "diary.csv", { type: "text/csv" }),
    new File([RATINGS], "ratings.csv", { type: "text/csv" }),
    new File([PROFILE], "profile.csv", { type: "text/csv" }),
  ];
  const ignored = [fakeFile("reviews.csv", OTHERS["reviews.csv"]), fakeFile("poster.jpg", "jpg"), fakeFile("watched.csv.bak", WATCHED)];
  const data = await readExportFiles([...files, ...asFiles(/** @type {any} */ (ignored))]);
  assert.deepEqual(data, EXPECTED);
  assert.deepEqual(data, readExportZip(zipSync(exportEntries())));
  for (const file of ignored) assert.equal(file.reads.count, 0);
  assert.deepEqual(await readExportFiles([new File(["x"], "notas.txt")]), { files: [] });
  assert.deepEqual(await readExportFiles([]), { files: [] });
});

test("o .zip escolhido e lido inteiro pelo leitor de ZIP, sem o nome dele no resultado", async () => {
  const zip = zipSync(exportEntries(`${EXPORT_DIR}/`));
  const data = await readExportFiles([new File([zip], `${EXPORT_DIR}.zip`, { type: "application/zip" })]);
  assert.deepEqual(data, EXPECTED);
  assert.ok(!JSON.stringify(data.files).includes(SECRET));
  // celular que entrega o arquivo sem extensao, so com o tipo
  const noExtension = fakeFile(EXPORT_DIR, zip, { type: "application/zip" });
  assert.deepEqual(await readExportFiles(asFiles(/** @type {any} */ ([noExtension]))), EXPECTED);
});

test("nomes com prefixo continuam aceitos, mas prefixos diferentes nao se misturam", async () => {
  const prefixed = [new File([WATCHED], "letterboxd-cinefila-watched.csv"), new File([DIARY], "LETTERBOXD-cinefila-Diary.csv")];
  assert.deepEqual(await readExportFiles(prefixed), { watched: WATCHED_ROWS, diary: DIARY_ROWS, files: ["watched.csv", "diary.csv"] });

  const mixed = [new File([WATCHED], "2023-watched.csv"), new File([DIARY], "2024-diary.csv")];
  await assert.rejects(readExportFiles(mixed), exportError("ambiguous", /prefixos diferentes/));
  const exactAndPrefixed = [new File([WATCHED], "watched.csv"), new File([DIARY], "2024-diary.csv")];
  await assert.rejects(readExportFiles(exactAndPrefixed), exportError("ambiguous", /prefixos diferentes/));
});

test("dois arquivos para o mesmo papel, dois .zip ou .zip com CSVs sao recusados", async () => {
  const zip = zipSync(exportEntries());
  const cases = [
    [[new File([WATCHED], "watched.csv"), new File([WATCHED], "watched.csv")], /mais de um watched\.csv/],
    [[new File([WATCHED], "watched.csv"), new File([WATCHED], `${SECRET}-watched.csv`)], /mais de um watched\.csv/],
    [[new File([zip], "a.zip"), new File([zip], `${SECRET}.zip`)], /um \.zip por vez/],
    [[new File([zip], `${SECRET}.zip`), new File([DIARY], "diary.csv")], /não os dois juntos/],
  ];
  for (const [files, pattern] of cases) {
    await assert.rejects(readExportFiles(/** @type {File[]} */ (files)), exportError("ambiguous", /** @type {RegExp} */ (pattern)));
  }
});

test("pasta escolhida inteira: pastas internas ignoradas e duas pastas recusadas", async () => {
  const picked = [
    fakeFile("watched.csv", WATCHED, { path: `${EXPORT_DIR}/watched.csv` }),
    fakeFile("diary.csv", DIARY, { path: `${EXPORT_DIR}/diary.csv` }),
    fakeFile("diary.csv", "lixo", { path: `${EXPORT_DIR}/deleted/diary.csv` }),
    fakeFile("watched.csv", "lixo", { path: `${EXPORT_DIR}/lists/watched.csv` }),
    fakeFile("reviews.csv", "lixo", { path: `${EXPORT_DIR}/reviews.csv` }),
  ];
  const data = await readExportFiles(asFiles(/** @type {any} */ (picked)));
  assert.deepEqual(data, { watched: WATCHED_ROWS, diary: DIARY_ROWS, files: ["watched.csv", "diary.csv"] });
  assert.deepEqual(picked.map((file) => file.reads.count), [1, 1, 0, 0, 0]);

  const two = [fakeFile("watched.csv", WATCHED, { path: "a/watched.csv" }), fakeFile("diary.csv", DIARY, { path: "b/diary.csv" })];
  await assert.rejects(readExportFiles(asFiles(/** @type {any} */ (two))), exportError("ambiguous", /pastas diferentes/));
});

test("limites dos arquivos escolhidos sao conferidos antes de ler qualquer um", async () => {
  const huge = fakeFile(`${EXPORT_DIR}.zip`, "PK", { size: EXPORT_LIMITS.zipBytes + 1 });
  await assert.rejects(readExportFiles(asFiles(/** @type {any} */ ([huge]))), exportError("limit", /\.zip passa de 64 MB/));
  assert.equal(huge.reads.count, 0);

  const big = [fakeFile("watched.csv", WATCHED), fakeFile("diary.csv", DIARY, { size: EXPORT_LIMITS.fileBytes + 1 })];
  await assert.rejects(readExportFiles(asFiles(/** @type {any} */ (big))), exportError("limit", /diary\.csv passa de 16 MB/));
  assert.deepEqual(big.map((file) => file.reads.count), [0, 0]);

  const sum = [fakeFile("watched.csv", WATCHED, { size: 10 * 1024 * 1024 }), fakeFile("diary.csv", DIARY, { size: 10 * 1024 * 1024 }), fakeFile("ratings.csv", RATINGS, { size: 13 * 1024 * 1024 })];
  await assert.rejects(readExportFiles(asFiles(/** @type {any} */ (sum))), exportError("limit", /32 MB somados/));
  assert.deepEqual(sum.map((file) => file.reads.count), [0, 0, 0]);

  const many = Array.from({ length: 4 }, (_, i) => new File(["x"], `${i}.txt`));
  await assert.rejects(readExportFiles(many, { limits: { entries: 3 } }), exportError("limit", /mais de 3 arquivos/));

  await assert.rejects(readExportFiles([new File([DIARY], "diary.csv")], { limits: { rows: 1 } }), exportError("limit", /diary\.csv tem mais de 1 linhas/));
});

test("arquivo que o navegador nao consegue abrir", async () => {
  const broken = fakeFile("diary.csv", DIARY, { fail: true });
  await assert.rejects(readExportFiles(asFiles(/** @type {any} */ ([broken]))), exportError("unreadable", /não conseguiu abrir/));
  const brokenZip = fakeFile(`${EXPORT_DIR}.zip`, "PK", { fail: true });
  await assert.rejects(readExportFiles(asFiles(/** @type {any} */ ([brokenZip]))), exportError("unreadable"));
});

// ---------------------------------------------------------------------------------------------
// CSV: o que a leitura antiga aceitava continua igual

// parseCsv de d4b528e, como referencia
/** @param {string} text */
function legacyParseCsv(text) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  /** @type {string[][]} */
  const records = [];
  /** @type {string[]} */
  let record = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (inQuotes) {
      if (ch === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      record.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i + 1] === "\n") i++;
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || record.length) {
    record.push(field);
    records.push(record);
  }
  const nonEmpty = records.filter((r) => r.some((value) => value.trim() !== ""));
  if (!nonEmpty.length) return [];
  const header = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((values) => {
    /** @type {Record<string, string>} */
    const row = {};
    header.forEach((name, i) => {
      row[name] = (values[i] ?? "").trim();
    });
    return row;
  });
}

test("CSVs validos (RFC 4180) dao o mesmo resultado da leitura antiga", () => {
  const next = random(2024);
  const pick = (/** @type {readonly string[]} */ list) => list[Math.floor(next() * list.length)];
  const VALUES = ["", "a", "Akira", "Crouching Tiger, Hidden Dragon", 'diz "oi"', "linha\nnova", "fim\r\nCRLF", "só\rCR", "  espaços  ", "ç, ã; é", '</script><img src=x onerror="x">', "😀", "4.5", "2023-01-10", "Yes", "\ttab"];
  const HEADER = ["Date", "Name", "Year", "Letterboxd URI", "Rating", "Rewatch", "Tags", "Watched Date"];
  const ENDINGS = ["\n", "\r\n", "\r"];
  const field = (/** @type {string} */ value) => {
    const quoted = /[",\r\n]/.test(value) || next() < 0.3;
    if (!quoted) return value;
    const spaces = next() < 0.2 ? " " : "";
    return `${spaces}"${value.replaceAll('"', '""')}"${next() < 0.2 ? "  " : ""}`;
  };
  for (let doc = 0; doc < 400; doc++) {
    const width = 1 + Math.floor(next() * HEADER.length);
    const lines = [HEADER.slice(0, width).map(field).join(",")];
    const rows = Math.floor(next() * 25);
    for (let r = 0; r < rows; r++) {
      const roll = next();
      if (roll < 0.08) lines.push("");
      else if (roll < 0.12) lines.push(" , ,");
      else lines.push(Array.from({ length: Math.floor(next() * (width + 2)) }, () => field(pick(VALUES))).join(","));
    }
    let text = (next() < 0.3 ? "﻿" : "") + lines.map((line) => line + pick(ENDINGS)).join("");
    if (next() < 0.3) text = text.replace(/(\r\n|\r|\n)$/, "");
    assert.deepEqual(parseCsv(text), legacyParseCsv(text), JSON.stringify(text));
  }
});

test("colunas opcionais, export antigo sem Watched Date e datas como vieram", () => {
  const old = "Date,Name,Year,Letterboxd URI,Rating\n2015-3-7,Akira,1988,https://boxd.it/o1\n07/03/2015,Paprika,2006,https://boxd.it/o2,4,extra\n";
  assert.deepEqual(parseCsv(old), [
    { Date: "2015-3-7", Name: "Akira", Year: "1988", "Letterboxd URI": "https://boxd.it/o1", Rating: "" },
    { Date: "07/03/2015", Name: "Paprika", Year: "2006", "Letterboxd URI": "https://boxd.it/o2", Rating: "4" },
  ]);
  const rows = readExportZip(zipSync({ "diary.csv": strToU8(old) })).diary || [];
  assert.ok(rows.every((row) => !("Watched Date" in row) && !("Tags" in row)));
  assert.equal(rows[1].Date, "07/03/2015");
});

test("aspas no meio de um campo sem aspas sao texto; aspas sem fechamento sao erro", () => {
  assert.deepEqual(parseCsv('Name,Note\n5" Pizza,a"b"c\n'), [{ Name: '5" Pizza', Note: 'a"b"c' }]);
  assert.deepEqual(parseCsv('Name,Note\n"dentro" fora,  "com espaco antes"\n'), [{ Name: "dentro fora", Note: "com espaco antes" }]);
  assert.deepEqual(parseCsv('Name,Note\nfim,\n'), [{ Name: "fim", Note: "" }]);
  assert.deepEqual(parseCsv("Name,Note\nsem quebra no fim,"), [{ Name: "sem quebra no fim", Note: "" }]);
  for (const cut of ['Name\n"aberto', 'Name\n"aberto""', 'Name,Note\n"a",b\n"c']) {
    assert.throws(() => parseCsv(cut), (error) => error instanceof CsvError && error.code === "quote" && !error.message.includes("aberto"));
  }
});

// ---------------------------------------------------------------------------------------------
// Privacidade

test("a leitura nao usa console, rede, armazenamento nem DOM", async () => {
  const sources = ["export.js", "csv.js"].map((name) => readFileSync(new URL(`../../src/letterboxd/static/js/wrapped/${name}`, import.meta.url), "utf8"));
  for (const source of sources) {
    assert.doesNotMatch(
      source,
      /\b(console|localStorage|sessionStorage|indexedDB|caches|navigator|document|window|XMLHttpRequest|WebSocket|EventSource)\s*[.(]|\b(fetch|importScripts|postMessage|sendBeacon)\s*\(/,
    );
  }

  const methods = /** @type {const} */ (["log", "info", "warn", "error", "debug", "trace"]);
  const original = methods.map((method) => console[method]);
  /** @type {string[]} */
  const calls = [];
  for (const method of methods) console[method] = (...args) => void calls.push(`${method}: ${args.join(" ")}`);
  const fetchBefore = globalThis.fetch;
  globalThis.fetch = async () => {
    calls.push("fetch");
    throw new Error("sem rede");
  };
  try {
    await readExportFiles([new File([zipSync(exportEntries())], `${EXPORT_DIR}.zip`)]);
    await readExportFiles([new File([WATCHED], "watched.csv"), new File([DIARY], "diary.csv")]);
    assert.throws(() => readExportZip(strToU8("nada")));
    await assert.rejects(readExportFiles([new File([WATCHED], "watched.csv"), new File([WATCHED], "x-watched.csv")]));
  } finally {
    methods.forEach((method, i) => {
      console[method] = original[i];
    });
    globalThis.fetch = fetchBefore;
  }
  assert.deepEqual(calls, []);
});
