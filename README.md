# MyMoney

Controle financeiro pessoal: conta, cartões, faturas com itens, parcelamentos, estornos,
separação pessoal/empresa, projeção de saldo e um assistente de IA.

## Stack

- Vite + React + TypeScript
- Tailwind CSS v4 + shadcn/ui (Radix) + lucide-react
- Motion (transições), Recharts (gráficos via shadcn charts)
- TanStack Query (cache dos dados) + React Router
- Supabase (Postgres)

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # preencha com os dados do Supabase
npm run dev
```

Abra http://localhost:5173.
