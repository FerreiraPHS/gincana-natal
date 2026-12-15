# Amigo da Onça no Cloudflare Pages

O sorteio usa Pages Functions, D1 e login Google no domínio https://gincana.aiblackops.com.br. A migração 0003 preserva a conta Google previamente vinculada a Paulo e cria uma lista independente da gincana, inicialmente com Paulo e João (neto). O sorteio permanece fechado até Paulo abri-lo no painel.

## Organização

Paulo acessa /sorteio/, entra com a conta Google já aprovada e abre o painel do organizador. Gere um convite e copie o link exibido: o segredo aparece uma única vez e somente seu resumo criptográfico é guardado. Compartilhe o link apenas com a família; qualquer pessoa que o tenha pode solicitar inscrição. O convite não comprova participação em grupo algum. Gerar outro convite revoga o anterior; o painel também permite revogá-lo e remover inscrições antes da abertura.

Cada convidado abre o link completo, entra com Google e confirma sua inscrição com o nome do perfil. O identificador Google é único; contas já inscritas não geram duplicatas. Se o nome já estiver em uso, procure Paulo. O fragmento do convite é trocado por POST antes do OAuth e não segue ao callback. Não registre URLs, corpos de requisição, cookies ou tokens em logs. O acesso administrativo ao D1 deve ser privado, pois permite ler todos os pares.

Ao abrir, a lista é congelada e os pares são gravados atomicamente, uma única vez, sem autoatribuição. João participa como recebedor e seu próprio resultado é o único nome que sobra para presentear; somente Paulo o vê no painel para repassar. Os demais veem apenas o próprio resultado ao tocar em Sortear. Não abra o sorteio para testar em produção.

## Configuração e testes

O binding D1 chama-se DB. Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET e PUBLIC_ORIGIN no Pages; a origem e o callback Google devem corresponder ao domínio público. O fluxo solicita openid e profile; não solicita e-mail. O teste `node --test scripts/pages-integration.test.mjs` usa D1 local e provedor OIDC fictício. `npm run build:cloudflare` gera a versão do Pages. O teste antigo em /teste-sorteio/ é independente.
