import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

// The kill switch exists so browsers still holding the legacy precaching
// service worker update to a file that clears caches, unregisters, and
// reloads clients. It must not call APIs that do not exist on a
// ServiceWorkerRegistration: a swallowed TypeError there hid dead code.

function loadKillSwitch() {
  // jsdom rewrites import.meta.url to http, so resolve from the cwd instead
  // (the workspace runner's cwd is apps/web; fall back to the repo layout).
  const candidates = [join(process.cwd(), "public/sw.js"), join(process.cwd(), "apps/web/public/sw.js")];
  const swPath = candidates.find((c) => existsSync(c));
  if (!swPath) throw new Error(`sw.js not found in any of: ${candidates.join(", ")}`);
  const code = readFileSync(swPath, "utf8");
  const handlers = new Map<string, (event: unknown) => void>();
  const deleted: string[] = [];
  const navigated: string[] = [];
  let getRegistrationsAccessed = false;

  const registration: Record<string, unknown> = {
    unregister: vi.fn(async () => true),
  };
  Object.defineProperty(registration, "getRegistrations", {
    get() {
      getRegistrationsAccessed = true;
      throw new TypeError("getRegistrations is not a function");
    },
  });

  const fakeSelf = {
    addEventListener: (name: string, fn: (event: unknown) => void) => handlers.set(name, fn),
    skipWaiting: vi.fn(),
    registration,
    clients: {
      matchAll: vi.fn(async () => [
        { url: "https://example.test/", navigate: (url: string) => navigated.push(url) },
      ]),
    },
  };
  const caches = {
    keys: vi.fn(async () => ["workbox-precache", "runtime"]),
    delete: vi.fn(async (key: string) => {
      deleted.push(key);
      return true;
    }),
  };

  new Function("self", "caches", code)(fakeSelf, caches);
  return { handlers, self: fakeSelf, caches, deleted, navigated, wasGetRegistrationsAccessed: () => getRegistrationsAccessed };
}

describe("service-worker kill switch (public/sw.js)", () => {
  it("clears every cache, unregisters once, reloads clients, and never calls the missing API", async () => {
    const { handlers, self, deleted, navigated, wasGetRegistrationsAccessed } = loadKillSwitch();

    let activatePromise: Promise<void> | undefined;
    handlers.get("activate")?.({
      waitUntil: (p: Promise<void>) => {
        activatePromise = p;
      },
    });
    await expect(activatePromise).resolves.toBeUndefined();

    expect(deleted).toEqual(["workbox-precache", "runtime"]);
    expect(self.registration.unregister).toHaveBeenCalledTimes(1);
    expect(navigated).toEqual(["https://example.test/"]);
    expect(wasGetRegistrationsAccessed()).toBe(false);
  });
});
