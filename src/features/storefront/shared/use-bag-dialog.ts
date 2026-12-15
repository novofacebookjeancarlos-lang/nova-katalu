import {useState} from "react";
import {createBagDialogController} from "./bag-dialog-controller";
export function useBagDialog(){
  const [controller]=useState(()=>createBagDialogController());
  return controller;
}
