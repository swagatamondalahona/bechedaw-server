export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const issues = parsed.error?.issues || [];
      const firstError = issues[0]?.message || "Invalid request payload.";
      return res.status(400).json({
        success: false,
        message: firstError,
        errors: issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      });
    }
    req.body = parsed.data;
    next();
  };
}
