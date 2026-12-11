# Auditoria do pacote textual recebido

O pacote `TJSP_MANUS_TEXTO_COMPLETO.zip` foi recebido íntegro e contém 58 arquivos: schema Supabase, sumários editoriais, gabaritos, alertas visuais, professores, 41 blocos menores, 6 transcrições integrais e um JSONL candidato.

O `tj.zip` adicional foi validado e contém os PDFs originais dos cadernos e gabaritos. A detecção raster confirmou as páginas listadas em `docs/pdf-source-inventory-2026-10-19.md`; isso reforça a quarentena, mas não substitui a revisão visual de cada item.

A auditoria determinística deve ser executada com `pnpm audit:import`. Ela lê o JSONL apenas como staging, confere 580 pares ano/questão únicos, compara as contagens 80 + 5×100, identifica páginas presentes no relatório de visuais e gera `data/reports/import-audit.json` e `data/reports/import-audit.md`.

Nenhum item é publicado pela auditoria. O JSONL não é fonte final: o texto integral/blocos e a revisão manual continuam sendo necessários para textos-base compartilhados, questões fragmentadas e elementos visuais. 2013 permanece sem correção automática; 2012 e 2025 são gabaritos órfãos; 2021 V1 exige dupla conferência.

O schema enviado substituiu a migration base anterior porque contém o contrato mais completo para biblioteca, passagens, import_batches, answer_keys protegida, tentativas, fila de erros, flashcards, mapas, recursos de professores, tarefas, sessões e redações. A aplicação foi alinhada para ler `error_queue` e `study_sessions` no dashboard.
