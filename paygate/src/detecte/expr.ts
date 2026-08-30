/**
 * Mongo-style expression evaluator.
 *
 * Deliberately operator-compatible with the `@detecte/sdk` policy language
 * (`$eq $ne $gt $gte $lt $lte $in $nin $regex $exists $and $or $not`) so the
 * policies in `policies.ts` are the same documents you would POST to a hosted
 * Detecte workspace. Keeping the dialect identical is what lets this project
 * run offline without inventing a private rule format.
 */

export type Expr = Record<string, unknown>;

const COMPARISON_OPS = new Set([
  "$eq",
  "$ne",
  "$gt",
  "$gte",
  "$lt",
  "$lte",
  "$in",
  "$nin",
  "$regex",
  "$exists",
]);

export function evaluateExpr(expr: Expr, data: Record<string, unknown>): boolean {
  if (expr === null || typeof expr !== "object") return false;

  for (const [key, value] of Object.entries(expr)) {
    if (key === "$and") {
      if (!Array.isArray(value)) return false;
      if (!value.every((e) => evaluateExpr(e as Expr, data))) return false;
      continue;
    }
    if (key === "$or") {
      if (!Array.isArray(value)) return false;
      if (!value.some((e) => evaluateExpr(e as Expr, data))) return false;
      continue;
    }
    if (key === "$not") {
      if (evaluateExpr(value as Expr, data)) return false;
      continue;
    }
    if (!matchValue(getPath(data, key), value)) return false;
  }
  return true;
}

function matchValue(fieldValue: unknown, condition: unknown): boolean {
  if (
    condition !== null &&
    typeof condition === "object" &&
    !Array.isArray(condition) &&
    Object.keys(condition).some((k) => COMPARISON_OPS.has(k))
  ) {
    for (const [op, target] of Object.entries(condition as Record<string, unknown>)) {
      if (!applyOp(op, fieldValue, target)) return false;
    }
    return true;
  }
  return deepEq(fieldValue, condition);
}

function applyOp(op: string, value: unknown, target: unknown): boolean {
  switch (op) {
    case "$eq":
      return deepEq(value, target);
    case "$ne":
      return !deepEq(value, target);
    case "$gt":
      return typeof value === "number" && typeof target === "number" && value > target;
    case "$gte":
      return typeof value === "number" && typeof target === "number" && value >= target;
    case "$lt":
      return typeof value === "number" && typeof target === "number" && value < target;
    case "$lte":
      return typeof value === "number" && typeof target === "number" && value <= target;
    case "$in":
      return Array.isArray(target) && target.some((t) => deepEq(t, value));
    case "$nin":
      return Array.isArray(target) && !target.some((t) => deepEq(t, value));
    case "$regex":
      return (
        typeof value === "string" && typeof target === "string" && new RegExp(target, "i").test(value)
      );
    case "$exists":
      return Boolean(target) === (value !== undefined && value !== null);
    default:
      return false;
  }
}

function getPath(obj: Record<string, unknown>, path: string): unknown {
  if (!path.includes(".")) return obj[path];
  let cur: unknown = obj;
  for (const p of path.split(".")) {
    if (cur && typeof cur === "object" && p in (cur as Record<string, unknown>)) {
      cur = (cur as Record<string, unknown>)[p];
    } else {
      return undefined;
    }
  }
  return cur;
}

function deepEq(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => deepEq(v, b[i]));
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    return (
      ak.length === bk.length &&
      ak.every((k) => deepEq((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
    );
  }
  return false;
}
