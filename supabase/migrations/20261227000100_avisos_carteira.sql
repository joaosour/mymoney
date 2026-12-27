-- Avisos do app Carteira do iPhone. A mesma compra costuma avisar duas vezes (Carteira e app do
-- banco): o segundo aviso completa o primeiro, em vez de virar outro para lançar.
-- Só estrutura: não mexe em nenhum registro. Pode rodar mais de uma vez.
alter table public.avisos_banco add column if not exists origem text not null default 'banco';
-- O aviso da outra origem sobre a mesma compra já chegou (cada um junta com um só)
alter table public.avisos_banco add column if not exists juntado boolean not null default false;

create or replace function public.receber_aviso_banco(p_chave text, p_aviso jsonb) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare
  novo_id uuid;
  e_novo boolean := p_aviso ->> 'motivo' is null and (p_aviso ->> 'valor') is not null;
  v_banco text := left(coalesce(p_aviso ->> 'banco', ''), 60);
  v_titulo text := left(coalesce(p_aviso ->> 'titulo', ''), 300);
  v_texto text := left(coalesce(p_aviso ->> 'texto', ''), 1500);
  v_origem text := case when p_aviso ->> 'origem' = 'carteira' then 'carteira' else 'banco' end;
  v_motivo text := left(p_aviso ->> 'motivo', 200);
  v_nome text := left(p_aviso ->> 'nome', 80);
  v_meio text := left(p_aviso ->> 'meio', 20);
  v_final text := left(p_aviso ->> 'final', 4);
  chave_banco text := regexp_replace(lower(v_banco), '[^a-z0-9]', '', 'g');
  chave_nome text := regexp_replace(lower(coalesce(v_nome, '')), '[^a-z0-9]', '', 'g');
  outro public.avisos_banco%rowtype;
  agendado text;
begin
  if p_chave is null or not exists (select 1 from privado.chave_avisos_banco where resumo = encode(extensions.digest(p_chave, 'sha256'), 'hex')) then
    raise sqlstate 'PT401' using message = 'chave errada';
  end if;
  -- Um de cada vez: os dois avisos da mesma compra podem chegar juntos
  perform pg_catalog.pg_advisory_xact_lock(hashtext('avisos_banco'));
  if (select count(*) from public.avisos_banco where recebido_em > now() - interval '1 hour') >= 120 then
    raise sqlstate 'PT429' using message = 'muitos avisos';
  end if;
  -- O mesmo aviso mandado duas vezes seguidas pelo atalho
  if exists (
    select 1 from public.avisos_banco
    where recebido_em > now() - interval '20 seconds' and titulo = v_titulo and texto = v_texto and origem = v_origem
  ) then
    return false;
  end if;

  -- A mesma compra avisada pela outra origem: mesmo valor, há pouco, e o mesmo banco, cartão ou loja
  if e_novo and coalesce(v_meio, '') <> 'pix' then
    select a.* into outro
    from public.avisos_banco a
    where a.origem <> v_origem and not a.juntado and a.situacao <> 'ignorado'
      and a.recebido_em > now() - interval '15 minutes'
      and a.valor = (p_aviso ->> 'valor')::numeric
      and a.entrada is not distinct from (p_aviso ->> 'entrada')::boolean
      and coalesce(a.meio, '') <> 'pix'
      and (a.final_cartao is null or v_final is null or a.final_cartao = v_final)
      and (
        a.final_cartao = v_final
        or (length(chave_nome) >= 3 and regexp_replace(lower(coalesce(a.nome, '')), '[^a-z0-9]', '', 'g') = chave_nome)
        or (length(chave_banco) >= 4 and length(regexp_replace(lower(a.banco), '[^a-z0-9]', '', 'g')) >= 4 and (
          position(chave_banco in regexp_replace(lower(a.banco), '[^a-z0-9]', '', 'g')) > 0
          or position(regexp_replace(lower(a.banco), '[^a-z0-9]', '', 'g') in chave_banco) > 0))
      )
    order by a.recebido_em desc
    limit 1;
    if found then
      update public.avisos_banco
      set juntado = true,
          -- Já lançado: não muda mais nada nele
          nome = case when situacao = 'novo' then coalesce(nome, v_nome) else nome end,
          final_cartao = case when situacao = 'novo' then coalesce(final_cartao, v_final) else final_cartao end,
          meio = case when situacao = 'novo' and meio = 'compra' and v_meio in ('debito', 'credito') then v_meio else meio end
      where id = outro.id;
      e_novo := false;
      v_motivo := 'é a mesma compra que já tinha chegado ' || case when v_origem = 'carteira' then 'pelo banco' else 'pela Carteira' end;
    end if;
  end if;

  insert into public.avisos_banco (banco, titulo, texto, origem, juntado, situacao, motivo, valor, nome, entrada, meio, final_cartao)
  values (
    v_banco, v_titulo, v_texto, v_origem, outro.id is not null,
    case when e_novo then 'novo' else 'ignorado' end, v_motivo,
    (p_aviso ->> 'valor')::numeric, v_nome, (p_aviso ->> 'entrada')::boolean, v_meio, v_final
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
revoke all on function public.receber_aviso_banco(text, jsonb) from public, authenticated;
grant execute on function public.receber_aviso_banco(text, jsonb) to anon;

notify pgrst, 'reload schema';
