-- Login, parte 1: cria o acesso do dono (com login) e o das notificações (com segredo), ao lado do
-- acesso aberto que já existia. Quem fecha o acesso aberto é a migração seguinte (fechar_sem_login).
-- Só estrutura: não mexe em nenhum registro. Pode rodar mais de uma vez.
-- O usuário em si não fica aqui (o repositório não guarda usuário nem senha): é criado em
-- auth.users com "dono": true em raw_app_meta_data (o próprio usuário não consegue mudar esse campo).

-- Fora do schema public: estas funções não aparecem na API
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to anon, authenticated;

-- Verdadeiro só com o login do dono e a sessão ainda aberta (sair corta na hora, mesmo que o token
-- ainda não tenha vencido). Sem isso responde 401 em vez de lista vazia: o app nunca confunde
-- "sem acesso" com "sem registros".
create or replace function privado.eh_dono() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  t jsonb := auth.jwt();
begin
  if coalesce((t -> 'app_metadata' ->> 'dono')::boolean, false)
     and exists (
       select 1 from auth.sessions s
       where s.id = nullif(t ->> 'session_id', '')::uuid and s.user_id = nullif(t ->> 'sub', '')::uuid
     )
  then
    return true;
  end if;
  raise sqlstate 'PT401' using message = 'Entre no app para continuar';
end $$;

-- Segredo das notificações: sorteado aqui e guardado no cofre do Supabase
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'avisos') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'avisos', 'Envio das notificações (cron → Vercel → banco)');
  end if;
end $$;

-- Verdadeiro só para quem manda o segredo das notificações (api/enviar-lembretes.ts)
create or replace function privado.eh_avisos() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  recebido text := nullif(current_setting('request.headers', true), '')::json ->> 'x-avisos';
begin
  if recebido is not null and exists (select 1 from vault.decrypted_secrets where name = 'avisos' and decrypted_secret = recebido) then
    return true;
  end if;
  raise sqlstate 'PT401' using message = 'Entre no app para continuar';
end $$;

revoke all on all functions in schema privado from public;
grant execute on function privado.eh_dono() to authenticated;
grant execute on function privado.eh_avisos() to anon;

-- Dono: tudo, em todas as tabelas (o que cada uma permite continua valendo: app_aberturas só grava,
-- historico_alteracoes só lê)
do $$
declare
  t text;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists dono on public.%I', t);
    execute format('create policy dono on public.%I for all to authenticated using ((select privado.eh_dono())) with check ((select privado.eh_dono()))', t);
  end loop;
end $$;

drop policy if exists "dono fotos" on storage.objects;
create policy "dono fotos" on storage.objects for all to authenticated
  using (bucket_id = 'fotos' and (select privado.eh_dono()))
  with check (bucket_id = 'fotos' and (select privado.eh_dono()));

-- Só existe um usuário: depois dele, ninguém mais consegue se cadastrar
create or replace function privado.so_um_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users) then
    raise exception 'Cadastro fechado';
  end if;
  return new;
end $$;
revoke all on function privado.so_um_usuario() from public;
drop trigger if exists so_um_usuario on auth.users;
create trigger so_um_usuario before insert on auth.users for each row execute function privado.so_um_usuario();

-- O agendador passa a mandar o segredo (mesmo endereço de antes)
do $$
declare
  endereco text;
begin
  select substring(command from 'https://[^'']+') into endereco from cron.job where jobname = 'enviar-lembretes';
  if endereco is null then return; end if;
  perform cron.schedule('enviar-lembretes', '* * * * *', format($cmd$
  select net.http_post(
    url := %L,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'avisos')),
    body := '{}'::jsonb
  );
  $cmd$, endereco));
end $$;

notify pgrst, 'reload schema';
