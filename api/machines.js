import { catalog, hojeISO, periodosOcupados, json } from './_lib.js';

export default function handler(req, res) {
  if (req.method !== 'GET') return json(res, 405, { erro: 'Use GET.' });
  const hoje = hojeISO();
  const maquinas = catalog.maquinas.map(({ ocupado, ...m }) => ({ ...m, ocupado: periodosOcupados({ ocupado }, hoje) }));
  return json(res, 200, { hoje, taxa: catalog.taxa, atualizadoEm: new Date().toISOString(), maquinas });
}
