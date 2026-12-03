import { legalOperator } from "./operator";

export function OperatorDetails() {
  const { name, document, address, support } = legalOperator;
  return <section>
    <h2>Responsável pela plataforma</h2>
    <p>{name || "Katáluu"}{document && <><br />CPF ou CNPJ: {document}</>}
      {address && <><br />Endereço comercial: {address}</>}
      {support && <><br />Suporte: <a href={`mailto:${support}`}>{support}</a></>}
    </p>
  </section>;
}
