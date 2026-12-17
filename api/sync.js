import { catalog, hojeISO, diasEntre, periodosOcupados, protocolo, json, lerCorpo } from './_lib.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function validarReserva(r, hoje) {
  const m = catalog.maquinas.find(x => x.id === r.maquinaId);
  if (r.anuncioLocal) {
    if (!ISO.test(r.inicio) || !ISO.test(r.fim) || r.fim < r.inicio) return { erro: 'Datas inválidas.' };
    const dias = diasEntre(r.inicio, r.fim);
    const total = Math.round(dias * Number(r.diaria) * (1 + catalog.taxa) * 100) / 100;
    if (!(Number(r.diaria) > 0)) return { erro: 'Diária inválida.' };
    return { dias, total };
  }
  if (!m) return { erro: 'Máquina não encontrada no catálogo.' };
  if (!ISO.test(r.inicio || '') || !ISO.test(r.fim || '')) return { erro: 'Datas inválidas.' };
  if (r.fim < r.inicio) return { erro: 'A data de término é anterior à data de início.' };
  if (r.inicio < hoje) return { erro: 'A data de início já passou.' };
  const conflito = periodosOcupados(m, hoje).find(([a, b]) => r.inicio <= b && r.fim >= a);
  if (conflito) return { erro: `A máquina já está reservada de ${conflito[0]} a ${conflito[1]}.` };
  const dias = diasEntre(r.inicio, r.fim);
  const subtotal = dias * m.diaria;
  const total = Math.round(subtotal * (1 + catalog.taxa) * 100) / 100;
  return { dias, total };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return json(res, 405, { erro: 'Use POST.' });
  let corpo;
  try {
    corpo = await lerCorpo(req);
  } catch {
    return json(res, 400, { erro: 'JSON inválido.' });
  }
  const hoje = hojeISO();
  const reservas = Array.isArray(corpo.reservas) ? corpo.reservas.slice(0, 50) : [];
  const anuncios = Array.isArray(corpo.anuncios) ? corpo.anuncios.slice(0, 50) : [];

  const resultadoReservas = reservas.map(r => {
    const v = validarReserva(r, hoje);
    if (v.erro) return { idLocal: r.idLocal, status: 'recusada', motivo: v.erro };
    return {
      idLocal: r.idLocal,
      status: 'enviada',
      protocolo: protocolo('AR'),
      dias: v.dias,
      total: v.total,
      recebidaEm: new Date().toISOString()
    };
  });

  const resultadoAnuncios = anuncios.map(a => {
    const ok = a && String(a.nome || '').trim() && String(a.cidade || '').trim() && Number(a.diaria) > 0;
    return ok
      ? { idLocal: a.idLocal, status: 'publicado', protocolo: protocolo('AN'), recebidoEm: new Date().toISOString() }
      : { idLocal: a && a.idLocal, status: 'recusado', motivo: 'Anúncio incompleto.' };
  });

  return json(res, 200, { servidor: 'agrorent-api', hoje, reservas: resultadoReservas, anuncios: resultadoAnuncios });
}
