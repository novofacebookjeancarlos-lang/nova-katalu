import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/l/$slug")({
  beforeLoad: ({ params }) => {
    throw redirect({ to: "/loja/$slug", params: { slug: params.slug }, statusCode: 308 });
  },
});
