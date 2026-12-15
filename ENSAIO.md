# Ensaio isolado

O ensaio usa `/ensaio/`, um banco D1 proprio (`ENSAIO_DB`) e um cookie separado. O callback Google continua sendo `/sorteio/callback`: ele encaminha ao ensaio apenas se o cookie e o state autenticado corresponderem a uma sessao nao expirada no D1 de ensaio. Sem o binding ou sem a tabela `ensaio_guard`, o ensaio retorna 503 e nunca usa o D1 real.

O banco comeca com dois convidados ficticios. A identidade autorizada do organizador deve ser cadastrada privadamente na tabela `participants`, nome `Paulo`, antes de ativar o ensaio; nao coloque o identificador em arquivos, logs, comandos de shell ou mensagens. Paulo entra no painel, gera um convite, acessa o proprio convite para se inscrever, abre o ensaio e consulta o resultado. Outra conta pode ser convidada antes da abertura.

Para configurar: criar o D1 dedicado, aplicar `migrations-ensaio`, cadastrar privadamente a identidade Google ja aprovada de Paulo, vincular `ENSAIO_DB` ao projeto Pages no ambiente correto e publicar o codigo no mesmo dominio que possui o callback autorizado. Confirmar que o Pages ainda tem `DB`, as configuracoes Google e `PUBLIC_ORIGIN`; nao trocar o DB oficial. Antes de disponibilizar o link, testar a sequencia com Google real e verificar novamente que o sorteio real segue fechado e inalterado.

Os testes locais usam dois bancos D1 separados e um provedor OIDC ficticio; nao comprovam a configuracao Google nem o deploy remoto. O banco dedicado criado em Cloudflare existe mas, em 15/12/2026, a API de consultas retornou erro 7404 ao tentar aplicar as migracoes; portanto ele nao esta pronto e nenhum link deve ser compartilhado.
