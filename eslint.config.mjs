import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Every Firestore write goes through forCreate/forUpdate (src/lib/writePayload.ts).
  // Firestore rejects undefined, and a payload passed straight through (a
  // variable, or a spread of form data) twice carried an emptied optional field
  // into a save that then failed with "check your connection". A literal
  // object with named fields is fine; anything else must be wrapped.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...[
          "CallExpression[callee.name=/^(addDoc|setDoc|updateDoc)$/]",
          "CallExpression[callee.property.name=/^(set|update)$/][callee.object.name=/^(batch|tx|transaction)$/]",
        ].flatMap((call) => [
          {
            selector: `${call}[arguments.1.type=/^(Identifier|MemberExpression)$/]`,
            message:
              "Wrap the payload in forCreate() or forUpdate() from writePayload.ts: Firestore rejects undefined.",
          },
          {
            selector: `${call}[arguments.1.type="CallExpression"]:not([arguments.1.callee.name=/^(forCreate|forUpdate)$/])`,
            message:
              "Wrap the payload in forCreate() or forUpdate() from writePayload.ts: Firestore rejects undefined.",
          },
          {
            selector: `${call} > ObjectExpression > SpreadElement`,
            message:
              "A spread can carry undefined into a Firestore write. Wrap the payload in forCreate() or forUpdate().",
          },
        ]),
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
