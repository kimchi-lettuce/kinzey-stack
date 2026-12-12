import { defineConfig, searchForWorkspaceRoot } from "vite";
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
export function createViteConfig(options = {}) {
    return defineConfig({
        envDir: options.envDir ?? ".",
        server: {
            port: options.port ?? 3000,
            fs: {
                // This package is linked from outside the app's checkout, so the dev
                // server has to be allowed to read it. Every app needs this; a copy per
                // app is a copy that goes stale.
                allow: [searchForWorkspaceRoot(process.cwd()), ...(options.extraAllow ?? [])],
            },
        },
        // The package ships TypeScript source. Keeping it out of the optimizer leaves
        // it on Vite's normal transform path instead of pre-bundling raw .tsx.
        optimizeDeps: { exclude: ["@kinzey/stack"] },
        resolve: { tsconfigPaths: true },
        plugins: [
            tanstackRouter({ target: "solid", autoCodeSplitting: true }),
            tailwindcss(),
            solid({ ssr: false }),
        ],
    });
}
