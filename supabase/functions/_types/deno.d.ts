// Minimal Deno globals for type-checking edge functions with tsc (pnpm typecheck:functions).
declare namespace Deno {
  const env: { get(name: string): string | undefined };
  function serve(handler: (req: Request) => Response | Promise<Response>): unknown;
}
declare module "jsr:@supabase/functions-js/edge-runtime.d.ts" {}

/** Supabase Edge Runtime: keep working after the response is sent. */
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;
