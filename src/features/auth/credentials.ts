import { commercialTermsEnabled, commercialTermsVersion } from "../legal/operator";
import { userErrorMessage } from "../../lib/user-errors";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlanId } from "../platform-subscription/plan-account";
import type { Mode } from "./modes";

export const passwordMinimum = 8;

type Result =
  | { kind: "panel" }
  | { kind: "confirmation"; email: string }
  | { kind: "recovery" }
  | { kind: "password-reset" }
  | { kind: "error"; message: string; field?: "repeat" };

export async function submitCredentials(
  db: SupabaseClient,
  mode: Mode,
  fields: FormData,
  origin: string,
  hasSession: boolean,
  plano?: PlanId,
  captchaToken?: string,
): Promise<Result> {
  const email = String(fields.get("email") ?? "").trim();
  const password = String(fields.get("password") ?? "");
  const failure = (message: string): Result => ({ kind: "error", message });

  switch (mode) {
    case "entrar": {
      const { error } = await db.auth.signInWithPassword({ email, password, options: { captchaToken } });
      if (error?.code === "email_not_confirmed") return failure("Confirme seu e-mail antes de entrar.");
      if (error?.code === "user_banned") return failure("Sua conta está suspensa. Entre em contato com o suporte da Katálu.");
      if (error?.code === "invalid_credentials") return failure("Confira o e-mail e a senha e tente novamente.");
      return error ? failure(userErrorMessage(error, "Não foi possível entrar agora. Tente novamente.")) : { kind: "panel" };
    }
    case "cadastro": {
      const fullName = String(fields.get("full_name") ?? "").trim();
      if (fullName.length < 2) return failure("Informe seu nome com pelo menos dois caracteres.");
      if (commercialTermsEnabled && fields.get("accept_terms") !== "on") {
        return failure("Aceite os Termos de Uso para criar a conta.");
      }
      const { data, error } = await db.auth.signUp({
        email, password,
        options: { captchaToken, emailRedirectTo: `${origin}/onboarding`, data: { full_name: fullName, ...(plano ? { signup_plan: plano } : {}),
          ...(commercialTermsEnabled ? { accepted_terms_version: commercialTermsVersion } : {}) } },
      });
      if (error?.code === "user_already_exists" || error?.code === "email_exists") return failure("Este e-mail já está cadastrado. Entre na sua conta ou recupere sua senha.");
      if (error?.code === "user_banned") return failure("Não foi possível cadastrar este e-mail. Entre em contato com o suporte.");
      if (error?.code === "weak_password") return failure("Escolha uma senha mais forte e tente novamente.");
      if (error) return failure("Não foi possível criar a conta. Confira os dados e tente novamente.");
      return data.session ? { kind: "panel" } : { kind: "confirmation", email };
    }
    case "recuperar": {
      const { error } = await db.auth.resetPasswordForEmail(email, { captchaToken, redirectTo: `${origin}/acesso?modo=redefinir` });
      return error ? failure("Não foi possível enviar as instruções agora. Tente novamente.") : { kind: "recovery" };
    }
    case "redefinir": {
      if (!hasSession) return failure("Abra o link de recuperação enviado ao seu e-mail.");
      if (password !== fields.get("repeat")) return { kind: "error", field: "repeat", message: "As senhas precisam ser iguais." };
      const { error } = await db.auth.updateUser({ password });
      if (error) return failure(userErrorMessage(error, "Não foi possível atualizar a senha. Solicite um novo link e tente novamente."));
      const revocation = await db.auth.signOut({scope:"global"}).catch(() => ({error:true}));
      if (revocation.error) {
        return failure("A senha foi atualizada, mas não foi possível encerrar as sessões anteriores. Entre novamente e contate o suporte.");
      }
      return {kind:"password-reset"};
    }
  }
}
