// A mesma rede de `treino/rede.py`, calculada aqui sem biblioteca. Cada camada é só multiplicar e somar.

/** Números de 16 bits, como foram gravados no treino, para números comuns. */
export function abrirPesos(arquivo) {
  const curtos = new DataView(arquivo);
  return Float32Array.from({ length: arquivo.byteLength / 2 }, (_, i) => {
    const bits = curtos.getUint16(i * 2, true);
    const sinal = bits & 0x8000 ? -1 : 1;
    const expoente = (bits >> 10) & 0x1f;
    const fracao = bits & 0x3ff;
    return expoente ? sinal * 2 ** (expoente - 25) * (1024 + fracao) : sinal * 2 ** -24 * fracao;
  });
}

/** Passa cada filtro pela imagem. Onde a forma combina com o filtro, o resultado é alto. */
function procurarFormas({ dados, canais, lado }, filtros, ajustes, tamanho) {
  const saidas = ajustes.length;
  const borda = (tamanho - 1) / 2;
  const area = lado * lado;
  const resultado = new Float32Array(saidas * area);
  for (let s = 0; s < saidas; s += 1) {
    for (let c = 0; c < canais; c += 1) {
      for (let fy = 0; fy < tamanho; fy += 1) {
        for (let fx = 0; fx < tamanho; fx += 1) {
          const peso = filtros[((s * canais + c) * tamanho + fy) * tamanho + fx];
          const [dy, dx] = [fy - borda, fx - borda];
          for (let y = Math.max(0, -dy); y < Math.min(lado, lado - dy); y += 1) {
            for (let x = Math.max(0, -dx); x < Math.min(lado, lado - dx); x += 1) {
              resultado[s * area + y * lado + x] += peso * dados[c * area + (y + dy) * lado + x + dx];
            }
          }
        }
      }
    }
    for (let i = s * area; i < (s + 1) * area; i += 1) resultado[i] = Math.max(0, resultado[i] + ajustes[s]);
  }
  return { dados: resultado, canais: saidas, lado };
}

/** Guarda só o valor mais forte de cada quadrado de 2 x 2. */
function resumirAreas({ dados, canais, lado }) {
  const novo = Math.floor(lado / 2);
  const resultado = new Float32Array(canais * novo * novo);
  for (let c = 0; c < canais; c += 1) {
    for (let y = 0; y < novo; y += 1) {
      for (let x = 0; x < novo; x += 1) {
        const i = (c * lado + y * 2) * lado + x * 2;
        resultado[(c * novo + y) * novo + x] = Math.max(dados[i], dados[i + 1], dados[i + lado], dados[i + lado + 1]);
      }
    }
  }
  return { dados: resultado, canais, lado: novo };
}

function combinar(entrada, pesos, ajustes) {
  return ajustes.map((ajuste, s) => {
    let soma = ajuste;
    for (let i = 0; i < entrada.length; i += 1) soma += pesos[s * entrada.length + i] * entrada[i];
    return soma;
  });
}

/** Transforma as notas em porcentagens que somam 1. */
export function virarChances(notas) {
  const maior = notas.reduce((a, b) => Math.max(a, b));
  const forcas = Array.from(notas, (nota) => Math.exp(nota - maior));
  const total = forcas.reduce((a, b) => a + b);
  return forcas.map((forca) => forca / total);
}

export function criarRede({ classes, camadas }, arquivo) {
  const todos = abrirPesos(arquivo);
  const pesos = Object.fromEntries(Object.entries(camadas).map(([nome, { inicio, formato }]) => (
    [nome, todos.subarray(inicio, inicio + formato.reduce((a, b) => a * b))]
  )));

  /** Devolve as notas de cada classe e o que cada camada enxergou no caminho. */
  function pensar(imagem) {
    let atual = { dados: imagem, canais: 1, lado: Math.sqrt(imagem.length) };
    const visoes = [];
    for (const camada of ['formas1', 'formas2', 'formas3']) {
      const [, , , tamanho] = camadas[`${camada}.weight`].formato;
      const formas = procurarFormas(atual, pesos[`${camada}.weight`], pesos[`${camada}.bias`], tamanho);
      visoes.push(formas);
      atual = resumirAreas(formas);
    }
    const resumo = combinar(atual.dados, pesos['resumo.weight'], pesos['resumo.bias']).map((valor) => Math.max(0, valor));
    return { notas: combinar(resumo, pesos['decisao.weight'], pesos['decisao.bias']), visoes };
  }

  return { classes, pensar };
}
