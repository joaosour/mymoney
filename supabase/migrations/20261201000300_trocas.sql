-- Trocas / empréstimos: registros que não são receita nem despesa de verdade (ex.: usei uma
-- conta e outra devolveu; emprestei e a pessoa pagou). Ficam fora das análises, mas continuam
-- nas listas e no saldo. Saída e volta podem ser vinculadas pelo mesmo vinculo_id.
alter table public.transacoes add column if not exists troca boolean not null default false;
alter table public.transacoes add column if not exists vinculo_id uuid;
create index if not exists transacoes_vinculo_idx on public.transacoes (vinculo_id) where vinculo_id is not null;

notify pgrst, 'reload schema';
