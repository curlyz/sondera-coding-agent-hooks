import type { CodegenConfig } from "@graphql-codegen/cli";

const config: CodegenConfig = {
  schema: "schema.graphql",
  documents: ["src/queries/documents.ts"],
  generates: {
    "./src/gql/": {
      preset: "client",
      presetConfig: { fragmentMasking: false },
      config: { scalars: { JSON: "unknown" }, enumsAsTypes: true, useTypeImports: true },
    },
  },
};

export default config;
