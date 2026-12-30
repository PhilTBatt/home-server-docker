export const strictValidation = { coerceTypes: false, removeAdditional: false, useDefaults: false } as const;

type Checks = { compile: (schema: never) => unknown };

export function checkedOnce(): (checks: Checks) => void {
  const made = new Map<string, unknown>();
  return (checks) => {
    const compile = checks.compile.bind(checks);
    checks.compile = (schema) => {
      const words = JSON.stringify(schema);
      if (!made.has(words)) made.set(words, compile(schema));
      return made.get(words);
    };
  };
}

export const strictChecks = { customOptions: strictValidation, onCreate: checkedOnce() };
