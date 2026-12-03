import net from "node:net";
import tls from "node:tls";

type Socket = net.Socket | tls.TLSSocket;
class SmtpReader {
  private buffer = "";
  private pending: Array<(line: string) => void> = [];
  constructor(private socket: Socket) {
    socket.setTimeout(15000, () => socket.destroy(new Error("SMTP zaman aşımına uğradı.")));
    socket.on("data", (chunk) => {
      this.buffer += chunk.toString("utf8");
      while (this.buffer.includes("\r\n") && this.pending.length) {
        const index = this.buffer.indexOf("\r\n"); const line = this.buffer.slice(0, index); this.buffer = this.buffer.slice(index + 2); this.pending.shift()!(line);
      }
    });
  }
  line() { return new Promise<string>((resolve, reject) => { if (this.buffer.includes("\r\n")) { const index = this.buffer.indexOf("\r\n"); const line = this.buffer.slice(0, index); this.buffer = this.buffer.slice(index + 2); resolve(line); } else { this.pending.push(resolve); this.socket.once("error", reject); this.socket.once("close", () => reject(new Error("SMTP bağlantısı kapandı."))); } }); }
}
async function response(reader: SmtpReader, expected: number) {
  let line = ""; let code = 0;
  do { line = await reader.line(); code = Number(line.slice(0, 3)); } while (line[3] === "-");
  if (code !== expected) throw new Error(`SMTP yanıtı beklenmiyordu (${code}).`);
}
async function command(socket: Socket, reader: SmtpReader, value: string, expected: number) { socket.write(`${value}\r\n`); await response(reader, expected); }
function b64(value: string) { return Buffer.from(value, "utf8").toString("base64"); }
function safeHeader(value: string) { return value.replace(/[\r\n]/g, " "); }

export async function sendSmtpMail(config: { host: string; port: number; security: string; username: string; password: string; fromName: string; fromAddress: string }, recipient: string, subject: string, body: string) {
  const connect = () => new Promise<Socket>((resolve, reject) => {
    const socket = config.security === "SSL" ? tls.connect(config.port, config.host, { servername: config.host }, () => resolve(socket)) : net.connect(config.port, config.host, () => resolve(socket));
    socket.once("error", reject);
  });
  let socket = await connect(); let reader = new SmtpReader(socket); await response(reader, 220);
  await command(socket, reader, `EHLO ${safeHeader(config.host)}`, 250);
  if (config.security === "STARTTLS") {
    await command(socket, reader, "STARTTLS", 220);
    socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
      const secured = tls.connect({ socket: socket as net.Socket, servername: config.host }, () => resolve(secured));
      secured.once("error", reject);
    });
    reader = new SmtpReader(socket); await command(socket, reader, `EHLO ${safeHeader(config.host)}`, 250);
  }
  await command(socket, reader, "AUTH LOGIN", 334);
  socket.write(`${b64(config.username)}\r\n`); await response(reader, 334);
  socket.write(`${b64(config.password)}\r\n`); await response(reader, 235);
  await command(socket, reader, `MAIL FROM:<${safeHeader(config.fromAddress)}>`, 250);
  await command(socket, reader, `RCPT TO:<${safeHeader(recipient)}>`, 250);
  await command(socket, reader, "DATA", 354);
  const encodedSubject = `=?UTF-8?B?${b64(safeHeader(subject))}?=`;
  const encodedName = `=?UTF-8?B?${b64(safeHeader(config.fromName))}?=`;
  const text = body.split("\n").map((line) => line.startsWith(".") ? `.${line}` : line).join("\r\n");
  socket.write(`From: ${encodedName} <${config.fromAddress}>\r\nTo: <${recipient}>\r\nSubject: ${encodedSubject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${text}\r\n.\r\n`);
  await response(reader, 250); await command(socket, reader, "QUIT", 221); socket.end();
}
