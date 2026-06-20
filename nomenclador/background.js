chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    chrome.storage.local.set({ nomenclador_records: [] });
    console.log('Nomenclador ABC Data Extractor instalado correctamente.');
  }
});
