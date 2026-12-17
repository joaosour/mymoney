-- Brick: ordem das fotos e documentos de cada aparelho. A primeira foto é a capa. Sem ordem (fotos
-- antigas), vale a ordem em que foram enviadas. Pode rodar mais de uma vez. Não apaga dados.
alter table public.iphone_fotos add column if not exists ordem integer;
create index if not exists iphone_fotos_ordem_idx on public.iphone_fotos (iphone_id, ordem);

notify pgrst, 'reload schema';
