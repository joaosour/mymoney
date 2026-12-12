// Gera o dados.sql do backup: restaura todas as tabelas num banco novo (Supabase → SQL Editor),
// depois de rodar as migrações. Cada tabela vai como JSON; uma função temporária insere só as
// colunas que existem no banco novo (pula colunas geradas) e acerta as sequências dos ids.

export const CABECALHO_SQL = `-- Restauração dos dados do MyMoney (gerado pelo backup do app).
-- 1) Rode antes as migrações (pasta banco/migrations, em ordem) num projeto Supabase novo.
-- 2) Rode este arquivo no SQL Editor (ou: psql "$DATABASE_URL" -f dados.sql).
-- Gatilhos e chaves estrangeiras ficam desligados durante a carga (a ordem das tabelas não importa).
set session_replication_role = replica;

create or replace function pg_temp.restaurar(tabela text, dados jsonb) returns void language plpgsql as $fn$
declare
  cols text;
  seq record;
begin
  if to_regclass('public.' || quote_ident(tabela)) is null then
    raise notice 'Tabela % não existe no banco novo: pulada', tabela;
    return;
  end if;
  select string_agg(quote_ident(column_name), ',' order by ordinal_position) into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = tabela and is_generated = 'NEVER'
    and exists (select 1 from jsonb_array_elements(dados) e where e ? column_name);
  if cols is null then return; end if;
  execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1) on conflict do nothing', tabela, cols, cols, tabela) using dados;
  -- Ids automáticos continuam depois do maior restaurado
  for seq in
    select column_name, pg_get_serial_sequence('public.' || quote_ident(tabela), column_name) as s
    from information_schema.columns where table_schema = 'public' and table_name = tabela
  loop
    if seq.s is not null then
      execute format('select setval(%L, greatest(1, coalesce((select max(%I) from public.%I), 1)))', seq.s, seq.column_name, tabela);
    end if;
  end loop;
end $fn$;
`

/** Texto entre $json$ … $json$ (não precisa escapar aspas) */
function literal(json: string) {
  let marca = "json"
  while (json.includes(`$${marca}$`)) marca += "x"
  return `$${marca}$${json}$${marca}$`
}

export function sqlDosDados(tabelas: Record<string, unknown[]>) {
  const linhas = [CABECALHO_SQL]
  for (const [nome, dados] of Object.entries(tabelas)) {
    if (!dados.length) continue
    linhas.push(`-- ${nome}: ${dados.length} registro(s)`)
    // Em lotes, para o SQL Editor não engasgar com tabelas grandes
    for (let i = 0; i < dados.length; i += 500) {
      linhas.push(`select pg_temp.restaurar('${nome.replace(/'/g, "''")}', ${literal(JSON.stringify(dados.slice(i, i + 500)))}::jsonb);`)
    }
  }
  linhas.push("set session_replication_role = origin;", "")
  return linhas.join("\n")
}
