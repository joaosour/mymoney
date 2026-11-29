-- Subcategorias: a coluna categoria_pai_id já existe desde o início.
-- Aqui só criamos a categoria "Alimentação" com subcategorias e colocamos as
-- categorias de comida que já existiam dentro dela. Pode rodar mais de uma vez.
-- (Dá para reorganizar depois em Configurações → Categorias.)

insert into public.categorias (nome, tipo) values ('Alimentação', 'despesa')
on conflict (nome, tipo) do nothing;

-- Novas subcategorias
insert into public.categorias (nome, tipo, categoria_pai_id)
select s.nome, 'despesa', a.id
from (values ('Feira'), ('Frutaria'), ('Padaria'), ('Açougue')) as s(nome)
cross join (select id from public.categorias where nome = 'Alimentação' and tipo = 'despesa') a
on conflict (nome, tipo) do nothing;

-- Categorias de comida que já existiam passam a ser subcategorias de Alimentação
update public.categorias c
set categoria_pai_id = a.id
from (select id from public.categorias where nome = 'Alimentação' and tipo = 'despesa') a
where c.tipo = 'despesa'
  and c.nome in ('Mercado', 'Supermercado', 'Alimentação fora', 'Delivery', 'Feira', 'Frutaria', 'Padaria', 'Açougue')
  and c.categoria_pai_id is null
  and c.id <> a.id;
