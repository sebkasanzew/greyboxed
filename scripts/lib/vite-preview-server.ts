import { spawn } from "node:child_process";
import net from "node:net";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Failed to allocate port"));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function waitForServer(url: string, deadline = Date.now() + 15000): Promise<void> {
  try {
    const res = await fetch(url);
    if (res.ok) return;
  } catch {
    // retry until ready
  }
  if (Date.now() >= deadline) {
    throw new Error(`Timed out waiting for Vite preview server at ${url}`);
  }
  await new Promise((r) => setTimeout(r, 200));
  return waitForServer(url, deadline);
}

export async function startPreviewServer(): Promise<{
  readonly baseUrl: string;
  readonly stop: () => void;
}> {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const vite = spawn(
    "pnpm",
    [
      "--filter",
      "@greyboxed/app",
      "exec",
      "vite",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  try {
    await waitForServer(`${baseUrl}/preview.html`);
  } catch (err) {
    vite.kill("SIGTERM");
    throw err;
  }

  return {
    baseUrl,
    stop: () => {
      vite.kill("SIGTERM");
    },
  };
}
