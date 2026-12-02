-- Agenda o envio dos lembretes: a cada minuto o Supabase chama a função da Vercel, que manda
-- as notificações dos lembretes que já chegaram na hora.
-- Rode UMA VEZ no SQL Editor do Supabase, trocando o endereço pelo do seu app na Vercel.
-- (Se você definir CRON_SECRET na Vercel, troque também o segredo abaixo; senão, pode deixar.)

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Se já existir um agendamento com esse nome, remove antes
select cron.unschedule('enviar-lembretes') where exists (select 1 from cron.job where jobname = 'enviar-lembretes');

select cron.schedule(
  'enviar-lembretes',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://SEU-APP.vercel.app/api/enviar-lembretes',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer TROQUE-PELO-CRON_SECRET"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
