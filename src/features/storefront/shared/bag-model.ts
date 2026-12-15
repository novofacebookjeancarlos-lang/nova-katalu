import {boundedQuantity} from "./multi-variant";
import {variantUnitPrice} from "./display-price.ts";
import type {FormEvent} from "react";
import type {BagDialogController} from "./bag-dialog-controller";
import {readableAccent,type Catalog} from "../../../lib/catalog";
import {layoutSettings} from "../config/layout-settings";
import {getThemeId} from "../config/defaults";
import {purchaseCapabilities} from "../config/capabilities";
import type {PixSession} from "../../storefront-checkout/pix-session";
export type BagProps = {
  dialog: BagDialogController; catalog: Catalog; cart: Record<string, number>;
  change: (id: string, quantity: number) => void; order: (event: FormEvent<HTMLFormElement>) => void;
  manualDelivery?:boolean;
  busy: boolean; message: string; whatsapp: string; deliveryReady?:boolean;
  pixEnabled?:boolean;cardPublicKey?:string|null;pixSession?:PixSession|null;onPixSession?:(session:PixSession|null)=>void;onPixFinish?:(paid:boolean)=>void;
};


export function bagModel(catalog:Catalog,cart:Record<string,number>){
  const { showPrice } = purchaseCapabilities(catalog.sales_mode, catalog.theme.settings);
  const lines = catalog.products.flatMap(product => product.variants.filter(variant => cart[variant.id] > 0).map(variant => ({
    product, variant, quantity: cart[variant.id], unit: variantUnitPrice(product,variant) ?? 0, maxQuantity:boundedQuantity(variant.stock,variant.stock),
  })));
  const itemCount = lines.reduce((total, line) => total + line.quantity, 0);
  const subtotal = lines.reduce((total, line) => total + line.unit * line.quantity, 0);


  const accent = readableAccent(catalog.theme.accent);
  const placement = layoutSettings[getThemeId(catalog.theme.layoutId)].bag;
  return {showPrice,lines,itemCount,subtotal,accent,placement};
}
