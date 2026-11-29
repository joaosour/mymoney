const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })

export function formatarMoeda(valor: number | null | undefined) {
  return valor == null ? "—" : brl.format(valor)
}

export function nomeDoMes(data = new Date()) {
  const texto = data.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}
