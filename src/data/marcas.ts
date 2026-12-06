// Catálogo de marcas conhecidas: nome, site (para buscar o logo) e textos que aparecem nas
// descrições de fatura/extrato. "^texto" = a descrição começa com o texto.
// A ordem importa: marcas específicas antes de meios de pagamento (ex.: "99 - NuPay" é 99).
export type Marca = {
  id: string
  nome: string
  dominio: string
  padroes: string[]
  /** Cor de fundo da marca: o logo preenche o formato e a cor completa as bordas */
  fundo?: string
  /** Logo é só um desenho (sem fundo próprio): fundo branco com folga */
  glifo?: boolean
}

export const MARCAS: Marca[] = [
  // Delivery e transporte
  { id: "ifood", nome: "iFood", dominio: "ifood.com.br", padroes: ["ifood", "ifd*"] , fundo: "#EA1D2C" },
  { id: "99", nome: "99", dominio: "99app.com", padroes: ["^99 ", "^99-", "99app", "99food", "99pop", "99 taxi", "99 - nupay"] , fundo: "#FFDD00" },
  { id: "uber", nome: "Uber", dominio: "uber.com", padroes: ["uber"] , fundo: "#000000" },
  { id: "rappi", nome: "Rappi", dominio: "rappi.com.br", padroes: ["rappi"] , fundo: "#FF441F" },
  { id: "ze-delivery", nome: "Zé Delivery", dominio: "ze.delivery", padroes: ["ze delivery", "zedelivery"] , fundo: "#FFC700" },
  { id: "sem-parar", nome: "Sem Parar", dominio: "semparar.com.br", padroes: ["sem parar", "semparar"] , fundo: "#E30613" },
  { id: "latam", nome: "LATAM", dominio: "latamairlines.com", padroes: ["latam"] , fundo: "#1B0088" },
  { id: "gol", nome: "GOL", dominio: "voegol.com.br", padroes: ["voegol", "gol linhas"] , fundo: "#FF5A00" },
  { id: "azul", nome: "Azul", dominio: "voeazul.com.br", padroes: ["voeazul", "azul linhas"] , fundo: "#0033A0" },
  { id: "airbnb", nome: "Airbnb", dominio: "airbnb.com.br", padroes: ["airbnb"] , glifo: true },
  { id: "booking", nome: "Booking", dominio: "booking.com", padroes: ["booking"] , fundo: "#003580" },
  // Compras
  { id: "aliexpress", nome: "AliExpress", dominio: "aliexpress.com", padroes: ["aliexpress"] , fundo: "#E43225" },
  { id: "mercado-livre", nome: "Mercado Livre", dominio: "mercadolivre.com.br", padroes: ["mercadolivre", "mercado livre", "mercadolivr"] , fundo: "#FFE600" },
  { id: "shopee", nome: "Shopee", dominio: "shopee.com.br", padroes: ["shopee"] , fundo: "#EE4D2D" },
  { id: "shein", nome: "Shein", dominio: "shein.com", padroes: ["shein"] , fundo: "#000000" },
  { id: "amazon", nome: "Amazon", dominio: "amazon.com.br", padroes: ["amazon", "amzn"] , glifo: true },
  { id: "magalu", nome: "Magalu", dominio: "magazineluiza.com.br", padroes: ["magalu", "magazine luiza", "magazineluiza"] , fundo: "#0086FF" },
  { id: "americanas", nome: "Americanas", dominio: "americanas.com.br", padroes: ["americanas"] , fundo: "#E60014" },
  { id: "casas-bahia", nome: "Casas Bahia", dominio: "casasbahia.com.br", padroes: ["casas bahia", "casasbahia"] , fundo: "#0033C6" },
  { id: "carrefour", nome: "Carrefour", dominio: "carrefour.com.br", padroes: ["carrefour"] , glifo: true },
  { id: "assai", nome: "Assaí", dominio: "assai.com.br", padroes: ["assai"] , fundo: "#E3001B" },
  { id: "atacadao", nome: "Atacadão", dominio: "atacadao.com.br", padroes: ["atacadao"] , fundo: "#F58220" },
  { id: "pao-de-acucar", nome: "Pão de Açúcar", dominio: "paodeacucar.com", padroes: ["pao de acucar"] , glifo: true },
  // Farmácia e saúde
  { id: "drogasil", nome: "Drogasil", dominio: "drogasil.com.br", padroes: ["drogasil"] , fundo: "#E3001B" },
  { id: "droga-raia", nome: "Droga Raia", dominio: "drogaraia.com.br", padroes: ["droga raia", "drogaraia", "raia "] , fundo: "#00A859" },
  { id: "pague-menos", nome: "Pague Menos", dominio: "paguemenos.com.br", padroes: ["pague menos", "paguemenos"] , fundo: "#E30613" },
  // Combustível
  { id: "shell", nome: "Shell", dominio: "shell.com.br", padroes: ["shell"] , glifo: true },
  { id: "ipiranga", nome: "Ipiranga", dominio: "ipiranga.com.br", padroes: ["ipiranga"] , glifo: true },
  { id: "petrobras", nome: "Petrobras", dominio: "petrobras.com.br", padroes: ["petrobras", "posto br "] , glifo: true },
  // Comida
  { id: "mcdonalds", nome: "McDonald's", dominio: "mcdonalds.com.br", padroes: ["mcdonald", "mc donald"] , fundo: "#DA291C" },
  { id: "burger-king", nome: "Burger King", dominio: "burgerking.com.br", padroes: ["burger king", "burgerking"] , glifo: true },
  { id: "starbucks", nome: "Starbucks", dominio: "starbucks.com.br", padroes: ["starbucks"] , fundo: "#00704A" },
  // Assinaturas e tecnologia
  { id: "apple", nome: "Apple", dominio: "apple.com", padroes: ["apple.com", "apple com", "applecom", "apple pay", "apple"] , glifo: true },
  { id: "icloud", nome: "iCloud", dominio: "icloud.com", padroes: ["icloud"] , glifo: true },
  { id: "microsoft", nome: "Microsoft", dominio: "microsoft.com", padroes: ["microsoft", "msft"] , glifo: true },
  { id: "xbox", nome: "Xbox", dominio: "xbox.com", padroes: ["xbox"] , fundo: "#107C10" },
  { id: "google", nome: "Google", dominio: "google.com", padroes: ["google"] , glifo: true },
  { id: "youtube", nome: "YouTube", dominio: "youtube.com", padroes: ["youtube"] , glifo: true },
  { id: "netflix", nome: "Netflix", dominio: "netflix.com", padroes: ["netflix"] , fundo: "#000000" },
  { id: "spotify", nome: "Spotify", dominio: "spotify.com", padroes: ["spotify"] , fundo: "#1ED760" },
  { id: "prime-video", nome: "Prime Video", dominio: "primevideo.com", padroes: ["prime video", "primevideo"] , fundo: "#00A8E1" },
  { id: "disney", nome: "Disney+", dominio: "disneyplus.com", padroes: ["disney"] , fundo: "#0E0B2D" },
  { id: "max", nome: "Max", dominio: "max.com", padroes: ["hbo", "max.com"] , fundo: "#002BE7" },
  { id: "github", nome: "GitHub", dominio: "github.com", padroes: ["github"] , glifo: true },
  { id: "openai", nome: "ChatGPT", dominio: "openai.com", padroes: ["openai", "chatgpt"] , glifo: true },
  { id: "claude", nome: "Claude", dominio: "claude.ai", padroes: ["claude", "anthropic"] , glifo: true },
  { id: "canva", nome: "Canva", dominio: "canva.com", padroes: ["canva"] , glifo: true },
  { id: "adobe", nome: "Adobe", dominio: "adobe.com", padroes: ["adobe"] , fundo: "#FA0F00" },
  { id: "dropbox", nome: "Dropbox", dominio: "dropbox.com", padroes: ["dropbox"] , glifo: true },
  { id: "steam", nome: "Steam", dominio: "steampowered.com", padroes: ["steam"] , fundo: "#171A21" },
  { id: "playstation", nome: "PlayStation", dominio: "playstation.com", padroes: ["playstation", "sony"] , glifo: true },
  { id: "kiwify", nome: "Kiwify", dominio: "kiwify.com.br", padroes: ["kiwify"] , glifo: true },
  { id: "hotmart", nome: "Hotmart", dominio: "hotmart.com", padroes: ["hotmart"] , fundo: "#F04E23" },
  { id: "hubla", nome: "Hubla", dominio: "hub.la", padroes: ["hubla"] , glifo: true },
  // Telefonia
  { id: "claro", nome: "Claro", dominio: "claro.com.br", padroes: ["claro"] , fundo: "#DA291C" },
  { id: "vivo", nome: "Vivo", dominio: "vivo.com.br", padroes: ["vivo", "telefonica"] , fundo: "#660099" },
  { id: "tim", nome: "TIM", dominio: "tim.com.br", padroes: ["^tim "] , fundo: "#004691" },
  // Recargas e pagamentos (por último: costumam aparecer junto do nome da loja)
  { id: "recargapay", nome: "RecargaPay", dominio: "recargapay.com.br", padroes: ["recargapay", "recarga pay"] , glifo: true },
  { id: "picpay", nome: "PicPay", dominio: "picpay.com", padroes: ["picpay"] , fundo: "#21C25E" },
  { id: "paypal", nome: "PayPal", dominio: "paypal.com", padroes: ["paypal"] , glifo: true },
  { id: "mercado-pago", nome: "Mercado Pago", dominio: "mercadopago.com.br", padroes: ["mercadopago", "mercado pago"] , glifo: true },
  { id: "nubank", nome: "Nubank", dominio: "nubank.com.br", padroes: ["nupay", "nubank"] , fundo: "#820AD1" },
  // Bancos (também usados no logo dos cartões e contas)
  { id: "santander", nome: "Santander", dominio: "santander.com.br", padroes: ["santander"] , glifo: true },
  { id: "bradesco", nome: "Bradesco", dominio: "bradesco.com.br", padroes: ["bradesco"] , glifo: true },
  { id: "itau", nome: "Itaú", dominio: "itau.com.br", padroes: ["itau"] , fundo: "#EC7000" },
  { id: "inter", nome: "Inter", dominio: "bancointer.com.br", padroes: ["banco inter"] , glifo: true },
  { id: "c6", nome: "C6 Bank", dominio: "c6bank.com.br", padroes: ["c6 bank", "c6bank"] , fundo: "#242424" },
  { id: "bb", nome: "Banco do Brasil", dominio: "bb.com.br", padroes: ["banco do brasil"] , fundo: "#FCFC30" },
  { id: "caixa", nome: "Caixa", dominio: "caixa.gov.br", padroes: ["caixa economica"] , glifo: true },
]

/** Site do banco cadastrado (para mostrar o logo real dos cartões e contas). */
export const DOMINIO_DO_BANCO: Record<string, string> = {
  nubank: "nubank.com.br",
  mercadopago: "mercadopago.com.br",
  santander: "santander.com.br",
  bradesco: "bradesco.com.br",
  itau: "itau.com.br",
  inter: "bancointer.com.br",
  c6: "c6bank.com.br",
  bb: "bb.com.br",
  caixa: "caixa.gov.br",
  flash: "flashapp.com.br",
}
