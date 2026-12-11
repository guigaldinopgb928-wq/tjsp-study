# Ativação real — Bloco 3

## Verificações executadas

O conector Supabase continua retornando `projects: []`. Portanto, não foi feita nenhuma escrita remota, migração ou importação fictícia.

O inventário local contém 580 candidatos: 80 de 2013 e 100 de cada ano 2014, 2015, 2017, 2018 e 2021. Todos os anos possuem cinco alternativas visíveis por registro, mas os 580 registros ainda estão marcados com `requer_validacao=true`. Essa marca impede publicação automática, conforme as regras de origem, continuidade de colunas e itens visuais.

O gabarito oficial de 2013 não está disponível. Os arquivos de gabarito selecionados possuem chaves para 2014, 2015, 2017, 2018 e 2021, mas os candidatos continuam em quarentena até conferência manual das questões e correspondência de versão. Nenhuma dessas questões foi declarada como questão utilizável ou importada no banco real.

## Implementação deste checkpoint

Foi criado o alias protegido `/diagnostico`, reutilizando o painel existente em Configurações. O manifesto de rotas foi atualizado. O painel permanece honesto: mostra contagens reais apenas quando o Supabase estiver acessível e mantém bloqueios explícitos quando não estiver.

## Bloqueio exato

Para cumprir a importação inicial de cinco questões reais, ainda é necessário tornar um projeto Supabase visível/autorizado e concluir a validação manual de cinco registros de 2014, 2015, 2017, 2018 ou 2021, incluindo disciplina, assunto, versão do caderno, referência de origem e conferência do gabarito. Não há base segura para escolher e publicar cinco itens automaticamente apenas a partir do staging.
