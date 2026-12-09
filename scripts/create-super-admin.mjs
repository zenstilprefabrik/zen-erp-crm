import { PrismaClient } from "../src/generated/prisma-client/index.js";
import { hash } from "bcryptjs";
import process from "node:process";

function ask(prompt, hidden = false) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const output = process.stdout;
    output.write(prompt);
    if (hidden && input.isTTY && typeof input.setRawMode === "function") input.setRawMode(true);
    input.resume();
    let value = "";
    const finish = (error) => {
      input.removeListener("data", onData);
      if (hidden && input.isTTY && typeof input.setRawMode === "function") input.setRawMode(false);
      output.write("\n");
      if (error) reject(error); else resolve(value);
    };
    const onData = (buffer) => {
      const chunk = buffer.toString("utf8");
      for (const char of chunk) {
        if (char === "\u0003") { finish(new Error("İşlem iptal edildi.")); return; }
        if (char === "\r" || char === "\n") { finish(); return; }
        if (char === "\u007f" || char === "\b") {
          if (value.length) {
            value = Array.from(value).slice(0, -1).join("");
            if (!hidden) output.write("\b \b");
          }
          continue;
        }
        value += char;
        if (!hidden) output.write(char);
      }
    };
    input.on("data", onData);
  });
}

const prisma = new PrismaClient();
try {
  console.log("e-erp · Super Admin hesabı oluşturma");
  const name = (await ask("Ad soyad: ")).trim();
  const email = (await ask("E-posta: ")).trim().toLowerCase();
  const password = await ask("Parola (en az 12 karakter): ", true);
  const confirmation = await ask("Parolayı tekrar girin: ", true);
  if (name.length < 2) throw new Error("Ad soyad en az 2 karakter olmalıdır.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Geçerli bir e-posta adresi girin.");
  if (password.length < 12 || password.length > 100) throw new Error("Parola 12 ile 100 karakter arasında olmalıdır.");
  if (password !== confirmation) throw new Error("Parolalar eşleşmiyor.");
  const passwordHash = await hash(password, 12);
  const admin = await prisma.superAdmin.create({ data: { name, email, passwordHash }, select: { name: true, email: true } });
  console.log(`Super Admin hesabı oluşturuldu: ${admin.name} (${admin.email})`);
  console.log("Giriş adresi: /super-admin/login");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Super Admin hesabı oluşturulamadı.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
