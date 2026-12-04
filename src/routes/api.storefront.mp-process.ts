import {createFileRoute} from "@tanstack/react-router";
import {handleMpProcess} from "../features/storefront-checkout/mp-process.server";

export const Route=createFileRoute("/api/storefront/mp-process")({
  server:{handlers:{POST:({request})=>handleMpProcess(request)}},
});
