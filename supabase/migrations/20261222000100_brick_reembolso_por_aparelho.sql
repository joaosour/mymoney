-- Reembolso do fornecedor ligado aos aparelhos: um Pix só pode cobrir vários aparelhos, do mesmo
-- pedido ou de pedidos diferentes.
-- itens: quanto do pagamento é de cada aparelho do pedido, lista de { item_id, valor } (só reembolso).
alter table public.brick_pagamentos add column if not exists itens jsonb;

-- A mesma transação continua ligada uma vez só, menos no reembolso, que pode ter uma linha por pedido
-- (ou por aparelho sem pedido).
alter table public.brick_pagamentos drop constraint if exists brick_pagamentos_transacao_id_key;
create unique index if not exists brick_pagamentos_transacao_unica
  on public.brick_pagamentos (transacao_id) where tipo <> 'devolucao';
create unique index if not exists brick_pagamentos_reembolso_unico
  on public.brick_pagamentos (transacao_id, pedido_id, produto_id) nulls not distinct
  where tipo = 'devolucao' and transacao_id is not null;
create index if not exists brick_pagamentos_transacao_idx on public.brick_pagamentos (transacao_id);
