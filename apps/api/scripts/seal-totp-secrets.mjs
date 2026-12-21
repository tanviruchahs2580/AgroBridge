// Seals legacy plaintext TOTP secrets at rest (AES-256-GCM, `enc:v1:` format
// identical to src/lib/secretBox.ts). Dry-run by default: prints how many
// rows would be sealed. Pass --apply to write. Idempotent: already-sealed
// rows are skipped. Requires TOTP_ENCRYPTION_KEY (64 hex chars) to apply.
import { createCipheriv, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const PREFIX = "enc:v1:";

function sealSecret(plain, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

async function main() {
  const apply = process.argv.includes("--apply");
  const keyHex = process.env.TOTP_ENCRYPTION_KEY ?? "";
  if (apply && !/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    console.error("TOTP_ENCRYPTION_KEY must be set (64 hex chars) to seal secrets");
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.user.findMany({
      where: { totpSecret: { not: null } },
      select: { id: true, totpSecret: true },
    });
    const pending = rows.filter((r) => r.totpSecret && !r.totpSecret.startsWith(PREFIX));
    console.log(`${apply ? "sealing" : "dry-run:"} ${pending.length} plaintext TOTP secret(s) of ${rows.length} enrolled`);
    if (!apply) return;
    for (const row of pending) {
      await prisma.user.update({
        where: { id: row.id },
        data: { totpSecret: sealSecret(row.totpSecret, keyHex) },
      });
    }
    console.log(`sealed ${pending.length} TOTP secret(s)`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
