# Validação da atualização local

## Correção por questão e downloads — 17/11/2026

Versão publicada em https://tjspstudy.vercel.app, deployment (identificador interno omitido).

- As 500 questões das cinco provas históricas agora têm texto, alternativas e textos de apoio transcritos. Há 114 referências a figuras próprias das questões, sem folhas inteiras no simulador. A extração foi validada estruturalmente e teve revisão visual dirigida de figuras, frações e destaques; não representa revisão pedagógica manual integral. Os 106 exercícios editoriais continuam disponíveis, totalizando 606 questões. Os 1.062 candidatos das apostilas ainda aguardam revisão.
- A resposta confirmada é corrigida no servidor, fica bloqueada para troca e mostra a alternativa correta em verde e as demais em vermelho. Erros entram imediatamente no caderno. Confirmação repetida, recarregamento e finalização não duplicam esse erro. A explicação breve usa IA e cache vinculado ao conteúdo e ao gabarito; falha na IA não impede a correção.
- O acervo mostra todos os 4.063 cartões, 50 por página, com filtros e exportação completa ou da seleção em CSV, JSON e TSV para Anki. O ZIP original de 4.000 cartões e 12 PDFs por matéria estão disponíveis após login. Os cartões recebidos mantêm a indicação de revisão pendente.
- 40 testes focados passaram: provas/correção, contexto de erros, provedor da IA, cache de explicações, downloads e cache de listagem. Compilação de produção, TypeScript e lint passaram. No banco TiDB, uma transação revertida verificou correção imediata, ausência de duplicação, contexto do tutor e simulado misto de 70 questões/18.000 segundos, sem gravar respostas no histórico principal.
- No navegador de testes, uma questão de frações foi respondida, corrigida, explicada e recarregada com o resultado preservado; entrou no caderno antes da finalização. O pacote original foi baixado e a navegação chegou ao cartão 51 na página 2 de 82.
- Na produção, as 500 questões foram comparadas com a transcrição, a exportação retornou 4.063 IDs distintos, e os 13 downloads tiveram tamanho e SHA-256 conferidos. Cinco figuras foram baixadas com hash correto. O upload validou todos os 314 caminhos privados do manifesto. Downloads sem sessão retornaram 401.
- Amostra HTTP em produção: flashcards 395 ms; primeira consulta de questões 4.201 ms; repetição com cache 102 ms. O primeiro acesso às questões ainda pode levar alguns segundos. O cache de catálogo dura 30 segundos; salvar e corrigir respostas usa validação atual, sem depender desse cache.

Os IDs das questões e alternativas, gabaritos e progresso foram preservados. Backups anteriores à transcrição ficam na pasta privada `work`, excluída da publicação e do pacote. O CSS original e Meu Plano permanecem preservados.

Verificação atualizada em 30/10/2026, em bases separadas do histórico de estudo.

- 69 testes automatizados aprovados, sem falhas nem testes pulados. Incluem persistência em MariaDB, autorização, integridade das questões, prazo dos simulados, perfil, recuperação de fontes e contratos de resposta da IA.
- Compilação de produção, TypeScript e ESLint aprovados.
- Simulado misto criado pela API: 70 questões, 18.000 segundos impostos pelo servidor, início pelo bloco de Português.
- Tutor: chamada real à OpenAI com fonte citada; histórico recuperado igual ao resultado salvo.
- Mapa mental: chamada real, árvore conectada, fontes das apostilas e dos mapas novos; reabertura pelo navegador.
- Redação: chamada real com rubrica TJSP-02-2026-v1; texto de teste recebeu estimativa 25/40, quatro análises de estrutura e duas marcações literais, persistidas no banco. Trata-se de resultado de teste, não nota oficial nem garantia de precisão pedagógica.
- Os 17 PDFs novos, com 627 páginas, foram baixados pela rota autenticada. Todos os hashes SHA-256 e tamanhos conferem com os originais. Acesso sem sessão foi bloqueado. O download de Matemática também foi conferido pelo navegador.
- Busca de PDFs sem acentos e formulário de perfil conferidos na interface.

O primeiro mapa de teste revelou um exemplo contraditório e uma atribuição indevida de oficialidade às apostilas. As instruções do tutor e dos mapas foram reforçadas para distinguir materiais editoriais de documentos oficiais e revisar a consistência dos exemplos. Validações automáticas de estrutura e referências não comprovam a correção de todas as explicações: resultados continuam identificados como rascunhos de estudo com fontes consultáveis.

A inspeção visual da página 65 do PDF de Básicas (página impressa 64) confirmou que o original rotula “a você” e “a ela”, sem acento, como ERRADO, contrariando a explicação da própria seção. Somente essa linha é omitida no contexto recuperado e substituída por uma nota explícita de revisão. O arquivo original e o texto armazenado permanecem intactos. Um teste cobre a identificação exata da página, a preservação das demais linhas e a ausência de alterações em outras fontes.

Após essa revisão, uma nova chamada real gerou 15 nós e registrou a omissão em sua ressalva, sem repetir o exemplo contraditório. Na interface, o filtro de Português mostrou duas aulas NEAF e o botão “Localizar no texto” selecionou exatamente “muitos estudantes acessa as redes sociais”, correspondente à anotação de concordância da redação de teste.

Os vídeos cadastrados são links, não transcrições usadas pela IA. Permanecem 1.062 candidatos a exercícios das apostilas sem revisão e cinco páginas visuais das apostilas iniciais sem transcrição. Os PDFs originais estão preservados integralmente. A aplicação atual tem acesso privado de um proprietário, sem cadastro público ou cobrança de assinaturas.

## Flashcards, jogos e tutor — 30/10/2026

- 4.000 identidades do pacote preservadas, sem duplicação, e 24 cartões conferidos. Os testes verificam 814 cartões de Português em 16 temas e a integridade dos PDFs/páginas de referência. A revisão pedagógica integral dos cartões recebidos permanece pendente.
- 42 desafios importados: 30 lacunas e 12 correções. Testes de banco cobrem três vidas, retomada, duplicação simultânea de resposta, recorde, isolamento entre usuários e revisão de erros. Respostas futuras não aparecem no estado público da partida.
- Navegador: Sobrevivência perdeu uma vida por erro, retomou com duas vidas e terminou no terceiro erro; lacuna de equação aceitou 4; Caça ao Erro corrigiu objeto direto. Os três erros apareceram na seção de memorização do caderno.
- Navegador: filtros Português/Crase, resposta do cartão e agendamento para o dia seguinte confirmados. O catálogo exibiu 4.024 cartões.
- Catálogo com 37 aulas verificadas; filtro de uma a duas horas mostrou 35.
- Chamada real do tutor após erro corrigido: alternativa escolhida, gabarito e página acompanharam a explicação; conversa persistiu e apareceu dentro do caderno e no chat principal.
- Verificação isolada das provas: cinco cadernos históricos de 100 questões, 106 exercícios editoriais, misto de 70 questões/18.000 segundos, treino e revisão. O caderno preservou 601 erros, sem o antigo limite de 100 registros.

TypeScript, ESLint e compilação de produção aprovados. Testes e ações de validação usaram bases separadas do estudo principal. O CSS original permanece preservado.

## Ampliação do tutor — 30/10/2026

19 testes específicos do tutor, recuperação, contexto de erros e mapas passaram. Uma avaliação no corpus real local encontrou fonte relevante entre as três primeiras em 15 consultas, cobrindo as disciplinas, edital, redação e continuação. Sete gerações reais verificaram porcentagem, correção da resposta do aluno, concordância com haver, direitos sociais, Atualidades no edital, explicação geral sem fontes e recusa de inventar uma notícia de ontem ou uma referência inexistente. A tentativa com referência inventada foi barrada e corrigida pela única repetição admitida. Os resultados observados são amostras, não garantia de precisão em qualquer pergunta.

A saída do provedor agora associa fontes a cada parágrafo; o servidor valida os identificadores e monta as citações. O tutor pode oferecer conhecimento geral estável, rotulado explicitamente, quando não encontra fundamento suficiente no acervo. O histórico de estudo principal não foi alterado pelos testes.

## Temas, diário e aulas — 04/11/2026

125 temas do edital em 13 matérias, com trechos conferidos nas páginas 154–156. Os 27 temas de Português têm cobertura inicial em lacunas e caça ao erro. Foram importados 39 cartões conferidos e 78 novos desafios, totalizando 4.063 cartões e 120 desafios. O pacote recebido conserva 4.000 identidades e seu estado de revisão original. Temas sem desafio continuam visíveis, com acesso ao edital e ao tutor; não são apresentados como exercícios já disponíveis.

As 23 referências pendentes foram consultadas: 12 vídeos públicos (um introdutório), uma playlist, um canal, sete privados e dois para membros. O catálogo abre 48 aulas/orientações públicas e separa três materiais complementares e nove restrições. A revisão confirma disponibilidade e metadados, sem alegar reprodução integral ou certificação jurídica.

78 testes passaram, incluindo dados reais dos temas, integridade das fontes dos desafios, três vidas, retomada, correção, revisão futura e isolamento de usuários. O diário foi testado com envios repetidos, abas concorrentes, períodos offline, anotações persistentes, paginação e proteção contra acesso ao histórico de outro usuário. TypeScript e ESLint passaram. Meu Plano e o CSS original não foram alterados.

Na etapa de 04/11, a publicação ainda dependia do acesso aos provedores. A configuração e a transferência foram concluídas em 05/11, conforme a seção abaixo.

## Publicação e compatibilidade TiDB — 05/11/2026

Endereço: https://tjspstudy.vercel.app. Banco TiDB Starter e arquivos em Vercel Blob privado, com acesso do aplicativo somente em produção. As 21 migrations foram aplicadas; 52 tabelas de conteúdo e progresso foram transferidas com contagens conferidas. Sessões locais não foram transferidas. O banco local continua independente.

Os 196 caminhos de arquivos foram enviados e conferidos por tamanho e SHA-256. Uma revisão independente confirmou as 189 referências de PDFs/imagens dos 33 documentos no manifesto. No site, a apostila Básicas de 25.281.950 bytes foi baixada integralmente, com hash idêntico ao original. Leituras parciais retornaram 206, intervalo inválido retornou 416, API sem sessão retornou 401 e acesso direto anônimo ao Blob privado retornou 403.

A suíte de 93 testes passou antes do ajuste de compatibilidade final. Após a descoberta de limitações do otimizador do TiDB, foram repetidos 16 testes focais de provas, caderno e contexto do tutor, todos aprovados, incluindo preservação de erro quando seu gabarito deixa de ser válido. TypeScript e ESLint passaram. Os contratos de elegibilidade continuam rejeitando divergências nos textos e nas fontes; comparações das alternativas usam SHA-256, e subconsultas de validação foram retiradas de cláusulas JOIN ON.

Uma transação real no TiDB verificou salvar resposta, corrigir, repetir finalização sem duplicação, consultar resultado, caderno e contexto do tutor, para uma questão oficial e uma editorial. Também criou, retomou e corrigiu um simulado misto com 70 questões, cinco alternativas por item, disciplinas e limite de 18.000 segundos. A transação inteira foi revertida e a ausência do perfil temporário foi confirmada. Nenhuma resposta de teste foi adicionada ao histórico do proprietário.

Navegador em produção: login, biblioteca, catálogo com 606 questões, cinco provas completas, guia de 125 temas, 27 temas de Português e chat do tutor com referências. A conversa de teste sobre crase foi salva; uma continuação corrigiu a referência equivocada ao singular de “horas”. Essa amostra confirma integração e continuidade, sem garantir ausência de erros pedagógicos nas respostas geradas.

O início do diário passou a ser gravado explicitamente em UTC; a apresentação usa São Paulo. Contextos de conversa, mapa novo e feedback dos jogos foram corrigidos para não atribuir a atividade ao assunto anterior. A anotação de matéria, tema e aprendizado foi salva e conferida após recarregar, no ambiente de testes.

O CSS original e Meu Plano permanecem preservados. A versão hospedada continua sendo de acesso privado para um proprietário, sem cadastro público ou cobrança de assinaturas. Os limites de revisão do conteúdo descritos acima permanecem aplicáveis.

Publicação final: (identificador interno omitido), associada ao endereço estável acima. A verificação HTTP final retornou 200 em materiais, provas, questões, diário, flashcards, jogos, redações, tutor, diagnóstico e caderno de erros. O diagnóstico encontrou 606 questões elegíveis. O navegador mostrou as duas revisões de memorização previamente existentes e seus acessos ao tutor. Compilação local e na Vercel concluídas.
