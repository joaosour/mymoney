-- Avisos do banco: a notificação do banco, mandada pelo app Atalhos do iPhone, espera aqui até você
-- lançar ou descartar. Só estrutura: não mexe em nenhum registro. Pode rodar mais de uma vez.
create table if not exists public.avisos_banco (
  id uuid primary key default gen_random_uuid(),
  banco text not null default '',
  titulo text not null default '',
  texto text not null default '',
  recebido_em timestamptz not null default now(),
  -- novo: esperando; lancado; descartado; ignorado: não era movimentação (o motivo diz por quê)
  situacao text not null default 'novo' check (situacao in ('novo', 'lancado', 'descartado', 'ignorado')),
  motivo text,
  valor numeric(14,2) check (valor > 0),
  nome text,
  entrada boolean,
  meio text,
  final_cartao text,
  transacao_id uuid references public.transacoes(id) on delete set null
);
create index if not exists avisos_banco_recebido_idx on public.avisos_banco (recebido_em desc);
create index if not exists avisos_banco_transacao_idx on public.avisos_banco (transacao_id) where transacao_id is not null;

alter table public.avisos_banco enable row level security;
drop policy if exists dono on public.avisos_banco;
create policy dono on public.avisos_banco for all to authenticated using ((select privado.eh_dono())) with check ((select privado.eh_dono()));
revoke all on public.avisos_banco from anon;
grant select, insert, update, delete on public.avisos_banco to authenticated;

-- A chave do atalho: só o resumo (hash) fica guardado, fora da API
create table if not exists privado.chave_avisos_banco (
  unica boolean primary key default true check (unica),
  resumo text not null,
  criada_em timestamptz not null default now()
);
revoke all on privado.chave_avisos_banco from public, anon, authenticated;

-- Cria (ou troca) a chave e devolve uma única vez
create or replace function public.criar_chave_avisos_banco() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  nova text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform privado.eh_dono();
  insert into privado.chave_avisos_banco (unica, resumo, criada_em)
  values (true, encode(extensions.digest(nova, 'sha256'), 'hex'), now())
  on conflict (unica) do update set resumo = excluded.resumo, criada_em = excluded.criada_em;
  return nova;
end $$;

-- Quando a chave atual foi criada (null: não há)
create or replace function public.chave_avisos_banco_de() returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
begin
  perform privado.eh_dono();
  return (select criada_em from privado.chave_avisos_banco);
end $$;

-- Recebe um aviso (api/aviso-banco.ts). A chave só permite isto: não lê nem altera nada
create or replace function public.receber_aviso_banco(p_chave text, p_aviso jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  novo_id uuid;
  e_novo boolean := p_aviso ->> 'motivo' is null and (p_aviso ->> 'valor') is not null;
  agendado text;
begin
  if p_chave is null or not exists (select 1 from privado.chave_avisos_banco where resumo = encode(extensions.digest(p_chave, 'sha256'), 'hex')) then
    raise sqlstate 'PT401' using message = 'chave errada';
  end if;
  if (select count(*) from public.avisos_banco where recebido_em > now() - interval '1 hour') >= 120 then
    raise sqlstate 'PT429' using message = 'muitos avisos';
  end if;
  -- O mesmo aviso mandado duas vezes seguidas pelo atalho
  if exists (
    select 1 from public.avisos_banco
    where recebido_em > now() - interval '20 seconds'
      and titulo = left(coalesce(p_aviso ->> 'titulo', ''), 300) and texto = left(coalesce(p_aviso ->> 'texto', ''), 1500) and banco = left(coalesce(p_aviso ->> 'banco', ''), 60)
  ) then
    return false;
  end if;
  insert into public.avisos_banco (banco, titulo, texto, situacao, motivo, valor, nome, entrada, meio, final_cartao)
  values (
    left(coalesce(p_aviso ->> 'banco', ''), 60), left(coalesce(p_aviso ->> 'titulo', ''), 300), left(coalesce(p_aviso ->> 'texto', ''), 1500),
    case when e_novo then 'novo' else 'ignorado' end, left(p_aviso ->> 'motivo', 200),
    (p_aviso ->> 'valor')::numeric, left(p_aviso ->> 'nome', 80), (p_aviso ->> 'entrada')::boolean, left(p_aviso ->> 'meio', 20), left(p_aviso ->> 'final', 4)
  )
  returning id into novo_id;
  if e_novo then
    insert into public.lembretes (titulo, corpo, quando, url, origem, chave)
    values (left(coalesce(p_aviso -> 'notificacao' ->> 'titulo', 'Lançar no MyMoney?'), 200), left(p_aviso -> 'notificacao' ->> 'corpo', 300), now(), '/?aviso=' || novo_id, 'auto', 'aviso-banco:' || novo_id);
    -- Manda já, sem esperar o próximo minuto do agendador. Se falhar, ele manda
    begin
      select command into agendado from cron.job where jobname = 'enviar-lembretes' and active limit 1;
      if agendado is not null then execute agendado; end if;
    exception when others then null;
    end;
  end if;
  return e_novo;
end $$;

revoke all on function public.criar_chave_avisos_banco(), public.chave_avisos_banco_de(), public.receber_aviso_banco(text, jsonb) from public, anon;
grant execute on function public.criar_chave_avisos_banco(), public.chave_avisos_banco_de() to authenticated;
grant execute on function public.receber_aviso_banco(text, jsonb) to anon;

notify pgrst, 'reload schema';
