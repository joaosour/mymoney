-- Brick: custo, custo adicional e custo total do produto passam a aceitar centavos.
-- No banco migrado do app Brick original essas três colunas são bigint (reais inteiros), então
-- R$ 1.666,60 virava R$ 1.667. Os valores já gravados não mudam.
-- Rodar uma vez no SQL Editor do Supabase.
alter table public.produtos
  alter column custo type numeric(14, 2),
  alter column custo_adicional type numeric(14, 2),
  alter column custo_total type numeric(14, 2);

notify pgrst, 'reload schema';
