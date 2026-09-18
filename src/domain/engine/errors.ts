export type RuleErrorCode =
  | "INVALID"
  | "NOT_FOUND"
  | "CAPACITY"
  | "FROZEN"
  | "CONFLICT"
  | "ENDED"
  | "TURN";
export class RuleError extends Error {
  constructor(
    public readonly code: RuleErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "RuleError";
  }
}
export function requireRule(
  condition: unknown,
  code: RuleErrorCode,
  message: string,
): asserts condition {
  if (!condition) throw new RuleError(code, message);
}
export function integer(
  value: number,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): void {
  requireRule(
    Number.isSafeInteger(value) && value >= min && value <= max,
    "INVALID",
    `Expected an integer from ${min} through ${max}; received ${value}`,
  );
}
export function nonempty(text: string): void {
  requireRule(
    typeof text === "string" && text.trim().length > 0,
    "INVALID",
    "Text cannot be empty",
  );
}
