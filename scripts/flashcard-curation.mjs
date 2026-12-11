// Concise study paraphrases of the supplied private apostila, using PDF page numbers.
export const sourceHash = '032c7788be7f1319510145dfd1038e1a31ea0badc4ce35282d77007876047781';
export const curationMethod = 'private_apostila_paraphrase_v1';
export const curatedCards = [
  ['morfologia', 'Português', 8, 'O que a morfologia estuda?', 'As classes de palavras, também chamadas classes gramaticais.', 'Morfologia é o estudo das classes gramaticais'],
  ['classes-variaveis', 'Português', 8, 'Quais são as seis classes gramaticais variáveis?', 'Substantivo, artigo, adjetivo, numeral, pronome e verbo.', '1.Substantivo 7.Advérbio 2.Artigo 8.Preposição 3.Adjetivo 9.Conjunção 4.Numeral 10.Interjeição 5.Pronome 6.Verbo'],
  ['classes-invariaveis', 'Português', 8, 'Quais são as quatro classes gramaticais invariáveis?', 'Advérbio, preposição, conjunção e interjeição.', '1.Substantivo 7.Advérbio 2.Artigo 8.Preposição 3.Adjetivo 9.Conjunção 4.Numeral 10.Interjeição'],
  ['substantivo-proprio', 'Português', 9, 'O que distingue o substantivo próprio do comum?', 'O próprio individualiza um ser e começa com maiúscula, como São Paulo. O comum designa uma categoria, como cidade.', 'O substantivo próprio é tudo aquilo que especifica'],
  ['artigo-definido', 'Português', 12, 'Qual é o papel do artigo definido?', 'Determinar ou especificar o substantivo que acompanha.', 'O artigo definido especifica o substantivo'],
  ['so', 'Português', 71, 'Quando “só” varia e quando permanece invariável?', 'Varia como adjetivo, no sentido de sozinho: elas estão sós. Como advérbio, no sentido de somente, é invariável.', 'SÓ/ SOZINHO VARIÁVEL ADJETIVO SOMENTE INVARÁVEL ADVÉRBIO'],
  ['porcentagem', 'Matemática', 130, 'Qual é o denominador de uma razão percentual?', '100. Por exemplo, 25% significa 25/100.', 'São razões que possuem denominador igual a 100'],
  ['percentual-numero', 'Matemática', 130, 'Como calcular p% de um número N?', 'Multiplique N por p/100. Exemplo: 3% de 700 = 21.', '3% de 700 = . 700 = 21'],
  ['decimal-percentual', 'Matemática', 130, 'Como expressar um decimal em porcentagem?', 'Multiplique o decimal por 100 e acrescente %. Assim, 0,25 corresponde a 25%.', 'para porcentagem, basta multiplicar por 100'],
  ['aumento-fator', 'Matemática', 131, 'Qual fator corresponde a um aumento de 30%?', '1,30. O novo valor é o valor inicial multiplicado por 1,30.', 'Fator de acréscimo f = (1 + i%)'],
  ['sucessivos', 'Matemática', 131, 'Como combinar variações percentuais sucessivas?', 'Multiplique os fatores. Aumentos de 20% e 10%: 1,20 × 1,10 = 1,32, ou aumento total de 32%.', 'encontrar o percentual resultante MULTIPLICANDO os fatores de cada variação'],
  ['media', 'Matemática', 155, 'Como calcular a média aritmética simples?', 'Some todos os valores e divida pela quantidade de valores.', 'o número total dos valores'],
  ['terceiro-excluido', 'Raciocínio Lógico', 167, 'O que afirma o princípio do terceiro excluído na lógica bivalente?', 'Uma proposição é verdadeira ou falsa; não existe terceiro valor lógico.', 'não há um terceiro valor lógico'],
  ['nao-contradicao', 'Raciocínio Lógico', 167, 'O que impede o princípio da não contradição?', 'Que a mesma proposição seja verdadeira e falsa simultaneamente, no mesmo contexto.', 'Nenhuma proposição é verdadeira e falsa ao mesmo tempo'],
  ['conjuncao', 'Raciocínio Lógico', 170, 'Quando p ∧ q é verdadeira?', 'Somente quando p e q são ambas verdadeiras.', 'conjuntiva só será verdadeira se todas as suas proposições simples'],
  ['disjuncao', 'Raciocínio Lógico', 171, 'Quando p ∨ q (ou inclusivo) é falsa?', 'Somente quando p e q são ambas falsas.', 'Se todas as proposições simples ( átomo) forem falsas'],
  ['condicional', 'Raciocínio Lógico', 171, 'Em qual caso p → q é falsa?', 'Quando p é verdadeira e q é falsa.', 'condicional só será falsa quando a proposição antecedente'],
  ['bicondicional', 'Raciocínio Lógico', 172, 'Quando p ↔ q é verdadeira?', 'Quando p e q têm o mesmo valor lógico: ambas verdadeiras ou ambas falsas.', 'mesmo valor lógico (verdadeiro ou falso)'],
  ['hardware', 'Informática', 202, 'O que é hardware?', 'Os componentes físicos de um computador ou dispositivo eletrônico.', 'Hardware refere-se aos componentes físicos'],
  ['cpu', 'Informática', 202, 'Qual é a função principal da CPU?', 'Executar instruções e processar dados, incluindo operações lógicas e aritméticas.', 'execução de instruções e pelo processamento de dados'],
  ['ram', 'Informática', 202, 'Para que serve a memória RAM?', 'Guardar temporariamente dados e instruções utilizados enquanto o computador funciona.', 'armazenar dados e instruções temporariamente'],
  ['hd-ssd', 'Informática', 202, 'Qual é a diferença entre o armazenamento de HD e SSD?', 'O HD usa discos magnéticos; o SSD usa memória flash.', 'O HD utiliza discos magnéticos para armazenar dados, enquanto o SSD utiliza memória flash'],
  ['placa-mae', 'Informática', 202, 'Qual é a função da placa-mãe?', 'Conectar os componentes do computador e permitir a comunicação entre eles.', 'Ela fornece as conexões elétricas e lógicas entre a CPU'],
  ['pasta', 'Informática', 203, 'O que uma pasta ou diretório organiza?', 'Arquivos e outras pastas, permitindo agrupar conteúdos relacionados.', 'armazenar e organizar arquivos e outras pastas'],
].map(([key, subject, page, front, back, evidence]) => ({ key, subject, page, front, back, evidence }));
