// Lista dentro de um aviso (toast): marcador numa coluna própria, para o texto que quebra de linha
// continuar alinhado depois do marcador; uma linha só vai sem marcador. Compacta (sem espaço sobrando).
export function ListaAviso({ linhas }: { linhas: string[] }) {
  if (linhas.length === 1) return <span className="block leading-snug">{linhas[0]}</span>
  return (
    <ul className="m-0 grid list-none gap-px p-0 leading-snug">
      {linhas.map((l, i) => (
        <li key={i} className="grid grid-cols-[0.6rem_minmax(0,1fr)] items-baseline">
          <span aria-hidden className="text-current opacity-60">
            •
          </span>
          <span className="break-words">{l}</span>
        </li>
      ))}
    </ul>
  )
}
