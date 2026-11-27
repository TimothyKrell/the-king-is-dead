import { cloudflare } from "@cloudflare/vite-plugin"
import { defineConfig } from "vite"

// `alchemy dev` and `alchemy deploy` inject their own Cloudflare plugin with
// the stack's bindings. A plain `vite dev` uses wrangler.jsonc instead.
const injected = process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED === "1"

export default defineConfig({
  plugins: [injected ? null : cloudflare()],
  server: { host: true }
})
