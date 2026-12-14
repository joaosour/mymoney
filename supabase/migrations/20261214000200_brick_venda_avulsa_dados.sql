-- Brick: dados da venda avulsa (carregador, cabo, capa… vendidos sem aparelho): cliente, contato,
-- forma de pagamento, observação e a venda de iPhone do mesmo cliente (só referência).
-- A hora da venda fica no criado_em. Pode rodar mais de uma vez. Não apaga dados.
alter table public.venda_adicionais add column if not exists comprador text;
alter table public.venda_adicionais add column if not exists comprador_contato text;
alter table public.venda_adicionais add column if not exists forma_pagamento text;
alter table public.venda_adicionais add column if not exists obs text;
alter table public.venda_adicionais add column if not exists venda_ref_produto_id bigint references public.produtos(id) on delete set null;

notify pgrst, 'reload schema';
