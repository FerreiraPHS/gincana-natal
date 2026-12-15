export function organizarPodio(people) {
  return [1, 2, 3].map(posicao => ({
    posicao,
    lideres: people.filter(p => p.total > 0 && p.posicao === posicao),
  }));
}
