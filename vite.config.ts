import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  define: { "import.meta.env.VITE_TOOLBOX": JSON.stringify("true") },
  esbuild: { jsx: "automatic" },
  build: {
    rollupOptions: {
      input: ["index.html", "structure-explorer/pencil.html", "structure-explorer/house-wiring.html", "structure-explorer/ev-circuit.html", "structure-explorer/elevator-circuit.html", "structure-explorer/tv-circuit.html", "structure-explorer/fridge-cooling.html", "structure-explorer/toilet-and-water.html", "structure-explorer/washing-machine.html", "structure-explorer/camera-optics.html", "apps/bead-generator/index.html"],
      output: {
        manualChunks(id) {
          const path = id.replaceAll("\\", "/");
          if (path.includes("/node_modules/three/examples/")) return "three-addons";
          if (path.includes("/node_modules/three/")) return "three-core";
        },
      },
    },
  },
  plugins: [{
    name: "reject-retired-runtime",
    apply: "build",
    generateBundle() {
      const retired = [...this.getModuleIds()].filter(id => /\/(?:src\/game\/|games\/(?:clock-reader|multiplication-adventure|hanzi-radical-battle|english-spell-battle|pinyin-magic-battle|math-lab|hanzi-tower-defense|hanzi-word-adventure)\/)/.test(id.replaceAll("\\", "/")));
      if (retired.length) this.error(`Retired runtime entered the production graph: ${retired.join(", ")}`);
      this.info("Retirement contract: no retired math or language runtime in the production module graph.");
    },
  }],
  server: {
    host: "127.0.0.1",
    port: 5173,
    watch: {
      ignored: ["**/tmp/**", "**/artifacts/**", "**/test-results/**", "**/playwright-report/**"]
    }
  }
});
