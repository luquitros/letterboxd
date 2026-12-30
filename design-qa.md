# Wrapped · Revisão da opção 2

## Estado verificado

O teste usou o editor em português, o ano de 2024 e o quarto slide, “Mês a mês”. O ZIP sintético contém 80 filmes e 94 sessões. As contagens do gráfico vêm do diário de teste, inclusive as três sessões em agosto e as 14 em dezembro.

| Evidência | Caminho no ambiente | Dimensões |
| --- | --- | --- |
| Referência escolhida | `/workspace/generated_images/exec-9682507d-44b1-490e-9723-630c3318d95e.png` | 1487 × 1058 |
| Implementação em Chromium | `/workspace/wrapped-preview/desktop.png` | 1487 × 1058 |
| Implementação com emulação de toque | `/workspace/wrapped-preview/celular.png` | 390 × 844 |
| Ajustes no celular | `/workspace/wrapped-preview/celular-ajustes.png` | 390 × 844 |
| Índice no celular | `/workspace/wrapped-preview/celular-index.png` | 390 × 844 |
| Exportação do slide | `/workspace/wrapped-preview/story.png` | 1080 × 1920 |

A referência e a captura de desktop têm as mesmas dimensões. Cada captura de navegador usa um pixel por pixel CSS, sem moldura. A referência mostra o desktop. A versão móvel é uma adaptação verificada com Playwright em Chromium.

## Comparação com a referência

Em `/workspace/wrapped-preview/qa.jpg`, as duas telas foram reduzidas na mesma escala. A prévia fica à esquerda, os controles à direita, a navegação abaixo do filme e a ação principal em verde. O story segue a proporção de exportação 9∶16. Por isso, o quadro mede 468 × 832 px na captura grande e é mais estreito que o do conceito.

O recorte `/workspace/wrapped-preview/ajustes-comparacao.png` compara a coluna de ajustes em escala 1∶1. Os campos têm a mesma largura, as quatro cores têm alvos circulares de 48 px e as ações compartilham a linha de base. O indicador de seleção combina cor e marca de verificação.

## Antes e depois

| Antes | Mudança e motivo |
| --- | --- |
| Avisos e remoção de dados ocupavam o topo. No celular, a prévia começava perto de 565 px. | “Histórico” reúne os avisos e a troca de arquivo. A remoção pede confirmação. A prévia começa em 219 px e os dois downloads cabem na primeira tela de 390 × 844. |
| As bolinhas indicavam posição, sem identificar o conteúdo. | O contador abre um índice com o título de cada slide. Quem usa teclado mantém o foco no item selecionado. |
| O nome ficava junto dos ajustes de importação. | Nome e cor aparecem ao lado do slide no desktop e em “Personalizar” no celular. A prévia reflete as mudanças imediatamente. |
| O resumo sob o gráfico usava corpo de texto pequeno. | A primeira quantidade recebe a cor do slide e a frase tem peso de título, inclusive no PNG. |

As capturas de antes e depois estão em `/workspace/wrapped-preview/desktop-comparacao.png` e `/workspace/wrapped-preview/celular-comparacao.png`. Cada par compara a mesma área inicial de 1440 × 1024 ou 390 × 844 px, com o mesmo histórico de teste.

## Especificações

- Espaçamento do editor em 4, 8, 12, 16, 24, 32 e 48 px. A composição interna do story escala proporcionalmente à largura do quadro.
- Space Grotesk 700 nos títulos, em 64/72, 48/56 ou 36/40 px. Inter nos controles, em 16/24 ou 18/24 px, com pesos 600 e 700. O resumo usa Inter 400 em 22/32, 18/24 ou 16/20 px. IBM Plex Mono identifica o rolo e a assinatura.
- Tabler Outline local, grade de 24 px e traço de 2 px. A marca de seleção usa 32 px. Campos e botões têm raio de 8 px. Painéis flutuantes usam raio de 16 px e sombra preta com deslocamento de 16 px e desfoque de 48 px.
- Fundo #0A0D12, superfícies #13171D, texto #F2EEE6 e ação #00E054. A cor escolhida altera somente o slide. O estado de foco tem contorno, os extremos da navegação desativam a seta correspondente e a exportação informa progresso.

## Histórico de revisão

1. **P2 resolvido** — o painel móvel abria no canto superior esquerdo. Agora ele abre a 16 px da base e das laterais em 390 × 844. A captura dos ajustes confirma o alinhamento. O botão ganhou o texto “Personalizar”.
2. **P2 resolvido** — a montagem das quatro cores deslocava os campos 24 px. A linha agora reserva 48 px desde a primeira pintura. O CLS observado em 1280 × 900 caiu de 0,0467 para 0,0025. Em 390 × 844 ficou abaixo de 0,001. O teste de movimento passou nos dois modos.
3. **P2 resolvido** — as legendas do gráfico estavam pequenas na primeira versão. Aumentei o tamanho dos meses e dos valores e verifiquei os doze rótulos na prévia e no arquivo exportado.

## Validação

A verificação cobriu 20 larguras entre 320 e 1487 px, com demonstração e histórico importado. Não houve transbordamento horizontal. Em 320 × 640, é preciso rolar para chegar aos downloads. O teste manteve uma largura mínima de 232 px para leitura do slide.

Testei teclado, toque, arraste, abertura do índice, troca de ano, edição de cor e nome, importação válida e inválida, cancelamento e confirmação da remoção. O ZIP de teste gerou 12 PNGs de 1080 × 1920. Não houve erros de console nem requisições externas nas capturas. A revisão usou um navegador emulado e não abrangeu aparelhos físicos ou o menu nativo de compartilhamento.

**final result**: passed

# Revisão do site completo

Usei o editor da opção 2 como referência para o restante do site. Mantive o fundo escuro, o verde para a ação principal e para valores selecionados, a moldura de filme na prévia e a navegação no cabeçalho. Os gráficos longos do Dashboard ficam em painéis simples para evitar a repetição da moldura.

## O que mudou

| Página | Antes | Agora |
| --- | --- | --- |
| Início | O texto de apresentação e dois cartões repetiam os destinos da navegação. | Um gráfico compara até 12 anos. Cada coluna abre o ritmo mensal daquele ano. Os indicadores são links com destino anunciado a leitores de tela. |
| Dashboard | O bloco de importação e os avisos vinham antes do filtro e do gráfico. | O ano, o atalho para as seções e o ritmo mensal aparecem primeiro. “Sobre os dados” explica as exclusões. Os avisos que exigem ação continuam expostos. |
| Mapa | A comparação dependia de localizar cada país no mapa. | A tabela ordenada também seleciona países. O destaque e a informação textual acompanham a seleção. Ao abrir pelo Dashboard, o link de retorno preserva o recorte do endereço. |
| Wrapped | Os ajustes e as mensagens de importação disputavam espaço com o slide. | O mesmo menu de histórico do Início e do Dashboard cuida da importação e da remoção. A personalização fica com a prévia e os downloads. |

## Regras compartilhadas

- Margens, preenchimento e intervalos seguem 4, 8, 12, 16, 24, 32 e 48 px. As barras e o interior do story preservam as proporções dos dados e da imagem. O cabeçalho tem altura mínima de 72 px no desktop e 56 px no celular.
- Space Grotesk 700 nos números principais, com tamanho fluido entre 40 e 80 px na capa. As seções usam 32/40 px no desktop e 24/32 px no celular. Os indicadores usam 36/40 ou 28/32 px. Rótulos e controles em Inter, com metadados em IBM Plex Mono. O mapa independente usa a fonte do sistema para continuar funcionando em um único arquivo.
- Controles com raio de 8 px, painéis de 16 px e moldura da capa de 24 px no desktop. Divisórias em #262C35 e bordas de controle em #454E5C. Só as sobreposições recebem sombra. Ícones locais Tabler Outline com traço de 2 px em grade de 24 px.
- A cor de seleção se combina com marca, texto, posição ou contorno. A troca de ano atualiza os indicadores e o endereço. Esc fecha o menu e devolve o foco ou limpa a seleção do mapa. A preferência por movimento reduzido interrompe entradas e contagens.

## Evidências e correções

As capturas estão em `/workspace/site-preview/`. O arquivo `Letterboxd.pdf` compara a área inicial de 1440 × 960 px com a de 390 × 844 px no Chromium. Cada página tem um link para a versão correspondente. O conjunto público foi gerado com 1.300 filmes sintéticos. O slide usa o ZIP sintético descrito na revisão do Wrapped.

| Tela | Antes | Depois |
| --- | --- | --- |
| Início | `before-inicio-{desktop,celular}.png` | `site-inicio-{desktop,celular}.png` |
| Dashboard | `before-painel-{desktop,celular}.png` | `site-painel-{desktop,celular}.png` |
| Mapa | `before-mapa-{desktop,celular}.png` | `site-mapa-{desktop,celular}.png` |
| Wrapped | `/workspace/wrapped-audit/03-meses-{1440,390}.png` | `slide-{desktop,celular}.png` |

1. Reservei a altura do gráfico e dos indicadores antes da contagem. A verificação de estabilidade da capa com animações ativas não registrou deslocamentos em 390, 412, 1100 e 1280 px.
2. O nome acessível de cada coluna agora segue a ordem visual de quantidade e ano. O botão “Redefinir” anuncia também a função de zoom.
3. Em 320 px, a última barra anual e o texto do filtro ficavam cortados. Ajustei a densidade dos rótulos e igualei as colunas dos seletores. Verifiquei as quatro páginas em 17 larguras entre 320 e 1440 px, sem rolagem horizontal da página.
4. A mudança de lugar dos avisos interrompeu o controle de importações em massa. Corrigi a associação do botão e acrescentei um teste de inclusão e exclusão. A navegação entre ano, seção, mapa, tabela e retorno também tem cobertura com teclado e toque.
5. O navegador começava a buscar o mapa enquanto o Dashboard ainda estava vazio. Adiei a exibição do iframe até a montagem dos gráficos. Um teste confere que o mapa aguarda a rolagem e que o SVG aparece ao chegar à seção.

## Resultado da validação

Passaram 405 testes em Python, 133 testes unitários de JavaScript e 82 testes em Chromium. Repeti os cinco testes de navegação, pintura e carregamento do mapa após o último ajuste. Ruff, mypy, os limites de tamanho e a verificação de privacidade da demonstração pública passaram.

O Lighthouse CI aprovou as quatro páginas na demonstração pública. Repeti as três medições do Dashboard depois da mudança no carregamento do mapa. Os resultados de desempenho foram 86, 95 e 99. O tempo de bloqueio variou de 118 a 548 ms, com mediana de 222 ms. Uma medição excedeu o alvo de 300 ms. A acessibilidade marcou 100 nas três e o CLS foi zero. A verificação em celular usou emulação de toque no Chromium.

**Resultado final** — aprovado nos critérios automatizados do projeto, com variação de desempenho no Dashboard.
