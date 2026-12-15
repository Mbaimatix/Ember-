import os from "node:os";

/** First non-internal IPv4 address of this laptop, e.g. 192.168.1.23 (falls back to localhost). */
export function lanIp(): string {
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal) return a.address;
    }
  }
  return "localhost";
}

export function lanUrl(port = Number(process.env.PORT ?? 3000)): string {
  return `http://${lanIp()}:${port}`;
}
