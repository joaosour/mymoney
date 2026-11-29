-- MyMoney: funções e triggers

-- Atualiza a coluna atualizado_em em todo UPDATE
create or replace function public.fn_set_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

create trigger trg_contas_atualizado_em before update on public.contas
  for each row execute function public.fn_set_atualizado_em();
create trigger trg_cartoes_atualizado_em before update on public.cartoes
  for each row execute function public.fn_set_atualizado_em();
create trigger trg_faturas_atualizado_em before update on public.faturas
  for each row execute function public.fn_set_atualizado_em();
create trigger trg_transacoes_atualizado_em before update on public.transacoes
  for each row execute function public.fn_set_atualizado_em();

-- Dia `p_dia` dentro do mês de `p_mes`, limitado ao último dia do mês (31 -> 30, 28...)
create or replace function public.fn_data_no_mes(p_mes date, p_dia integer)
returns date
language sql
immutable
as $$
  select make_date(
    extract(year from p_mes)::int,
    extract(month from p_mes)::int,
    least(p_dia, extract(day from (date_trunc('month', p_mes) + interval '1 month - 1 day'))::int)
  );
$$;

-- Devolve (criando se preciso) a fatura em que uma compra feita/processada em `p_data` cai.
-- Regra: compra ANTES do dia de fechamento entra na fatura que fecha naquele mês;
-- compra NO dia do fechamento ou depois entra na fatura do mês seguinte.
create or replace function public.fn_obter_fatura(p_cartao_id uuid, p_data date)
returns uuid
language plpgsql
as $$
declare
  v_cartao public.cartoes%rowtype;
  v_competencia date;
  v_fechamento date;
  v_vencimento date;
  v_id uuid;
begin
  select * into v_cartao from public.cartoes where id = p_cartao_id;
  if not found then
    raise exception 'Cartão % não encontrado', p_cartao_id;
  end if;

  if p_data >= public.fn_data_no_mes(p_data, v_cartao.dia_fechamento) then
    v_competencia := (date_trunc('month', p_data) + interval '1 month')::date;
  else
    v_competencia := date_trunc('month', p_data)::date;
  end if;

  v_fechamento := public.fn_data_no_mes(v_competencia, v_cartao.dia_fechamento);
  v_vencimento := public.fn_data_no_mes(v_competencia, v_cartao.dia_vencimento);
  if v_vencimento <= v_fechamento then
    v_vencimento := public.fn_data_no_mes((v_competencia + interval '1 month')::date, v_cartao.dia_vencimento);
  end if;

  insert into public.faturas (cartao_id, competencia, data_fechamento, data_vencimento)
  values (p_cartao_id, v_competencia, v_fechamento, v_vencimento)
  on conflict (cartao_id, competencia) do nothing;

  select id into v_id
  from public.faturas
  where cartao_id = p_cartao_id and competencia = v_competencia;

  return v_id;
end;
$$;

-- Define a fatura de cada compra do cartão automaticamente, pela data de processamento
-- (ou pela data da compra). Se fatura_manual = true, respeita a fatura escolhida pelo usuário.
create or replace function public.fn_transacao_definir_fatura()
returns trigger
language plpgsql
as $$
declare
  v_cartao_da_fatura uuid;
begin
  if new.cartao_id is null then
    new.fatura_id := null;
    new.fatura_manual := false;
    return new;
  end if;

  if new.fatura_manual and new.fatura_id is not null then
    select cartao_id into v_cartao_da_fatura from public.faturas where id = new.fatura_id;
    if v_cartao_da_fatura is distinct from new.cartao_id then
      raise exception 'A fatura escolhida não pertence ao cartão da transação';
    end if;
    return new;
  end if;

  new.fatura_id := public.fn_obter_fatura(new.cartao_id, coalesce(new.data_processamento, new.data));
  new.fatura_manual := false;
  return new;
end;
$$;

create trigger trg_transacoes_definir_fatura before insert or update on public.transacoes
  for each row execute function public.fn_transacao_definir_fatura();

-- Grava no histórico o antes/depois de cada alteração ou exclusão de transação
create or replace function public.fn_registrar_historico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_campos text[];
begin
  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_campos
    from jsonb_each(to_jsonb(new)) as n
    join jsonb_each(to_jsonb(old)) as o on o.key = n.key
    where n.value is distinct from o.value
      and n.key <> 'atualizado_em';

    if v_campos is not null then
      insert into public.historico_alteracoes (tabela, registro_id, operacao, antes, depois, campos_alterados)
      values (tg_table_name, old.id, 'UPDATE', to_jsonb(old), to_jsonb(new), v_campos);
    end if;
    return new;
  end if;

  insert into public.historico_alteracoes (tabela, registro_id, operacao, antes, depois, campos_alterados)
  values (tg_table_name, old.id, 'DELETE', to_jsonb(old), null, null);
  return old;
end;
$$;

create trigger trg_transacoes_historico after update or delete on public.transacoes
  for each row execute function public.fn_registrar_historico();

-- Resumo de cada fatura: compras, estornos, valor final, parte da empresa e quanto já foi pago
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
  coalesce(sum(t.valor) filter (where t.natureza = 'despesa' and t.entidade = 'empresa'), 0) as total_empresa,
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
