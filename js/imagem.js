// Transforma os traços na imagem de 28 x 28 que a rede vê. A mesma conta de `treino/desenhos.py`.

export const LADO = 28;
const GROSSURA = 1.8;
const MARGEM = 2;

/** `tracos` é uma lista de traços; cada traço, uma lista de pontos [x, y]. */
export function pintar(tracos) {
  const pontos = tracos.flat();
  const limites = [0, 1].map((eixo) => {
    const valores = pontos.map((ponto) => ponto[eixo]);
    return [valores.reduce((a, b) => Math.min(a, b)), valores.reduce((a, b) => Math.max(a, b))];
  });
  const maiorLado = Math.max(...limites.map(([menor, maior]) => maior - menor), 1);
  const escala = (LADO - 2 * MARGEM) / maiorLado;
  const ajustar = (ponto) => ponto.map((valor, eixo) => (valor - (limites[eixo][0] + limites[eixo][1]) / 2) * escala + LADO / 2);

  const linhas = tracos.flatMap((traco) => {
    const ajustado = traco.map(ajustar);
    if (ajustado.length === 1) return [[ajustado[0], ajustado[0]]];
    return ajustado.slice(1).map((ponto, i) => [ajustado[i], ponto]);
  });

  const imagem = new Float32Array(LADO * LADO).fill(Infinity);
  for (const [[ax, ay], [bx, by]] of linhas) {
    const [dx, dy] = [bx - ax, by - ay];
    const tamanho = Math.max(dx * dx + dy * dy, 1e-6);
    for (let i = 0; i < imagem.length; i += 1) {
      const px = (i % LADO) + 0.5 - ax;
      const py = Math.floor(i / LADO) + 0.5 - ay;
      const t = Math.min(1, Math.max(0, (px * dx + py * dy) / tamanho));
      imagem[i] = Math.min(imagem[i], Math.hypot(px - t * dx, py - t * dy));
    }
  }
  return imagem.map((distancia) => Math.min(1, Math.max(0, GROSSURA / 2 + 0.5 - distancia)));
}
