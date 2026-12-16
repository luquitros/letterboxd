// Leitura sob demanda, sem bloquear o desenho da página ou enviar o arquivo.
import { readExportFiles } from "../wrapped/export.js";
import { statsFromExport } from "./import-stats.js";

self.onmessage = async ({ data: files }) => {
  try {
    const data = await readExportFiles(files);
    const stats = statsFromExport(data);
    self.postMessage({ stats });
  } catch (error) {
    const message = error instanceof Error && error.name === "ExportError"
      ? error.message
      : "Não encontrei filmes com datas válidas. Escolha o ZIP do Letterboxd, diary.csv ou watched.csv.";
    self.postMessage({ error: message });
  }
};
