# Avaliação da importação no navegador (28/12/2026)

Avaliação heurística, feita antes dos testes com pessoas do [plano de pesquisa](<Plano de pesquisa com usuários.md>).
Ela não substitui as sessões: mostra o que um roteiro automatizado consegue ver, não o que uma pessoa
entende. Base: `main` em `8e75d7e`.

## Como foi feito

- Site público gerado como no CI: `python -m tests.e2e.fixture_site build/e2e-public-1300 --no-posters --public --films 1300`.
- Três exports sintéticos no formato do Letterboxd (pasta `letterboxd-usuario-…-utc/`, com `profile.csv`,
  `watchlist.csv`, `reviews.csv` e `comments.csv` junto, como no export real):
  - **diarista**: 420 filmes em 2024–2026, todos no diário, com nota e 34 revisitas;
  - **sem diário**: 780 filmes só no `watched.csv`, 600 deles marcados num único dia (quem migrou de outro app), 30% com nota;
  - **iniciante**: 38 filmes em 2026, sem notas.
- Cada perfil foi importado na capa e depois aberto no Dashboard e no Wrapped, no computador (1366×820)
  e no celular (390×844). Também foram testados seis arquivos errados.
- Nenhum erro no console e nenhuma requisição para fora do site em nenhum cenário.

**O que ficou de fora:** a T1 do plano (baixar o ZIP no Letterboxd), porque o `letterboxd.com` não está
acessível daqui, e o seletor de arquivos real do iOS e do Android. Os dois continuam sendo o maior risco
e só se testam com pessoas.

## O que funciona

- **A importação é rápida.** De 240 a 290 ms entre escolher o arquivo e ver os números, nos três perfis e nos dois aparelhos.
- **Os erros são claros e não apagam nada.** ZIP cortado, dois exports no mesmo ZIP e PDF dão mensagens
  diferentes e acionáveis, e a demonstração continua na tela. O ZIP recompactado no Mac (com pasta extra e `__MACOSX/`) é lido sem reclamar.
- **O Wrapped com o histórico importado tem mais slides que a demonstração pública** (10 contra 5): o
  público omite o que depende do histórico individual, e o importado tem esse histórico. A hipótese P2
  do plano ("o importado parece menor") vale para o Dashboard, não para o Wrapped.
- **O Wrapped explica o que falta:** "Alguns slides ficaram de fora: as horas de cinema, os diretores e
  os idiomas vêm do cache da TMDB, que o export do Letterboxd não traz."
- **O aviso de importação em massa acerta o caso** ("10 mar 2023 com 601 registros… ficam fora dos
  gráficos") e oferece o botão para incluí-los.

## Problemas, do mais grave ao menos grave

Gravidade na escala do plano: 4 bloqueia · 3 atrasa muito ou confunde · 2 atrapalha · 1 cosmético.

### 1. No celular, quem chega pelo Wrapped não acha onde importar (gravidade 3, corrigido)

**Corrigido em 28/12:** sem histórico importado, o botão "Importar meu histórico" fica antes do primeiro slide, o bloco recolhido passou a se chamar "Arquivo do Letterboxd, nome no rodapé e importações em massa", e o status deixou de dizer "abaixo". Teste: `tests/e2e/import.test.mjs`.

Em janeiro, a porta de entrada mais provável é um slide compartilhado que leva ao Wrapped. No celular, a
primeira tela diz "Dados de luquitros · 1.229 filmes… Você pode importar seu arquivo abaixo". O
"abaixo" fica a 1.490 px do topo, quase dois celulares de rolagem, depois de todos os slides e
controles, **dentro de um bloco fechado** chamado "Outro export, nome no rodapé e importações em massa".
"Outro export" soa como o export de outra pessoa, não como "o seu".

*Sugestão:* sem histórico importado, mostrar o botão "Importar meu histórico" logo abaixo dessa frase
(antes do primeiro slide), ou abrir o bloco e trocar o título para algo como "Seu histórico, nome no rodapé e importações em massa".

### 2. O Dashboard esconde 10 painéis sem dizer por quê (gravidade 3, corrigido)

**Corrigido em 28/12:** com o histórico importado, o Dashboard mostra, junto dos avisos de datas, que o mapa, os gêneros, os diretores, a duração e Padrões e vieses aparecem só na demonstração, porque vêm da TMDB. Teste: `tests/e2e/import.test.mjs`.

Depois de importar, somem: O que você assiste (gêneros, diretores, idiomas), Duração, Você × TMDB,
Padrões e vieses (com os quatro painéis dele) e o Mapa de produção. A página termina em "Suas notas" e
os Créditos continuam dizendo que "países, gêneros, equipe, elenco e pôsteres vêm da TMDB". Quem viu a
demonstração (com o mapa) não tem como saber se é um limite ou um defeito. O Wrapped já tem o aviso
certo. O Dashboard não tem nenhum.

*Sugestão:* reusar no Dashboard o mesmo aviso do Wrapped, uma linha só, logo depois da faixa de importação.

### 3. Na capa do celular, o botão de importar fica a uma tela e meia de distância (gravidade 2, corrigido)

**Corrigido em 28/12:** atalho "Ver com o seu histórico do Letterboxd" na primeira tela, que rola até o botão e o foca.

No computador, "Importar meu histórico" aparece na primeira tela (y = 678 de 820). No celular ele fica
em y = 1.259, depois dos cartões do Dashboard e do Wrapped, logo acima dos Créditos. A primeira tela só
mostra "1.229 filmes" sob a marca "luquitros · cinema". Nada nela diz que dá para usar o próprio
histórico. É exatamente a T0 do plano ("de quem são esses números?").

*Sugestão:* uma linha na primeira tela ("Veja com o seu Letterboxd →") que rola até a faixa de importação.

### 4. Sem diário, a capa e o Dashboard mostram números que não batem (gravidade 2, corrigido)

**Corrigido em 28/12:** a capa mostra, sob os indicadores, quantos registros e de que dia ficaram fora das médias, com link para o Dashboard.

No perfil sem diário, o título diz "780 filmes.", e logo abaixo aparecem "179 registros", "média por ano
60" e "mês recorde 11". A diferença é a importação em massa, que fica fora por padrão. O aviso explica,
mas só no Dashboard e depois dos números: na capa, os indicadores aparecem sem explicação nenhuma.

*Sugestão:* na capa, quando houver dias excluídos, uma linha curta sob os indicadores, como "601
registros de 10 mar 2023 ficaram fora (importação em massa)". É a hipótese P3 do plano: vale observar
nas sessões se o aviso do Dashboard basta.

### 5. Arquivo certo do lugar errado: mensagem genérica (gravidade 1, corrigido)

**Corrigido em 28/12:** mensagens próprias para `watchlist.csv`, `ratings.csv` sozinho, arquivo que não é do export e ZIP sem `diary.csv` nem `watched.csv`.

Com `watchlist.csv` sozinho, um ZIP sem `watched.csv` ou um PDF, a mensagem é a mesma: "Não encontrei
filmes com datas válidas. Escolha o ZIP do Letterboxd, diary.csv ou watched.csv." Ela é correta. Para o
caso da watchlist, que é o erro mais provável entre quem abre o ZIP e escolhe um CSV, dava para dizer
"Esse é o watchlist.csv (filmes que você quer ver). Escolha o ZIP inteiro ou o watched.csv."

### 6. A marca do dono continua no histórico de outra pessoa (gravidade 1, corrigido em parte)

**Corrigido em parte em 28/12:** o crédito do dono sai do rodapé quando há histórico importado. O nome do site no cabeçalho continua, por ser o nome do site, não um crédito.

Com o histórico importado, o cabeçalho segue "luquitros · cinema" e o rodapé "luquitros ·
letterboxd.com/luquitros". A linha "seu histórico · nesta aba" ajuda, e os slides exportados não levam o
nome. É cosmético, mas vale observar nas sessões se alguém pergunta "de quem é isso?".

## Oportunidade (não é defeito)

Três dos painéis que somem não precisam da TMDB e poderiam sair do próprio ZIP:

- **atraso entre ver e registrar**: `Date` contra `Watched Date` no `diary.csv`;
- **notas altas por ano**: o `ratings.csv`;
- **décadas sem nenhum filme** ("terra incógnita"): a coluna `Year`.

Isso reduziria a diferença entre demonstração e histórico importado sem tocar na TMDB nem na privacidade.
O custo é levar essas três contas do Python (`metrics.py`) para o `import-stats.js`.

## O que muda no plano de pesquisa

- As tarefas T0, T2 e T5 continuam, mas agora com algo específico para observar: se a pessoa encontra
  a importação no Wrapped do celular (problema 1) e se pergunta pelos painéis que sumiram (problema 2).
- Se os problemas 1 e 2 forem corrigidos antes das sessões, a rodada 1 serve para confirmar as
  correções e para a T1 (baixar o ZIP), que esta avaliação não alcança.
- As datas da rodada 1 (21–23/12) já passaram. Proposta: 5–9/1, com 5 pessoas.
