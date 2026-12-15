import {createContext,useContext} from "react";
export type Kind = "success" | "error" | "info";
export type Notice = { id: number; kind: Kind; message: string };
export type Notify = (kind: Kind, message: string) => void;
export const FeedbackContext = createContext<Notify>(() => {});
export const useActionNotification = () => useContext(FeedbackContext);

export function postalCodeError(value: string, required = true): string {
  const digits = value.replace(/\D/g, "");
  if (!digits && !required) return "";
  if (!digits) return "Informe o CEP com 8 números.";
  if (digits.length === 8) return "";
  if (digits.length > 8) return "O CEP deve ter exatamente 8 números. Confira os dígitos.";
  const missing = 8 - digits.length;
  return missing === 1 ? "Falta 1 número para completar o CEP. Confira e informe os 8 números." : `Faltam ${missing} números para completar o CEP. Confira e informe os 8 números.`;
}
