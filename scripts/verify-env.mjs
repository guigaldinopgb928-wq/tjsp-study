import "./load-env.mjs";
const names = [
  "DATABASE_URL",
  "TJSP_PASSWORD_HASH",
  "APP_ORIGIN",
  "TJSP_ALLOWED_USER_EMAIL",
  "TJSP_ALLOWED_USER_ID",
  "OPENAI_API_KEY",
  "OPENAI_MODEL",
  "ENABLE_TEST_FIXTURES",
];

for (const name of names) {
  console.log(`${name}: ${process.env[name] ? "configured" : "missing"}`);
}

if (!process.env.DATABASE_URL) process.exitCode = 1;
