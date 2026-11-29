import type { LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"

/** Placeholder das telas que ainda serão construídas. */
export function EmBreve({
  icon: Icon,
  titulo,
  itens,
}: {
  icon: LucideIcon
  titulo: string
  itens: string[]
}) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-start gap-4 py-8">
        <div className="flex size-10 items-center justify-center rounded-xl bg-muted">
          <Icon className="size-5 text-muted-foreground" />
        </div>
        <div>
          <p className="font-medium">{titulo}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {itens.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}
