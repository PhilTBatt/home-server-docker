export const nameOrder: (a: string, b: string) => number = new Intl.Collator("en-GB", { sensitivity: "base" }).compare;
