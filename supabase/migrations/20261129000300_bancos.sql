-- Banco de cada cartão/conta (logo e reconhecimento das faturas importadas)
-- e o final do cartão usado em cada compra (só informativo).
alter table public.cartoes add column if not exists banco text;
alter table public.contas add column if not exists banco text;
alter table public.transacoes add column if not exists final_cartao text;

update public.cartoes set banco = 'nubank' where banco is null and nome ilike '%nubank%';
update public.contas set banco = 'nubank' where banco is null and nome ilike '%nubank%';
