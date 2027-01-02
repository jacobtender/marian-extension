import { editionEditPattern, mappedIds } from './shared/goodreadsEditions.js';

// Each sidebar connection owns its observer, including on client-side navigation.
if (!globalThis.marianMappingsInstalled) {
  globalThis.marianMappingsInstalled = true;
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== 'goodreads-mappings') return;
    let previous;
    function refresh() {
      const ids = editionEditPattern.test(location.href) ? mappedIds(document) : null;
      const key = JSON.stringify(ids);
      if (key === previous) return;
      previous = key;
      port.postMessage(ids);
    }
    const observer = new MutationObserver(refresh);
    port.onDisconnect.addListener(() => observer.disconnect());
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    refresh();
  });
}
