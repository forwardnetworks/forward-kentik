// JSON schema checks for generated artifacts.
export interface SchemaError {
  instancePath?: string;
  message?: string;
}

export interface SchemaCheck {
  (value: unknown): boolean;
  errors?: SchemaError[] | null;
}

export interface SchemaChecker {
  compile(schema: unknown): SchemaCheck;
}
