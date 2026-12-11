# Decisão de acesso público — 2026-10-19

O proprietário confirmou explicitamente a remoção do bloqueio de login das páginas de interface do TJ-SP Study. O grupo de páginas `(app)` agora renderiza o `AppShell` diretamente, sem redirecionar visitantes para `/login` e sem exibir o estado de usuário não autorizado.

A mudança não removeu o middleware de renovação de sessão, o cliente server-side, as políticas RLS nem a autenticação das APIs. Endpoints de exames, questões, tentativas, respostas, resultados, diagnóstico e IA continuam exigindo sessão/autorização; portanto, tornar a interface acessível pelo link não transforma automaticamente os dados do Supabase em dados públicos.

Essa separação é intencional: a navegação pode ser aberta diretamente, mas operações que leem ou escrevem dados reais permanecem protegidas no backend. Se o objetivo posterior for tornar também os dados e APIs públicos, isso exigirá uma confirmação separada e uma revisão de RLS, pois exporia gabaritos, tentativas, redações e desempenho.
