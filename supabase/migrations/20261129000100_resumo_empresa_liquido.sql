-- total_empresa passa a descontar os estornos de itens da empresa
create or replace view public.vw_faturas_resumo
with (security_invoker = true)
as
select
  f.id,
  f.cartao_id,
  c.nome as cartao_nome,
  f.competencia,
  f.data_fechamento,
  f.data_vencimento,
  f.status,
  coalesce(sum(t.valor) filter (where t.natureza = 'despesa'), 0) as total_compras,
  coalesce(sum(t.valor) filter (where t.natureza = 'estorno'), 0) as total_estornos,
  coalesce(sum(t.valor) filter (where t.natureza = 'despesa'), 0)
    - coalesce(sum(t.valor) filter (where t.natureza = 'estorno'), 0) as total_fatura,
  coalesce(sum(t.valor) filter (where t.natureza = 'despesa' and t.entidade = 'empresa'), 0)
    - coalesce(sum(t.valor) filter (where t.natureza = 'estorno' and t.entidade = 'empresa'), 0) as total_empresa,
  count(t.id) as qtd_itens,
  (
    select coalesce(sum(p.valor), 0)
    from public.transacoes p
    where p.natureza = 'pagamento_fatura' and p.fatura_paga_id = f.id
  ) as total_pago
from public.faturas f
join public.cartoes c on c.id = f.cartao_id
left join public.transacoes t on t.fatura_id = f.id
group by f.id, c.nome;
