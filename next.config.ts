import { withWorkflow } from "workflow/next";

export default withWorkflow({
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
});
