-- Orçamento pessoal: cada gasto tem um tipo (fixo, comum ou eventual) e um nível de prioridade
-- (A essencial, B importante, C desejável, D dispensável). Normalmente vêm da categoria (guardado em
-- configuracoes "orcamento"); estas colunas guardam só a troca feita num gasto específico.
-- Vazio = usa o da categoria.

alter table public.transacoes add column if not exists orc_tipo text check (orc_tipo in ('fixo', 'comum', 'eventual'));
alter table public.transacoes add column if not exists orc_nivel text check (orc_nivel in ('A', 'B', 'C', 'D'));
