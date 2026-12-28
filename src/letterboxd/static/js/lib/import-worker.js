// Leitura sob demanda, sem bloquear o desenho da página ou enviar o arquivo.
import { readExportFiles } from "../wrapped/export.js";
import { statsFromExport } from "./import-stats.js";

const GENERIC = "Não encontrei filmes com datas válidas. Escolha o ZIP do Letterboxd, diary.csv ou watched.csv.";

/**
 * Quando nada do export foi reconhecido, diz o que foi escolhido em vez da mensagem genérica.
 * Usa só os nomes dos arquivos, nunca o conteúdo.
 * @param {File[]} files
 */
function notExportMessage(files) {
  const names = files.map((file) => file.name.toLowerCase());
  if (names.some((name) => name.endsWith(".zip"))) {
    return "Não encontrei filmes no diary.csv nem no watched.csv desse ZIP. Confira se é o export baixado em Settings → Data, no Letterboxd.";
  }
  if (names.some((name) => /watchlist[^/]*\.csv$/.test(name))) {
    return "Esse é o watchlist.csv, com os filmes que você quer ver. Para as estatísticas, escolha o ZIP inteiro ou o watched.csv e o diary.csv.";
  }
  if (names.some((name) => /ratings[^/]*\.csv$/.test(name))) {
    return "O ratings.csv sozinho não diz quando você viu cada filme. Escolha também o diary.csv ou o watched.csv, ou o ZIP inteiro.";
  }
  if (!names.some((name) => name.endsWith(".csv"))) {
    return "Esse arquivo não é do export do Letterboxd. Escolha o ZIP baixado em Settings → Data ou os CSVs de dentro dele.";
  }
  return "Esses CSVs não são os do diário nem da lista de filmes vistos. Escolha o ZIP inteiro, o diary.csv ou o watched.csv.";
}

self.onmessage = async ({ data: files }) => {
  try {
    const data = await readExportFiles(files);
    if (!data.diary?.length && !data.watched?.length) {
      self.postMessage({ error: notExportMessage(Array.from(files)) });
      return;
    }
    const stats = statsFromExport(data);
    self.postMessage({ stats });
  } catch (error) {
    const message = error instanceof Error && error.name === "ExportError" ? error.message : GENERIC;
    self.postMessage({ error: message });
  }
};
