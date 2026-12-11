/* Venda direta TATI · página da peça, carrinho em 3 etapas e página do pedido. Sem biblioteca.
   Preço, saldo e frete valem só como vieram do servidor da loja; o pagamento só é confirmado pelo Mercado Pago. */
(() => {
  'use strict';
  const script = document.currentScript;
  const BASE = new URL('./', script.src);            // .../catalogo/loja/
  const K_CART = 'tati_carrinho_v1', K_TESTE = 'tati_loja_teste', K_PEDIDOS = 'tati_pedidos_v1';
  const K_WHATS = 'tati_whats_v1', K_CHECK = 'tati_checkout_v1', K_IDEM = 'tati_idem_v1', K_CEP = 'tati_cep_v1';
  const MAX_ITEM = 10;
  const qs = new URLSearchParams(location.search);

  // ---------- utilidades ----------
  const brl = c => (Number(c || 0) / 100).toLocaleString('pt-BR', {style: 'currency', currency: 'BRL'});
  const descontoUnitario = (preco, pct) => Math.floor((preco * Math.round(pct * 100) + 5000) / 10000);   // igual ao servidor, em inteiros (pct com até 2 casas)
  const nomeForma = forma => forma === 'pix' ? 'Pix' : 'Cartão';
  const ESTOQUE_BAIXO = 3;   // mostra "Restam N" e o selo "Últimas unidades" quando o saldo real é de 1 a 3
  const parcelasTexto = n => (n || 1) > 1 ? `até ${n}x` : '1x';
  const retiradaTitulo = cidade => `Retirada grátis${cidade ? ' em ' + cidade : ''}`;
  const retiradaFrase = 'Após o pagamento, combinamos o local e o horário pelo WhatsApp.';
  const textoCombinar = cidade => `${retiradaTitulo(cidade)}. ${retiradaFrase}`;
  const celularBR = t => /^[1-9][1-9]9\d{8}$/.test(String(t || '').replace(/\D/g, ''));   // DDD + 9 + 8 dígitos (WhatsApp)
  const rotuloContato = url => /instagram\.com/.test(url) ? 'Falar no Instagram' : /wa\.me|whatsapp\.com/.test(url) ? 'Falar no WhatsApp' : 'Falar com a Tati';
  function el(tag, attrs, ...filhos) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f !== null && f !== undefined && f !== false) n.append(f);
    return n;
  }
  const ler = (k, padrao, loja = localStorage) => { try { const v = JSON.parse(loja.getItem(k)); return v ?? padrao; } catch { return padrao; } };
  const gravar = (k, v, loja = localStorage) => { try { loja.setItem(k, JSON.stringify(v)); } catch { /* navegador sem espaço */ } };
  const apagar = (k, loja = localStorage) => { try { loja.removeItem(k); } catch { /* */ } };
  const so = t => String(t || '').replace(/\D/g, '');
  const mascaraCep = t => { const n = so(t).slice(0, 8); return n.length > 5 ? n.slice(0, 5) + '-' + n.slice(5) : n; };
  const mascaraCpf = t => { const n = so(t).slice(0, 11);
    return n.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2'); };
  const mascaraTel = t => { const n = so(t).slice(0, 11);
    if (n.length <= 2) return n ? '(' + n : '';
    const corpo = n.slice(2), meio = corpo.length > 8 ? 5 : 4;
    return `(${n.slice(0, 2)}) ` + (corpo.length > meio ? corpo.slice(0, meio) + '-' + corpo.slice(meio) : corpo); };
  const dias = n => `${n} dia${n === 1 ? '' : 's'} út${n === 1 ? 'il' : 'eis'}`;
  const hora = iso => { try { return new Date(iso).toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}); } catch { return ''; } };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));

  // chave de teste: chega pelo link de teste e fica só neste navegador
  if (qs.get('teste')) {
    try { localStorage.setItem(K_TESTE, qs.get('teste')); } catch { /* */ }
    qs.delete('teste');
    history.replaceState(null, '', location.pathname + (qs.toString() ? '?' + qs : '') + location.hash);
  }
  const chave = (() => { try { return localStorage.getItem(K_TESTE) || ''; } catch { return ''; } })();

  let CFG = null;
  async function carregarConfig() {
    const r = await fetch(new URL('config.json?v=' + Date.now(), BASE), {cache: 'no-store'});
    if (!r.ok) throw new Error('config');
    CFG = await r.json();
    return CFG;
  }
  const habilitado = () => !!(CFG && CFG.api && CFG.mercadopago && (CFG.modo === 'ativo' || (CFG.modo === 'teste' && chave)));

  async function api(caminho, corpo) {
    const op = {method: corpo ? 'POST' : 'GET', headers: {}, cache: 'no-store', credentials: 'omit'};
    if (chave) op.headers['X-Loja-Teste'] = chave;
    if (corpo) { op.headers['Content-Type'] = 'application/json'; op.body = JSON.stringify(corpo); }
    let r;
    try { r = await fetch(CFG.api + caminho, op); } catch { throw {erro: 'Sem conexão com a loja agora.', rede: true}; }
    let dados = {};
    try { dados = await r.json(); } catch { /* resposta vazia */ }
    if (!r.ok) throw Object.assign({status: r.status, rede: r.status >= 500}, dados, {erro: dados.erro || 'Algo deu errado. Tente de novo.'});
    return dados;
  }

  const carrinho = () => ler(K_CART, []).filter(i => i && i.peca && i.variacao && Number.isInteger(i.quantidade) && i.quantidade > 0);
  const totalPecas = c => c.reduce((s, i) => s + i.quantidade, 0);
  const chaveItem = i => JSON.stringify([i.peca, i.variacao, i.opcoes?.letra || '', i.opcoes?.corrente || '']);
  const descricaoItem = i => i.opcoes_texto || (i.opcoes?.letra && i.opcoes?.corrente
    ? `Letra ${i.opcoes.letra} · ${i.opcoes.corrente}` : i.cor);
  const itensApi = c => c.map(i => ({peca: i.peca, variacao: i.variacao, quantidade: i.quantidade,
    ...(i.opcoes?.letra && i.opcoes?.corrente ? {opcoes: i.opcoes} : {})}));
  const gruposColar = v => ['letra', 'corrente'].map(chave => v?.opcoes?.find(g => g.chave === chave));
  const opcoesDisponiveis = (v, escolhas) => Boolean(v?.disponivel) && gruposColar(v).every(g =>
    g?.itens.some(i => i.valor === escolhas?.[g.chave] && i.disponivel));
  function salvarCarrinho(c) { gravar(K_CART, c); contarCarrinho(); }
  function contarCarrinho() {
    const n = totalPecas(carrinho());
    document.querySelectorAll('[data-lj-carrinho]').forEach(a => { a.textContent = n ? `Carrinho (${n})` : 'Carrinho'; });
  }

  // ---------- página da peça ----------
  async function paginaPeca(sku) {
    const marcadas = [...document.querySelectorAll('.acoes[data-requer-opcoes]')];
    function indisponivel(blocos = marcadas) {
      blocos.forEach(acoes => {
        acoes.querySelector('.lj-opcoes-erro')?.remove();
        acoes.append(el('p', {class: 'lj-opcoes-erro lj-status', role: 'status'},
          'Não foi possível conferir as opções. ',
          el('button', {type: 'button', class: 'lj-link', onclick: () => location.reload()}, 'Tentar de novo')));
      });
    }
    try { await carregarConfig(); } catch { indisponivel(); return; }
    if (!habilitado()) return;
    let info;
    try { info = await api('/loja/v1/catalogo?pecas=' + encodeURIComponent(sku)); } catch { indisponivel(); return; }
    if (!info.aberta || !info.pecas?.[sku]) { indisponivel(); return; }
    const vars = info.pecas[sku].variacoes || {};
    const nav = document.querySelector('.cab nav');
    if (nav && !nav.querySelector('[data-lj-carrinho]')) nav.append(el('a', {href: new URL('carrinho/', BASE).href, 'data-lj-carrinho': true}, 'Carrinho'));
    contarCarrinho();
    const titulo = (document.querySelector('.info h1') || {}).textContent || sku;
    document.querySelectorAll('.acoes[data-v]').forEach(acoes => {
      const id = acoes.dataset.v, v = vars[id];
      const comOpcoes = !!v?.opcoes?.length || acoes.hasAttribute('data-requer-opcoes');
      if (comOpcoes && !gruposColar(v).every(g => Array.isArray(g?.itens))) {
        indisponivel([acoes]); return;
      }
      if (!v) return;
      const estoque = document.querySelector(`.estoque[data-v="${CSS.escape(id)}"]`);
      const estava = !!estoque && !estoque.hasAttribute('data-esgotado');
      const preco = document.querySelector(`.preco[data-v="${CSS.escape(id)}"]`);
      const disp = Math.max(0, Number(v.disponivel) || 0);
      if (preco && v.preco) desenharPreco(preco, v, info, comOpcoes ? 0 : disp);
      [...acoes.children].forEach(c => { c.hidden = true; });
      if (comOpcoes) {
        if (estoque) estoque.textContent = '';
        acoes.append(blocoOpcoesColar(sku, id, v, titulo.trim(), info.envio !== false));
        return;
      }
      acoes.append(blocoCompra(sku, id, v, titulo.trim(), estava, estoque, info.envio !== false, info.estoque_baixo || ESTOQUE_BAIXO));
    });
  }

  // Bloco de preço: Pix em destaque e cartão, sem prazo; "de" riscado só nas peças com "preço anterior" real (v.anterior). A campanha (info.campanha, só enquanto vale) é
  // um EXTRA: selo + contador, e só com saldo real baixo. Nada disso muda o que o checkout cobra.
  function desenharPreco(preco, v, info, disp) {
    const pct = info.desconto_pix || 0, parc = parcelasTexto(info.parcelas_max);
    const camp = info.campanha && info.campanha.fim_ms ? info.campanha : null;
    const desvio = camp ? camp.agora_ms - Date.now() : 0;                   // relógio do servidor, não o do aparelho
    const restante = () => camp ? camp.fim_ms - (Date.now() + desvio) : 0;
    const emCampanha = !!camp && restante() > 0;
    const pix = v.preco - descontoUnitario(v.preco, pct);
    const de = Number(v.anterior) > v.preco ? Number(v.anterior) : 0;      // "de" só se a peça tem preço anterior real (campo da ficha) maior que o cartão
    const baixo = disp >= 1 && disp <= (info.estoque_baixo || ESTOQUE_BAIXO);
    const fim = emCampanha ? new Date(camp.fim_ms - 60000) : null;           // fim_ms é o fim do minuto cadastrado
    const dia = fim ? fim.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo'}) : '';
    const contador = el('span', {class: 'lj-contador', 'aria-hidden': 'true'});
    const faltam = () => {
      let t = Math.max(0, Math.floor(restante() / 1000));
      const d = Math.floor(t / 86400); t %= 86400;
      const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), sg = t % 60, dois = n => String(n).padStart(2, '0');
      return `Faltam ${d > 0 ? d + 'd ' : ''}${dois(h)}h ${dois(m)}min ${dois(sg)}s`;
    };
    const selos = [
      ...(emCampanha && baixo ? [el('span', {class: 'lj-promo'}, camp.texto)] : []),
      ...(baixo ? [el('span', {class: 'lj-ultimas'}, 'Últimas unidades')] : [])];
    preco.setAttribute('aria-live', 'off');
    preco.replaceChildren(
      ...(selos.length ? [el('span', {class: 'lj-selos'}, ...selos)] : []),
      ...(de > v.preco && !(pct > 0) ? [el('span', {class: 'lj-de'}, 'de ', el('s', {}, brl(de)), ' por')] : []),
      ...(pct > 0
        ? [el('span', {class: 'lj-preco-pix'}, el('span', {class: 'lj-pix-valor'}, brl(pix)), el('span', {class: 'lj-preco-sufixo'}, 'no Pix')),
           el('span', {class: 'lj-off'}, `${String(pct).replace('.', ',')}% de desconto no Pix`),
           el('span', {class: 'lj-preco-cartao'}, ...(de > v.preco ? [el('span', {class: 'lj-de'}, 'de ', el('s', {}, brl(de)), ' por ')] : []),
             el('b', {}, brl(v.preco)), ` no cartão em ${parc}`)]
        : [el('span', {class: 'lj-preco-valor'}, brl(v.preco)), el('span', {class: 'lj-preco-cond'}, `no Pix ou no cartão em ${parc}`)]),
      ...(emCampanha && baixo ? [contador] : []));
    if (emCampanha && baixo) {
      const marca = setInterval(() => {
        if (!document.contains(preco)) return clearInterval(marca);
        if (restante() <= 0) { clearInterval(marca); desenharPreco(preco, v, {...info, campanha: null}, disp); return; }   // acabou: some sozinho
        contador.textContent = faltam();
      }, 1000);
      contador.textContent = faltam();
    }
  }

  function blocoOpcoesColar(sku, id, v, titulo, envio) {
    const [letras, correntes] = gruposColar(v);
    const opcoes = {};
    const galeria = document.querySelector(`.galeria[data-v="${CSS.escape(id)}"]`);
    const foto = galeria?.querySelector('.trilho img');
    if (foto) {
      galeria.append(el('p', {class: 'lj-foto-colar'}, 'Foto geral do colar'));
    } else if (galeria) {
      const trilho = galeria.querySelector('.trilho');
      trilho?.replaceChildren(el('p', {class: 'lj-foto-colar lj-foto-vazia'}, 'Foto indisponível'));
      const contador = galeria.querySelector('.contador');
      if (contador) contador.hidden = true;
    }
    const status = el('p', {class: 'lj-status', role: 'status'});
    const ajuda = el('p', {class: 'lj-opcao-ajuda', role: 'status'}, 'Escolha a letra e a corrente');
    const selo = el('p', {class: 'lj-selos', hidden: true}, el('span', {class: 'lj-ultimas'}, 'Últimas unidades'));
    const add = el('button', {type: 'button', class: 'comprar', disabled: true}, 'Adicionar ao carrinho');
    const linha = () => ({peca: sku, variacao: id, quantidade: 1, titulo, cor: v.cor || '', preco: v.preco,
      opcoes: {...opcoes}, foto: foto?.src || '', pagina: location.href.split('#')[0] + '#' + id});
    const frete = envio ? blocoFrete(() => [linha()]) : null;
    if (frete) frete.hidden = true;
    const disponivel = () => opcoesDisponiveis(v, opcoes);
    const itemSelecionado = (g) => g.itens.find(i => i.valor === opcoes[g.chave]);
    function atualizar() {
      const pronta = disponivel();
      const noCarrinho = pronta && carrinho().find(i => chaveItem(i) === chaveItem(linha()));
      add.disabled = !pronta || noCarrinho?.quantidade >= MAX_ITEM;
      ajuda.textContent = pronta ? (add.disabled ? 'Limite por combinação atingido no carrinho.' : '')
        : (opcoes.letra ? 'Escolha a corrente' : 'Escolha a letra e a corrente');
      selo.hidden = !(pronta && (itemSelecionado(letras).ultimas || itemSelecionado(correntes).ultimas));
      if (frete) frete.hidden = !pronta;
    }
    function grupo(g, itens, horizontal) {
      return el('fieldset', {class: 'lj-escolha'},
        el('legend', {}, g.nome),
        el('div', {class: horizontal ? 'lj-grade-letras' : 'lj-grade-correntes'},
          itens.map(({valor, disponivel: temSaldo}) => {
            const texto = horizontal ? valor : `${valor} (vai até ${valor === '40 cm' ? '45 cm' : '50 cm'})`;
            const input = el('input', {type: 'radio', name: `lj-${id}-${g.chave}`, value: valor, disabled: !temSaldo,
              'aria-label': horizontal ? `Letra ${valor}${temSaldo ? '' : ', esgotada'}`
                : texto + (temSaldo ? '' : ', esgotada')});
            input.addEventListener('change', () => {
              opcoes[g.chave] = valor;
              status.replaceChildren();
              if (frete) frete.open = false;
              atualizar();
            });
            return el('label', {class: 'lj-opcao'}, input,
              el('span', {}, texto, !horizontal && !temSaldo ? el('small', {}, 'Esgotada') : null));
          })));
    }
    add.addEventListener('click', () => {
      if (!disponivel()) return;
      const c = carrinho(), nova = linha();
      const existente = c.find(i => chaveItem(i) === chaveItem(nova));
      if (existente?.quantidade >= MAX_ITEM) return;
      if (existente) existente.quantidade++;
      else c.push(nova);
      salvarCarrinho(c);
      status.replaceChildren(el('span', {class: 'lj-ok'}, 'Adicionado ao carrinho · ',
        el('a', {href: new URL('carrinho/', BASE).href}, `Ver carrinho (${totalPecas(c)})`)));
      atualizar();
    });
    const alfabeto = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(valor =>
      letras.itens.find(i => i.valor === valor) || {valor, disponivel: false});
    const tamanhos = ['40 cm', '45 cm'].map(valor =>
      correntes.itens.find(i => i.valor === valor) || {valor, disponivel: false});
    const temLetraEsgotada = alfabeto.some(i => !i.disponivel);
    const contato = CFG.atendimento || 'https://www.instagram.com/tatisemijoiasrp/';
    return el('div', {class: 'lj-compra lj-colar'}, grupo(letras, alfabeto, true),
      temLetraEsgotada ? el('p', {class: 'lj-opcao-ajuda'}, 'Letras riscadas estão esgotadas. ',
        el('a', {class: 'lj-link', href: contato, target: '_blank', rel: 'noopener'}, 'Avise-me quando chegar'),
        ' · peça o aviso no nosso atendimento.') : null,
      grupo(correntes, tamanhos, false), selo, ajuda, add, status, frete);
  }

  function blocoCompra(sku, id, v, titulo, estava, estoque, envio = true, limiteBaixo = ESTOQUE_BAIXO) {
    const status = el('p', {class: 'lj-status', role: 'status', 'aria-live': 'polite'});
    const disp = Math.max(0, Number(v.disponivel) || 0);
    if (estoque) {
      if (disp <= 0) { estoque.textContent = 'Esgotado nesta cor'; estoque.setAttribute('data-esgotado', ''); }
      else { estoque.textContent = disp === 1 ? 'Peça única' : disp <= (limiteBaixo || ESTOQUE_BAIXO) ? `Restam ${disp} unidades` : 'Em estoque'; estoque.removeAttribute('data-esgotado'); }
    }
    if (disp <= 0) {
      if (estava) status.textContent = 'A última unidade está reservada em outra compra. Volte em alguns minutos.';
      return el('div', {class: 'lj-compra'}, el('button', {type: 'button', class: 'comprar', disabled: true, 'aria-disabled': 'true'}, 'Esgotada nesta cor'), status);
    }
    const noCarrinho = () => (carrinho().find(i => i.variacao === id && i.peca === sku) || {}).quantidade || 0;
    const limite = () => Math.max(0, Math.min(disp, MAX_ITEM) - noCarrinho());
    let qtd = 1;
    const saida = el('output', {'aria-live': 'polite'}, '1');
    const menos = el('button', {type: 'button', 'aria-label': 'Diminuir quantidade'}, '−');
    const mais = el('button', {type: 'button', 'aria-label': 'Aumentar quantidade'}, '+');
    const add = el('button', {type: 'button', class: 'comprar'}, 'Adicionar ao carrinho');
    const atualizar = () => {
      const lim = limite();
      qtd = Math.max(1, Math.min(qtd, Math.max(lim, 1)));
      saida.textContent = String(qtd);
      menos.disabled = qtd <= 1; mais.disabled = qtd >= lim;
      add.disabled = lim <= 0;
      if (lim <= 0) add.textContent = 'Todas as unidades estão no carrinho';
    };
    menos.addEventListener('click', () => { qtd--; atualizar(); });
    mais.addEventListener('click', () => { qtd++; atualizar(); });
    add.addEventListener('click', () => {
      if (limite() < qtd) { atualizar(); return; }
      const c = carrinho();
      const foto = document.querySelector(`.galeria[data-v="${CSS.escape(id)}"] img`);
      const item = c.find(i => i.variacao === id && i.peca === sku);
      if (item) item.quantidade += qtd;
      else c.push({peca: sku, variacao: id, quantidade: qtd, titulo, cor: v.cor || '', preco: v.preco,
                   foto: foto ? foto.src : '', pagina: location.href.split('#')[0] + '#' + id});
      salvarCarrinho(c);
      status.replaceChildren(el('span', {class: 'lj-ok'}, 'Adicionado ao carrinho · ',
        el('a', {href: new URL('carrinho/', BASE).href}, `Ver carrinho (${totalPecas(c)})`)));
      qtd = 1; atualizar();
    });
    atualizar();
    return el('div', {class: 'lj-compra'},
      el('div', {class: 'lj-linha'}, el('div', {class: 'lj-qtd', role: 'group', 'aria-label': 'Quantidade'}, menos, saida, mais), add),
      el('p', {class: 'lj-seguro'}, 'Pagamento seguro pelo Mercado Pago'),
      status, envio ? blocoFrete(() => [{peca: sku, variacao: id, quantidade: qtd + noCarrinho()}]) : null);
  }

  function blocoFrete(itens) {
    const entrada = el('input', {type: 'text', inputmode: 'numeric', autocomplete: 'postal-code', placeholder: '00000-000',
                                 'aria-label': 'CEP', maxlength: '9', value: mascaraCep(ler(K_CEP, ''))});
    entrada.addEventListener('input', () => { entrada.value = mascaraCep(entrada.value); });
    const lista = el('ul', {class: 'lj-opcoes', 'aria-live': 'polite'});
    const msg = el('p', {class: 'lj-status', role: 'status'});
    const nota = el('p', {class: 'ajuda', hidden: true});
    async function calcular(ev) {
      if (ev) ev.preventDefault();
      const cep = so(entrada.value);
      lista.replaceChildren(); nota.hidden = true;
      if (cep.length !== 8) { msg.textContent = 'Confira o CEP: são 8 números.'; entrada.focus(); return; }
      msg.textContent = 'Calculando…';
      try {
        const linhas = itens();
        const r = await api('/loja/v1/frete', {cep, pecas: totalPecas(linhas), itens: itensApi(linhas)});
        gravar(K_CEP, cep);
        msg.textContent = '';
        lista.replaceChildren(...r.opcoes.map(o => el('li', {}, el('b', {}, o.rotulo || o.servico), ` · ${brl(o.preco)} · chega em até ${dias(o.prazo_dias)}`)));
        nota.textContent = `Prazo já inclui ${dias(r.preparacao_dias)} de preparação. Valor conferido de novo no carrinho.`;
        nota.hidden = false;
      } catch (e) {
        if (e.esgotado) msg.textContent = e.erro;
        else if (e.rede || e.status === 409) {
          msg.replaceChildren(CFG.retirada_ativa ? 'Entrega indisponível. Você pode escolher a retirada grátis. '
            : 'Não conseguimos calcular o frete agora. Tente de novo ou siga para o carrinho. ',
            el('button', {type: 'button', class: 'lj-link', onclick: () => calcular()}, 'Tentar de novo'));
        } else msg.textContent = e.erro;
      }
    }
    const form = el('form', {class: 'lj-cep', novalidate: true, onsubmit: calcular}, entrada,
                    el('button', {type: 'submit', class: 'comprar comprar--sec'}, 'Calcular'));
    return el('details', {class: 'lj-frete'}, el('summary', {}, 'Calcular frete'),
              el('div', {class: 'corpo'}, form, msg, lista, nota));
  }

  // ---------- carrinho ----------
  const E = {passo: 1, cotacao: null, servico: '', forma: '', cli: {}, end: {}, aceite: false, erro: '', aviso: '', esgotados: new Set(),
             removido: null, enviando: false, erros: {}, travado: {cidade: true}};

  function pausada(main) {
    main.replaceChildren(el('div', {class: 'lj-vazio'}, el('h1', {class: 'lj-titulo'}, 'Compras pausadas'),
      el('p', {class: 'lj-frase'}, 'Estamos atualizando a loja. Volte em instantes.'),
      el('a', {class: 'comprar', href: new URL('../', BASE).href}, 'Ver catálogo')));
  }

  async function paginaCarrinho() {
    const main = document.getElementById('lj-app');
    contarCarrinho();
    try { await carregarConfig(); } catch { pausada(main); return; }
    if (!habilitado()) { pausada(main); return; }
    Object.assign(E, ler(K_CHECK, {}, sessionStorage));
    E.esgotados = new Set(); E.erros = {}; E.travado = {cidade: true};
    if (E.passo > 1 && !carrinho().length) E.passo = 1;
    await conferirDisponibilidade();
    if (!['pix', 'cartao'].includes(E.forma)) E.forma = CFG.desconto_pix > 0 ? 'pix' : '';
    if (E.passo >= 2 && E.end.cep && !retirada()) await cotar(E.end.cep, true);
    render();
    document.addEventListener('focusin', ev => { if (ev.target.matches('input:not([type=radio]):not([type=checkbox])')) document.body.setAttribute('data-teclado', ''); });
    document.addEventListener('focusout', () => document.body.removeAttribute('data-teclado'));
  }

  function salvarRascunho() {
    gravar(K_CHECK, {passo: E.passo, servico: E.servico, forma: E.forma, cli: E.cli, end: E.end, cotacao: E.cotacao}, sessionStorage);
  }

  async function conferirDisponibilidade() {
    const c = carrinho();
    if (!c.length) return;
    const pecas = [...new Set(c.map(i => i.peca))];
    let r;
    try { r = await api('/loja/v1/catalogo?pecas=' + encodeURIComponent(pecas.join(','))); } catch { return; }
    if (!r.aberta) return;
    CFG.desconto_pix = r.desconto_pix || 0;
    CFG.parcelas_max = r.parcelas_max || 1;
    CFG.retirada = r.retirada;
    CFG.envio = r.envio !== false;
    if (CFG.retirada && !CFG.envio) E.servico = 'RETIRADA';
    let mudou = false;
    E.esgotados.clear();
    for (const i of c) {
      const v = ((r.pecas[i.peca] || {}).variacoes || {})[i.variacao];
      const comOpcoes = !!v?.opcoes?.length || !!i.opcoes?.letra || !!i.opcoes?.corrente;
      const disp = comOpcoes ? (opcoesDisponiveis(v, i.opcoes) ? MAX_ITEM : 0)
        : Math.max(0, Number(v?.disponivel) || 0);
      if (v && v.preco && v.preco !== i.preco) { i.preco = v.preco; mudou = true; }
      if (disp <= 0) E.esgotados.add(chaveItem(i));
      else if (i.quantidade > Math.min(disp, MAX_ITEM)) { i.quantidade = Math.min(disp, MAX_ITEM); mudou = true; E.aviso = 'Ajustamos a quantidade ao que temos em estoque.'; }
      i.limite = Math.min(disp, MAX_ITEM);
    }
    salvarCarrinho(c);
    if (mudou && !E.aviso) E.aviso = 'Um preço foi atualizado. Confira o total.';
  }

  const disponiveis = () => carrinho().filter(i => !E.esgotados.has(chaveItem(i)));
  async function voltarPorEstoque(e) {
    await conferirDisponibilidade();
    const linha = carrinho().find(i => i.variacao === e.variacao && (!e.peca || i.peca === e.peca)
      && (!e.opcoes || chaveItem(i) === chaveItem({...i, opcoes: e.opcoes})));
    if (linha) E.esgotados.add(chaveItem(linha));
    E.passo = 1;
    E.erro = e.erro;
  }
  const subtotal = () => disponiveis().reduce((s, i) => s + i.preco * i.quantidade, 0);
  const retirada = () => CFG.retirada && E.servico === 'RETIRADA';
  const combinar = () => retirada() && CFG.retirada.modo !== 'local';
  const opcaoFrete = () => retirada() ? {servico: 'RETIRADA', rotulo: 'Retirada', preco: 0}
    : E.cotacao?.opcoes.find(o => o.servico === E.servico);
  const desconto = (forma = E.forma) => forma === 'pix' ? disponiveis().reduce(
    (s, i) => s + descontoUnitario(i.preco, CFG.desconto_pix || 0) * i.quantidade, 0) : 0;
  const total = (forma = E.passo === 3 ? E.forma : 'cartao') => subtotal() + (opcaoFrete()?.preco || 0) - desconto(forma);

  async function cotar(cep, silencioso) {
    const anterior = opcaoFrete();
    try {
      E.cotacao = await api('/loja/v1/frete', {cep, pecas: Math.max(1, totalPecas(carrinho())), itens: itensApi(carrinho())});
      E.erros.cep = '';
      if (!E.cotacao.opcoes.some(o => o.servico === E.servico)) E.servico = (E.cotacao.opcoes[0] || {}).servico || '';
      const nova = opcaoFrete();
      if (anterior && nova && anterior.preco !== nova.preco) E.aviso = `O frete foi atualizado para ${brl(nova.preco)}.`;
    } catch (e) {
      E.cotacao = null;
      if (e.esgotado) await voltarPorEstoque(e);
      else if (!silencioso) E.erros.cep = CFG.retirada && (e.rede || e.status === 409)
        ? 'Entrega indisponível para este CEP. Você pode escolher a retirada grátis.' : e.erro;
    }
    salvarRascunho();
  }

  function passos(main) {
    const nomes = ['Carrinho', 'Entrega', 'Revisão'];
    main.append(el('ol', {class: 'lj-passos', 'aria-label': 'Etapas da compra'},
      nomes.map((n, i) => el('li', {'aria-current': E.passo === i + 1 ? 'step' : null}, el('span', {}, String(i + 1)), n))),
      el('p', {class: 'eyebrow lj-passo-movel'}, `Etapa ${E.passo} de 3 · ${nomes[E.passo - 1]}`));
  }

  function resumo(acao, extra) {
    const op = opcaoFrete();
    const n = totalPecas(disponiveis());
    return el('aside', {class: 'lj-resumo' + (E.passo === 3 ? '' : ' lj-resumo--etapa'), id: 'lj-resumo', 'aria-label': 'Resumo do pedido'},
      el('p', {class: 'eyebrow'}, 'Resumo'),
      el('dl', {}, el('dt', {}, `Peças (${n})`), el('dd', {}, brl(subtotal())),
         ...(E.passo === 3 && desconto() > 0 ? [el('dt', {}, 'Desconto no Pix'), el('dd', {}, '−' + brl(desconto()))] : []),
         el('dt', {}, retirada() ? 'Retirada' : op ? (op.rotulo || `Frete ${op.servico}`) : 'Frete'),
         el('dd', {}, retirada() ? 'Grátis' : op ? brl(op.preco) : 'na próxima etapa'),
         ...(E.passo !== 3 && desconto('pix') > 0
           ? [el('dt', {class: 'lj-total'}, 'Total no cartão'), el('dd', {class: 'lj-total'}, brl(total())),
              el('dt', {class: 'lj-total'}, `Total no Pix${op ? '' : ' (sem frete)'}`), el('dd', {class: 'lj-total'}, brl(total('pix')))]
           : [el('dt', {class: 'lj-total'}, 'Total'), el('dd', {class: 'lj-total'}, brl(total()))])),
      retirada() ? el('p', {class: 'ajuda'}, `Pronto para retirar em até ${dias(CFG.preparacao_dias || 1)} após o pagamento.`)
        : op ? el('p', {class: 'ajuda'}, `Chega em até ${dias(op.prazo_dias)} depois do pagamento.`) : null,
      E.passo === 3 && desconto() > 0 && !retirada() ? el('p', {class: 'ajuda'}, 'O desconto do Pix vale só para as peças, não para o frete.') : null,
      ...(extra || []),
      acao ? el('div', {class: 'lj-acao-principal'}, acao()) : null);
  }

  function barra(main, rotulo, fazer, desativado, classe) {
    main.setAttribute('data-barra', '');
    return el('div', {class: 'lj-barra'},
      el('button', {type: 'button', class: 'lj-total-btn', 'aria-controls': 'lj-resumo',
                    onclick: () => { const r = document.getElementById('lj-resumo'); r.classList.toggle('lj-resumo--etapa'); r.scrollIntoView({behavior: 'smooth'}); }},
         ...(E.passo !== 3 && desconto('pix') > 0
           ? [el('span', {class: 'lj-barra-linha'}, el('b', {}, brl(total())), ' no cartão ▴'), el('span', {class: 'lj-barra-linha'}, el('b', {}, brl(total('pix'))), ' no Pix')]
           : ['Total ', el('b', {}, brl(total())), E.passo === 3 && E.forma ? ' · ' + nomeForma(E.forma) : '', ' ▴'])),
      el('button', {type: 'button', class: classe || 'comprar', 'aria-disabled': classe && classe.includes('lj-pagar') ? String(!E.aceite) : null,
                    disabled: desativado || null, onclick: fazer},
        /^Pagar R\$/.test(rotulo) ? [el('span', {class: 'lj-rot-longo'}, rotulo), el('span', {class: 'lj-rot-curto'}, rotulo.replace(/ R\$[^a-z]*(?= )/, ''))] : rotulo));
  }

  function avisos() {
    const n = [];
    if (E.erro) n.push(el('p', {class: 'lj-erro', role: 'alert'}, E.erro));
    if (E.aviso) n.push(el('p', {class: 'lj-status lj-ok', role: 'status'}, E.aviso));
    return n;
  }

  function render() {
    const main = document.getElementById('lj-app');
    main.replaceChildren(); main.removeAttribute('data-barra');
    if (CFG.modo === 'teste') main.append(el('p', {class: 'lj-selo'}, 'Loja em teste'));
    const c = carrinho();
    if (!c.length && E.passo === 1) {
      main.append(el('div', {class: 'lj-vazio'}, el('h1', {class: 'lj-titulo'}, 'Seu carrinho está vazio.'),
        E.removido ? desfazer() : null,
        el('a', {class: 'comprar', href: new URL('../', BASE).href}, 'Ver catálogo')));
      return;
    }
    if (E.esgotados.size) E.passo = 1;
    passos(main);
    const [conteudo, rotulo, fazer, bloqueado, extra] = E.passo === 1 ? etapaCarrinho(c) : E.passo === 2 ? etapaEntrega() : etapaRevisao();
    const pagar3 = E.passo === 3 ? {class: 'comprar lj-pagar', 'aria-disabled': String(!E.aceite)} : {class: 'comprar'};
    main.append(el('div', {class: 'lj-grade'}, el('div', {}, ...avisos(), conteudo),
      resumo(() => el('button', {type: 'button', ...pagar3, disabled: bloqueado || null, onclick: fazer}, rotulo), extra)));
    main.append(barra(main, rotulo, fazer, bloqueado, pagar3.class));
    E.aviso = '';
  }

  function irPara(n) { E.passo = n; E.erro = ''; salvarRascunho(); render(); scrollTo({top: 0}); }

  function desfazer() {
    return el('p', {class: 'lj-status'}, 'Item removido · ', el('button', {type: 'button', class: 'lj-link', onclick: async () => {
      const c = carrinho(); c.splice(Math.min(E.removido.pos, c.length), 0, E.removido.item); E.removido = null;
      salvarCarrinho(c); await conferirDisponibilidade(); render();
    }}, 'Desfazer'));
  }

  function etapaCarrinho(c) {
    const lista = el('ul', {class: 'lj-itens'}, c.map((i, pos) => {
      const esgotado = E.esgotados.has(chaveItem(i));
      const lim = Math.max(1, i.limite || MAX_ITEM);
      const mudar = d => { const cc = carrinho(); cc[pos].quantidade = Math.max(1, Math.min(lim, cc[pos].quantidade + d)); salvarCarrinho(cc); render(); };
      return el('li', {class: 'lj-item' + (esgotado ? ' lj-item--esgotado' : '')},
        el('a', {href: i.pagina, tabindex: '-1'}, i.foto ? el('img', {src: i.foto, alt: '', width: '88', height: '110', loading: 'lazy'}) : null),
        el('div', {},
          el('h3', {}, el('a', {href: i.pagina}, i.titulo)),
          el('p', {}, descricaoItem(i)),
          esgotado ? el('p', {class: 'lj-msg'}, 'Esgotou enquanto você escolhia') : null,
          el('div', {class: 'lj-acoes-item'},
            esgotado ? el('span') : el('div', {class: 'lj-qtd', role: 'group', 'aria-label': 'Quantidade de ' + i.titulo},
              el('button', {type: 'button', 'aria-label': 'Diminuir', disabled: i.quantidade <= 1 || null, onclick: () => mudar(-1)}, '−'),
              el('output', {}, String(i.quantidade)),
              el('button', {type: 'button', 'aria-label': 'Aumentar', disabled: i.quantidade >= lim || null, onclick: () => mudar(1)}, '+')),
            el('span', {class: 'lj-preco'},
               ...(!esgotado && CFG.desconto_pix > 0 && E.passo !== 3
                 ? [el('span', {class: 'lj-preco-linha'}, el('b', {}, brl(i.preco * i.quantidade)), ' no cartão'),
                    el('span', {class: 'lj-preco-linha'}, el('b', {}, brl(i.preco * i.quantidade - descontoUnitario(i.preco, CFG.desconto_pix) * i.quantidade)), ' no Pix')]
                 : [brl(i.preco * i.quantidade)])),
            el('button', {type: 'button', class: 'lj-link', onclick: () => {
              const cc = carrinho(); E.removido = {item: cc.splice(pos, 1)[0], pos}; E.esgotados.delete(chaveItem(i)); salvarCarrinho(cc); render();
            }}, 'Remover'))));
    }));
    const bloqueado = c.some(i => E.esgotados.has(chaveItem(i)));
    return [el('div', {}, el('h1', {class: 'lj-titulo'}, 'Carrinho'), E.removido ? desfazer() : null, lista,
               bloqueado ? el('p', {class: 'ajuda'}, 'Remova as peças esgotadas para continuar.') : null),
            'Continuar para entrega', () => irPara(2), bloqueado];
  }

  function campo(id, rotulo, attrs, ajuda, alvo = E.cli) {
    const entrada = el('input', {class: 'lj-in', id: 'lj-' + id, name: id, value: alvo[id] || '', 'aria-invalid': E.erros[id] ? 'true' : null,
                                 'aria-describedby': (E.erros[id] || ajuda) ? 'lj-' + id + '-m' : null, ...attrs});
    entrada.addEventListener('input', () => { alvo[id] = entrada.value; salvarRascunho(); });
    return el('div', {class: 'lj-campo'}, el('label', {for: 'lj-' + id}, rotulo), entrada,
      E.erros[id] ? el('span', {class: 'lj-msg', id: 'lj-' + id + '-m'}, E.erros[id]) : ajuda ? el('small', {id: 'lj-' + id + '-m'}, ajuda) : null);
  }

  function etapaEntrega() {
    const cepIn = el('input', {class: 'lj-in', id: 'lj-cep', inputmode: 'numeric', autocomplete: 'postal-code', maxlength: '9',
                               value: mascaraCep(E.end.cep || ler(K_CEP, '')), 'aria-invalid': E.erros.cep ? 'true' : null});
    cepIn.addEventListener('input', async () => {
      cepIn.value = mascaraCep(cepIn.value);
      const cep = so(cepIn.value);
      if (cep.length === 8 && cep !== E.end.cep) { E.end.cep = cep; gravar(K_CEP, cep); await buscarEndereco(cep); await cotar(cep); render(); document.getElementById('lj-numero')?.focus(); }
    });
    const opcoes = E.cotacao ? el('div', {class: 'chips', role: 'radiogroup', 'aria-label': 'Forma de entrega'},
      E.cotacao.opcoes.map(o => el('label', {class: 'chip'},
        el('input', {type: 'radio', name: 'servico', value: o.servico, checked: E.servico === o.servico || null,
                     onchange: () => { E.servico = o.servico; salvarRascunho(); render(); }}),
        el('span', {}, el('b', {}, o.rotulo || o.servico), ` · ${brl(o.preco)} · até ${dias(o.prazo_dias)}`)))) : null;
    const preferencia = CFG.retirada ? el('fieldset', {}, el('legend', {}, 'Como receber'),
      CFG.envio === false ? null : el('div', {class: 'chips'}, [['envio', 'Entrega pelos Correios'], ['RETIRADA', 'Retirar pessoalmente · grátis']].map(([id, rotulo]) =>
        el('label', {class: 'chip'}, el('input', {type: 'radio', name: 'entrega', value: id,
          checked: (retirada() ? id === 'RETIRADA' : id === 'envio') || null, onchange: () => {
            E.servico = id === 'RETIRADA' ? id : E.cotacao?.opcoes[0]?.servico || '';
            E.erros = {}; salvarRascunho(); render();
            document.querySelector(`input[name="entrega"][value="${id}"]`)?.focus({preventScroll: true});
          }}), el('span', {}, rotulo)))),
      retirada() ? el('p', {class: 'ajuda'}, combinar() ? [retiradaTitulo(CFG.retirada.cidade), el('br'), retiradaFrase]
        : [CFG.retirada.local, CFG.retirada.horario ? ' · ' + CFG.retirada.horario : '']) : null) : null;
    const travar = () => E.travado.cidade ? {readonly: true} : {};
    const corpo = el('form', {class: 'lj-form', novalidate: true, onsubmit: ev => { ev.preventDefault(); revisar(); }},
      el('h1', {class: 'lj-titulo'}, 'Entrega'),
      preferencia,
      retirada() ? null : el('fieldset', {}, el('legend', {}, 'Endereço'),
        el('div', {class: 'lj-campo'}, el('label', {for: 'lj-cep'}, 'CEP'),
          el('div', {class: 'lj-cep'}, cepIn, el('button', {type: 'button', class: 'comprar comprar--sec', onclick: async () => {
            const cep = so(cepIn.value);
            if (cep.length !== 8) { E.erros.cep = 'Confira o CEP: são 8 números.'; render(); return; }
            E.end.cep = cep; await buscarEndereco(cep); await cotar(cep); render(); }}, 'Calcular')),
          E.erros.cep ? el('span', {class: 'lj-msg'}, E.erros.cep) : null),
        opcoes,
        E.cotacao ? el('p', {class: 'ajuda'}, `Prazo conta a partir do pagamento e já inclui ${dias(E.cotacao.preparacao_dias)} de preparação.`) : null,
        campo('logradouro', 'Rua', {autocomplete: 'address-line1'}, null, E.end),
        el('div', {class: 'lj-3'}, campo('numero', 'Número', {inputmode: 'numeric', autocomplete: 'off'}, null, E.end),
          campo('complemento', 'Complemento (opcional)', {autocomplete: 'address-line2'}, null, E.end)),
        campo('bairro', 'Bairro', {autocomplete: 'address-level3'}, null, E.end),
        el('div', {class: 'lj-3'}, campo('cidade', 'Cidade', {autocomplete: 'address-level2', ...travar()}, null, E.end),
          campo('uf', 'UF', {autocomplete: 'address-level1', maxlength: '2', ...travar()}, null, E.end)),
        E.travado.cidade && E.end.cidade ? el('button', {type: 'button', class: 'lj-link', onclick: () => { E.travado.cidade = false; render(); }}, 'Alterar cidade') : null),
      el('fieldset', {}, el('legend', {}, 'Seus dados'),
        campo('nome', 'Nome completo', {autocomplete: 'name'}),
        campo('email', retirada() ? 'E-mail (opcional)' : 'E-mail', {type: 'email', autocomplete: 'email', inputmode: 'email'}, 'Para contato sobre o pedido.'),
        el('div', {class: 'lj-2'}, campo('cpf', 'CPF', {inputmode: 'numeric', autocomplete: 'off', maxlength: '14', placeholder: '000.000.000-00'}, retirada() ? 'Usado na identificação do pedido.' : 'Usado na nota e na etiqueta dos Correios.'),
          campo('telefone', combinar() ? 'WhatsApp (com DDD)' : 'Celular', {type: 'tel', inputmode: 'tel', autocomplete: 'tel-national', maxlength: '15',
                placeholder: '(00) 00000-0000'}, combinar() ? 'Para combinarmos a retirada.' : null))));
    const mascarar = (id, f) => { const i = corpo.querySelector('#lj-' + id); i.value = f(i.value);
      i.addEventListener('input', () => { i.value = f(i.value); E.cli[id] = i.value; salvarRascunho(); }); };
    mascarar('cpf', mascaraCpf);
    mascarar('telefone', mascaraTel);
    return [corpo, 'Revisar pedido', revisar, false];
  }

  async function buscarEndereco(cep) {
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {cache: 'force-cache', referrerPolicy: 'no-referrer'});
      const d = await r.json();
      if (d.erro) { E.travado.cidade = false; return; }
      Object.assign(E.end, {logradouro: d.logradouro || E.end.logradouro || '', bairro: d.bairro || E.end.bairro || '',
                            cidade: d.localidade || '', uf: d.uf || ''});
      E.travado.cidade = !!d.localidade;
    } catch { E.travado.cidade = false; }   // sem consulta: a pessoa digita
    salvarRascunho();
  }

  function cpfOk(t) {
    const n = so(t);
    if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false;
    for (const t2 of [9, 10]) {
      let s = 0; for (let i = 0; i < t2; i++) s += Number(n[i]) * (t2 + 1 - i);
      if ((s * 10) % 11 % 10 !== Number(n[t2])) return false;
    }
    return true;
  }

  function validar() {
    const e = {}, c = E.cli, d = E.end;
    if (!retirada()) {
      if (so(d.cep).length !== 8) e.cep = 'Confira o CEP: são 8 números.';
      else if (!opcaoFrete()) e.cep = E.erros.cep || 'Calcule e escolha o frete.';
      if (!String(d.logradouro || '').trim()) e.logradouro = 'Informe a rua';
      if (!String(d.numero || '').trim()) e.numero = 'Informe o número';
      if (!String(d.bairro || '').trim()) e.bairro = 'Informe o bairro';
      if (!String(d.cidade || '').trim()) e.cidade = 'Informe a cidade';
      if (!/^[A-Za-z]{2}$/.test(String(d.uf || '').trim())) e.uf = 'UF';
    }
    if (String(c.nome || '').trim().split(/\s+/).length < 2) e.nome = 'Informe nome e sobrenome';
    if ((!retirada() || c.email) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(c.email || '').trim())) e.email = 'E-mail incompleto';
    if (!cpfOk(c.cpf)) e.cpf = 'CPF inválido';
    const tel = so(c.telefone);
    if (combinar() ? !celularBR(tel) : (tel.length < 10 || tel.length > 11)) e.telefone = combinar() ? 'WhatsApp com DDD, ex.: (17) 99999-9999' : 'Celular com DDD';
    return e;
  }

  function revisar() {
    E.erros = validar();
    if (Object.keys(E.erros).length) {
      render();
      const primeiro = document.querySelector('[aria-invalid=true]');
      if (primeiro) primeiro.focus();
      return;
    }
    irPara(3);
  }

  function etapaRevisao() {
    const c = carrinho(), op = opcaoFrete(), d = E.end;
    if (!op) { E.passo = 2; return etapaEntrega(); }
    const politica = (id, titulo, texto) => el('details', {class: 'lj-politicas', id}, el('summary', {}, titulo),
      el('div', {}, texto || '[Texto da política em aprovação. Loja em teste.]'));
    const abrirPolitica = id => ev => { ev.preventDefault(); const d = document.getElementById(id); d.open = true; d.scrollIntoView({behavior: 'smooth', block: 'center'}); };
    const aceite = el('input', {type: 'checkbox', id: 'lj-aceite', checked: E.aceite || null, onchange: ev => {
      E.aceite = ev.target.checked; E.erro = '';
      document.querySelectorAll('.lj-pagar').forEach(b => b.setAttribute('aria-disabled', String(!E.aceite)));
      const m = document.getElementById('lj-aceite-m'); if (m) m.textContent = ''; }});
    const blocoAceite = el('div', {class: 'lj-aceite-bloco'},
      el('label', {class: 'lj-aceite', for: 'lj-aceite'}, aceite,
        el('span', {}, 'Li e aceito a ', el('a', {href: '#lj-pol-trocas', onclick: abrirPolitica('lj-pol-trocas')}, 'política de trocas'),
          ' e a ', el('a', {href: '#lj-pol-priv', onclick: abrirPolitica('lj-pol-priv')}, 'política de privacidade'), '.')),
      el('p', {class: 'lj-msg', id: 'lj-aceite-m', role: 'alert'}));
    const pagamento = el('fieldset', {class: 'lj-pagamentos'}, el('legend', {}, 'Pagamento'),
      ...['pix', 'cartao'].map(forma => {
        const id = 'lj-forma-' + forma;
        const economia = forma === 'pix' ? desconto('pix') : 0;
        return el('label', {class: 'lj-pagamento', for: id},
          el('input', {type: 'radio', name: 'forma', id, value: forma, checked: E.forma === forma || null,
            disabled: E.enviando || null, onchange: () => {
              E.forma = forma;
              salvarRascunho();
              render();
              document.getElementById(id)?.focus({preventScroll: true});
            }}),
          forma === 'pix'
            ? el('span', {}, el('b', {}, 'Pix'), ` · ${brl(total('pix'))}`, economia ? el('small', {}, ` · economize ${brl(economia)}`) : null)
            : el('span', {}, el('b', {}, 'Cartão de crédito ou débito'), ` · ${brl(total('cartao'))} em ${parcelasTexto(CFG.parcelas_max)}`));
      }));
    const corpo = el('div', {},
      el('h1', {class: 'lj-titulo'}, 'Revisão'),
      el('div', {class: 'lj-bloco'}, el('div', {}, el('h3', {}, 'Itens'),
        ...c.map(i => el('p', {}, `${i.quantidade}× ${i.titulo} · ${descricaoItem(i)} · ${brl(i.preco * i.quantidade)}`))),
        el('button', {type: 'button', class: 'lj-link', onclick: () => irPara(1)}, 'Alterar')),
      el('div', {class: 'lj-bloco'}, el('div', {}, el('h3', {}, retirada() ? (combinar() ? retiradaTitulo(CFG.retirada.cidade) : 'Retirada grátis') : 'Entrega'),
        ...(retirada() ? (combinar() ? [el('p', {}, retiradaFrase), el('p', {}, `WhatsApp ${mascaraTel(E.cli.telefone)}`)]
          : [el('p', {}, CFG.retirada.local), CFG.retirada.horario ? el('p', {}, CFG.retirada.horario) : null]) : [
          el('p', {}, `${d.logradouro}, ${d.numero}${d.complemento ? ' · ' + d.complemento : ''}`),
          el('p', {}, `${d.bairro} · ${d.cidade}/${String(d.uf).toUpperCase()} · ${mascaraCep(d.cep)}`),
          el('p', {}, `${op.rotulo || op.servico} · ${brl(op.preco)} · até ${dias(op.prazo_dias)}`)]),
        el('p', {}, E.cli.nome, E.cli.email ? ' · ' + E.cli.email : '')),
        el('button', {type: 'button', class: 'lj-link', onclick: () => irPara(2)}, 'Alterar')),
      pagamento,
      politica('lj-pol-trocas', 'Política de trocas', CFG.politica_trocas),
      politica('lj-pol-priv', 'Política de privacidade', CFG.politica_privacidade));
    const rotulo = E.forma === 'pix' ? `Pagar ${brl(total())} com Pix` : E.forma === 'cartao' ? `Pagar ${brl(total())} no cartão` : 'Escolha como pagar';
    return [corpo, E.enviando ? 'Abrindo pagamento…' : rotulo, pagar, E.enviando,
            [blocoAceite, el('p', {class: 'ajuda'}, 'Você conclui o pagamento no Mercado Pago.')]];
  }

  async function pagar() {
    if (E.enviando) return;
    if (!E.forma) {
      E.erro = 'Escolha Pix ou cartão para continuar.'; render();
      document.querySelector('input[name="forma"]')?.focus();
      return;
    }
    if (!E.aceite) {
      const m = document.getElementById('lj-aceite-m'); if (m) m.textContent = 'Marque o aceite para continuar.';
      const a = document.getElementById('lj-aceite'); if (a) { a.scrollIntoView({behavior: 'smooth', block: 'center'}); a.focus({preventScroll: true}); }
      return;
    }
    let idem = ler(K_IDEM, '', sessionStorage);
    if (!idem) { idem = uuid(); gravar(K_IDEM, idem, sessionStorage); }
    E.enviando = true; E.erro = ''; render();
    const c = carrinho();
    const corpo = {idempotencia: idem, itens: itensApi(c),
                   cep: so(E.end.cep), servico: E.servico, forma: E.forma, total_esperado: total(), aceite: true,
                   cliente: {nome: E.cli.nome, email: E.cli.email, cpf: so(E.cli.cpf), telefone: so(E.cli.telefone)},
                   endereco: retirada() ? null : {logradouro: E.end.logradouro, numero: E.end.numero, complemento: E.end.complemento || '',
                              bairro: E.end.bairro, cidade: E.end.cidade, uf: String(E.end.uf || '').toUpperCase()}};
    try {
      const r = await api('/loja/v1/pedidos', corpo);
      const lista = ler(K_PEDIDOS, []).filter(p => p.codigo !== r.codigo).slice(-9);
      lista.push({codigo: r.codigo, url: r.url_pedido, em: new Date().toISOString()});
      gravar(K_PEDIDOS, lista);
      if (retirada()) gravar(K_WHATS, {...ler(K_WHATS, {}, sessionStorage), [r.codigo]: so(E.cli.telefone)}, sessionStorage);
      apagar(K_IDEM, sessionStorage); apagar(K_CHECK, sessionStorage); salvarCarrinho([]);
      location.assign(r.checkout_url || r.url_pedido);
    } catch (e) {
      E.enviando = false;
      if (!e.rede) apagar(K_IDEM, sessionStorage);       // falha definitiva: a próxima tentativa é outro pedido
      if (e.pausada) { pausada(document.getElementById('lj-app')); return; }
      if (e.esgotado) await voltarPorEstoque(e);
      else if (e.mudou) { await conferirDisponibilidade(); if (!retirada()) await cotar(so(E.end.cep), true); E.erro = 'O total mudou. Confira antes de pagar.'; }
      else if (e.campo && !['aceite', 'forma'].includes(e.campo)) { E.erros = {[e.campo]: e.erro}; E.passo = 2; E.erro = e.erro; }
      else if (e.codigo) { E.erro = 'Este pedido já foi criado. Abra o link do pedido no seu e-mail ou neste navegador.'; }
      else E.erro = e.erro;
      salvarRascunho(); render();
    }
  }

  // ---------- página do pedido ----------
  const TEXTOS = {
    pago: ['Pagamento confirmado', 'Recebemos seu pedido. Vamos separar suas peças. Guarde este link: é por ele que você acompanha a separação e o rastreio.'],
    separado: ['Estamos separando suas peças', null], etiqueta_pronta: ['Estamos separando suas peças', null],
    postado: ['Seu pedido foi postado', 'Acompanhe pelo código de rastreio dos Correios.'],
    entregue: ['Pedido entregue', 'Esperamos que você ame.'],
    excecao: ['Estamos conferindo seu pedido', 'Está tudo registrado. Se precisarmos de algo, falamos com você pelo e-mail do pedido.'],
  };

  async function paginaPedido() {
    const main = document.getElementById('lj-app');
    const codigo = qs.get('c') || '', token = qs.get('t') || '';
    const falha = t => main.replaceChildren(el('div', {class: 'lj-pedido'}, el('h1', {}, 'Não conseguimos abrir seu pedido'),
      el('p', {class: 'lj-frase'}, t), el('button', {type: 'button', class: 'comprar comprar--sec', onclick: () => location.reload()}, 'Tentar de novo')));
    if (!/^SITE-[A-Z0-9]{6}$/.test(codigo) || !token) { falha('O link está incompleto. Abra o link do pedido de novo.'); return; }
    try { await carregarConfig(); } catch { falha('Tente de novo em instantes.'); return; }
    if (!CFG.api) { falha('A loja está em manutenção. Tente de novo em instantes.'); return; }
    const retorno = qs.get('status') || qs.get('collection_status') || '';
    const tipo = qs.get('payment_type') || '';
    let tentativas = 0, timer = null;
    async function carregar() {
      clearTimeout(timer);
      let p;
      try { p = await api(`/loja/v1/pedidos/${codigo}?t=${encodeURIComponent(token)}`); }
      catch (e) { falha(e.status === 404 ? 'Confira se o link está completo.' : 'Tente de novo em instantes.'); return; }
      const intervalo = desenhar(p);
      if (intervalo && tentativas++ < 45) timer = setTimeout(carregar, intervalo);
    }
    async function pagarDeNovo(botao) {
      botao.disabled = true; botao.textContent = 'Abrindo o Mercado Pago…';
      try {
        const p = await api(`/loja/v1/pedidos/${codigo}/pagar`, {t: token});
        if (p.checkout_url) { location.assign(p.checkout_url); return; }
        desenhar(p);
      } catch (e) {
        botao.disabled = false; botao.textContent = 'Tentar de novo';
        main.querySelector('.lj-pedido').prepend(el('p', {class: 'lj-erro', role: 'alert'}, e.erro));
        if (e.expirado) carregar();
      }
    }
    function desenhar(p) {
      const voltar = new URL('../carrinho/', BASE).href, catalogo = new URL('../', BASE).href;
      let titulo, frase, acao = null, intervalo = 0;
      const pix = p.forma === 'pix' || (!p.forma && /bank_transfer|pix/.test(tipo));
      const voltarCarrinho = () => {
        const itens = carrinho();
        for (const item of p.itens) {
          const existente = itens.find(i => chaveItem(i) === chaveItem(item));
          if (!existente) itens.push({...item, pagina: new URL(`../p/${item.peca}/`, BASE).href});
        }
        salvarCarrinho(itens);
      };
      if (p.estado === 'aguardando_pagamento') {
        if (p.financeiro === 'recusado' || /rejected|null|failure/.test(retorno)) {
          [titulo, frase] = ['Seu pagamento não foi aprovado', p.forma === 'cartao' ? 'Nenhum valor foi cobrado. Tente de novo com outro cartão.'
            : 'Nenhum valor foi cobrado. Tente de novo.'];
          acao = el('button', {type: 'button', class: 'comprar', onclick: ev => pagarDeNovo(ev.currentTarget)}, 'Tentar de novo');
        } else if (pix && /pending|in_process/.test(retorno)) {
          [titulo, frase] = ['Aguardando o Pix', 'Assim que o pagamento cair, confirmamos aqui. Não pague de novo.'];
          acao = p.checkout_url ? el('a', {class: 'comprar', href: p.checkout_url}, 'Abrir o Pix no Mercado Pago') : null;
          intervalo = 8000;
        } else if (/approved|pending|in_process/.test(retorno)) {
          [titulo, frase] = ['Estamos confirmando seu pagamento', 'Isso leva poucos segundos. Esta página atualiza sozinha.'];
          acao = el('button', {type: 'button', class: 'comprar comprar--sec', onclick: () => carregar()}, 'Atualizar');
          intervalo = 4000;
        } else {
          [titulo, frase] = ['Falta concluir o pagamento', `Suas peças estão reservadas até ${hora(p.reserva_ate)}. ${p.forma ? `Meio escolhido: ${nomeForma(p.forma)}.` : ''}`];
          acao = el('button', {type: 'button', class: 'comprar', onclick: ev => pagarDeNovo(ev.currentTarget)}, 'Pagar com Mercado Pago');
          intervalo = 15000;
        }
      } else if (p.estado === 'expirado' || (p.estado === 'cancelado' && p.financeiro !== 'reembolsado')) {
        [titulo, frase] = p.financeiro === 'recusado'
          ? ['Seu pagamento não foi aprovado', 'Confira a disponibilidade das peças e escolha como pagar.']
          : ['O prazo para concluir esta compra terminou', 'As peças foram liberadas. Confira a disponibilidade antes de tentar de novo.'];
        acao = el('a', {class: 'comprar', href: voltar, onclick: voltarCarrinho}, 'Voltar ao carrinho');
      } else if (p.estado === 'cancelado') {
        [titulo, frase] = ['Pedido cancelado e reembolsado', 'O valor volta pelo mesmo meio de pagamento.'];
        acao = el('a', {class: 'comprar comprar--sec', href: catalogo}, 'Ver catálogo');
      } else {
        [titulo, frase] = TEXTOS[p.estado] || [p.rotulo, ''];
        if (p.estado === 'separado' || p.estado === 'etiqueta_pronta') frase = `Postagem em até ${dias((CFG && CFG.preparacao_dias) || 1)}.`;
        const combinado = p.entrega === 'retirada' && p.retirada_modo !== 'local';
        const zap = (ler(K_WHATS, {}, sessionStorage) || {})[p.codigo] || '';
        if (p.estado === 'pronto_retirada') {
          if (combinado) {
            [titulo, frase] = ['Pronto para retirar', 'Suas peças estão prontas. A Tati vai chamar você no WhatsApp. Se preferir, fale primeiro:'];
            const contato = (CFG && CFG.atendimento) || '';
            if (contato) acao = el('a', {class: 'comprar comprar--sec', href: contato, rel: 'noopener', target: '_blank'},
              rotuloContato(contato));
          } else {
            [titulo, frase] = ['Pronto para retirar',
              `Retire em ${p.retirada_local}${p.retirada_horario ? ' · ' + p.retirada_horario : ''}. Leve um documento com foto e o número do pedido.`];
          }
        }
        if (p.estado === 'retirado') [titulo, frase] = ['Pedido retirado', 'Obrigado pela compra.'];
        if (p.estado === 'pago') {
          if (p.entrega === 'retirada') frase = combinado ? `${textoCombinar(p.retirada_cidade)}${zap ? ' WhatsApp ' + mascaraTel(zap) + '.' : ''}`
            : 'Vamos separar suas peças. Guarde o link para conferir quando estiverem prontas.';
          const link = `${location.origin}${location.pathname}?c=${encodeURIComponent(codigo)}&t=${encodeURIComponent(token)}`;
          acao = el('div', {class: 'lj-linha'},
            el('button', {type: 'button', class: 'comprar', onclick: async ev => {
              try { await navigator.clipboard.writeText(link); ev.currentTarget.textContent = 'Link copiado'; } catch { /* */ } }}, 'Copiar link do pedido'),
            combinado && CFG && CFG.atendimento
              ? el('a', {class: 'comprar comprar--sec', href: CFG.atendimento, rel: 'noopener', target: '_blank'}, rotuloContato(CFG.atendimento))
              : el('a', {class: 'comprar comprar--sec', href: catalogo}, 'Continuar comprando'));
        }
        if (p.estado === 'entregue') acao = el('a', {class: 'comprar comprar--sec', href: (CFG && CFG.atendimento) || catalogo, rel: 'noopener'}, 'Como trocar');
      }
      const recolher = p.entrega === 'retirada';
      const pagos = recolher ? ['pago', 'pronto_retirada', 'retirado'] : ['pago', 'separado', 'etiqueta_pronta', 'postado', 'entregue'];
      const etapas = recolher ? [['Pago', 0], ['Pronto para retirar', 1], ['Retirado', 2]]
        : [['Pago', 0], ['Em separação', 1], ['Postado', 3], ['Entregue', 4]];
      const etapa = pagos.indexOf(p.estado);
      const linha = etapa >= 0 ? el('ol', {class: 'lj-linha-tempo', 'aria-label': 'Andamento'},
        etapas.map(([n, i]) => el('li', {'data-feito': etapa >= i || null}, n))) : null;
      const rastreio = p.rastreio ? el('div', {class: 'lj-rastreio'}, el('code', {}, p.rastreio),
        el('button', {type: 'button', class: 'comprar comprar--sec', onclick: async ev => {
          try { await navigator.clipboard.writeText(p.rastreio); ev.currentTarget.textContent = 'Código copiado'; } catch { /* */ } }}, 'Copiar código'),
        el('a', {class: 'comprar', href: 'https://rastreamento.correios.com.br/app/index.php', rel: 'noopener'}, 'Rastrear nos Correios')) : null;
      main.replaceChildren(el('div', {class: 'lj-pedido'},
        p.teste ? el('p', {class: 'lj-selo'}, 'Pedido de teste') : null,
        el('p', {class: 'eyebrow'}, `Pedido #${p.codigo}`), el('h1', {}, titulo), frase ? el('p', {class: 'lj-frase'}, frase) : null,
        rastreio, acao, linha,
        el('div', {class: 'lj-resumo'}, el('p', {class: 'eyebrow'}, 'Resumo'),
          el('dl', {}, ...p.itens.flatMap(i => [el('dt', {}, `${i.quantidade}× ${i.titulo} · ${descricaoItem(i)}`), el('dd', {}, brl(i.preco * i.quantidade))]),
            ...(p.desconto ? [el('dt', {}, 'Desconto no Pix'), el('dd', {}, '−' + brl(p.desconto))] : []),
            el('dt', {}, recolher ? 'Retirada' : `Frete ${p.servico_rotulo || p.servico}`), el('dd', {}, recolher ? 'Grátis' : brl(p.frete)),
            el('dt', {class: 'lj-total'}, 'Total'), el('dd', {class: 'lj-total'}, brl(p.total))),
          p.pago_em && p.forma ? el('p', {class: 'ajuda'}, `Pago com ${nomeForma(p.forma)}`) : null,
          el('p', {class: 'ajuda'}, recolher ? (p.retirada_modo !== 'local' ? 'Retirada combinada pelo WhatsApp.'
              : `${p.retirada_local}${p.retirada_horario ? ' · ' + p.retirada_horario : ''}`)
            : `Entrega em ${p.cidade} · até ${dias(p.prazo_dias)} depois do pagamento.`))));
      return intervalo;
    }
    carregar();
  }

  // ---------- início ----------
  const pagina = document.body.dataset.loja;
  if (script.dataset.peca) paginaPeca(script.dataset.peca);
  else if (pagina === 'carrinho') paginaCarrinho();
  else if (pagina === 'pedido') paginaPedido();
})();
