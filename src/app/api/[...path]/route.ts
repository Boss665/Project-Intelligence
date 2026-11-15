/** Hands every /api request to the table in src/server/routes.ts. */
import { handle } from "@/server/routes";

type Context = RouteContext<"/api/[...path]">;

async function route(request: Request, context: Context) {
  const { path } = await context.params;
  return handle(request, path);
}

export { route as GET, route as POST, route as PUT, route as PATCH, route as DELETE };
