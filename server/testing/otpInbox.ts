import { once } from "node:events";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { createInterface } from "node:readline";
import { onTestFinished, vi } from "vitest";

const host = "127.0.0.1";

// Read only the plain-text part of the actual Nodemailer MIME message. Never
// log the message or put the proof itself on either side of a test assertion.
function readProof(message: string) {
  const part = message.match(
    /Content-Type: text\/plain(.*?)\r\n\r\n(.*?)\r\n--/is
  );
  if (!part) return "";
  const text = /encoding: base64/i.test(part[1])
    ? Buffer.from(part[2], "base64").toString("utf8")
    : part[2].replace(/=\r\n/g, "");
  return text.match(/\b\d{6}\b/)?.[0] ?? "";
}

export async function inbox(
  recipient: string,
  refuse?: "recipient" | "message"
) {
  const sockets = new Set<Socket>();
  const received = { connections: 0, messages: 0, proof: "" };
  const server = createServer(socket => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    received.connections++;
    let body: string[] | undefined;
    socket.write("220 localhost ESMTP\r\n");
    createInterface({ input: socket, crlfDelay: Infinity }).on("line", line => {
      if (body) {
        if (line !== ".") return void body.push(line);
        received.messages++;
        received.proof = readProof(body.join("\r\n"));
        body = undefined;
        socket.write(
          refuse === "message" ? "451 Unavailable\r\n" : "250 Accepted\r\n"
        );
      } else if (/^(EHLO|HELO) /.test(line)) socket.write("250 localhost\r\n");
      else if (line === "MAIL FROM:<otp@example.invalid>")
        socket.write("250 OK\r\n");
      else if (line.startsWith("RCPT TO:")) {
        const allowed =
          line === `RCPT TO:<${recipient}>` && refuse !== "recipient";
        socket.write(allowed ? "250 OK\r\n" : "550 Unknown recipient\r\n");
      } else if (line === "DATA") {
        body = [];
        socket.write("354 End with dot\r\n");
      } else if (line === "QUIT") socket.end("221 Bye\r\n");
      else socket.write("500 Unexpected command\r\n");
    });
  });
  server.listen(0, host);
  await once(server, "listening");
  vi.stubEnv("SMTP_PORT", String((server.address() as AddressInfo).port));
  onTestFinished(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  return received;
}
