-- Login, parte 2: fecha o acesso aberto. Daqui em diante o banco só responde ao dono logado e,
-- no que precisam, às notificações (com o segredo). Só permissões: não mexe em nenhum registro.
-- Pode rodar mais de uma vez.

-- Tira todas as regras antigas ("acesso_sem_login", "Acesso total anon"...), menos a do dono
do $$
declare
  p record;
begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and policyname <> 'dono' loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
  for p in select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'brick fotos %' loop
    execute format('drop policy %I on storage.objects', p.policyname);
  end loop;
end $$;

-- Sem login: nenhuma permissão, nem nas tabelas que forem criadas depois
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges revoke execute on functions from public;

-- Notificações: só o que a função usa, e só com o segredo
grant select on public.configuracoes, public.contas, public.categorias, public.cartoes, public.faturas, public.transacoes, public.vw_faturas_resumo to anon;
grant select, delete on public.push_inscricoes to anon;
grant select, insert, update on public.lembretes to anon;
do $$
declare
  t text;
begin
  foreach t in array array['configuracoes', 'contas', 'categorias', 'cartoes', 'faturas', 'transacoes'] loop
    execute format('create policy avisos on public.%I for select to anon using ((select privado.eh_avisos()))', t);
  end loop;
  foreach t in array array['push_inscricoes', 'lembretes'] loop
    execute format('create policy avisos on public.%I for all to anon using ((select privado.eh_avisos())) with check ((select privado.eh_avisos()))', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
