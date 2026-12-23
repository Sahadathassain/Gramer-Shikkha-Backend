import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createPublicKey, generateKeyPairSync } from "node:crypto";
import http from "node:http";
import { createRequire } from "node:module";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

// Vercel refuses require() of ES modules, which plain Node 24 allows. One such package
// deep inside firebase-admin is enough to stop the whole API from starting there.
test("the Vercel entry file starts where require() of ES modules is refused", async () => {
  const account = {
    type: "service_account", project_id: "test", client_email: "test@test.iam.gserviceaccount.com",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }),
  };
  const { stdout } = await promisify(execFile)(process.execPath, [
    "--no-experimental-require-module", "--input-type=module",
    "-e", 'const { default: app } = await import("./index.js"); console.log("started", typeof app); process.exit(0);',
  ], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: {
      ...process.env, DEV_AUTH: "", FIREBASE_AUTH_EMULATOR_HOST: "", CLIENT_URL: "https://example.test",
      MONGODB_URI: "mongodb://127.0.0.1:1/unused", FIREBASE_SERVICE_ACCOUNT: JSON.stringify(account),
    },
  });
  assert.match(stdout, /started function/);
});

test("signing keys are still read correctly with the pinned jose version", async () => {
  const jwksClient = createRequire(createRequire(import.meta.url).resolve("firebase-admin/app"))("jwks-rsa");
  const keys = [{ ...publicKey.export({ format: "jwk" }), kid: "one", use: "sig", alg: "RS256" }];
  const server = http.createServer((req, res) => res.end(JSON.stringify({ keys }))).listen(0, "127.0.0.1");
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const client = jwksClient({ jwksUri: `http://127.0.0.1:${server.address().port}/` });
    const pem = (await client.getSigningKey("one")).getPublicKey();
    assert.ok(createPublicKey(pem).equals(publicKey));
  } finally {
    server.close();
  }
});
