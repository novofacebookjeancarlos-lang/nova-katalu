import {createFileRoute} from "@tanstack/react-router";
import {shipmentHandler} from "../features/shipping/service.server";
export const Route=createFileRoute("/api/storefront/shipment")({server:{handlers:{POST:({request})=>shipmentHandler(request)}}});
