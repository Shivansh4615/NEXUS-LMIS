import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SAMPLE_DIR = path.resolve(__dirname, '../../../../data/sample');

export async function loadTaxonomyIndex(sampleDir = DEFAULT_SAMPLE_DIR) {
  const [districtsRaw, sectorsRaw, tradesRaw, sourcesRaw] = await Promise.all([
    fs.readFile(path.join(sampleDir, 'districts.json'), 'utf8'),
    fs.readFile(path.join(sampleDir, 'sectors.json'), 'utf8'),
    fs.readFile(path.join(sampleDir, 'trades.json'), 'utf8'),
    fs.readFile(path.join(sampleDir, 'data_sources.json'), 'utf8')
  ]);

  const districts = JSON.parse(districtsRaw);
  const sectors = JSON.parse(sectorsRaw);
  const trades = JSON.parse(tradesRaw);
  const sources = JSON.parse(sourcesRaw);

  return {
    districtsById: new Map(districts.map((d) => [d.districtId, d])),
    sectorsById: new Map(sectors.map((s) => [s.sectorId, s])),
    tradesById: new Map(trades.map((t) => [t.tradeId, t])),
    sourcesById: new Map(sources.map((src) => [src.sourceId, src])),
    raw: { districts, sectors, trades, sources }
  };
}
