-- Brick ↔ MyMoney: investimentos (produto ↔ transação), pedidos de fornecedor e devoluções.
-- Pode rodar mais de uma vez. Não apaga nada: só acrescenta colunas, políticas e copia
-- os aparelhos da aba Empresa (public.aparelhos) para o estoque único do Brick (public.produtos).

-- 1) Produto ↔ transação da compra. Vários produtos podem apontar para a mesma transação.
alter table public.produtos add column if not exists compra_transacao_id uuid references public.transacoes(id) on delete set null;
create index if not exists produtos_compra_transacao_idx on public.produtos (compra_transacao_id) where compra_transacao_id is not null;

-- 2) Itens do pedido: ligação com o produto do estoque e devolução ao fornecedor
alter table public.pedido_itens add column if not exists produto_id bigint references public.produtos(id) on delete set null;
alter table public.pedido_itens add column if not exists devolvido_em date;
alter table public.pedido_itens add column if not exists devolucao_motivo text;
create index if not exists pedido_itens_produto_idx on public.pedido_itens (produto_id) where produto_id is not null;
create index if not exists pedido_itens_pedido_idx on public.pedido_itens (pedido_id);

-- 3) Acesso: mesmo padrão das outras tabelas do MyMoney (app sem login)
do $$
declare t text;
begin
  foreach t in array array['pedidos', 'pedido_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists acesso_sem_login on public.%I', t);
    execute format('create policy acesso_sem_login on public.%I for all to anon, authenticated using (true) with check (true)', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
  end loop;
end $$;
grant usage, select on all sequences in schema public to anon, authenticated;

-- 4) Aparelhos cadastrados na aba Empresa passam para o estoque do Brick (uma vez só).
alter table public.produtos add column if not exists aparelho_legado_id uuid;
create unique index if not exists produtos_aparelho_legado_idx on public.produtos (aparelho_legado_id) where aparelho_legado_id is not null;

do $$
begin
  if to_regclass('public.aparelhos') is not null then
    insert into public.produtos (
      produto, categoria, custo, custo_adicional, custo_total, preco_venda, preco_venda_final, lucro,
      dtcompra, status, negociante, comprador, data_venda, obsprod, dados_exdono, forma_pagamento,
      compra_transacao_id, aparelho_legado_id
    )
    select
      a.modelo, 'Celular', round(a.custo), 0, round(a.custo),
      round(coalesce(a.valor_venda, a.custo)),
      case when a.status = 'vendido' then round(a.valor_venda) end,
      case when a.status = 'vendido' then round(a.valor_venda) - round(a.custo) end,
      a.data_compra,
      case when a.status = 'vendido' then 'vendido' else 'disponivel' end,
      case when a.origem = 'fornecedor' then a.contraparte end,
      case when a.status = 'vendido' then a.comprador end,
      case when a.status = 'vendido' then a.data_venda::timestamp end,
      nullif(concat_ws(E'\n', case when a.imei is not null then 'IMEI ' || a.imei end, a.observacao), ''),
      case when a.origem = 'cliente' and a.contraparte is not null then 'Cliente: ' || a.contraparte end,
      a.forma_compra,
      a.compra_transacao_id,
      a.id
    from public.aparelhos a
    where not exists (select 1 from public.produtos p where p.aparelho_legado_id = a.id);
  end if;
end $$;

notify pgrst, 'reload schema';
