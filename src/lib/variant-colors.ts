export const retailColors = {
  "Preto":"#171717","Branco":"#ffffff","Cinza":"#9ca3af","Cinza escuro":"#4b5563","Prata":"#c0c0c0",
  "Grafite":"#343438","Chumbo":"#55565c","Gelo":"#e6edf0","Off-white":"#f8f5ec","Marfim":"#ffffe5",
  "Creme":"#fff0cc","Pérola":"#ede3d1","Champanhe":"#eadbc0","Bege":"#dac5a3","Areia":"#ceb895",
  "Nude":"#d6ac91","Caqui":"#b9a773","Fendi":"#a39583","Taupe":"#94847c","Camel":"#bb8757",
  "Caramelo":"#b47439","Marrom":"#784c36","Chocolate":"#553327","Café":"#432b23","Castanho":"#925c42",
  "Terracota":"#b65e48","Telha":"#a44935","Ferrugem":"#9a482b","Cobre":"#b87333","Bronze":"#a87946",
  "Dourado":"#d4af37","Ouro velho":"#a88a43","Amarelo":"#f3cd35","Amarelo bebê":"#fff3a6","Mostarda":"#c89b28",
  "Mel":"#d28b25","Laranja":"#ed832c","Laranja queimado":"#c05223","Coral":"#f27b6d","Salmão":"#ec9b89",
  "Pêssego":"#f6b397","Vermelho":"#d72832","Vermelho cereja":"#b21345","Vermelho tomate":"#e44837","Vermelho escuro":"#881c25",
  "Vinho":"#66243a","Bordô":"#722437","Marsala":"#964f52","Rosa":"#e692ad","Rosa claro":"#f4c9d5",
  "Rosa bebê":"#ffdce8","Rosa antigo":"#bc868e","Rosa queimado":"#ad6177","Rosé":"#dca5a1","Pink":"#ea3590",
  "Magenta":"#c42680","Fúcsia":"#c52e9d","Malva":"#b583ae","Lilás":"#c19de0","Lavanda":"#b6a7db",
  "Roxo":"#713b96","Violeta":"#874ccc","Uva":"#643875","Berinjela":"#502c4d","Púrpura":"#79246e",
  "Azul":"#367ac6","Azul marinho":"#192d54","Azul claro":"#9ac6ec","Azul bebê":"#beddf3","Azul celeste":"#70b7e4",
  "Azul royal":"#2749bb","Azul bic":"#233acb","Azul cobalto":"#2455a8","Azul safira":"#23569b","Azul índigo":"#434b83",
  "Azul jeans":"#617fa0","Azul petróleo":"#245365","Azul oceano":"#247390","Azul ardósia":"#586981","Azul acinzentado":"#7893a5",
  "Turquesa":"#35b7bb","Azul piscina":"#46cde5","Verde água":"#89cfba","Verde menta":"#a3dbc6","Verde pastel":"#c0ddbb",
  "Verde":"#3c8d54","Verde bandeira":"#238044","Verde escuro":"#245336","Verde floresta":"#254d3c","Verde militar":"#596449",
  "Verde musgo":"#66714c","Verde oliva":"#858644","Verde esmeralda":"#128263","Verde jade":"#439779","Verde sálvia":"#9caa88",
  "Verde pistache":"#b8cb83","Verde limão":"#b7d836","Verde abacate":"#889843","Rosa choque":"#f8489a","Cinza claro":"#d0d2d6",
} satisfies Record<string, string>;

const normalize = (value: string) => value.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const colorsByName = new Map(Object.entries(retailColors).map(([name, hex]) => [normalize(name), hex]));

export function colorSwatch(value: string) {
  return colorsByName.get(normalize(value)) ?? (/^#[0-9a-f]{6}$/i.test(value) ? value : undefined);
}
