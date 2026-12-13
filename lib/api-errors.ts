export function getErrorMessage(
  error: unknown,
  fallback = "An unexpected error occurred.",
): string {
  if (typeof error === "string" && error) return error;
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message
  ) {
    return error.message;
  }
  return fallback;
}
