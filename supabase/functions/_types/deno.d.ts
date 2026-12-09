// Minimal Deno globals for type-checking edge functions with tsc (pnpm typecheck:functions).
declare namespace Deno {
  const env: { get(name: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): unknown;
}
declare module "jsr:@supabase/functions-js/edge-runtime.d.ts" {}
