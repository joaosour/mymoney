-- Orçamento: repartir um gasto em partes de níveis (ou tipos/categorias) diferentes, sem mexer no
-- lançamento (o banco continua com um valor só). Ex.: compra do mês R$ 600 = R$ 480 essencial + R$ 120
-- desejável. Lista de { valor, nivel, tipo?, categoria_id? }; o que sobra fica com o tipo/nível do gasto.
alter table public.transacoes add column if not exists orc_partes jsonb;
