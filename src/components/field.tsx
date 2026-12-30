import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { Label } from "@/components/ui/label";

/** Etichetta e campo: toccando l'etichetta si va nel campo, e chi usa un lettore di schermo ne sente il nome. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const auto = useId();
  // un campo solo (casella, tendina, testo): prende un id, se non ne ha già uno; con più elementi resta il testo
  const single = isValidElement(children) ? (children as ReactElement<{ id?: string }>) : null;
  const id = single ? (single.props.id ?? auto) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {single ? cloneElement(single, { id }) : children}
    </div>
  );
}
