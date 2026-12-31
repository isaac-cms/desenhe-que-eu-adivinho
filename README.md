# Desenhe que eu adivinho

[![treino](https://github.com/isaac-cms/desenhe-que-eu-adivinho/actions/workflows/treino.yml/badge.svg)](https://github.com/isaac-cms/desenhe-que-eu-adivinho/actions/workflows/treino.yml)
[![testes](https://github.com/isaac-cms/desenhe-que-eu-adivinho/actions/workflows/testes.yml/badge.svg)](https://github.com/isaac-cms/desenhe-que-eu-adivinho/actions/workflows/testes.yml)

Uma rede neural treinada do zero que adivinha desenhos, traço por traço, e mostra o que cada camada enxerga.

🔗 **Desenhar agora:** https://isaac-cms.github.io/desenhe-que-eu-adivinho/

## Como funciona

```text
GitHub Actions: baixar desenhos → pintar em 28 x 28 → treinar → prova → modelo
Navegador:      seu traço       → pintar em 28 x 28 → mesma rede → palpite
```

| Pasta | O que tem |
| --- | --- |
| `treino/` | Download dos desenhos, rede e treino, em Python com PyTorch |
| `modelo/` | Pesos, resultados e gabarito, gravados pelo próprio treino |
| `js/rede.js` | A rede refeita em JavaScript, sem biblioteca de IA |
| `js/imagem.js` | Transforma o traço na imagem que a rede vê |
| `testes/` | Conferem se o navegador e o treino chegam aos mesmos números |

A rede tem três camadas de convolução e duas densas, com 81.854 números ajustáveis. O modelo ocupa 164 KB e dá um palpite em cerca de 5 milissegundos no computador em que testei.

## Resultados

Treinada com 288 mil desenhos de 30 classes. A prova usou 36 mil que ficaram guardados até o fim.

| Medida | Resultado |
| --- | --- |
| Acertou de primeira | 94,6% |
| Resposta certa entre os três primeiros palpites | 98,8% |
| Classe mais fácil | envelope, 99% |
| Classe mais difícil | lua, 82% |

O erro mais comum é trocar banana por lua, e o contrário também acontece. Os números completos ficam em `modelo/resultado.json`.

A prova usa desenhos da mesma fonte do treino, e só os que o jogo original reconheceu. Com pessoas desenhando na página, o acerto pode ser menor.

## Decisões

- **Mesma imagem dos dois lados.** Se o navegador pintasse o traço um pouco diferente do treino, a rede erraria sem motivo aparente. As duas versões fazem a mesma conta, e um teste compara ponto por ponto.
- **Rede refeita em JavaScript.** Evita baixar uma biblioteca de vários megabytes e deixa mostrar o que acontece em cada camada. Um gabarito gerado no treino garante que a conta está certa.
- **Treino que qualquer pessoa repete.** O GitHub Actions baixa, treina, confere e só publica o modelo se os testes passarem. Não tem custo em repositórios públicos.
- **Desenhos variados.** No treino, cada desenho é girado, deslocado, espelhado e mudado de tamanho, para a rede não decorar.
- **Três grupos separados.** Um para treinar, um para escolher a melhor versão e um que só entra na prova final.

## Rodar no computador

```bash
python -m http.server 8000
```

Para treinar, com Python 3.13:

```bash
pip install -r treino/requirements.txt
python treino/treinar.py
node --test testes/*.test.js
```

Um treino rápido, para experimentar: `DESENHOS_POR_CLASSE=1000 VOLTAS=4 python treino/treinar.py`.

## Limites

- Ela só conhece 30 coisas e sempre escolhe uma, mesmo se o desenho for de outra.
- As porcentagens mostram a confiança da rede, que não é a mesma coisa que a chance real de acerto.
- Aprendeu com rabiscos rápidos. Um desenho muito caprichado ou sombreado pode confundir.

## Créditos

- Desenhos: [Quick, Draw!](https://github.com/googlecreativelab/quickdraw-dataset), do Google, licença [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Eles não ficam neste repositório; o treino baixa da fonte.
- Fonte [Shantell Sans](https://github.com/arrowtype/shantell-sans), licença OFL.
