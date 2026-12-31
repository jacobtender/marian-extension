export async function getInstallSource() {
  const api = globalThis.browser ?? chrome;
  try {
    const { installType, id } = await api.management.getSelf();
    // A normal install can also be a manually installed package.
    const chromeStoreId = "gpnkkkbefalodcjhgafioibknoingann";
    return {
      development: "Local",
      normal: id === chromeStoreId ? "Store" : "Packaged",
      admin: "Managed",
      sideload: "Sideloaded",
    }[installType];
  } catch {
    return undefined;
  }
}
