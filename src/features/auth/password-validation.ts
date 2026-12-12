/** Require the user to confirm the exact password, including whitespace. */
export function passwordsMatch(password: string, confirmation: FormDataEntryValue | null): boolean {
  return typeof confirmation === "string" && password === confirmation;
}
