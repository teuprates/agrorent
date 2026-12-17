const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = v => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const icon = (n, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;

const hojeISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somaDias = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diasEntre = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5) + 1;
const br = iso => iso ? iso.split('-').reverse().join('/') : '';
const hora = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const store = {
  get(k, padrao) { try { const v = localStorage.getItem('agro.' + k); return v ? JSON.parse(v) : padrao; } catch { return padrao; } },
  set(k, v) { try { localStorage.setItem('agro.' + k, JSON.stringify(v)); return true; } catch { return false; } },
  limpar() { Object.keys(localStorage).filter(k => k.startsWith('agro.')).forEach(k => localStorage.removeItem(k)); }
};

const TIPOS = ['Todas', 'Trator', 'Colheitadeira', 'Plantadeira', 'Pulverizador'];
const ROTULO = {
  pend: ['alert', 'Salva no aparelho', 'Será enviada quando houver sinal.'],
  env: ['sync', 'Enviando…', 'Conectando ao servidor.'],
  ok: ['check', 'Enviada', 'O proprietário foi avisado e responde em breve.'],
  recusada: ['x', 'Recusada', ''],
  cancelada: ['x', 'Cancelada', 'Você cancelou esta solicitação.']
};
const TITULO = { pend: 'Solicitação salva no aparelho', env: 'Enviando solicitação…', ok: 'Solicitação enviada', recusada: 'Solicitação recusada', cancelada: 'Solicitação cancelada' };
const VIEWS = ['acesso', 'inicio', 'detalhe', 'reserva', 'conf', 'minhas', 'anunciar', 'sync', 'ajuda'];

const S = {
  user: store.get('user', null),
  pedidos: store.get('pedidos', []),
  anuncios: store.get('anuncios', []),
  log: store.get('log', []),
  ultimaSync: store.get('ultimaSync', null),
  taxa: 0.05,
  catalogo: [],
  simOff: store.get('simOff', false),
  tipo: 'Todas',
  atual: null,
  pedidoAtual: null,
  filtroMinhas: 'todas',
  enviando: false
};
const offline = () => S.simOff || !navigator.onLine;

function salvar() {
  store.set('pedidos', S.pedidos);
  store.set('log', S.log.slice(0, 30));
  store.set('ultimaSync', S.ultimaSync);
  return store.set('anuncios', S.anuncios);
}
function registrar(msg) { S.log.unshift({ t: Date.now(), msg }); S.log = S.log.slice(0, 30); }

let toastTimer;
function toast(msg, ic = 'check') {
  const t = $('toast');
  t.innerHTML = icon(ic) + '<span>' + esc(msg) + '</span>';
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4500);
}

function confirmar(titulo, texto, botao = 'Confirmar') {
  const d = $('dlg');
  $('dlg-t').textContent = titulo;
  $('dlg-p').textContent = texto;
  $('dlg-sim').textContent = botao;
  return new Promise(resolve => {
    const fim = v => { d.close(); $('dlg-sim').onclick = $('dlg-nao').onclick = null; resolve(v); };
    $('dlg-sim').onclick = () => fim(true);
    $('dlg-nao').onclick = () => fim(false);
    d.oncancel = () => resolve(false);
    d.showModal();
  });
}

/* ---------- Catálogo ---------- */
function deCatalogoBruto(dados) {
  const hoje = hojeISO();
  return dados.maquinas.map(m => ({ ...m, ocupado: (m.ocupado || []).map(([a, b]) => [somaDias(hoje, a), somaDias(hoje, b)]) }));
}

async function carregarCatalogo() {
  try {
    if (offline()) throw new Error('offline');
    const r = await fetch('api/machines', { cache: 'no-store' });
    if (!r.ok) throw new Error('http ' + r.status);
    const d = await r.json();
    S.catalogo = d.maquinas; S.taxa = d.taxa;
    store.set('catalogo', { em: Date.now(), taxa: d.taxa, maquinas: d.maquinas });
  } catch {
    const cache = store.get('catalogo', null);
    if (cache) { S.catalogo = cache.maquinas; S.taxa = cache.taxa; return; }
    try {
      const d = await (await fetch('data/catalog.json')).json();
      S.catalogo = deCatalogoBruto(d); S.taxa = d.taxa;
    } catch { S.catalogo = []; }
  }
}

function anuncioComoMaquina(a) {
  return {
    id: a.idLocal, nome: a.nome, tipo: a.tipo, cidade: a.cidade, km: 0, diaria: a.diaria, dono: S.user?.nome || 'Você',
    avaliacao: null, solos: ['Argiloso', 'Arenoso', 'Misto'], culturas: [], descricao: a.desc || 'Sem descrição.',
    uso: 'Combine os detalhes de uso com o proprietário.', fotos: a.foto ? [a.foto] : [], ocupado: [], meu: true, anuncioLocal: true
  };
}
const maquinas = () => S.catalogo.concat(S.anuncios.map(anuncioComoMaquina));
const achar = id => maquinas().find(m => m.id === id);

function ocupados(m) {
  const meus = S.pedidos.filter(p => p.maquinaId === m.id && ['pend', 'env', 'ok'].includes(p.st)).map(p => [p.inicio, p.fim, 'sua reserva']);
  return m.ocupado.map(([a, b]) => [a, b, 'reservada']).concat(meus).sort((x, y) => x[0].localeCompare(y[0]));
}
function proximaLivre(m, dur = 5) {
  let ini = somaDias(hojeISO(), 1);
  const oc = ocupados(m);
  for (let i = 0; i < 120; i++) {
    const fim = somaDias(ini, dur - 1);
    const c = oc.find(([a, b]) => ini <= b && fim >= a);
    if (!c) return [ini, fim];
    ini = somaDias(c[1], 1);
  }
  return [ini, somaDias(ini, dur - 1)];
}

/* ---------- Navegação ---------- */
function go(v) {
  if (v === 'detalhe' && !S.atual) v = 'inicio';
  if (v === 'reserva' && !S.atual) v = 'inicio';
  VIEWS.forEach(x => { $('v-' + x).hidden = x !== v; });
  document.querySelectorAll('#nav button').forEach(b => b.toggleAttribute('aria-current', b.dataset.go === v));
  document.querySelectorAll('#nav button[aria-current]').forEach(b => b.setAttribute('aria-current', 'page'));
  const etapa = { detalhe: 2, reserva: 3, conf: 4 }[v];
  $('steps').hidden = !etapa;
  if (etapa) [...$('steps').children].forEach((li, i) => { li.className = i + 1 === etapa ? 'on' : i + 1 < etapa ? 'done' : ''; });
  document.body.classList.toggle('is-login', v === 'acesso');
  if (v === 'inicio') { painel(); lista(); }
  if (v === 'minhas') renderMinhas();
  if (v === 'sync') renderSync();
  if (v === 'anunciar') renderAnuncios();
  window.scrollTo(0, 0);
  const h = $('v-' + v).querySelector('h1');
  if (h) h.focus({ preventScroll: true });
  if (location.hash.slice(1) !== v) history.replaceState(null, '', '#' + v);
}

/* ---------- Início ---------- */
function painel() {
  const n = st => S.pedidos.filter(p => p.st === st).length;
  const pend = n('pend');
  const nome = S.user?.nome || 'Visitante';
  $('hello').textContent = `Olá, ${nome}`;
  $('user-name').textContent = nome;
  $('avatar').textContent = nome[0].toUpperCase();
  $('kpis').innerHTML = [
    ['ok', 'check', n('ok'), 'Solicitações enviadas', 'minhas'],
    ['pend', 'clock', pend, 'Aguardando sinal', 'sync'],
    ['ad', 'plus', S.anuncios.length, 'Meus anúncios', 'anunciar']
  ].map(([c, i, v, t, dest]) => `<button class="kpi" data-go="${dest}"><span class="kic ${c}">${icon(i)}</span><div><b>${v}</b><span>${t}</span></div></button>`).join('');
  $('alerta').hidden = !pend;
  $('alerta').innerHTML = pend ? `${icon('alert')}<span>${pend} ${pend > 1 ? 'solicitações aguardam' : 'solicitação aguarda'} sinal para serem enviadas.</span><button class="btn outline sm" data-go="sync">Ver sincronização</button>` : '';
  const badge = $('nav-badge');
  badge.hidden = !pend; badge.textContent = pend;
  $('cidades').innerHTML = [...new Set(maquinas().map(m => m.cidade))].map(c => `<option value="${esc(c)}">`).join('');
}

function chips() {
  $('chips').innerHTML = TIPOS.map(t => `<button class="chip" aria-pressed="${t === S.tipo}" data-tipo="${t}">${t}</button>`).join('');
}

function foto(m, cls = '') {
  const src = m.fotos && m.fotos[0];
  return src
    ? `<img class="${cls}" src="${esc(src)}" alt="Foto: ${esc(m.nome)}" loading="lazy" data-fallback>`
    : `<div class="ph ${cls === 'mini' ? 'ph-mini' : ''}" role="img" aria-label="Sem foto">${icon('camera')}</div>`;
}

function lista() {
  const q = $('q').value.trim().toLowerCase();
  const l = $('loc').value.trim().toLowerCase();
  const dm = +$('dist').value, so = $('solo').value, cu = $('cult').value, ord = $('ord').value;
  const r = maquinas().filter(m =>
    (!q || (m.nome + ' ' + m.tipo + ' ' + m.descricao).toLowerCase().includes(q)) &&
    (!l || m.cidade.toLowerCase().includes(l)) &&
    (S.tipo === 'Todas' || m.tipo === S.tipo) &&
    m.km <= dm && (!so || m.solos.includes(so)) && (!cu || m.culturas.includes(cu))
  ).sort((a, b) => ord === 'preco' ? a.diaria - b.diaria : ord === 'nota' ? (b.avaliacao || 0) - (a.avaliacao || 0) : a.km - b.km);

  $('count').textContent = r.length + (r.length === 1 ? ' máquina encontrada' : ' máquinas encontradas');
  $('lista').innerHTML = r.length ? r.map(m => {
    const [li] = proximaLivre(m, 1);
    return `<article class="card">
      <div class="card-img">${foto(m)}<span class="type">${esc(m.tipo)}</span>${m.meu ? '<span class="own">Seu anúncio</span>' : ''}</div>
      <div class="card-body">
        <h3>${esc(m.nome)}</h3>
        <p class="meta">${icon('pin', 'sm')}${esc(m.cidade)}${m.meu ? '' : ' · ' + m.km + ' km'}${m.avaliacao ? ` · <span class="rate">${icon('star')}${m.avaliacao.toFixed(1).replace('.', ',')}</span>` : ''}</p>
        <p class="price">${brl(m.diaria)} <small>/ dia</small></p>
        <p class="avail">${icon('cal', 'sm')} Livre a partir de ${br(li).slice(0, 5)}</p>
        <div class="card-actions">
          <button class="btn outline sm" data-det="${m.id}" aria-label="Ver detalhes de ${esc(m.nome)}">Detalhes</button>
          <button class="btn primary sm" data-res="${m.id}" aria-label="Reservar ${esc(m.nome)}">Reservar</button>
        </div>
      </div></article>`;
  }).join('') : `<div class="panel empty" style="grid-column:1/-1"><h3>Nenhuma máquina encontrada</h3><p class="muted">Aumente a distância ou limpe os filtros.</p><button class="btn outline" data-clear>Limpar filtros</button></div>`;
}

function limparFiltros() {
  $('q').value = $('loc').value = $('solo').value = $('cult').value = '';
  $('dist').value = '200'; $('ord').value = 'km'; S.tipo = 'Todas';
  chips(); lista();
}

/* ---------- Detalhes ---------- */
function detalhe(id) {
  const m = S.atual = achar(id);
  if (!m) return go('inicio');
  $('d-tipo').textContent = m.tipo;
  $('d-nome').textContent = m.nome;
  $('d-meta').innerHTML = `${icon('pin', 'sm')}${esc(m.cidade)}${m.meu ? '' : ' · ' + m.km + ' km de você'}${m.avaliacao ? ` · <span class="rate">${icon('star')}${m.avaliacao.toFixed(1).replace('.', ',')}</span>` : ''}`;
  $('d-desc').textContent = m.descricao;
  $('d-dono').textContent = m.dono;
  $('d-serve').textContent = `Solo: ${m.solos.join(', ')}.` + (m.culturas.length ? ` Culturas: ${m.culturas.join(', ')}.` : '');
  $('d-uso').textContent = m.uso;
  $('d-preco').innerHTML = `${brl(m.diaria)} <small>/ dia</small>`;
  const f = $('d-foto');
  if (m.fotos.length) { f.hidden = false; f.src = m.fotos[0]; f.alt = 'Foto: ' + m.nome; } else { f.hidden = true; }
  $('d-thumbs').innerHTML = m.fotos.length > 1 ? m.fotos.map((s, i) => `<button aria-pressed="${i === 0}" data-thumb="${esc(s)}" aria-label="Foto ${i + 1}"><img src="${esc(s)}" alt=""></button>`).join('') : '';
  const oc = ocupados(m);
  const [li] = proximaLivre(m, 1);
  $('d-disp').innerHTML = `<li class="ok">${icon('check', 'sm')}Livre a partir de ${br(li)}</li>` +
    (oc.length ? oc.map(([a, b, t]) => `<li class="no">${icon('x', 'sm')}${br(a)} a ${br(b)} (${t})</li>`).join('') : '<li class="muted">Sem datas ocupadas nos próximos 90 dias.</li>');
  go('detalhe');
}

/* ---------- Reserva ---------- */
function abrirReserva(id) {
  const m = S.atual = achar(id || S.atual?.id);
  if (!m) return go('inicio');
  const [a, b] = proximaLivre(m, 5);
  const min = somaDias(hojeISO(), 1), max = somaDias(hojeISO(), 180);
  $('ini').min = $('fim').min = min; $('ini').max = $('fim').max = max;
  $('ini').value = a; $('fim').value = b; $('obs').value = '';
  $('r-maq').innerHTML = `${foto(m, 'mini')}<div><p><b>${esc(m.nome)}</b></p><p class="muted small">${esc(m.cidade)} · ${esc(m.dono)}</p></div>`;
  calcular();
  go('reserva');
}

function calcular() {
  const m = S.atual, a = $('ini').value, b = $('fim').value, hoje = hojeISO();
  let msg = '';
  if (!a || !b) msg = 'Escolha a data de início e a data de término.';
  else if (a <= hoje) msg = 'A data de início precisa ser a partir de amanhã.';
  else if (b < a) msg = 'A data de término precisa ser igual ou depois da data de início.';
  else {
    const c = ocupados(m).find(([x, y]) => a <= y && b >= x);
    if (c) msg = `A máquina não está livre de ${br(c[0])} a ${br(c[1])} (${c[2]}). Escolha outras datas.`;
  }
  $('r-err').textContent = msg;
  $('b-confirmar').disabled = !!msg;
  if (msg) { $('resumo').innerHTML = '<p class="muted">Escolha datas válidas para ver os valores.</p>'; return null; }
  const dias = diasEntre(a, b), sub = dias * m.diaria, taxa = Math.round(sub * S.taxa * 100) / 100, total = sub + taxa;
  $('resumo').innerHTML = [
    ['Diária', brl(m.diaria)], ['Período', `${br(a)} a ${br(b)}`], ['Quantidade de dias', dias],
    ['Subtotal', brl(sub)], [`Taxa da plataforma (${Math.round(S.taxa * 100)}%)`, brl(taxa)]
  ].map(([k, v]) => `<div class="par"><span>${k}</span><span>${v}</span></div>`).join('') +
    `<div class="par tot"><span>Total</span><span>${brl(total)}</span></div>`;
  return { dias, total };
}

function criarPedido(e) {
  e.preventDefault();
  const c = calcular();
  if (!c) return;
  const m = S.atual;
  const p = {
    idLocal: 'p' + Date.now().toString(36), maquinaId: m.id, nome: m.nome, foto: m.anuncioLocal ? null : m.fotos[0] || null,
    diaria: m.diaria, anuncioLocal: !!m.anuncioLocal, inicio: $('ini').value, fim: $('fim').value,
    dias: c.dias, total: c.total, obs: $('obs').value.trim(), st: 'pend', criadoEm: Date.now()
  };
  S.pedidos.unshift(p);
  registrar(`Solicitação criada: ${p.nome}`);
  salvar();
  painel();
  S.pedidoAtual = p.idLocal;
  pintarConf();
  go('conf');
  if (!offline()) sincronizar();
  else toast('Sem sinal. A solicitação foi salva no aparelho.', 'wifi-off');
}

function pintarConf() {
  const p = S.pedidos.find(x => x.idLocal === S.pedidoAtual);
  if (!p) return;
  const [ic, rot, txt] = ROTULO[p.st];
  $('c-ic').className = 'state-ic ' + p.st;
  $('c-ic').innerHTML = icon(ic);
  $('c-tit').textContent = TITULO[p.st];
  $('c-txt').textContent = p.st === 'recusada' ? p.motivo : txt;
  $('c-res').innerHTML = [
    ['Equipamento', esc(p.nome)], ['Período', `${br(p.inicio)} a ${br(p.fim)} (${p.dias} ${p.dias > 1 ? 'dias' : 'dia'})`],
    ['Valor total', brl(p.total)], ['Situação', `<span class="st ${p.st}">${icon(ic, 'sm')}${rot}</span>`]
  ].concat(p.protocolo ? [['Protocolo', `<b>${p.protocolo}</b>`]] : [])
    .map(([k, v]) => `<div class="par"><span>${k}</span><span>${v}</span></div>`).join('');
}

/* ---------- Sincronização ---------- */
async function sincronizar(manual = false) {
  if (S.enviando) return;
  const fila = S.pedidos.filter(p => p.st === 'pend');
  const filaAn = S.anuncios.filter(a => a.st === 'pend');
  if (offline()) { if (manual) toast('Sem sinal. Tente de novo quando a conexão voltar.', 'wifi-off'); return; }
  if (!fila.length && !filaAn.length) { if (manual) toast('Tudo em dia. Nada para enviar.'); return; }
  S.enviando = true;
  fila.forEach(p => { p.st = 'env'; });
  atualizarTudo();
  try {
    const r = await fetch('api/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        usuario: S.user?.nome || 'Visitante',
        reservas: fila.map(({ idLocal, maquinaId, inicio, fim, anuncioLocal, diaria, obs }) => ({ idLocal, maquinaId, inicio, fim, anuncioLocal, diaria, obs })),
        anuncios: filaAn.map(({ idLocal, nome, tipo, cidade, diaria }) => ({ idLocal, nome, tipo, cidade, diaria }))
      })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    let ok = 0, rec = 0;
    d.reservas.forEach(res => {
      const p = S.pedidos.find(x => x.idLocal === res.idLocal);
      if (!p) return;
      if (res.status === 'enviada') { p.st = 'ok'; p.protocolo = res.protocolo; p.total = res.total; p.enviadoEm = res.recebidaEm; ok++; }
      else { p.st = 'recusada'; p.motivo = res.motivo; rec++; }
    });
    d.anuncios.forEach(res => {
      const a = S.anuncios.find(x => x.idLocal === res.idLocal);
      if (a && res.status === 'publicado') { a.st = 'ok'; a.protocolo = res.protocolo; }
    });
    S.ultimaSync = Date.now();
    registrar(`Sincronizado: ${ok} enviada(s)${rec ? `, ${rec} recusada(s)` : ''}${d.anuncios.length ? `, ${d.anuncios.length} anúncio(s)` : ''}.`);
    if (ok || d.anuncios.length) toast(ok ? `${ok} ${ok > 1 ? 'solicitações enviadas' : 'solicitação enviada'} ao proprietário.` : 'Anúncio publicado no servidor.');
    if (rec) toast(`${rec} solicitação recusada pelo servidor. Veja o motivo em Solicitações.`, 'x');
  } catch {
    fila.forEach(p => { if (p.st === 'env') p.st = 'pend'; });
    registrar('Falha ao conectar. Os dados continuam salvos no aparelho.');
    toast('Não foi possível conectar. Os dados continuam salvos no aparelho.', 'wifi-off');
  } finally {
    S.enviando = false;
    salvar();
    atualizarTudo();
  }
}

function atualizarRede() {
  const off = offline();
  $('net').className = 'net ' + (off ? 'off' : 'on');
  $('net').innerHTML = off ? `${icon('wifi-off', 'sm')}Sem sinal · dados salvos no aparelho` : `${icon('wifi', 'sm')}Conectado`;
  $('sim-off').checked = S.simOff;
}

function renderSync() {
  const off = offline();
  const fila = S.pedidos.filter(p => p.st === 'pend' || p.st === 'env');
  const filaAn = S.anuncios.filter(a => a.st === 'pend');
  $('s-estado').innerHTML = off
    ? `<span class="st pend">${icon('wifi-off', 'sm')}Sem sinal</span> Suas informações estão guardadas neste aparelho.`
    : `<span class="st ok">${icon('wifi', 'sm')}Conectado</span> ${fila.length + filaAn.length ? 'Há itens para enviar.' : 'Tudo em dia.'}`;
  $('s-ultima').textContent = 'Última sincronização: ' + (S.ultimaSync ? hora(S.ultimaSync) : 'ainda não houve');
  $('b-sync').disabled = S.enviando;
  $('s-fila').innerHTML = (fila.map(cardPedido).join('') + filaAn.map(a => `<article class="req">${a.foto ? `<img src="${a.foto}" alt="">` : `<div class="ph ph-mini">${icon('camera')}</div>`}<div><h3>Anúncio: ${esc(a.nome)}</h3><p class="muted">${esc(a.cidade)} · ${brl(a.diaria)} / dia</p><span class="st pend">${icon('alert', 'sm')}Aguardando publicação</span></div></article>`).join('')) ||
    '<div class="panel"><p class="muted" style="margin:0">Nenhum item aguardando envio.</p></div>';
  $('s-log').innerHTML = S.log.length ? S.log.map(l => `<li><b>${hora(l.t)}</b> · ${esc(l.msg)}</li>`).join('') : '<li>Nenhum registro ainda.</li>';
}

/* ---------- Minhas solicitações ---------- */
function cardPedido(p) {
  const [ic, rot] = ROTULO[p.st];
  const podeCancelar = ['pend', 'ok'].includes(p.st);
  return `<article class="req">
    ${p.foto ? `<img src="${esc(p.foto)}" alt="" loading="lazy" data-fallback>` : `<div class="ph ph-mini">${icon('camera')}</div>`}
    <div>
      <h3>${esc(p.nome)}</h3>
      <p class="muted">${br(p.inicio)} a ${br(p.fim)} · ${p.dias} ${p.dias > 1 ? 'dias' : 'dia'} · <b>${brl(p.total)}</b></p>
      <p><span class="st ${p.st}">${icon(ic, 'sm')}${rot}</span>${p.protocolo ? ` <span class="prot">Protocolo ${p.protocolo}</span>` : ''}</p>
      ${p.st === 'recusada' ? `<p class="err">${esc(p.motivo)}</p>` : ''}
    </div>
    ${podeCancelar ? `<button class="btn ghost sm" data-cancel="${p.idLocal}">Cancelar</button>` : ''}
  </article>`;
}

function renderMinhas() {
  const grupos = [['todas', 'Todas'], ['ok', 'Enviadas'], ['pend', 'Aguardando sinal'], ['recusada', 'Recusadas'], ['cancelada', 'Canceladas']];
  $('m-tabs').innerHTML = grupos.map(([k, t]) => {
    const n = k === 'todas' ? S.pedidos.length : S.pedidos.filter(p => p.st === k).length;
    return `<button class="chip" aria-pressed="${S.filtroMinhas === k}" data-fm="${k}">${t} (${n})</button>`;
  }).join('');
  const l = S.pedidos.filter(p => S.filtroMinhas === 'todas' || p.st === S.filtroMinhas);
  $('m-lista').innerHTML = l.length ? l.map(cardPedido).join('') :
    `<div class="panel empty"><h3>Nenhuma solicitação aqui</h3><p class="muted">Encontre uma máquina e faça sua primeira reserva.</p><button class="btn primary" data-go="inicio">Buscar máquinas</button></div>`;
}

async function cancelar(id) {
  const p = S.pedidos.find(x => x.idLocal === id);
  if (!p) return;
  const ok = await confirmar('Cancelar solicitação?', `${p.nome}, de ${br(p.inicio)} a ${br(p.fim)}. Esta ação não pode ser desfeita.`, 'Cancelar solicitação');
  if (!ok) return;
  p.st = 'cancelada';
  registrar(`Solicitação cancelada: ${p.nome}`);
  salvar();
  atualizarTudo();
  toast('Solicitação cancelada.');
}

/* ---------- Anunciar ---------- */
let fotoAnuncio = null;
function reduzirFoto(arquivo) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 900, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(arquivo);
  });
}

async function escolherFoto(e) {
  const f = e.target.files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { $('a-err').textContent = 'Escolha um arquivo de imagem.'; return; }
  try {
    fotoAnuncio = await reduzirFoto(f);
    $('a-prev').src = fotoAnuncio; $('a-prev').hidden = false; $('a-ph').hidden = true;
  } catch { $('a-err').textContent = 'Não foi possível ler esta imagem.'; }
}

function publicar(e) {
  e.preventDefault();
  const nome = $('a-nome').value.trim(), cidade = $('a-cidade').value.trim(), diaria = Number($('a-diaria').value);
  const msg = !nome ? 'Escreva o nome da máquina.' : !(diaria > 0) ? 'Informe o valor da diária.' : !cidade ? 'Escreva a cidade.' : '';
  $('a-err').textContent = msg;
  if (msg) return;
  const a = { idLocal: 'a' + Date.now().toString(36), nome, tipo: $('a-tipo').value, cidade, diaria, desc: $('a-desc').value.trim(), foto: fotoAnuncio, st: 'pend', criadoEm: Date.now() };
  S.anuncios.unshift(a);
  registrar(`Anúncio criado: ${nome}`);
  if (!salvar()) {
    a.foto = null;
    salvar();
    toast('Memória do aparelho cheia: anúncio salvo sem a foto.', 'alert');
  } else {
    toast(offline() ? 'Anúncio salvo. Será publicado quando houver sinal.' : 'Anúncio salvo. Ele já aparece na busca.', offline() ? 'wifi-off' : 'check');
  }
  $('f-anuncio').reset(); fotoAnuncio = null; $('a-prev').hidden = true; $('a-ph').hidden = false;
  renderAnuncios();
  painel();
  if (!offline()) sincronizar();
}

function renderAnuncios() {
  $('a-lista').innerHTML = S.anuncios.length ? S.anuncios.map(a => `<article class="req">
    ${a.foto ? `<img src="${a.foto}" alt="">` : `<div class="ph ph-mini">${icon('camera')}</div>`}
    <div><h3>${esc(a.nome)}</h3><p class="muted">${esc(a.tipo)} · ${esc(a.cidade)} · ${brl(a.diaria)} / dia</p>
    <p>${a.st === 'ok' ? `<span class="st ok">${icon('check', 'sm')}Publicado</span> <span class="prot">${a.protocolo}</span>` : `<span class="st pend">${icon('alert', 'sm')}Aguardando sinal</span>`}</p></div>
    <button class="btn ghost sm" data-del-ad="${a.idLocal}">Remover</button></article>`).join('') :
    '<div class="panel"><p class="muted" style="margin:0">Você ainda não anunciou máquinas.</p></div>';
}

async function removerAnuncio(id) {
  const a = S.anuncios.find(x => x.idLocal === id);
  if (!a || !(await confirmar('Remover anúncio?', `${a.nome} deixa de aparecer na busca.`, 'Remover'))) return;
  S.anuncios = S.anuncios.filter(x => x.idLocal !== id);
  salvar(); renderAnuncios(); painel();
  toast('Anúncio removido.');
}

/* ---------- Geral ---------- */
function atualizarTudo() {
  atualizarRede();
  painel();
  if (!$('v-inicio').hidden) lista();
  if (!$('v-conf').hidden) pintarConf();
  if (!$('v-minhas').hidden) renderMinhas();
  if (!$('v-sync').hidden) renderSync();
  if (!$('v-anunciar').hidden) renderAnuncios();
}

function entrar(destino, visitante = false) {
  const nome = visitante ? 'Visitante' : $('u-nome').value.trim();
  if (!nome) { $('login-err').textContent = 'Escreva seu nome ou entre como visitante.'; $('u-nome').focus(); return; }
  $('login-err').textContent = '';
  S.user = { nome, tel: visitante ? '' : $('u-tel').value.trim() };
  store.set('user', S.user);
  painel();
  go(destino);
}

document.addEventListener('click', e => {
  const t = e.target;
  let b;
  if ((b = t.closest('[data-go]'))) { e.preventDefault(); return go(b.dataset.go); }
  if ((b = t.closest('[data-det]'))) return detalhe(b.dataset.det);
  if ((b = t.closest('[data-res]'))) return abrirReserva(b.dataset.res);
  if ((b = t.closest('[data-tipo]'))) { S.tipo = b.dataset.tipo; chips(); return lista(); }
  if (t.closest('[data-clear]')) return limparFiltros();
  if ((b = t.closest('[data-cancel]'))) return cancelar(b.dataset.cancel);
  if ((b = t.closest('[data-del-ad]'))) return removerAnuncio(b.dataset.delAd);
  if ((b = t.closest('[data-fm]'))) { S.filtroMinhas = b.dataset.fm; return renderMinhas(); }
  if ((b = t.closest('[data-dur]'))) {
    const ini = $('ini').value || somaDias(hojeISO(), 1);
    $('ini').value = ini; $('fim').value = somaDias(ini, +b.dataset.dur - 1);
    return calcular();
  }
  if ((b = t.closest('[data-thumb]'))) {
    $('d-foto').src = b.dataset.thumb;
    document.querySelectorAll('[data-thumb]').forEach(x => x.setAttribute('aria-pressed', x === b));
  }
});

document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.hasAttribute('data-fallback')) {
    const ph = document.createElement('div');
    ph.className = 'ph' + (img.classList.contains('mini') || img.closest('.req') ? ' ph-mini' : '');
    ph.innerHTML = icon('camera');
    img.replaceWith(ph);
  }
}, true);

$('f-login').addEventListener('submit', e => { e.preventDefault(); entrar(e.submitter?.dataset.dest || 'inicio'); });
$('b-visitante').onclick = () => entrar('inicio', true);
$('f-busca').addEventListener('submit', e => { e.preventDefault(); lista(); $('count').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
['q', 'loc', 'dist', 'solo', 'cult', 'ord'].forEach(id => $(id).addEventListener('input', lista));
$('b-filtros').onclick = () => { const f = $('filtros'); const open = f.classList.toggle('open'); $('b-filtros').setAttribute('aria-expanded', open); };
$('b-reservar').onclick = () => abrirReserva();
$('ini').addEventListener('input', calcular);
$('fim').addEventListener('input', calcular);
$('f-reserva').addEventListener('submit', criarPedido);
$('a-foto').addEventListener('change', escolherFoto);
$('f-anuncio').addEventListener('submit', publicar);
$('b-sync').onclick = () => sincronizar(true);
$('b-reset').onclick = async () => {
  if (!(await confirmar('Apagar dados deste aparelho?', 'Usuário, solicitações e anúncios salvos aqui serão removidos. Esta ação não pode ser desfeita.', 'Apagar'))) return;
  store.limpar();
  location.hash = '';
  location.reload();
};
$('sim-off').onchange = e => {
  S.simOff = e.target.checked;
  store.set('simOff', S.simOff);
  registrar(S.simOff ? 'Modo sem sinal ativado (simulação).' : 'Sinal restabelecido (simulação).');
  atualizarTudo();
  if (!offline()) sincronizar();
};
addEventListener('online', () => { registrar('Conexão restabelecida.'); atualizarTudo(); sincronizar(); });
addEventListener('offline', () => { registrar('Conexão perdida.'); atualizarTudo(); });
addEventListener('hashchange', () => { const v = location.hash.slice(1); if (VIEWS.includes(v) && $('v-' + v).hidden) go(v); });
setInterval(() => { if (!offline() && S.pedidos.some(p => p.st === 'pend')) sincronizar(); }, 30000);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

(async function iniciar() {
  S.pedidos.forEach(p => { if (p.st === 'env') p.st = 'pend'; });
  await carregarCatalogo();
  chips();
  atualizarRede();
  painel();
  const h = location.hash.slice(1);
  const inicial = !S.user ? 'acesso' : VIEWS.includes(h) && !['detalhe', 'reserva', 'conf'].includes(h) ? h : 'inicio';
  if (S.user) $('u-nome').value = S.user.nome === 'Visitante' ? '' : S.user.nome;
  go(inicial);
  if (!offline()) sincronizar();
})();
