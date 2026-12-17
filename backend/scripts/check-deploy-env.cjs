// Load only the compiled schema. Do not connect to services or echo input values.
try {
  require("../dist/config/env.js");
} catch (error) {
  const fields = Array.isArray(error?.issues)
    ? error.issues.map(issue => issue.path?.[0]).filter(key => /^[A-Z][A-Z0-9_]*$/.test(key))
    : [];
  console.error("Invalid deployment configuration", ...new Set(fields));
  process.exitCode = 1;
}
