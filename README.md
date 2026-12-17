# AgroRent

**A máquina certa, na hora da safra.**

Marketplace offline-first de aluguel de máquinas agrícolas, feito para a atividade prática de Interação Humano-Computador (IHC) aplicada ao agronegócio, Tema B (estresse climático e risco na janela de plantio, Embrapa / MAPA – Zarc).

**Acesse:** https://agrorent-ihc.vercel.app

## O que funciona

| Funcionalidade | Como funciona |
| --- | --- |
| Acesso rápido | Nome e celular opcional, sem senha. Escolha entre alugar ou anunciar. Opção de entrar como visitante. |
| Painel inicial | Solicitações enviadas, aguardando sinal e anúncios; alerta quando há algo parado por falta de sinal. |
| Busca e filtros | Texto, cidade, tipo de máquina, distância, solo, cultura e ordenação (distância, preço, avaliação). |
| Detalhes | Foto real (galeria quando há mais de uma), proprietário, condições de uso e datas ocupadas. |
| Reserva em até 3 toques | Buscar → Reservar → Confirmar. Datas sugeridas na próxima janela livre, durações rápidas, total calculado na hora e bloqueio de datas ocupadas. |
| Envio ao servidor | `POST /api/sync` valida cada reserva (máquina, datas, conflito, valor) e devolve um protocolo. |
| Modo sem sinal | A solicitação fica salva no aparelho e é enviada sozinha quando a conexão volta (evento `online`, botão "Enviar agora" ou nova tentativa a cada 30 s). Há uma chave "Simular sem sinal" para demonstrar. |
| App instalável (PWA) | Service worker guarda telas, catálogo e fotos para abrir mesmo sem internet. |
| Anunciar máquina | Formulário com foto (reduzida no aparelho), aparece na busca na hora e é publicado no servidor quando houver sinal. |
| Minhas solicitações | Lista com filtro por situação, protocolo, motivo de recusa e cancelamento com confirmação. |
| Sincronização | Estado da conexão, fila de envio, última sincronização e histórico. |

## Tecnologias

- HTML, CSS e JavaScript puros, sem framework e sem etapa de build.
- Funções serverless da Vercel em Node.js (`api/machines.js` e `api/sync.js`).
- `localStorage` como banco local do aparelho e Service Worker para o modo offline.

## Estrutura

```
index.html            telas do app
css/style.css         identidade visual e layout responsivo
js/app.js             lógica: busca, reserva, fila offline, sincronização
sw.js                 service worker (cache offline)
manifest.webmanifest  instalação como app
data/catalog.json     catálogo de máquinas (usado pelo app e pela API)
api/                  API serverless (catálogo e sincronização)
assets/images/        logomarca (SVG) e fotos das máquinas
creditos.html         autoria e licença de cada foto
```

## Rodar localmente

Requer Node.js 18 ou superior.

```
npm run dev
```

Abra http://localhost:3000.

## Limitações conhecidas

- As máquinas, preços e proprietários são fictícios. As fotos ilustram o tipo de máquina.
- O servidor valida e emite protocolos, mas não guarda as reservas: o histórico fica no aparelho de quem usa. Não há pagamento nem conta com senha.
- Não há tela do proprietário para aceitar ou recusar pedidos.

## Créditos

Fotos do Wikimedia Commons (domínio público e Creative Commons), listadas em `creditos.html`. Logomarca e ícones criados para o projeto.
