import { test } from 'node:test';
import assert from 'node:assert/strict';
import { organizarPodio } from '../src/data/podio.js';

const zeros = Array.from({length: 12}, (_, i) => ({name: `Pessoa ${i}`, total: 0, posicao: 2}));
test('uma pessoa pontua: zero nao entra e duas vagas aguardam', () => {
  const classificacao = [{name: 'Lider', total: 10, posicao: 1}, ...zeros];
  const slots = organizarPodio(classificacao);
  assert.equal(classificacao.length, 13);
  assert.deepEqual(slots.map(s => s.lideres.length), [1, 0, 0]);
  assert.deepEqual(slots.map(s => s.posicao), [1,2,3]);
});
test('tres lideres ocupam as tres vagas', () => {
  const classificacao = [1,2,3].map((posicao) => ({name: `Lider ${posicao}`, posicao, total: 40-posicao}));
  assert.deepEqual(organizarPodio(classificacao).map(s => s.lideres.length), [1,1,1]);
});
test('empate real compartilha posicao sem fabricar vaga', () => {
  const classificacao = [{name:'Ana',total:10,posicao:1}, {name:'Bia',total:10,posicao:1}, {name:'Caio',total:5,posicao:3}, ...zeros];
  assert.deepEqual(organizarPodio(classificacao).map(s => s.lideres.map(p => p.name)), [['Ana','Bia'],[],['Caio']]);
});
