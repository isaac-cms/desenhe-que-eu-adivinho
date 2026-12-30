import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LADO, pintar } from '../js/imagem.js';
import { abrirPesos, criarRede, virarChances } from '../js/rede.js';

const PASTA = process.env.PASTA_DO_MODELO ?? new URL('../modelo/', import.meta.url).pathname;
const ler = (nome) => JSON.parse(readFileSync(`${PASTA}/${nome}`, 'utf8'));
const arquivo = readFileSync(`${PASTA}/pesos.bin`);
const pesos = arquivo.buffer.slice(arquivo.byteOffset, arquivo.byteOffset + arquivo.byteLength);

test('abre números de 16 bits', () => {
  const curtos = Uint16Array.of(0x3c00, 0xc000, 0x3555, 0x0001, 0x0000, 0x7bff);
  const esperado = [1, -2, 0.33325195, 5.9604645e-8, 0, 65504];
  abrirPesos(curtos.buffer).forEach((valor, i) => assert.ok(Math.abs(valor - esperado[i]) <= Math.abs(esperado[i]) * 1e-6));
});

test('a rede em JavaScript dá o mesmo resultado que a do treino', () => {
  const rede = criarRede(ler('modelo.json'), pesos);
  const { imagens, saidas } = ler('gabarito.json');
  imagens.forEach((imagem, i) => {
    const { notas } = rede.pensar(Float32Array.from(imagem));
    saidas[i].forEach((esperada, j) => assert.ok(Math.abs(notas[j] - esperada) < 0.01, `desenho ${i}: ${notas[j]} e ${esperada}`));
  });
});

test('a imagem em JavaScript é igual à do treino', () => {
  for (const { tracos, imagem } of JSON.parse(readFileSync(new URL('./imagens.json', import.meta.url)))) {
    pintar(tracos).forEach((valor, i) => assert.ok(Math.abs(valor - imagem[i]) < 0.001));
  }
});

test('tamanho e lugar do desenho não mudam a imagem', () => {
  const desenho = [[[0, 0], [100, 0], [100, 60]], [[20, 20], [50, 40]]];
  const mexido = desenho.map((traco) => traco.map(([x, y]) => [x * 3 + 400, y * 3 - 90]));
  const [a, b] = [pintar(desenho), pintar(mexido)];
  a.forEach((valor, i) => assert.ok(Math.abs(valor - b[i]) < 1e-4));
});

test('um ponto só também vira imagem', () => {
  const imagem = pintar([[[50, 50]]]);
  assert.equal(imagem.length, LADO * LADO);
  assert.ok(imagem.some((valor) => valor > 0) && imagem.every((valor) => valor >= 0 && valor <= 1));
});

test('as chances somam 1 e mantêm a ordem', () => {
  const chances = virarChances([1, 3, 2, 900]);
  assert.ok(Math.abs(chances.reduce((a, b) => a + b) - 1) < 1e-9);
  assert.equal(chances.indexOf(Math.max(...chances)), 3);
});
