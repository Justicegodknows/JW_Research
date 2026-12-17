import { readFileSync } from "node:fs";
import { join } from "node:path";

import { NextRequest } from "next/server";

import manifest from "../../app/manifest";
import { config, proxy } from "../../proxy";
import { APPLE_TOUCH_ICON, APP_BACKGROUND, PUBLIC_APP_PATHS, registersWorker, serviceWorkerUrl } from "../pwa/app";
import { isIosSafari } from "../pwa/install";

const web = join(__dirname, "..", "..");
const pngSize = (path: string) => {
  const bytes = readFileSync(join(web, "public", path));
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

const saved = process.env.JW_ACCESS_PASSWORD;
afterEach(() => {
  if (saved === undefined) delete process.env.JW_ACCESS_PASSWORD;
  else process.env.JW_ACCESS_PASSWORD = saved;
});

describe("installable app", () => {
  it("has a manifest Chrome accepts", () => {
    const m = manifest();
    expect(m).toMatchObject({ name: "JW Research", start_url: "/", display: "standalone", background_color: APP_BACKGROUND.dark });
    expect(m.short_name!.length).toBeLessThanOrEqual(12);
    const icons = m.icons!;
    expect(icons.some((i) => i.sizes === "192x192" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
  });

  it("ships every icon it names, at its stated size", () => {
    for (const icon of manifest().icons!) {
      const [w, h] = pngSize(icon.src);
      expect(`${w}x${h}`).toBe(icon.sizes);
    }
    expect(pngSize(APPLE_TOUCH_ICON)).toEqual([180, 180]);
  });

  it("versions the worker by build and registers it only in production", () => {
    expect(serviceWorkerUrl("abc 1")).toBe("/sw.js?v=abc%201");
    expect(registersWorker("production")).toBe(true);
    expect(registersWorker("development")).toBe(false);
  });

  it("has a worker that never keeps API answers or app pages", () => {
    const sw = readFileSync(join(web, "public", "sw.js"), "utf8");
    expect(sw).toContain('url.pathname.startsWith("/api/")) return;');
    expect(sw).toContain('if (request.method !== "GET") return;');
    // The only page it keeps is the offline page; navigations are never put in a cache.
    expect(sw.match(/\.put\(/g)).toHaveLength(3);
    expect(sw).toContain("cache.put(OFFLINE, response)");
  });

  it("knows Safari on iPhone and iPad from other browsers", () => {
    const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
    const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
    const chromeIos = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
    expect(isIosSafari(iphone, 5)).toBe(true);
    expect(isIosSafari(ipad, 5)).toBe(true);
    expect(isIosSafari(ipad, 0)).toBe(false); // a Mac
    expect(isIosSafari(chromeIos, 5)).toBe(false);
  });
});

describe("sign-in gate and the installable app", () => {
  const matcher = new RegExp(`^${config.matcher[0]}$`);

  it("lets what installing needs past the matcher, and nothing private", () => {
    for (const path of ["/manifest.webmanifest", "/sw.js", "/offline", "/icons/icon-192.png", "/icons/apple-touch-icon.png"]) {
      expect(matcher.test(path)).toBe(false);
    }
    for (const path of ["/", "/?chat=abc", "/api/chat", "/api/extract", "/offline/x", "/sw.js.map", "/manifest.webmanifest/x"]) {
      expect(matcher.test(path)).toBe(true);
    }
  });

  it("answers the public app paths without the cookie and still gates the rest", async () => {
    process.env.JW_ACCESS_PASSWORD = "study together";
    for (const path of PUBLIC_APP_PATHS) {
      const res = await proxy(new NextRequest(`https://theocracy.me${path}`));
      expect(res.headers.get("x-middleware-next")).toBe("1");
    }
    const page = await proxy(new NextRequest("https://theocracy.me/"));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toContain("/login");
    const api = await proxy(new NextRequest("https://theocracy.me/api/chat"));
    expect(api.status).toBe(401);
  });
});
