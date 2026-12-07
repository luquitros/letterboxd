// @ts-check
// Arquetipo cinefilo: regras transparentes sobre os filmes do periodo, sem nada inventado.
//
// Cada regra olha so os filmes em que o dado necessario existe (`sampled`) e conta quantos
// a cumprem (`hits`). A fracao `share` e sempre hits/sampled, nunca uma estimativa. Uma regra
// com menos de MIN_SAMPLE filmes nao e calculada: o rotulo apareceria sobre quase nada.
// Vence a maior fracao, e so a partir de MIN_SHARE; abaixo disso o ano foi eclético mesmo.
//
// Nada aqui compara o usuario com outras pessoas.

import { MIN_TMDB_VOTES, uniqueFilms } from "../lib/filters.js";

/** @typedef {import("../lib/filters.js").Film} Film */

/** Minimo de filmes com o dado necessario para uma regra valer. */
export const MIN_SAMPLE = 5;
/** Fracao minima para o arquetipo ser declarado. */
export const MIN_SHARE = 0.25;
/** Idade, em anos, a partir da qual um filme conta como classico. */
export const CLASSIC_AGE = 30;
/** Distancia minima, em estrelas, entre a sua nota e a da TMDB. */
export const CONTRARIAN_GAP = 1;
/** Idiomas que nao contam como "cinema mundial" aqui. */
export const HOME_LANGUAGES = ["en", "pt"];

/**
 * @typedef {{
 *   id: string, title: string, blurb: string, rule: string,
 *   hits: number, sampled: number, share: number,
 * }} Archetype
 *
 * @typedef {{ winner: Archetype | null, fallback: Archetype, scores: Archetype[] }} ArchetypeResult
 */

/** Ano de referencia: o ano do wrapped, ou o ultimo ano assistido quando e "o tempo todo". @param {Film[]} films @param {string} year */
function referenceYear(films, year) {
  const asNumber = Number(year);
  if (Number.isInteger(asNumber) && asNumber > 1870) return asNumber;
  return films.reduce((max, f) => Math.max(max, Number(f.wy) || 0), 0) || new Date().getUTCFullYear();
}

/** @param {Film} film */
function releaseYear(film) {
  const y = Number(film.year);
  return Number.isInteger(y) && y >= 1870 && y <= 2100 ? y : null;
}

/**
 * Arquetipos pontuados para um conjunto de visualizacoes.
 * Conta filmes unicos: assistir o mesmo filme tres vezes nao triplica uma tendencia.
 * @param {Film[]} viewings visualizacoes do periodo
 * @param {string} year ano do wrapped ("2024") ou "all"
 * @returns {ArchetypeResult}
 */
export function archetypes(viewings, year) {
  const films = uniqueFilms(viewings);
  const reference = referenceYear(viewings, year);

  /** @type {Archetype[]} */
  const scores = [];
  /** @param {Omit<Archetype, "share">} score */
  const add = (score) => {
    if (score.sampled >= MIN_SAMPLE) scores.push({ ...score, share: score.hits / score.sampled });
  };

  const withRelease = films.filter((f) => releaseYear(f) !== null);
  add({
    id: "classicista",
    title: "Classicista",
    blurb: "Seu ano foi no cinema que já virou referência.",
    rule: `filmes com ${CLASSIC_AGE} anos ou mais`,
    hits: withRelease.filter((f) => reference - /** @type {number} */ (releaseYear(f)) >= CLASSIC_AGE).length,
    sampled: withRelease.length,
  });
  add({
    id: "lancamentos",
    title: "Caçador de Lançamentos",
    blurb: "Mal estreia e você já está na sessão.",
    rule: "lançamentos do ano ou do ano anterior",
    hits: withRelease.filter((f) => reference - /** @type {number} */ (releaseYear(f)) <= 1).length,
    sampled: withRelease.length,
  });

  const withLanguage = films.filter((f) => f.language);
  add({
    id: "mundial",
    title: "Explorador do Cinema Mundial",
    blurb: "Seu ano foi legendado.",
    rule: "em outro idioma que não inglês ou português",
    hits: withLanguage.filter((f) => !HOME_LANGUAGES.includes(/** @type {string} */ (f.language))).length,
    sampled: withLanguage.length,
  });

  const withDirector = films.filter((f) => f.directors.length > 0);
  /** @type {Record<string, number>} */
  const perDirector = {};
  for (const film of withDirector) for (const name of film.directors) perDirector[name] = (perDirector[name] || 0) + 1;
  add({
    id: "autorista",
    title: "Autorista",
    blurb: "Você não assiste filmes, acompanha diretores.",
    rule: "de diretores que você viu mais de uma vez",
    hits: withDirector.filter((f) => f.directors.some((name) => perDirector[name] > 1)).length,
    sampled: withDirector.length,
  });

  // so filmes com votacao suficiente na TMDB: com poucos votos a media publica oscila demais
  const comparable = films.filter((f) => f.rating !== null && f.tmdb !== null && (f.votes ?? 0) >= MIN_TMDB_VOTES);
  add({
    id: "docontra",
    title: "Do Contra",
    blurb: "O público foi por um lado, você foi pelo outro.",
    rule: `a pelo menos ${CONTRARIAN_GAP} estrela da média da TMDB`,
    hits: comparable.filter(
      (f) => Math.abs(/** @type {number} */ (f.rating) - /** @type {number} */ (f.tmdb)) >= CONTRARIAN_GAP,
    ).length,
    sampled: comparable.length,
  });

  scores.sort((a, b) => b.share - a.share || b.sampled - a.sampled || (a.id < b.id ? -1 : 1));
  const best = scores[0];
  return {
    winner: best && best.share >= MIN_SHARE ? best : null,
    fallback: {
      id: "ecletico",
      title: "Eclético",
      blurb: "Nenhuma tendência dominou o seu ano.",
      rule: scores.length ? "nenhuma regra passou de um quarto dos filmes" : "dados insuficientes para as regras",
      hits: 0,
      sampled: films.length,
      share: 0,
    },
    scores,
  };
}

/** O arquetipo a exibir: o vencedor ou o eclético. @param {ArchetypeResult} result */
export function chosen(result) {
  return result.winner || result.fallback;
}
