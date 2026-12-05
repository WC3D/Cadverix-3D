import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

function desktopUpdates(platform = "darwin") {
  const openExternal = vi.fn().mockResolvedValue(undefined);
  const autoUpdater = { checkForUpdates: vi.fn().mockResolvedValue({ isUpdateAvailable: false }) };
  const require = createRequire(import.meta.url);
  const source = readFileSync("apps/desktop/main.cjs", "utf8").split("const hasSingleInstanceLock =")[0];
  const context = {
    require: (name: string) => name === "electron" ? {
      app: { isPackaged: true, setName() {}, setPath() {}, getPath: () => "/unused", getVersion: () => "1.40.2" },
      shell: { openExternal },
    } : name === "electron-updater" ? { autoUpdater } : require(name),
    process: { env: {}, platform },
  };
  const api = runInNewContext(`${source}
    globalThis.api = { checkForDesktopUpdates, downloadAndInstallDesktopUpdate, setupDesktopUpdater };
  }
  api;`, context);
  return { api, openExternal, autoUpdater };
}

describe("macOS manual updates", () => {
  it("does not request updater manifests or open a browser during background checks", async () => {
    const { api, autoUpdater, openExternal } = desktopUpdates();
    api.setupDesktopUpdater();
    expect(await api.checkForDesktopUpdates()).toMatchObject({ manualDownload: true, updateAvailable: false });
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });

  it("opens the official downloads from the UI and tray", async () => {
    const { api, openExternal } = desktopUpdates();
    expect(await api.downloadAndInstallDesktopUpdate()).toMatchObject({ manualDownload: true });
    await api.checkForDesktopUpdates(true);
    expect(openExternal).toHaveBeenCalledTimes(2);
    expect(openExternal).toHaveBeenCalledWith("https://github.com/WC3D/Cadverix-3D/releases/latest");
  });

  it("reports browser launch errors", async () => {
    const { api, openExternal } = desktopUpdates();
    openExternal.mockRejectedValue("Could not open browser");
    expect(await api.downloadAndInstallDesktopUpdate()).toMatchObject({ error: "Could not open browser" });
  });

  it.each(["win32", "linux"])("retains automatic update checks on %s", async (platform) => {
    const { api, autoUpdater, openExternal } = desktopUpdates(platform);
    expect(await api.checkForDesktopUpdates()).toMatchObject({ manualDownload: false });
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledOnce();
    expect(openExternal).not.toHaveBeenCalled();
  });
});
