import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const APP_NAME = "Dealer Desk";
export const TIME_ZONE = "Asia/Kolkata";

export const pluralize = (n: number, word: string, plural = `${word}s`) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? word : plural}`;
