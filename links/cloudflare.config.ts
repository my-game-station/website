import * as entrypoint from "./worker.js" with { type: "cf-worker" };

export default {
  worker: {
    name: "mygs-links",
    entrypoint,
    compatibilityDate: "2026-12-01",
    domains: ["get.mygamestation.app", "install.mygamestation.app", "repo.mygamestation.app"],
  },
};
