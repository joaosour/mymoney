-- Acerto de contas: empréstimos entre as próprias contas (ou com outras pessoas).
-- Ex.: o Nubank (pessoal) pagou parte da fatura que era da empresa → a empresa deve ao Nubank.
-- Cada empréstimo tem quem emprestou (credor), quem deve (devedor), o valor e a situação:
-- pendente, quitado ou ignorado (usei e sei que não vou devolver).
-- Os registros ligados a ele (o que originou e as devoluções) apontam por emprestimo_id.

create table if not exists public.emprestimos (
  id uuid primary key default gen_random_uuid(),
  descricao text not null,
  credor text not null,
  devedor text not null,
  credor_conta_id uuid references public.contas(id) on delete set null,
  devedor_conta_id uuid references public.contas(id) on delete set null,
  valor numeric(14, 2) not null check (valor > 0),
  data date not null,
  status text not null default 'pendente' check (status in ('pendente', 'quitado', 'ignorado')),
  -- Como pretendo pagar (ex.: "Pix do Mercado Pago quando vender o próximo iPhone")
  observacao text,
  fatura_id uuid references public.faturas(id) on delete set null,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists emprestimos_status_idx on public.emprestimos (status, data desc);
create index if not exists emprestimos_fatura_idx on public.emprestimos (fatura_id) where fatura_id is not null;

drop trigger if exists trg_emprestimos_atualizado_em on public.emprestimos;
create trigger trg_emprestimos_atualizado_em before update on public.emprestimos
  for each row execute function public.fn_set_atualizado_em();

-- Registro marcado como "valor emprestado": a qual empréstimo pertence e o papel nele
alter table public.transacoes add column if not exists emprestimo_id uuid references public.emprestimos(id) on delete set null;
alter table public.transacoes add column if not exists emprestimo_papel text check (emprestimo_papel in ('origem', 'devolucao'));
create index if not exists transacoes_emprestimo_idx on public.transacoes (emprestimo_id) where emprestimo_id is not null;

-- De onde veio o dinheiro que pagou a fatura (transferências de outras contas, carteira...)
-- Lista de { de_conta_id, para_conta_id, valor, emprestimo, transacoes[] }
alter table public.faturas add column if not exists fontes_pagamento jsonb not null default '[]'::jsonb;

-- Acesso pela chave pública (mesmo padrão das outras tabelas)
alter table public.emprestimos enable row level security;
drop policy if exists acesso_sem_login on public.emprestimos;
create policy acesso_sem_login on public.emprestimos for all to anon, authenticated using (true) with check (true);
grant select, insert, update, delete on public.emprestimos to anon, authenticated;

notify pgrst, 'reload schema';
