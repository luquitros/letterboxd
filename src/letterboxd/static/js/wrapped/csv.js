// @ts-check
// Leitor de CSV (RFC 4180): aspas, aspas escapadas, quebras de linha dentro de campos, BOM e CRLF.
// Aspas so abrem um campo no comeco dele (como na leitura antiga, espacos antes sao aceitos); no meio
// de um campo sem aspas valem como texto, como no modulo csv do Python que gera os dados do site. Um
// campo entre aspas que chega ao fim do texto sem fechar indica arquivo cortado e vira erro, em vez de
// engolir o resto do arquivo num campo so.

/** Linhas de dados (sem o cabecalho) aceitas por arquivo; o export real fica em dezenas de milhares. */
export const MAX_CSV_ROWS = 100_000;
/** Campos aceitos em um registro; os CSVs do Letterboxd tem no maximo uma dezena de colunas. */
export const MAX_CSV_COLUMNS = 200;

/**
 * Problema no CSV. `code`: "rows" (linhas demais), "columns" (campos demais em um registro) ou
 * "quote" (campo entre aspas sem fechamento). A mensagem nao repete nada do conteudo.
 */
export class CsvError extends Error {
  /**
   * @param {"rows" | "columns" | "quote"} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = "CsvError";
    /** @type {"rows" | "columns" | "quote"} */
    this.code = code;
  }
}

const QUOTE = 34;
const COMMA = 44;
const LF = 10;
const CR = 13;
const SPACE = 32;
const TAB = 9;

/**
 * @param {string} text
 * @param {{ maxRows?: number, maxColumns?: number }} [options] limites conferidos durante a leitura,
 *   antes de guardar a linha seguinte (padrao: MAX_CSV_ROWS e MAX_CSV_COLUMNS)
 * @returns {Record<string, string>[]} uma linha por registro, indexada pelo cabecalho
 * @throws {CsvError} quando passa dos limites ou um campo entre aspas nao fecha
 */
export function parseCsv(text, options = {}) {
  const maxRows = options.maxRows ?? MAX_CSV_ROWS;
  const maxColumns = options.maxColumns ?? MAX_CSV_COLUMNS;
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const n = source.length;
  /** @type {string[][]} */
  const records = [];
  /** @type {string[]} */
  let record = [];

  /** @param {string} value */
  const pushField = (value) => {
    if (record.length >= maxColumns) {
      throw new CsvError("columns", `O CSV tem mais de ${formatCount(maxColumns)} colunas em um registro.`);
    }
    record.push(value);
  };
  // registros so com campos em branco sao pulados; o primeiro que sobra e o cabecalho
  const endRecord = () => {
    if (record.some((value) => value.trim() !== "")) {
      if (records.length > maxRows) {
        throw new CsvError("rows", `O CSV tem mais de ${formatCount(maxRows)} linhas de dados.`);
      }
      records.push(record);
    }
    record = [];
  };

  let i = 0;
  while (i < n) {
    let value = "";
    let start = i;
    while (start < n && (source.charCodeAt(start) === SPACE || source.charCodeAt(start) === TAB)) start++;
    if (start < n && source.charCodeAt(start) === QUOTE) {
      let from = start + 1;
      for (;;) {
        const quote = source.indexOf('"', from);
        if (quote === -1) {
          throw new CsvError("quote", "O CSV termina no meio de um campo entre aspas: o arquivo parece cortado ou danificado.");
        }
        value += source.slice(from, quote);
        if (source.charCodeAt(quote + 1) !== QUOTE) {
          from = quote + 1;
          break;
        }
        value += '"';
        from = quote + 2;
      }
      i = from; // o que vier depois da aspa de fechamento entra no campo, ate a virgula ou a quebra
    }
    let end = i;
    while (end < n) {
      const ch = source.charCodeAt(end);
      if (ch === COMMA || ch === LF || ch === CR) break;
      end++;
    }
    pushField(value + source.slice(i, end));
    if (end >= n) break;
    if (source.charCodeAt(end) === COMMA) {
      i = end + 1;
      if (i >= n) pushField(""); // virgula no fim do texto: ultimo campo vazio
      continue;
    }
    i = end + (source.charCodeAt(end) === CR && source.charCodeAt(end + 1) === LF ? 2 : 1);
    endRecord();
  }
  if (record.length) endRecord();

  if (!records.length) return [];
  const header = records[0].map((h) => h.trim());
  return records.slice(1).map((values) => {
    /** @type {Record<string, string>} */
    const row = {};
    header.forEach((name, i) => {
      row[name] = (values[i] ?? "").trim();
    });
    return row;
  });
}

/** @param {number} value */
function formatCount(value) {
  return new Intl.NumberFormat("pt-BR").format(value);
}
