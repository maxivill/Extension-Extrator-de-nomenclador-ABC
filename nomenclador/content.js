const COLUMNS = ['id_oficial', 'titulo', 'expedido_por', 'especialidad', 'plan_estudios', 'resolucion'];

const HEADER_PATTERNS = {
  id_oficial: /id\s*oficial/i,
  titulo: /t[ií]tulo/i,
  expedido_por: /expedido/i,
  especialidad: /especialidad|orientaci[oó]n/i,
  plan_estudios: /plan/i,
  resolucion: /resoluci[oó]n/i,
};

function isHeaderText(text) {
  return Object.values(HEADER_PATTERNS).some(p => p.test(text));
}

function extractTableData(root) {
  root = root || document;
  const tables = root.querySelectorAll('table');
  const results = [];

  for (const table of tables) {
    const rows = table.querySelectorAll('tr');
    if (rows.length < 2) continue;

    const headerCells = rows[0].querySelectorAll('th, td');
    const headerTexts = Array.from(headerCells).map(c => c.textContent.trim());
    const fullHeader = headerTexts.join(' ');

    const isTarget = /id\s*oficial/i.test(fullHeader) && /t[ií]tulo/i.test(fullHeader);
    if (!isTarget) continue;

    const numHeaderCells = headerCells.length;

    const uniquePatterns = new Set();
    for (const text of headerTexts) {
      for (const [key, pattern] of Object.entries(HEADER_PATTERNS)) {
        if (pattern.test(text)) uniquePatterns.add(key);
      }
    }

    const hasIndividualHeaders = numHeaderCells >= 4 && uniquePatterns.size >= 4;

    let colMap = {};
    if (hasIndividualHeaders) {
      for (const [key, pattern] of Object.entries(HEADER_PATTERNS)) {
        colMap[key] = headerTexts.findIndex(t => pattern.test(t));
      }
    }

    for (let i = 1; i < rows.length; i++) {
      const cells = rows[i].querySelectorAll('td');
      if (cells.length === 0) continue;

      const record = {};

      if (hasIndividualHeaders) {
        for (const key of COLUMNS) {
          const idx = colMap[key];
          record[key] = (idx >= 0 && idx < cells.length)
            ? cells[idx].textContent.trim().toUpperCase()
            : '';
        }
      } else {
        for (let j = 0; j < COLUMNS.length && j < cells.length; j++) {
          record[COLUMNS[j]] = cells[j].textContent.trim().toUpperCase();
        }
        for (let j = cells.length; j < COLUMNS.length; j++) {
          record[COLUMNS[j]] = '';
        }
      }

      if (record.id_oficial && !isHeaderText(record.id_oficial) && !/^id\s*oficial$/i.test(record.id_oficial)) {
        results.push(record);
      }
    }
  }

  return results;
}

function extractFromAllFrames() {
  const results = extractTableData(document);

  const iframes = document.querySelectorAll('iframe');
  for (const iframe of iframes) {
    try {
      const iframeDoc = iframe.contentDocument || iframe.contentWindow.document;
      if (iframeDoc && iframeDoc.body) {
        results.push(...extractTableData(iframeDoc));
      }
    } catch (e) {
      // cross-origin iframe
    }
  }

  return results;
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'extract') {
    const records = extractFromAllFrames();
    sendResponse({ records });
  }
  return true;
});
