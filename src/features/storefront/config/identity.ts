/** Curated real font pairings. Bundled: DM Sans, Instrument Sans, Playfair Display.
 * Georgia and Arial are widely available system families with safe fallbacks. */
export const typePairs=[
 {id:"moderno",name:"Moderno",heading:"Instrument Sans",body:"DM Sans"},
 {id:"editorial",name:"Editorial",heading:"Playfair Display",body:"DM Sans"},
 {id:"classico",name:"Clássico",heading:"Playfair Display",body:"Instrument Sans"},
 {id:"urbano",name:"Urbano",heading:"DM Sans",body:"Instrument Sans"},
 {id:"minimal",name:"Minimalista",heading:"DM Sans",body:"DM Sans"},
 {id:"contemporaneo",name:"Contemporâneo",heading:"Instrument Sans",body:"Instrument Sans"},
 {id:"revista",name:"Revista",heading:"Playfair Display",body:"Georgia"},
 {id:"elegante",name:"Elegante",heading:"Georgia",body:"DM Sans"},
 {id:"boutique",name:"Boutique",heading:"Georgia",body:"Instrument Sans"},
 {id:"popular",name:"Essencial",heading:"Arial",body:"DM Sans"},
 {id:"moderno-serifa",name:"Contraste",heading:"Instrument Sans",body:"Georgia"},
 {id:"editorial-limpo",name:"Editorial leve",heading:"DM Sans",body:"Playfair Display"},
] as const;
export function typePair(id?:string){
 return typePairs.find(pair=>pair.id===id)??typePairs[0];
}
