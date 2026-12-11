

## Autenticação e banco integral — 2026-10-22
- [x] Remover a falha de “Sessão não autenticada” no Preview: sem cookie prévio, o ambiente de desenvolvimento usa automaticamente o proprietário interno; produção continua exigindo sessão privada.
- [x] Confirmar no banco interno: 580 questões armazenadas, 2.815 alternativas e 500 gabaritos oficiais.
- [x] Disponibilizar o catálogo integral via `GET /api/questions?catalog=all`, preservando status `importado`, `consultavel` e `pendente`.
- [x] Confirmar criação de simulado sem cookie prévio: tentativa `simulado_2026` com 70 itens persistidos em `attempt_items`.
- [x] Manter a regra de integridade: somente questões com estrutura utilizável, sem dependência visual e com gabarito oficial entram na correção automática; nenhum gabarito ausente é inventado.
