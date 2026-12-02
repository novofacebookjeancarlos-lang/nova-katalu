export const typePairs = [
  { id: "moderno", name: "Instrument Sans e DM Sans", heading: "Instrument Sans", body: "DM Sans" },
  { id: "editorial", name: "Playfair Display e DM Sans", heading: "Playfair Display", body: "DM Sans" },
  { id: "classico", name: "Playfair Display e Instrument Sans", heading: "Playfair Display", body: "Instrument Sans" },
];

export function typePair(id?: string) {
  return typePairs.find(pair => pair.id === id) ?? typePairs[0];
}
