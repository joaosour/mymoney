-- Brick: valor que o interessado disse que pagaria pelo aparelho, em reais.
-- Pode rodar mais de uma vez. Não apaga dados.
alter table public.brick_interessados add column if not exists valor numeric(14,2) check (valor is null or valor >= 0);

notify pgrst, 'reload schema';
