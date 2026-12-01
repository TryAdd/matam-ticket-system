import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const directory = ".cloudflare-local";
const worker = JSON.parse(await readFile("wrangler.jsonc", "utf8")).name;
const wrangler = process.env.WRANGLER_BIN;
function cli(args, stdio = "pipe") {
  return execFileSync(wrangler ? process.execPath : "npx",
    wrangler ? [wrangler, ...args] : ["--yes", "wrangler@4.170.0", ...args],
    { encoding: "utf8", stdio });
}

async function setup() {
  const token = process.env.CLOUDFLARE_API_TOKEN || JSON.parse(cli(["auth", "token", "--json"])).token;
  if (!token) throw Error("Sign in with Wrangler or supply CLOUDFLARE_API_TOKEN.");
  async function api(path, method = "GET", body) {
    const response = await fetch("https://api.cloudflare.com/client/v4" + path, {
      method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const data = await response.json();
    if (!response.ok || !data.success) throw Error(method + " " + path + " failed (HTTP " + response.status + "): " +
      (data.errors || []).map(error => error.code).join(", "));
    return data.result;
  }

  let account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!account) {
    const accounts = await api("/accounts?per_page=2");
    if (accounts.length !== 1) throw Error("Set CLOUDFLARE_ACCOUNT_ID to the account that owns " + worker + ".");
    account = accounts[0].id;
  }
  if (!/^[a-f0-9]{32}$/i.test(account)) throw Error("Invalid Cloudflare account ID.");
  process.env.CLOUDFLARE_ACCOUNT_ID = account;
  const script = "/accounts/" + account + "/workers/scripts/" + worker;
  const settings = await api(script + "/settings");
  const db = settings.bindings.find(binding => binding.name === "DB" && binding.type === "d1");
  if (!db?.id) throw Error("The deployed Worker needs its D1 binding named DB. Deploy the repository configuration first.");
  const state = resolve(directory, account, worker);
  await mkdir(state, {recursive: true, mode: 0o700});
  const migrationConfig = resolve(state, "wrangler.json");
  await writeFile(migrationConfig, JSON.stringify({
    name: worker, compatibility_date: "2026-11-29",
    d1_databases: [{binding: "DB", database_id: db.id, migrations_dir: resolve("drizzle")}]
  }), {mode: 0o600});
  cli(["d1", "migrations", "apply", "DB", "--remote", "--config", migrationConfig], "inherit");

  const secrets = await api(script + "/secrets");
  const existing = new Set(secrets.map(secret => secret.name));
  const query = await api("/accounts/" + account + "/d1/database/" + db.id + "/query", "POST",
    {sql: "SELECT EXISTS(SELECT 1 FROM tickets) AS has_tickets"});
  for (const name of ["TICKET_DETAILS_SECRET", "PHONE_KEY_SECRET", "ADMIN_SESSION_SECRET", "ADMIN_PASSWORD"]) {
    if (existing.has(name)) continue;
    if (settings.bindings.some(binding => binding.name === name)) throw Error("Existing non-secret binding needs review: " + name);
    const file = resolve(state, name);
    let value;
    try { value = (await readFile(file, "utf8")).trim(); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
      value = process.env[name];
      if (!value && query[0].results[0].has_tickets && ["TICKET_DETAILS_SECRET", "PHONE_KEY_SECRET"].includes(name))
        throw Error("Restore the original " + name + " from backup before continuing with existing tickets.");
      value ||= randomBytes(32).toString("hex");
      if (name === "TICKET_DETAILS_SECRET" && !/^[a-f0-9]{64}$/i.test(value)) throw Error("TICKET_DETAILS_SECRET must be a 32-byte hexadecimal key.");
      await writeFile(file, value + "\n", {mode: 0o600, flag: "wx"});
    }
    await api(script + "/secrets", "PUT", {name, type: "secret_text", text: value});
    console.log("Configured " + name);
  }
  console.log("Database migrations and Worker secrets are configured. Newly configured credentials are stored in " + state);
}

setup().catch(error => { console.error(error.message); process.exitCode = 1; });
