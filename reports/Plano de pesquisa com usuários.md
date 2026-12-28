# Plano de pesquisa com usuários (dez/2026 – jan/2027)

Escrito em 17/12/2026, sobre o `main` em `25126a1` ("integra o histórico do Letterboxd no navegador").

## Por que pesquisar agora

Até o último commit, o site tinha um usuário só: o dono, que vê o próprio histórico gerado pela CLI.
Agora qualquer pessoa importa o export do Letterboxd na capa, no Dashboard ou no Wrapped, e o
arquivo é lido no navegador. Isso muda a pergunta. Antes era "o painel mostra o que eu quero ver?".
Agora é "um estranho chega ao próprio painel, entende o que vê e quer mostrar para alguém?".

Três fatos tornam a pesquisa a única fonte de resposta:

1. **O site não mede nada.** A CSP tem `default-src 'none'`, não há analytics e nada sai do
   navegador. Isso é uma escolha de privacidade, não um descuido. Também significa que não há
   funil, taxa de erro de importação ou página mais vista para consultar.
2. **O histórico importado mostra menos que a demonstração.** Mapa, pôsteres, diretores, gêneros,
   duração e idioma vêm do cache da TMDB, que o ZIP não traz. No Wrapped, os slides "Horas
   dedicadas" e "Assinatura" dependem desses dados. A pessoa vê a demonstração completa e, depois
   de importar, recebe uma versão menor. Ninguém sabe ainda se isso parece um limite honesto ou um
   defeito.
3. **O Wrapped de 2026 vai ser compartilhado em janeiro.** O que travar até lá trava na única
   janela de uso em massa do ano.

A revisão crítica de 15/12 (`reports/Revisão crítica para finalizar o projeto.md`) deixou duas
apostas sem dado de usuário: cortar painéis do dashboard (44 mil px de altura no celular) e abrir a
1.1 pela watchlist ("Fila"). As duas são testáveis aqui.

## Perguntas, hipóteses e decisões

Cada pergunta só entra se a resposta mudar uma decisão.

| # | Pergunta | Hipótese (o que esperamos achar) | Critério | Decisão que ela informa |
|---|---|---|---|---|
| P1 | Quem tem o ZIP consegue importar sozinho? | Sim, mas o caminho até o ZIP (Settings → Data no Letterboxd) é onde a pessoa se perde | ≥ 5 de 6 importam sem ajuda em até 3 min depois de ter o ZIP | Reescrever as instruções da capa e o estado de erro, ou deixar como está |
| P2 | Como a pessoa reage aos painéis que somem depois de importar? | Lê como defeito ("cadê o mapa?"), não como limite | ≥ 3 de 6 perguntam pelo que sumiu ou acham que algo quebrou | Avisar antes de importar o que fica de fora, ou mostrar o painel vazio com o motivo |
| P3 | Quem não usa o diário entende o aviso de importação em massa? | Não. O "recorde" de centenas de filmes num dia confunde | ≥ 2 dos participantes sem diário interpretam errado | Mudar o texto do aviso ou excluir esses dias por padrão |
| P4 | Qual slide do Wrapped a pessoa postaria, e por onde? | Arquétipo ou Idade cinéfila, nos stories do Instagram | ≥ 4 de 6 escolhem um slide e chegam ao PNG ou ao Compartilhar | Ordem dos slides e polimento do export antes de janeiro |
| P5 | A pessoa acredita que o arquivo não saiu do navegador? | A maioria supõe que foi enviado a um servidor | Resposta espontânea à pergunta "para onde foi o seu arquivo?" | Onde e como dizer isso na capa |
| P6 | Quais painéis as pessoas realmente usam? | O uso se concentra em até 6 seções | Top 3 por pessoa no questionário, ≥ 100 respostas | Lista de cortes do dashboard |
| P7 | O que faria alguém voltar ao site fora de dezembro? | Watchlist e "onde assistir" vencem meta anual e app instalável | Ordem no questionário e trabalhos citados nas entrevistas | Primeiro recurso da 1.1 |

P1 a P5 são de usabilidade e cabem antes do Natal. P6 e P7 precisam de volume e de conversa, e
ficam para janeiro, quando o Wrapped traz gente nova.

## Métodos e cronograma

| Rodada | Método | Quem | Quando | Responde |
|---|---|---|---|---|
| 1 | Teste de usabilidade moderado, remoto, 45 min | 6 pessoas (3 no computador, 3 no celular) | 18/12 recrutar · 21–23/12 sessões · 26–27/12 síntese | P1–P5 |
| — | Correções do que a rodada 1 achar | dono | 28–31/12 | — |
| 2 | Questionário curto (4 min), link no rodapé do site e nas comunidades | 100+ respostas | 4–18/1 | P6, P7, e quem topa conversar |
| 3 | Entrevistas (jobs to be done), 40 min | 6–8 pessoas que responderam ao questionário | 12–23/1 | P7, e o "porquê" de P6 |
| — | Síntese final e decisões da 1.1 | dono | 26–30/1 | — |

**Por que essa ordem.** A rodada 1 vem primeiro porque um bloqueio na importação estraga tanto o
Wrapped de janeiro quanto o recrutamento das rodadas 2 e 3. O questionário vem antes das entrevistas
porque serve de triagem: dá para chamar quem usa o diário e quem não usa, quem posta e quem não posta.

**O que ficou de fora e por quê.** Card sorting não se aplica: a estrutura é de três páginas e a
dúvida é de corte, não de organização. O questionário de top tasks responde isso com menos custo.
Teste A/B e diário de uso também ficam de fora, porque não há medição no site e o volume é baixo.

## Recrutamento

**Onde.** Comunidades brasileiras de cinema (grupos de Discord e Telegram de cineclubes,
r/Letterboxd e r/filmes, Bluesky e X com a tag #Letterboxd), amigos de amigos e, a partir de
janeiro, o link no rodapé do site. Para a rodada 1, evite amigos próximos do dono: eles perdoam
demais e já sabem o que o site faz.

**Mistura que importa na rodada 1 (6 pessoas).**

- 3 no computador e 3 no celular (o export baixado no celular e o seletor de arquivo do iOS são o
  maior risco do fluxo).
- Pelo menos 2 que **não** registram datas no diário (só marcam como visto), porque são elas que
  caem no aviso de importação em massa.
- Pelo menos 2 que nunca exportaram os dados do Letterboxd.
- Pelo menos 1 que usa pouco nota (sem `ratings.csv` útil).
- Volume variado: uma pessoa com menos de 100 filmes, uma com mais de 1.000.

**Questionário de triagem** (Google Forms ou similar, 2 min):

1. Há quanto tempo você usa o Letterboxd? *(menos de 6 meses · 6 meses a 2 anos · mais de 2 anos)*
2. Quantos filmes você tem marcados como vistos, mais ou menos? *(menos de 100 · 100–500 · 500–1.000 · mais de 1.000)*
3. Quando você vê um filme, você registra no diário com a data? *(sempre · às vezes · quase nunca, só marco como visto)*
4. Você dá nota aos filmes? *(quase sempre · às vezes · quase nunca)*
5. Você já baixou seus dados do Letterboxd (Settings → Data)? *(sim · não · não sabia que dava)*
6. Você já postou um resumo do ano (do Letterboxd, Spotify ou outro) nas redes? *(sim, todo ano · já postei · nunca)*
7. Em que aparelho você faria o teste? *(computador · celular Android · iPhone)*
8. Você topa uma chamada de vídeo de 45 min com tela compartilhada, entre 21 e 23/12? Se sim, deixe um contato.

Elimine quem tem menos de 30 filmes (o Wrapped tem pouco a mostrar) e quem trabalha com
desenvolvimento do site.

**Agradecimento.** Sem orçamento, um agradecimento nominal nos Créditos (com permissão) funciona
para esse público. Com orçamento, um vale de R$ 30–50 por sessão de 45 min.

## Ética e privacidade dos participantes

O teste pede que a pessoa importe o **próprio histórico** com a tela compartilhada. Títulos, datas e
notas aparecem na gravação. É pouco sensível, mas é pessoal, e o site inteiro foi desenhado para não
expor isso. A pesquisa precisa seguir a mesma régua.

- Antes de gravar, explique o que será gravado e peça consentimento em voz alta e por escrito.
- Ofereça sempre a alternativa: fazer as tarefas com a demonstração. A tarefa de importação continua
  válida (o arquivo é lido mesmo que a pessoa remova os dados logo depois).
- Não peça o ZIP. Não guarde o ZIP. Ao fim da sessão, a pessoa clica em **Remover meus dados**
  (isso também é uma tarefa).
- Trechos para o relatório só com primeiro nome trocado ou "P3", e sem título de filme que
  identifique alguém, salvo permissão.
- Apague as gravações 90 dias depois da síntese. No questionário, o e-mail é opcional e serve só
  para o convite de entrevista; apague depois da rodada 3 (LGPD: finalidade e necessidade).

**Texto de consentimento (para ler e colar no chat):**

> Esta conversa é sobre o site, não sobre você: não existe resposta errada, e se algo for difícil, a
> culpa é do site. Vou gravar a tela e o áudio só para rever depois. A gravação fica comigo e é
> apagada em até 90 dias. Se eu usar alguma frase sua no relatório, vai sem o seu nome. Você pode
> usar os dados de demonstração em vez dos seus, pausar ou parar quando quiser. Tudo bem gravar?

## Rodada 1: roteiro do teste de usabilidade (45 min)

**Preparação.** Peça que a pessoa esteja logada no Letterboxd, no aparelho combinado, com
compartilhamento de tela. **Não** peça para exportar antes: a exportação é a primeira tarefa.
Tenha à mão o link do site e uma planilha de observação (modelo mais abaixo).

Regra de ouro durante as tarefas: peça para pensar em voz alta, não ajude, não explique. Quando a
pessoa perguntar algo, devolva: "o que você acha?". Só intervenha depois de 3 min parada, e anote que
interveio (a tarefa conta como falha).

### Aquecimento (5 min)

- Leia o consentimento.
- "Me conta como o Letterboxd entra na sua rotina. Quando você abre, o que você faz lá?"
- "Você já viu alguma retrospectiva do seu ano de filmes? O que achou?"

### Contexto (5 min)

- "Quando foi a última vez que você quis saber algo sobre os filmes que viu, tipo quantos, quais,
  quando? O que você fez para descobrir?"
- "Se alguém te dissesse que existe um site que mostra estatísticas do seu Letterboxd, o que você
  esperaria encontrar?"

### Tarefas (25 min)

Leia cada tarefa como cenário, sem usar as palavras dos botões.

**T0. Primeira impressão (2 min).** Abra o site na capa.
"Sem clicar em nada: o que é este site? De quem são esses números?"
*Observe:* se percebe que é uma demonstração; se entende que pode usar o próprio histórico.

**T1. Pegar o próprio histórico (5 min, tempo máximo 8).**
"Você quer ver estas estatísticas com os seus filmes. Faça o que for preciso."
*Sucesso:* o ZIP baixado do Letterboxd está no aparelho.
*Observe:* se a pessoa acha sozinha as instruções da capa; se encontra Settings → Data; quanto tempo
o export leva; no celular, onde o arquivo foi parar.

**T2. Importar (3 min).**
(Continuação natural da T1.)
*Sucesso:* a capa ou o Dashboard mostra os números da pessoa.
*Observe:* clicou ou arrastou; se tentou abrir o ZIP antes; mensagens de erro; se percebeu que os
números mudaram. **Pergunte logo depois:** "Para onde você acha que o seu arquivo foi?" (P5)

**T3. Achar um mês (4 min).**
"Em que mês deste ano você viu mais filmes? Quais foram eles?"
*Sucesso:* chega a Ritmo mensal, fixa o mês e abre **Ver filmes**.
*Observe:* se usa o indicador da capa ou rola o Dashboard; se descobre o clique no mês.

**T4. Explorar livremente (5 min).**
"Dê uma olhada no seu painel como faria em casa. Me fala o que chama atenção, o que te surpreende e
o que não faz sentido."
*Observe (P2, P3):* reação à ausência do mapa, pôsteres, diretores e gêneros; reação ao aviso de dias
com 20 ou mais registros; onde para de rolar; seções que pula. **Se a pessoa não comentar nada sobre
o que sumiu, pergunte no fim:** "Comparando com a demonstração que você viu no começo, ficou faltando
alguma coisa?"

**T5. Wrapped (5 min).**
"Imagine que você vai postar o seu ano de filmes. Prepare o que você postaria."
*Sucesso:* escolhe um slide e baixa o PNG ou usa Compartilhar.
*Observe (P4):* qual slide escolhe e por quê; se percebe que pode mudar o ano e a cor; se arrasta,
usa setas ou toca; o que faz com o arquivo (no celular: abre a galeria? vai direto ao Instagram?).
**Pergunte:** "Por que esse e não outro? Tem algum que você não postaria de jeito nenhum?"

**T6. Sair com segurança (1 min).**
"Agora imagine que você fez tudo isso num computador emprestado. Antes de ir embora, o que você faria?"
*Sucesso:* encontra e usa **Remover meus dados**.

Depois de cada tarefa, pergunte: "De 1 a 7, quão fácil foi?" (Single Ease Question).

### Fechamento (10 min)

- "Se você pudesse mudar uma coisa no site, qual seria?"
- "Você voltaria aqui? Quando, e para quê?" (P7, primeira pista)
- "Para quem você mostraria isso?"
- "Tem algo que eu não perguntei e que você queria falar?"
- Confirme que a pessoa removeu os dados. Agradeça e explique o que acontece com a gravação.

### Planilha de observação (uma linha por participante e tarefa)

| Participante | Aparelho | Tarefa | Sucesso (sim/parcial/não) | Tempo | Ajuda? | SEQ (1–7) | O que fez | O que disse (literal) | Problema observado | Gravidade (0–4) |
|---|---|---|---|---|---|---|---|---|---|---|

**Gravidade** (escala de Nielsen): 0 não é problema · 1 cosmético · 2 menor, atrapalha um pouco ·
3 maior, atrasa muito ou confunde · 4 bloqueia a tarefa.

## Rodada 2: questionário (4 min)

**Onde fica.** Um link simples no rodapé, "Ajude a melhorar este site (4 min)", para um formulário
externo. Um link de navegação não fere a CSP nem envia nada do histórico. O formulário **não** recebe
dados do site: tudo o que ele sabe é o que a pessoa digita. Divulgue também nas comunidades da
rodada 1.

1. Você já importou o seu histórico neste site? *(sim · tentei e não consegui · não, só vi a demonstração)*
2. *(Se "tentei e não consegui")* O que aconteceu? *(aberta)*
3. Em que aparelho você usou? *(computador · celular · os dois)*
4. Quais destas partes foram mais úteis ou interessantes para você? **Escolha até 3.**
   *(Raio-x · Ritmo mensal · Quando você assiste (dias, horários, sequências) · O que você assiste
   (décadas, gêneros, diretores) · Suas notas · Padrões e vieses · Mapa de produção · Wrapped)*
5. E quais você pulou ou não entendeu? *(mesma lista, várias respostas)*
6. Você postou ou mandou algum slide do Wrapped para alguém? *(postei nas redes · mandei para alguém · baixei e não usei · não)*
7. *(Se postou)* Qual slide? *(lista dos slides)*
8. Ordene do que você mais usaria para o que menos usaria:
   - Ver a minha watchlist com duração e nota, e sortear um filme
   - Saber onde assistir cada filme da watchlist no Brasil
   - Uma meta de filmes no ano, com o ritmo para chegar lá
   - Um resumo de cada mês, não só do ano
   - Instalar o site no celular como aplicativo
   - Comparar o meu histórico com o de um amigo
9. Com que frequência você abriria o site se ele tivesse o item que você pôs em primeiro?
   *(toda semana · todo mês · só no fim do ano · provavelmente nunca)*
10. Quão decepcionado(a) você ficaria se este site deixasse de existir?
    *(muito · um pouco · nada, não faria diferença)*
11. O que faria você indicar este site para alguém? *(aberta)*
12. Topa uma conversa de 40 min em janeiro? Se sim, deixe um e-mail. Ele só serve para esse convite e
    é apagado depois.

**Análise.** Conte as escolhas da Q4 e da Q5 por seção. Seções que quase ninguém escolhe na Q4 e muita
gente marca na Q5 são as candidatas a corte. Na Q8, use a posição média. Cruze tudo com a Q1:
quem só viu a demonstração responde de outro lugar. A Q10 é a pergunta de Sean Ellis; 40% de "muito"
é a régua usual de que o produto encontrou o seu público, mas para um site de nicho e sazonal, use-a
para comparar ao longo do tempo, não como meta.

## Rodada 3: roteiro de entrevista (40 min)

Objetivo: entender o que levaria alguém a voltar ao site fora de dezembro, em termos de trabalho a
fazer ("quando eu..., quero..., para...") e não de recurso. Convide gente da Q12 do questionário,
misturando quem marcou "toda semana" e quem marcou "só no fim do ano" na Q9.

**Aquecimento (5 min).** Consentimento. "Me conta como foi o seu último fim de semana de filmes."

**Contexto: o momento de escolher (10 min).**
- "Pensa na última vez que você decidiu o que assistir. Me conta do começo: onde você estava, o que
  fez primeiro?"
- "Onde a sua watchlist entra nessa hora? Ela ajuda ou atrapalha?"
- "Como você descobre onde um filme está passando?"
- "O que você fez da última vez que não achou o filme em lugar nenhum?"

**Mergulho: acompanhar o próprio ritmo (10 min).**
- "Você tem alguma meta de filmes? Como acompanha?" (Se não tem: "Já teve? Por que parou?")
- "Fora o fim do ano, quando você olha para trás, para o que já viu? O que te leva a isso?"
- "Que pergunta sobre os seus filmes o Letterboxd não responde?"

**Reação (10 min).** Mostre, em sequência, três descrições curtas (texto, sem tela), na ordem
trocada a cada entrevista para não viciar:
1. "Uma página com a sua watchlist, com duração, nota da TMDB, onde assistir no Brasil e um botão de
   sortear."
2. "Uma meta anual: quantos filmes faltam e quantos por semana para chegar lá."
3. "O site instalado no celular como aplicativo, abrindo sem internet."

Para cada uma: "Em que momento da sua semana isso entraria? O que você deixaria de fazer?"
Ouça mais as histórias concretas do que as notas ("seria legal" não conta como sinal).

Pergunta obrigatória para a watchlist, porque ela depende de uma decisão de privacidade: "Para isso
funcionar, você precisaria importar o ZIP de novo sempre que mudar a watchlist. Você faria isso?
Com que frequência?"

**Fechamento (5 min).** "Se você só pudesse ter uma dessas, qual seria? Por quê?" "Tem algo que eu
não perguntei?"

## Síntese

### Rodada 1 (26–27/12)

1. Preencha a planilha de observação logo depois de cada sessão, enquanto a memória está fresca.
2. Escreva cada observação num cartão (um problema ou uma fala por cartão, com o código do
   participante) e faça um mapa de afinidade.
3. Para cada problema, registre quantos participantes passaram por ele e a pior gravidade
   observada. Corrija primeiro o que é gravidade 3–4 **e** apareceu em 2 ou mais pessoas.
4. Volte à tabela de hipóteses e marque cada uma como confirmada, refutada ou inconclusiva, com a
   evidência.

**Matriz de prioridade:**

| | Esforço baixo | Esforço alto |
|---|---|---|
| **Gravidade 3–4, ≥ 2 pessoas** | Corrigir até 31/12 | Corrigir até 31/12 se for importação ou Wrapped; senão, 1ª da fila de janeiro |
| **Gravidade 1–2 ou 1 pessoa** | Corrigir se sobrar tempo | Backlog, com a evidência anotada |

### Rodadas 2 e 3 (26–30/1)

- Questionário: tabelas da Q4/Q5 por seção, posição média da Q8, cruzamentos com a Q1 e a Q3.
- Entrevistas: uma frase de trabalho por participante, no formato "Quando eu ___, quero ___ para ___".
  Agrupe as frases parecidas. Um trabalho que aparece em 3 ou mais pessoas e que o site pode atender
  é candidato a recurso.
- Junte os dois: o recurso da 1.1 é o que aparece no topo da Q8 **e** tem um trabalho concreto por
  trás nas entrevistas.

### Modelo do relatório de síntese

```markdown
# Pesquisa com usuários: [rodada] — [datas]

## Resumo (3 frases)
O que aprendemos, o que vamos mudar, o que continua em aberto.

## Quem participou
Tabela: código, aparelho, tempo de Letterboxd, filmes, usa diário?, posta retrospectivas?

## Hipóteses
| # | Hipótese | Resultado | Evidência |

## Achados (do mais grave ao menos grave)
### [Título do achado como afirmação: "Quem usa o celular não encontra o ZIP baixado"]
- Quantos: N de 6
- Gravidade: 0–4
- O que aconteceu: ...
- Citação: "..." (P3)
- Recomendação: ...

## Decisões
O que muda, quem faz, até quando.

## Perguntas que continuam em aberto
```

### Destaques (para a seção de citações)

Separe de 5 a 10 trechos curtos que contem a história sem o resto do relatório: o momento em que
alguém travou, a reação ao próprio Wrapped, a frase sobre privacidade. Para cada trecho, anote o
participante, a tarefa e o minuto da gravação. Se forem para fora do projeto, transcreva o trecho em
vez de mostrar o vídeo.

## Riscos e vieses

- **Amostra de nicho e amiga.** Seis pessoas de comunidades de cinema não representam quem usa
  pouco o Letterboxd. Os resultados da rodada 1 mostram problemas, não proporções.
- **O dono como moderador.** Quem fez o site tende a explicar e a defender. Se possível, peça a outra
  pessoa para moderar e assista calado. Se não, siga o roteiro ao pé da letra.
- **Viés de dezembro.** Em dezembro todo mundo quer retrospectiva. A pergunta "você voltaria fora do
  fim do ano?" vai receber um "sim" otimista. Por isso a rodada 3 pede histórias concretas e não
  avaliações de ideia.
- **Questionário só pega quem gostou.** Quem desistiu na importação raramente rola até o rodapé.
  Compense divulgando o link também fora do site e lendo a Q2 com atenção.
- **Dados pessoais na gravação.** Ver a seção de ética.

## Próximos passos

1. **18/12:** publicar a triagem e chamar participantes; agendar 6 sessões entre 21 e 23/12.
2. **Antes da primeira sessão:** fazer uma sessão-piloto com alguém próximo para cronometrar o roteiro
   e confirmar que o export do Letterboxd chega em poucos minutos (se demorar, mude a T1 para
   "exporte agora e importe no fim da sessão").
3. **26–27/12:** síntese da rodada 1, com a lista de correções para antes de 31/12.
4. **Até 3/1:** link do questionário no rodapé das três páginas.
