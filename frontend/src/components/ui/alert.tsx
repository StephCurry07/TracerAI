import type { ComponentProps } from "react"

import { cn } from "@/lib/utils"

function Alert({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      role="alert"
      data-slot="alert"
      className={cn("rounded-lg border border-line bg-panel p-3 text-sm text-ink", className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: ComponentProps<"h3">) {
  return <h3 data-slot="alert-title" className={cn("font-medium", className)} {...props} />
}

function AlertDescription({ className, ...props }: ComponentProps<"p">) {
  return <p data-slot="alert-description" className={cn("text-sm text-muted", className)} {...props} />
}

export { Alert, AlertTitle, AlertDescription }
