"""Baixa os traços do Quick, Draw! e os transforma nas imagens que a rede vê."""

import json
import urllib.parse
import urllib.request

import numpy as np

ENDERECO = "https://storage.googleapis.com/quickdraw_dataset/full/simplified/{}.ndjson"
LADO = 28
GROSSURA = 1.8  # largura do traço, em pontos da imagem de 28 x 28
MARGEM = 2.0

# Nome no Quick, Draw!: nome na página, com artigo.
CLASSES = {
    "airplane": "um avião", "apple": "uma maçã", "banana": "uma banana", "bicycle": "uma bicicleta",
    "butterfly": "uma borboleta", "car": "um carro", "cat": "um gato", "chair": "uma cadeira",
    "clock": "um relógio", "cloud": "uma nuvem", "elephant": "um elefante", "envelope": "um envelope",
    "eyeglasses": "um par de óculos", "fish": "um peixe", "flower": "uma flor", "guitar": "um violão",
    "house": "uma casa", "ice cream": "um sorvete", "key": "uma chave", "ladder": "uma escada",
    "moon": "uma lua", "mushroom": "um cogumelo", "pizza": "uma pizza", "sailboat": "um barco",
    "scissors": "uma tesoura", "snail": "um caracol", "star": "uma estrela", "sun": "um sol",
    "tree": "uma árvore", "umbrella": "um guarda-chuva",
}


def baixar(classe: str, quantidade: int) -> list[list[np.ndarray]]:
    """Lê do começo do arquivo só até juntar a quantidade pedida. O arquivo inteiro passa de 50 MB."""
    endereco = ENDERECO.format(urllib.parse.quote(classe))
    desenhos = []
    with urllib.request.urlopen(endereco, timeout=60) as resposta:
        for linha in resposta:
            registro = json.loads(linha)
            if registro["recognized"]:
                desenhos.append([np.array(traco[:2], dtype=np.float32).T for traco in registro["drawing"]])
            if len(desenhos) == quantidade:
                break
    return desenhos


def pintar(tracos: list[np.ndarray]) -> np.ndarray:
    """Desenha os traços no centro de uma imagem de 28 x 28, com valores de 0 a 1.

    `js/imagem.js` faz a mesma conta. As duas precisam ser iguais, ou a rede veria no
    navegador uma imagem diferente das que conheceu no treino.
    """
    pontos = np.concatenate(tracos)
    menor, maior = pontos.min(axis=0), pontos.max(axis=0)
    escala = (LADO - 2 * MARGEM) / max(float((maior - menor).max()), 1.0)
    centro = (menor + maior) / 2

    inicios, fins = [], []
    for traco in tracos:
        ajustado = (traco - centro) * escala + LADO / 2
        inicios.append(ajustado[:-1] if len(ajustado) > 1 else ajustado)
        fins.append(ajustado[1:] if len(ajustado) > 1 else ajustado)
    a, b = np.concatenate(inicios), np.concatenate(fins)

    eixo = np.arange(LADO, dtype=np.float32) + 0.5
    grade = np.stack(np.meshgrid(eixo, eixo), axis=-1).reshape(-1, 1, 2)
    direcao = b - a
    tamanho = np.maximum((direcao**2).sum(axis=1), 1e-6)
    posicao = np.clip(((grade - a) * direcao).sum(axis=2) / tamanho, 0, 1)
    distancia = np.sqrt((((a + posicao[..., None] * direcao) - grade) ** 2).sum(axis=2)).min(axis=1)
    return np.clip(GROSSURA / 2 + 0.5 - distancia, 0, 1).reshape(LADO, LADO).astype(np.float32)
