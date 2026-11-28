// JSON schema checks with Ajv and its formats.
import { Ajv } from "ajv";
import addFormatsModule from "ajv-formats";
import type { SchemaChecker } from "../../ports/schema-checker.ts";

const addFormats = addFormatsModule as unknown as (ajv: Ajv) => Ajv;

export const ajvSchemaChecker = (): SchemaChecker => {
  const ajv = new Ajv({ allErrors: true, strict: false });
  addFormats(ajv);
  return {
    compile: (schema) => ajv.compile(schema as object),
  };
};
