-- Agenda o envio dos lembretes: a cada minuto o Supabase chama a função da Vercel, que manda
-- as notificações dos lembretes que já chegaram na hora.
-- Rode UMA VEZ no SQL Editor do Supabase, depois das migrações, trocando o endereço pelo do seu app
-- na Vercel. O segredo (criado pela migração 20261219000100_login.sql) sai do cofre do Supabase:
-- não precisa copiar nada.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'enviar-lembretes',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://SEU-APP.vercel.app/api/enviar-lembretes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'avisos')),
    body := '{}'::jsonb
  );
  $$
);
