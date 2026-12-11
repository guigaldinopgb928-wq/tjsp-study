# Conferência dos PDFs Brabo — 27/10/2026

Os dois arquivos indicados em uma pasta local do computador são idênticos às cópias já arquivadas em `data/private/materials`. Nenhuma cópia ou importação adicional foi feita.

| Documento | Páginas registradas | Texto pesquisável | Revisar OCR | Vazio/divisória |
| --- | ---: | ---: | ---: | ---: |
| TJSP-Esquematizada-Basicas-Plataforma(20261019-181728).pdf | 256 | 247 | 3 | 6 |
| TJSP-Esquematizada-Especificas-Plataforma(20261019-181726).pdf | 350 | 340 | 2 | 8 |
| Total | 606 | 587 | 5 | 14 |

As sequências de páginas são completas (1–256 e 1–350), sem duplicatas. O SHA-256 dos arquivos originais corresponde ao manifesto e à cópia privada. Todos os hashes dos textos individuais também conferem.

## Identidades preservadas

- Básicas: documento `af8ab21c-d682-582f-bb2e-070645d91c78`; SHA-256 `032c7788be7f1319510145dfd1038e1a31ea0badc4ce35282d77007876047781`.
- Específicas: documento `67cde96e-e8dd-5731-a8eb-3203cac00860`; SHA-256 `c2389d56d1a555d1eff0746391a988cabeb97d126a6c76ea1d3e1a19e1a9b428`.

## Limites da extração

O registro de todas as páginas não significa que todas possuam texto extraído. O recuperador usa páginas com status `extraido` e envia somente trechos selecionados para a geração.

- Revisão OCR em Básicas: páginas 1, 255 e 256. A página 255 possui apenas o cabeçalho textual “Informática” e elementos visuais; seu conteúdo visual não foi inferido.
- Revisão OCR em Específicas: páginas 1 e 350.
- Páginas marcadas `vazio` em Básicas: 3, 6, 46, 106, 164 e 200.
- Páginas marcadas `vazio` em Específicas: 3, 6, 44, 104, 136, 190, 288 e 340.
- As 14 páginas `vazio` têm entre 0 e 56 caracteres extraídos, correspondentes a cabeçalhos/divisórias. Sua aparência visual não foi inspecionada nesta conferência.

## Evidência de importação existente

`data/reports/private-import-result.json` e `data/reports/material-coverage.json` registram 15 PDFs e 771 páginas no conjunto original, **incluindo** as duas apostilas e suas 606 páginas. Não são 771 páginas adicionais às apostilas.

`data/reports/apostila-import-tjspstudy.json` também conserva os dois IDs e suas contagens de 256 e 350 páginas. Seu relatório de exercícios é uma revisão parcial de questões e não limita a recuperação textual das apostilas.

Esta conferência usou os arquivos de origem, os manifests e relatórios locais. A consulta ao banco em execução não foi refeita: a conexão local havia sido bloqueada pelo sandbox, e a revisão automática da escalada falhou por limite de uso. A checagem integrada do banco e as chamadas reais de IA ficam no fluxo principal.
