// Checks for values from outside the config, such as saved files and answers from other programs. Kept free of `hs`
// so they can be tested outside Hammerspoon.

export type Check<T> = (value: unknown) => value is T
type Checked<C> = C extends Check<infer T> ? T : never

export const isString: Check<string> = (value) => typeof value === "string"
export const isNumber: Check<number> = (value) => typeof value === "number"
export const isBoolean: Check<boolean> = (value) => typeof value === "boolean"

/** Unlike `Array.isArray`, whose entries are `any` */
export const isArray = (value: unknown): value is unknown[] => Array.isArray(value)

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

export const isOptional =
  <T>(check: Check<T>) =>
  (value: unknown): value is T | undefined =>
    value === undefined || check(value)

export const isOneOf =
  <T extends string>(...options: T[]) =>
  (value: unknown): value is T =>
    options.some((option) => option === value)

export const isArrayOf =
  <T>(check: Check<T>) =>
  (value: unknown): value is T[] =>
    isArray(value) && value.every(check)

export const isRecordOf =
  <T>(check: Check<T>) =>
  (value: unknown): value is Record<string, T> =>
    isRecord(value) && Object.values(value).every(check)

/** Properties that aren't in `shape` are allowed. */
export const isShape =
  <S extends Record<string, Check<unknown>>>(shape: S) =>
  (value: unknown): value is { [K in keyof S]: Checked<S[K]> } =>
    isRecord(value) && Object.entries(shape).every(([key, check]) => check(value[key]))
