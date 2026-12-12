/** Curated, visibly distinct font families. IDs remain stable for saved stores.
 * Google Fonts supplies the display families; the original bundled fonts remain
 * locally available for minimalista and existing saved previews. */
export const typePairs=[
 {id:"moderno",name:"Moderno",heading:"Space Grotesk",body:"DM Sans"},
 {id:"editorial",name:"Editorial",heading:"Playfair Display",body:"Lora"},
 {id:"classico",name:"Clássico",heading:"Libre Baskerville",body:"Libre Baskerville"},
 {id:"urbano",name:"Urbano",heading:"Oswald",body:"Barlow Condensed"},
 {id:"minimal",name:"Minimalista",heading:"DM Sans",body:"DM Sans"},
 {id:"contemporaneo",name:"Contemporâneo",heading:"Poppins",body:"Poppins"},
 {id:"revista",name:"Revista",heading:"Bodoni Moda",body:"Lora"},
 {id:"elegante",name:"Elegante",heading:"Cormorant Garamond",body:"Cormorant Garamond"},
 {id:"boutique",name:"Boutique",heading:"Abril Fatface",body:"Nunito Sans"},
 {id:"popular",name:"Essencial",heading:"Nunito Sans",body:"Nunito Sans"},
 {id:"moderno-serifa",name:"Contraste",heading:"Roboto Slab",body:"Roboto Slab"},
 {id:"editorial-limpo",name:"Editorial leve",heading:"Montserrat",body:"Montserrat"},
] as const;

export function typePair(id?:string){
 return typePairs.find(pair=>pair.id===id)??typePairs[0];
}
