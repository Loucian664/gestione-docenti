import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function uid(prefix = "id"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Prima colonna ferma delle tabelle che scorrono di lato (in `ScrollGrid`): fondo pieno e ombra leggera quando si scorre. */
export const STICKY_COL =
  "sticky left-0 z-10 bg-card group-data-[scrolled=true]:shadow-[6px_0_8px_-6px_rgba(0,0,0,0.28)]";

/** Il numero con la parola giusta: «1 ora», «2 ore». */
export function countOf(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
