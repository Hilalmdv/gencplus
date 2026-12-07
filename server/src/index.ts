import "dotenv/config";
import { createApp } from "./app.js";
import { migrate } from "./db.js";
import { ensureAdmin } from "./routes/admin.js";
import { ensureCategories } from "./categories.js";
import { seed } from "./seed.js";

const PORT = Number(process.env.PORT) || 4000;

async function main() {
  await migrate();
  await ensureCategories();
  await seed(); // only fills an empty database
  await ensureAdmin();
  createApp().listen(PORT, () => console.log(`[api] http://localhost:${PORT}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
