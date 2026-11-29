// Catálogo de marcas conhecidas: nome, site (para buscar o logo) e textos que aparecem nas
// descrições de fatura/extrato. "^texto" = a descrição começa com o texto.
// A ordem importa: marcas específicas antes de meios de pagamento (ex.: "99 - NuPay" é 99).
export type Marca = { id: string; nome: string; dominio: string; padroes: string[] }

export const MARCAS: Marca[] = [
  // Delivery e transporte
  { id: "ifood", nome: "iFood", dominio: "ifood.com.br", padroes: ["ifood", "ifd*"] },
  { id: "99", nome: "99", dominio: "99app.com", padroes: ["^99 ", "^99-", "99app", "99food", "99pop", "99 taxi", "99 - nupay"] },
  { id: "uber", nome: "Uber", dominio: "uber.com", padroes: ["uber"] },
  { id: "rappi", nome: "Rappi", dominio: "rappi.com.br", padroes: ["rappi"] },
  { id: "ze-delivery", nome: "Zé Delivery", dominio: "ze.delivery", padroes: ["ze delivery", "zedelivery"] },
  { id: "sem-parar", nome: "Sem Parar", dominio: "semparar.com.br", padroes: ["sem parar", "semparar"] },
  { id: "latam", nome: "LATAM", dominio: "latamairlines.com", padroes: ["latam"] },
  { id: "gol", nome: "GOL", dominio: "voegol.com.br", padroes: ["voegol", "gol linhas"] },
  { id: "azul", nome: "Azul", dominio: "voeazul.com.br", padroes: ["voeazul", "azul linhas"] },
  { id: "airbnb", nome: "Airbnb", dominio: "airbnb.com.br", padroes: ["airbnb"] },
  { id: "booking", nome: "Booking", dominio: "booking.com", padroes: ["booking"] },
  // Compras
  { id: "aliexpress", nome: "AliExpress", dominio: "aliexpress.com", padroes: ["aliexpress"] },
  { id: "mercado-livre", nome: "Mercado Livre", dominio: "mercadolivre.com.br", padroes: ["mercadolivre", "mercado livre", "mercadolivr"] },
  { id: "shopee", nome: "Shopee", dominio: "shopee.com.br", padroes: ["shopee"] },
  { id: "shein", nome: "Shein", dominio: "shein.com", padroes: ["shein"] },
  { id: "amazon", nome: "Amazon", dominio: "amazon.com.br", padroes: ["amazon", "amzn"] },
  { id: "magalu", nome: "Magalu", dominio: "magazineluiza.com.br", padroes: ["magalu", "magazine luiza", "magazineluiza"] },
  { id: "americanas", nome: "Americanas", dominio: "americanas.com.br", padroes: ["americanas"] },
  { id: "casas-bahia", nome: "Casas Bahia", dominio: "casasbahia.com.br", padroes: ["casas bahia", "casasbahia"] },
  { id: "carrefour", nome: "Carrefour", dominio: "carrefour.com.br", padroes: ["carrefour"] },
  { id: "assai", nome: "Assaí", dominio: "assai.com.br", padroes: ["assai"] },
  { id: "atacadao", nome: "Atacadão", dominio: "atacadao.com.br", padroes: ["atacadao"] },
  { id: "pao-de-acucar", nome: "Pão de Açúcar", dominio: "paodeacucar.com", padroes: ["pao de acucar"] },
  // Farmácia e saúde
  { id: "drogasil", nome: "Drogasil", dominio: "drogasil.com.br", padroes: ["drogasil"] },
  { id: "droga-raia", nome: "Droga Raia", dominio: "drogaraia.com.br", padroes: ["droga raia", "drogaraia", "raia "] },
  { id: "pague-menos", nome: "Pague Menos", dominio: "paguemenos.com.br", padroes: ["pague menos", "paguemenos"] },
  // Combustível
  { id: "shell", nome: "Shell", dominio: "shell.com.br", padroes: ["shell"] },
  { id: "ipiranga", nome: "Ipiranga", dominio: "ipiranga.com.br", padroes: ["ipiranga"] },
  { id: "petrobras", nome: "Petrobras", dominio: "petrobras.com.br", padroes: ["petrobras", "posto br "] },
  // Comida
  { id: "mcdonalds", nome: "McDonald's", dominio: "mcdonalds.com.br", padroes: ["mcdonald", "mc donald"] },
  { id: "burger-king", nome: "Burger King", dominio: "burgerking.com.br", padroes: ["burger king", "burgerking"] },
  { id: "starbucks", nome: "Starbucks", dominio: "starbucks.com.br", padroes: ["starbucks"] },
  // Assinaturas e tecnologia
  { id: "apple", nome: "Apple", dominio: "apple.com", padroes: ["apple.com", "apple com", "applecom", "apple pay", "apple"] },
  { id: "icloud", nome: "iCloud", dominio: "icloud.com", padroes: ["icloud"] },
  { id: "microsoft", nome: "Microsoft", dominio: "microsoft.com", padroes: ["microsoft", "msft"] },
  { id: "xbox", nome: "Xbox", dominio: "xbox.com", padroes: ["xbox"] },
  { id: "google", nome: "Google", dominio: "google.com", padroes: ["google"] },
  { id: "youtube", nome: "YouTube", dominio: "youtube.com", padroes: ["youtube"] },
  { id: "netflix", nome: "Netflix", dominio: "netflix.com", padroes: ["netflix"] },
  { id: "spotify", nome: "Spotify", dominio: "spotify.com", padroes: ["spotify"] },
  { id: "prime-video", nome: "Prime Video", dominio: "primevideo.com", padroes: ["prime video", "primevideo"] },
  { id: "disney", nome: "Disney+", dominio: "disneyplus.com", padroes: ["disney"] },
  { id: "max", nome: "Max", dominio: "max.com", padroes: ["hbo", "max.com"] },
  { id: "github", nome: "GitHub", dominio: "github.com", padroes: ["github"] },
  { id: "openai", nome: "ChatGPT", dominio: "openai.com", padroes: ["openai", "chatgpt"] },
  { id: "claude", nome: "Claude", dominio: "claude.ai", padroes: ["claude", "anthropic"] },
  { id: "canva", nome: "Canva", dominio: "canva.com", padroes: ["canva"] },
  { id: "adobe", nome: "Adobe", dominio: "adobe.com", padroes: ["adobe"] },
  { id: "dropbox", nome: "Dropbox", dominio: "dropbox.com", padroes: ["dropbox"] },
  { id: "steam", nome: "Steam", dominio: "steampowered.com", padroes: ["steam"] },
  { id: "playstation", nome: "PlayStation", dominio: "playstation.com", padroes: ["playstation", "sony"] },
  { id: "kiwify", nome: "Kiwify", dominio: "kiwify.com.br", padroes: ["kiwify"] },
  { id: "hotmart", nome: "Hotmart", dominio: "hotmart.com", padroes: ["hotmart"] },
  { id: "hubla", nome: "Hubla", dominio: "hub.la", padroes: ["hubla"] },
  // Telefonia
  { id: "claro", nome: "Claro", dominio: "claro.com.br", padroes: ["claro"] },
  { id: "vivo", nome: "Vivo", dominio: "vivo.com.br", padroes: ["vivo", "telefonica"] },
  { id: "tim", nome: "TIM", dominio: "tim.com.br", padroes: ["^tim "] },
  // Recargas e pagamentos (por último: costumam aparecer junto do nome da loja)
  { id: "recargapay", nome: "RecargaPay", dominio: "recargapay.com.br", padroes: ["recargapay", "recarga pay"] },
  { id: "picpay", nome: "PicPay", dominio: "picpay.com", padroes: ["picpay"] },
  { id: "paypal", nome: "PayPal", dominio: "paypal.com", padroes: ["paypal"] },
  { id: "mercado-pago", nome: "Mercado Pago", dominio: "mercadopago.com.br", padroes: ["mercadopago", "mercado pago"] },
  { id: "nubank", nome: "Nubank", dominio: "nubank.com.br", padroes: ["nupay", "nubank"] },
  // Bancos (também usados no logo dos cartões e contas)
  { id: "santander", nome: "Santander", dominio: "santander.com.br", padroes: ["santander"] },
  { id: "bradesco", nome: "Bradesco", dominio: "bradesco.com.br", padroes: ["bradesco"] },
  { id: "itau", nome: "Itaú", dominio: "itau.com.br", padroes: ["itau"] },
  { id: "inter", nome: "Inter", dominio: "bancointer.com.br", padroes: ["banco inter"] },
  { id: "c6", nome: "C6 Bank", dominio: "c6bank.com.br", padroes: ["c6 bank", "c6bank"] },
  { id: "bb", nome: "Banco do Brasil", dominio: "bb.com.br", padroes: ["banco do brasil"] },
  { id: "caixa", nome: "Caixa", dominio: "caixa.gov.br", padroes: ["caixa economica"] },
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
}
