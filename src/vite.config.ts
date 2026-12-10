import { defineConfig, type UserConfig } from "vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";

/**
 * The build shape every app on this stack shares. Plugin order matters:
 * the router plugin must see files before Solid compiles them.
 *
 * Apps call this from their own `vite.config.ts` and export the result, so the
 * app keeps ownership of its port and env directory while the stack owns the
 * pipeline.
 */
export function createViteConfig(
  options: { port?: number; envDir?: string } = {},
): UserConfig {
  return defineConfig({
    envDir: options.envDir ?? ".",
    server: { port: options.port ?? 3000 },
    resolve: { tsconfigPaths: true },
    plugins: [
      tanstackRouter({ target: "solid", autoCodeSplitting: true }),
      tailwindcss(),
      solid({ ssr: false }),
    ],
  });
}
