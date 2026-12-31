import { LADO, pintar } from './imagem.js';
import { criarRede, virarChances } from './rede.js';

const pegar = (id) => document.getElementById(id);
const papel = pegar('papel');
const ctx = papel.getContext('2d');
const TEMPO_DO_DESAFIO = 60;
const CERTEZA_DO_DESAFIO = 0.5;

let rede;
let tracos = []; // cada traço é uma lista de pontos [x, y], de 0 a 1
let atual = null;
let pedido = null; // o que a página sugeriu desenhar
let desafio = null; // { fim, acertos, relogio, esperando }

function criar(etiqueta, texto, propriedades = {}) {
  const elemento = document.createElement(etiqueta);
  if (texto !== undefined) elemento.textContent = texto;
  return Object.assign(elemento, propriedades);
}
const porcento = (valor) => (valor > 0 && valor < 0.01 ? 'menos de 1%' : `${Math.round(valor * 100)}%`);

/* ---------- Papel ---------- */

function redesenhar() {
  const lado = papel.clientWidth;
  const densidade = Math.min(devicePixelRatio, 2);
  if (papel.width !== Math.round(lado * densidade)) papel.width = papel.height = Math.round(lado * densidade);
  ctx.setTransform(densidade * lado, 0, 0, densidade * lado, 0, 0);
  ctx.clearRect(0, 0, 1, 1);
  ctx.lineWidth = 0.022;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = '#17121f';
  for (const traco of tracos) {
    ctx.beginPath();
    ctx.moveTo(...traco[0]);
    for (const ponto of traco) ctx.lineTo(...ponto);
    ctx.stroke();
  }
  const vazio = !tracos.length;
  pegar('dica').hidden = !vazio;
  pegar('desfazer').disabled = pegar('limpar').disabled = vazio;
}

function lerPonto({ clientX, clientY }) {
  const { left, top, width } = papel.getBoundingClientRect();
  return [(clientX - left) / width, (clientY - top) / width].map((valor) => Math.min(1, Math.max(0, valor)));
}

papel.addEventListener('pointerdown', (evento) => {
  if (!rede || atual || evento.button > 0) return;
  papel.setPointerCapture(evento.pointerId);
  atual = { id: evento.pointerId, pontos: [lerPonto(evento)] };
  tracos.push(atual.pontos);
  mudou();
});
papel.addEventListener('pointermove', (evento) => {
  if (evento.pointerId !== atual?.id) return;
  const passos = evento.getCoalescedEvents?.() ?? [];
  for (const passo of passos.length ? passos : [evento]) {
    const ponto = lerPonto(passo);
    const anterior = atual.pontos.at(-1);
    // Pontos quase iguais só deixariam a conta mais lenta.
    if (Math.hypot(ponto[0] - anterior[0], ponto[1] - anterior[1]) > 0.006) atual.pontos.push(ponto);
  }
  mudou();
});
for (const fim of ['pointerup', 'pointercancel']) {
  papel.addEventListener(fim, ({ pointerId }) => { if (pointerId === atual?.id) atual = null; });
}

function apagar() {
  tracos = [];
  atual = null;
  mudou();
}
pegar('limpar').addEventListener('click', apagar);
pegar('desfazer').addEventListener('click', () => { tracos.pop(); mudou(); });

/* ---------- Palpite ---------- */

let agendado = false;
function mudou() {
  if (agendado) return;
  agendado = true;
  requestAnimationFrame(() => {
    agendado = false;
    redesenhar();
    adivinhar();
  });
}

function adivinhar() {
  if (!tracos.length) {
    if (!desafio) pegar('fala').textContent = 'Estou olhando…';
    mostrarChances([]);
    mostrarVisao(new Float32Array(LADO * LADO), []);
    return;
  }
  const imagem = pintar(tracos);
  const { notas, visoes } = rede.pensar(imagem);
  const chances = virarChances(notas).map((chance, i) => ({ nome: rede.classes[i], chance })).sort((a, b) => b.chance - a.chance);
  mostrarChances(chances.slice(0, 5));
  mostrarVisao(imagem, visoes);
  if (desafio) conferirDesafio(chances[0]);
  else pegar('fala').textContent = falar(chances[0]);
}

function falar({ nome, chance }) {
  if (chance > 0.85) return `É ${nome}!`;
  if (chance > 0.5) return `Acho que é ${nome}`;
  if (chance > 0.25) return `Será ${nome}?`;
  return 'Ainda não sei…';
}

function mostrarChances(chances) {
  pegar('chances').replaceChildren(...chances.map(({ nome, chance }) => {
    const item = criar('li');
    const barra = criar('i', undefined, { ariaHidden: 'true' });
    barra.style.setProperty('--parte', chance);
    item.append(criar('span', nome), criar('span', porcento(chance)), barra);
    return item;
  }));
}

/* ---------- Por dentro ---------- */

/** Mostra os filtros de uma camada lado a lado. Um tom só: claro é fraco, escuro é forte. */
function desenharQuadros(tela, { dados, canais, lado }, colunas) {
  const linhas = Math.ceil(canais / colunas);
  const passo = lado + 1;
  tela.width = colunas * passo - 1;
  tela.height = linhas * passo - 1;
  const contexto = tela.getContext('2d');
  const imagem = contexto.createImageData(tela.width, tela.height);
  const maior = dados.reduce((a, b) => Math.max(a, b), 1e-6);
  for (let canal = 0; canal < canais; canal += 1) {
    const [ox, oy] = [(canal % colunas) * passo, Math.floor(canal / colunas) * passo];
    for (let i = 0; i < lado * lado; i += 1) {
      const forca = Math.sqrt(dados[canal * lado * lado + i] / maior);
      const lugar = ((oy + Math.floor(i / lado)) * tela.width + ox + (i % lado)) * 4;
      [[239, 70], [233, 40], [255, 160]].forEach(([claro, escuro], cor) => { imagem.data[lugar + cor] = claro + (escuro - claro) * forca; });
      imagem.data[lugar + 3] = 255;
    }
  }
  contexto.putImageData(imagem, 0, 0);
}

function mostrarVisao(imagem, [primeira, segunda]) {
  desenharQuadros(pegar('visto'), { dados: imagem, canais: 1, lado: LADO }, 1);
  desenharQuadros(pegar('camada1'), primeira ?? { dados: new Float32Array(16 * 784), canais: 16, lado: 28 }, 4);
  desenharQuadros(pegar('camada2'), segunda ?? { dados: new Float32Array(32 * 196), canais: 32, lado: 14 }, 8);
}

/* ---------- Ideias e desafio ---------- */

function sortear() {
  const outras = rede.classes.filter((nome) => nome !== pedido);
  pedido = outras[Math.floor(Math.random() * outras.length)];
}

pegar('outra').addEventListener('click', () => {
  sortear();
  if (!desafio) pegar('tarefa').textContent = `Desenhe ${pedido}. Ou o que quiser.`;
  else pegar('tarefa').textContent = `Desenhe ${pedido}`;
  apagar();
});

function comecarDesafio() {
  sortear();
  desafio = { fim: performance.now() + TEMPO_DO_DESAFIO * 1000, acertos: 0, relogio: setInterval(contarTempo, 200) };
  pegar('desafio').textContent = 'Parar o desafio';
  pegar('outra').textContent = 'Pular';
  pegar('placar').hidden = false;
  pegar('tarefa').textContent = `Desenhe ${pedido}`;
  pegar('fala').textContent = `Desenhe ${pedido}`;
  apagar();
  contarTempo();
}

function contarTempo() {
  const resta = Math.max(0, Math.ceil((desafio.fim - performance.now()) / 1000));
  pegar('placar').textContent = `${resta} segundos, ${desafio.acertos} ${desafio.acertos === 1 ? 'acerto' : 'acertos'}`;
  if (!resta) terminarDesafio();
}

function conferirDesafio({ nome, chance }) {
  if (nome !== pedido || chance < CERTEZA_DO_DESAFIO) return;
  desafio.acertos += 1;
  sortear();
  pegar('fala').textContent = `Acertei! Agora desenhe ${pedido}`;
  pegar('tarefa').textContent = `Desenhe ${pedido}`;
  apagar();
}

function terminarDesafio() {
  const { acertos, relogio } = desafio;
  clearInterval(relogio);
  desafio = null;
  pegar('desafio').textContent = 'Jogar de novo';
  pegar('outra').textContent = 'Outra ideia';
  pegar('placar').textContent = `Resultado: ${acertos} ${acertos === 1 ? 'desenho adivinhado' : 'desenhos adivinhados'} em ${TEMPO_DO_DESAFIO} segundos`;
  pegar('tarefa').textContent = 'Desenhe o que quiser.';
  apagar();
}
pegar('desafio').addEventListener('click', () => (desafio ? terminarDesafio() : comecarDesafio()));

/* ---------- Prova ---------- */

function mostrarProva({ acerto_na_prova: acerto, acerto_entre_tres: entreTres, acerto_por_classe: porClasse, trocas_mais_comuns: trocas, desenhos, parametros, data }) {
  const numero = new Intl.NumberFormat('pt-BR');
  pegar('notas').replaceChildren(...[
    [acerto, `de acerto em ${numero.format(desenhos.prova)} desenhos que ela nunca tinha visto`],
    [entreTres, 'das vezes, a resposta certa estava entre os três primeiros palpites'],
  ].map(([valor, texto]) => {
    const nota = criar('p');
    nota.append(criar('strong', `${(valor * 100).toFixed(1).replace('.', ',')}%`), criar('span', texto));
    return nota;
  }));

  const ordem = Object.entries(porClasse);
  pegar('por-classe').replaceChildren(...[...ordem.slice(0, 4), ...ordem.slice(-4)].map(([nome, valor]) => {
    const barra = criar('i', undefined, { ariaHidden: 'true' });
    barra.style.setProperty('--parte', valor);
    const item = criar('li');
    item.append(criar('span', nome), criar('span', porcento(valor)), barra);
    return item;
  }));
  pegar('trocas').replaceChildren(...trocas.slice(0, 5).map(({ era, disse, vezes }) => criar('li', `Era ${era}, ela disse ${disse}: ${vezes} vezes`)));
  const dia = new Date(`${data}T12:00:00`).toLocaleDateString('pt-BR');
  pegar('sobre-treino').textContent = `Treinada em ${dia} com ${numero.format(desenhos.treino)} desenhos. A rede tem ${numero.format(parametros)} números ajustáveis e ocupa menos de 200 KB.`;
}

/* ---------- Início ---------- */

const baixar = async (nome) => {
  const resposta = await fetch(new URL(`../modelo/${nome}`, import.meta.url));
  if (!resposta.ok) throw new Error(`Não foi possível carregar ${nome}`);
  return resposta;
};

try {
  const [modelo, pesos, resultado] = await Promise.all([
    baixar('modelo.json').then((r) => r.json()), baixar('pesos.bin').then((r) => r.arrayBuffer()), baixar('resultado.json').then((r) => r.json()),
  ]);
  rede = criarRede(modelo, pesos);
  pedido = 'uma casa';
  pegar('conhecidas').textContent = `${rede.classes.join(', ')}.`;
  mostrarProva(resultado);
  mudou();
  new ResizeObserver(redesenhar).observe(papel);
} catch {
  pegar('fala').textContent = 'Não consegui abrir. Recarregue a página.';
}
