-- Local da transação (opcional): nome do lugar e coordenadas, escolhidos no mapa ou na busca.
alter table public.transacoes add column if not exists local_nome text;
alter table public.transacoes add column if not exists local_lat double precision;
alter table public.transacoes add column if not exists local_lon double precision;

notify pgrst, 'reload schema';
