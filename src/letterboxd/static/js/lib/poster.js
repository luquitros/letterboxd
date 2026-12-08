// @ts-check
// Posteres da TMDB em varios tamanhos. O stats.json guarda so a URL w185; a TMDB serve os outros
// tamanhos trocando esse trecho, entao o navegador pode escolher o menor que ainda fica nitido.

const TMDB_POSTER = /^(https:\/\/image\.tmdb\.org\/t\/p\/)w\d+(\/[^?#]+)$/;

/** Larguras que a TMDB serve para posteres. */
export const POSTER_WIDTHS = [92, 154, 185, 342];

/** Proporcao real dos posteres da TMDB (2:3): reserva o espaco antes da imagem chegar. */
export const POSTER_RATIO = { width: 2, height: 3 };

/**
 * URL do poster numa largura da TMDB; qualquer outra URL volta como veio.
 * @param {string} url @param {number} width
 */
export function posterAt(url, width) {
  const match = TMDB_POSTER.exec(url);
  return match ? `${match[1]}w${width}${match[2]}` : url;
}

/**
 * Valor de `srcset`, ou "" quando a URL nao e da TMDB (nao ha outros tamanhos para oferecer).
 * @param {string} url @param {number[]} [widths]
 */
export function posterSrcset(url, widths = POSTER_WIDTHS) {
  if (!TMDB_POSTER.test(url)) return "";
  return widths.map((width) => `${posterAt(url, width)} ${width}w`).join(", ");
}
