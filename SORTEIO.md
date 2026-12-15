# Sorteio secreto do Amigo da Onça

O site permanece fechado enquanto `public/sorteio-envelopes.json` não existir. Presente acima de R$ 50,00.

## Organizar e abrir

1. Instale Node e execute `npm ci`. Por padrão, o gerador usa os 13 participantes do placar e acrescenta Paulo. Para editar a lista, crie fora do repositório um JSON com uma lista de nomes, por exemplo `["Ana", "Bia", "Caio"]`, e informe seu caminho como segundo argumento. Confira a lista antes de gerar: nomes repetidos não são aceitos.
2. Execute `node scripts/sorteio.mjs "C:\caminho-privado\sorteio-novo" "C:\caminho-privado\participantes.json"`. Omita o segundo argumento para usar a lista padrão. A pasta de saída precisa ser nova, ter um diretório pai existente e estar fora da árvore do repositório; o gerador não sobrescreve sorteios.
3. Guarde `distribuicao-PRIVADA.json` em local privado e protegido. Ele contém nomes e códigos, sem os pares. Nunca o coloque no repositório, Pages, conversas de grupo ou ferramentas de publicação. O organizador que guarda os códigos pode usá-los para abrir os resultados; o sigilo perante ele não é garantido.
4. Copie apenas `envelopes-publicos.json` para `public/sorteio-envelopes.json`. Faça commit e publique pelo workflow do GitHub Pages. Verifique o site publicado antes de distribuir qualquer código. Não publique o arquivo privado nem a lista de resultados.
5. Entregue a cada pessoa somente seu próprio código, separadamente e por canal privado. Ela seleciona seu nome na seção Amigo da onça e digita o código. A abertura acontece no navegador, sem enviar o código ao site.

Para fechar, remova `public/sorteio-envelopes.json` e publique novamente. Arquivos já publicados podem permanecer no histórico e em caches; nunca reutilize códigos. Proteja o computador e a pasta privada: quem obtiver um código pode abrir o respectivo envelope. Não há recuperação de códigos perdidos além da cópia privada.
