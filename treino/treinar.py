"""Treina a rede do zero e grava o modelo que a página usa. Roda no GitHub Actions."""

import json
import os
import random
from concurrent.futures import ProcessPoolExecutor
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import numpy as np
import torch
from torch import nn

from desenhos import CLASSES, baixar, pintar
from rede import Rede

PASTA = Path(__file__).parent.parent / "modelo"
POR_CLASSE = int(os.environ.get("DESENHOS_POR_CLASSE", 12_000))
VOLTAS = int(os.environ.get("VOLTAS", 14))
LOTE = 256
SEMENTE = 7


def preparar(classe: str) -> np.ndarray:
    return np.stack([pintar(tracos) for tracos in baixar(classe, POR_CLASSE)])


def variar(imagens: torch.Tensor) -> torch.Tensor:
    """Gira, aumenta, desloca e espelha um pouco cada desenho, para a rede não decorar."""
    n = len(imagens)
    angulo = (torch.rand(n) - 0.5) * 0.5
    escala = 1 + (torch.rand(n) - 0.5) * 0.24
    lado = torch.where(torch.rand(n) < 0.5, -1.0, 1.0)
    seno, cosseno = angulo.sin() * escala, angulo.cos() * escala
    matriz = torch.zeros(n, 2, 3)
    matriz[:, 0, 0], matriz[:, 0, 1] = cosseno * lado, -seno
    matriz[:, 1, 0], matriz[:, 1, 1] = seno * lado, cosseno
    matriz[:, :, 2] = (torch.rand(n, 2) - 0.5) * 0.14
    grade = nn.functional.affine_grid(matriz, list(imagens.shape), align_corners=False)
    return nn.functional.grid_sample(imagens, grade, align_corners=False)


@torch.no_grad()
def prever(rede: Rede, imagens: torch.Tensor) -> torch.Tensor:
    rede.eval()
    return torch.cat([rede(parte) for parte in imagens.split(1_000)])


def gravar(rede: Rede, metricas: dict, exemplos: torch.Tensor) -> None:
    """Pesos em 16 bits, um atrás do outro, e um índice em JSON que diz onde cada um começa."""
    PASTA.mkdir(exist_ok=True)
    camadas, partes, inicio = {}, [], 0
    for nome, valor in rede.state_dict().items():
        numeros = valor.numpy()
        camadas[nome] = {"inicio": inicio, "formato": list(numeros.shape)}
        partes.append(numeros.astype("<f2").ravel())
        inicio += numeros.size
    np.concatenate(partes).tofile(PASTA / "pesos.bin")
    (PASTA / "modelo.json").write_text(json.dumps(
        {"classes": list(CLASSES.values()), "camadas": camadas}, ensure_ascii=False, indent=1) + "\n")
    (PASTA / "resultado.json").write_text(json.dumps(metricas, ensure_ascii=False, indent=1) + "\n")

    # Um gabarito para conferir se a versão em JavaScript chega aos mesmos números.
    rede.half().float()
    (PASTA / "gabarito.json").write_text(json.dumps({
        "imagens": [[round(float(x), 4) for x in imagem.ravel()] for imagem in exemplos.numpy()],
        "saidas": [[round(float(x), 4) for x in saida] for saida in prever(rede, (exemplos * 10_000).round() / 10_000)],
    }) + "\n")


def main() -> None:
    random.seed(SEMENTE)
    np.random.seed(SEMENTE)
    torch.manual_seed(SEMENTE)

    with ProcessPoolExecutor() as processos:
        grupos = list(processos.map(preparar, CLASSES))
    imagens = {"treino": [], "ajuste": [], "prova": []}
    respostas = {"treino": [], "ajuste": [], "prova": []}
    for numero, grupo in enumerate(grupos):
        # 80% para treinar, 10% para acompanhar e 10% guardados para a prova final.
        cortes = [int(len(grupo) * 0.8), int(len(grupo) * 0.9)]
        for nome, parte in zip(imagens, np.split(grupo[np.random.permutation(len(grupo))], cortes)):
            imagens[nome].append(parte)
            respostas[nome].append(np.full(len(parte), numero))
    x = {nome: torch.from_numpy(np.concatenate(partes)).unsqueeze(1) for nome, partes in imagens.items()}
    y = {nome: torch.from_numpy(np.concatenate(partes)) for nome, partes in respostas.items()}
    print({nome: len(valor) for nome, valor in y.items()}, flush=True)

    rede = Rede(len(CLASSES))
    passos = VOLTAS * (len(x["treino"]) // LOTE + 1)
    ajuste = torch.optim.AdamW(rede.parameters(), lr=3e-3, weight_decay=1e-3)
    ritmo = torch.optim.lr_scheduler.OneCycleLR(ajuste, max_lr=3e-3, total_steps=passos)
    erro = nn.CrossEntropyLoss(label_smoothing=0.05)
    melhor, guardada, historico = 0.0, None, []
    for volta in range(1, VOLTAS + 1):
        rede.train()
        for parte in torch.randperm(len(x["treino"])).split(LOTE):
            ajuste.zero_grad()
            erro(rede(variar(x["treino"][parte])), y["treino"][parte]).backward()
            ajuste.step()
            ritmo.step()
        acerto = (prever(rede, x["ajuste"]).argmax(1) == y["ajuste"]).float().mean().item()
        historico.append(round(acerto, 4))
        print(f"volta {volta}: {acerto:.1%}", flush=True)
        if acerto > melhor:
            melhor, guardada = acerto, {nome: valor.clone() for nome, valor in rede.state_dict().items()}
    rede.load_state_dict(guardada)

    saidas = prever(rede, x["prova"])
    primeiras = saidas.topk(3, dim=1).indices
    certas = primeiras[:, 0] == y["prova"]
    nomes = list(CLASSES.values())
    trocas = torch.zeros(len(nomes), len(nomes), dtype=torch.int64)
    for certa, dita in zip(y["prova"], primeiras[:, 0]):
        trocas[certa, dita] += 1
    por_classe = {nome: round(trocas[i, i].item() / trocas[i].sum().item(), 4) for i, nome in enumerate(nomes)}
    trocas.fill_diagonal_(0)
    piores = [divmod(posicao.item(), len(nomes)) for posicao in trocas.flatten().topk(8).indices]
    metricas = {
        "data": datetime.now(ZoneInfo("America/Sao_Paulo")).date().isoformat(),
        "desenhos": {nome: len(valor) for nome, valor in y.items()},
        "parametros": sum(peso.numel() for peso in rede.parameters()),
        "acerto_na_prova": round(certas.float().mean().item(), 4),
        "acerto_entre_tres": round((primeiras == y["prova"].unsqueeze(1)).any(1).float().mean().item(), 4),
        "acerto_por_classe": dict(sorted(por_classe.items(), key=lambda item: -item[1])),
        "trocas_mais_comuns": [
            {"era": nomes[era], "disse": nomes[disse], "vezes": trocas[era, disse].item()} for era, disse in piores
        ],
        "historico": historico,
    }
    print(json.dumps(metricas, ensure_ascii=False, indent=1))
    amostra = torch.randperm(len(x["prova"]))[:12]
    gravar(rede, metricas, x["prova"][amostra])


if __name__ == "__main__":
    main()
