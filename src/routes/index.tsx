import { createFileRoute } from "@tanstack/react-router";
import { Landing } from "../features/landing/landing";

import { brand } from "../lib/brand";

export const Route = createFileRoute("/")({ component: Landing, head: () => ({links:[{rel:"canonical",href:brand.website}]}) });
