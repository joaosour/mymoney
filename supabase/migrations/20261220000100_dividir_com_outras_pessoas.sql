-- Dividir uma despesa com outras pessoas (ex.: a conta do restaurante, cada um comeu uma coisa).
-- O saldo do banco continua com o valor inteiro; nas análises (gastos, categorias, orçamento) conta
-- só a minha parte = valor - parte_outros.
-- A parte de cada pessoa vira um empréstimo no Acerto de contas, apontando para a despesa
-- (divisao_transacao_id). O Pix que a pessoa manda é ligado a ele como devolução.

alter table public.transacoes add column if not exists parte_outros numeric(14, 2) not null default 0 check (parte_outros >= 0);

-- Sem chave estrangeira de propósito: se a despesa for excluída e o "Desfazer" trouxer de volta
-- (mesmo id), a ligação volta junto; enquanto isso, o que a pessoa deve continua no Acerto.
alter table public.emprestimos add column if not exists divisao_transacao_id uuid;
create index if not exists emprestimos_divisao_idx on public.emprestimos (divisao_transacao_id) where divisao_transacao_id is not null;
