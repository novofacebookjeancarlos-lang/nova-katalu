import {createContext,useContext,useState,useRef,useCallback,useEffect} from "react";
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

/** Lifecycle and timing are presentation-independent. Each surface renders its own notice view. */
export function useNoticeQueue(){
  const [notices, setNotices] = useState<Notice[]>([]);
  const next = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(id);
    setNotices(previous => previous.filter(item => item.id !== id));
  }, []);
  const notify = useCallback<Notify>((kind, message) => {
    if (!message.trim()) return;
    const id = ++next.current;
    setNotices(previous => [...previous.filter(item => item.message !== message || item.kind !== kind).slice(-2), { id, kind, message }]);
    if (kind !== "error") timers.current.set(id, setTimeout(() => dismiss(id), 6500));
  }, [dismiss]);
  useEffect(() => {
    const activeTimers = timers.current;
    return () => { activeTimers.forEach(clearTimeout); activeTimers.clear(); };
  }, []);
  return {notices,notify,dismiss};
}
