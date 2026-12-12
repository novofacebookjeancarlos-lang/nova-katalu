import {createFileRoute} from "@tanstack/react-router";
import {controlAccounts} from "../features/control/accounts.server";
export const Route=createFileRoute("/api/control/accounts")({server:{handlers:{POST:({request})=>controlAccounts(request)}}});
