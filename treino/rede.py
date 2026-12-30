"""A rede neural: três camadas que procuram formas e uma que decide."""

import torch
from torch import nn


class Rede(nn.Module):
    def __init__(self, classes: int):
        super().__init__()
        self.formas1 = nn.Conv2d(1, 16, 5, padding=2)
        self.formas2 = nn.Conv2d(16, 32, 3, padding=1)
        self.formas3 = nn.Conv2d(32, 64, 3, padding=1)
        self.resumo = nn.Linear(64 * 3 * 3, 96)
        self.decisao = nn.Linear(96, classes)
        self.esquecer = nn.Dropout(0.3)
        self.juntar = nn.MaxPool2d(2)

    def forward(self, imagem: torch.Tensor) -> torch.Tensor:
        x = self.juntar(self.formas1(imagem).relu())
        x = self.juntar(self.formas2(x).relu())
        x = self.juntar(self.formas3(x).relu())
        x = self.resumo(self.esquecer(x.flatten(1))).relu()
        return self.decisao(self.esquecer(x))
