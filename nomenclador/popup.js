const STORAGE_KEY = 'nomenclador_records';

async function loadRecords() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] || [];
}

async function saveRecords(records) {
  await chrome.storage.local.set({ [STORAGE_KEY]: records });
}

async function updateCounter() {
  const records = await loadRecords();
  document.getElementById('counter').textContent = records.length;
}

async function triggerDownload(records, format) {
  let content, filename, mimeType;

  if (format === 'csv') {
    const headers = ['id_oficial', 'titulo', 'expedido_por', 'especialidad', 'plan_estudios', 'resolucion'];
    const csvRows = [headers.join(',')];
    for (const r of records) {
      const row = headers.map(h => {
        const val = (r[h] || '').replace(/"/g, '""');
        return `"${val}"`;
      });
      csvRows.push(row.join(','));
    }
    content = '\uFEFF' + csvRows.join('\r\n');
    filename = 'nomenclador_abc_extraido.csv';
    mimeType = 'text/csv;charset=utf-8';
  } else {
    content = JSON.stringify(records, null, 2);
    filename = 'nomenclador_abc_extraido.json';
    mimeType = 'application/json;charset=utf-8';
  }

  const dataUrl = 'data:' + mimeType + ',' + encodeURIComponent(content);

  await chrome.downloads.download({
    url: dataUrl,
    filename: filename,
    saveAs: false
  });
}

async function extractFromTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => {
      var tables = document.querySelectorAll('table');
      var colIndexes = null;
      var dataTable = null;

      for (var t = 0; t < tables.length; t++) {
        var firstRow = tables[t].querySelector('tr');
        if (!firstRow) continue;
        var cells = firstRow.querySelectorAll('th, td');
        var texts = [];
        for (var c = 0; c < cells.length; c++) {
          texts.push(cells[c].textContent.trim());
        }
        var joined = texts.join(' ').toLowerCase();
        joined = joined.replace(/[í]/g,'i').replace(/[ó]/g,'o').replace(/[é]/g,'e').replace(/[á]/g,'a').replace(/[ú]/g,'u');
        if (joined.indexOf('id oficial') >= 0 && joined.indexOf('titulo') >= 0) {
          colIndexes = {};
          for (var c = 0; c < texts.length; c++) {
            var tlow = texts[c].toLowerCase().replace(/[í]/g,'i').replace(/[ó]/g,'o').replace(/[é]/g,'e').replace(/[á]/g,'a').replace(/[ú]/g,'u');
            if (tlow.indexOf('id oficial') >= 0) colIndexes.id_oficial = c;
            else if (tlow.indexOf('titulo') >= 0) colIndexes.titulo = c;
            else if (tlow.indexOf('expedido') >= 0) colIndexes.expedido_por = c;
            else if (tlow.indexOf('especialidad') >= 0 || tlow.indexOf('orientacion') >= 0 || tlow.indexOf('orientaci') >= 0) colIndexes.especialidad = c;
            else if (tlow.indexOf('plan') >= 0) colIndexes.plan_estudios = c;
            else if (tlow.indexOf('resolucion') >= 0) colIndexes.resolucion = c;
          }
        }
      }

      if (!colIndexes) return [];

      for (var t = 0; t < tables.length; t++) {
        var rows = tables[t].querySelectorAll('tr');
        if (rows.length < 2) continue;
        var firstCell = rows[0].querySelector('td');
        if (!firstCell) continue;
        var val = firstCell.textContent.trim();
        if (val.length > 0 && /^[0-9]+$/.test(val)) {
          dataTable = tables[t];
          break;
        }
      }

      if (!dataTable) return [];

      var dataRows = dataTable.querySelectorAll('tr');
      var output = [];
      var colNames = ['id_oficial', 'titulo', 'expedido_por', 'especialidad', 'plan_estudios', 'resolucion'];

      for (var r = 0; r < dataRows.length; r++) {
        var cellElems = dataRows[r].querySelectorAll('td');
        if (cellElems.length < 2) continue;
        var record = {};
        for (var ci = 0; ci < colNames.length; ci++) {
          var name = colNames[ci];
          var idx = colIndexes[name];
          if (idx !== undefined && idx >= 0 && idx < cellElems.length) {
            record[name] = cellElems[idx].textContent.trim().toUpperCase();
          } else {
            record[name] = '';
          }
        }
        if (record.id_oficial && /^[0-9]+$/.test(record.id_oficial)) {
          output.push(record);
        }
      }

      return output;
    }
  });

  var allRecords = [];
  for (var f = 0; f < results.length; f++) {
    if (results[f].result && Array.isArray(results[f].result)) {
      for (var r = 0; r < results[f].result.length; r++) {
        allRecords.push(results[f].result[r]);
      }
    }
  }

  return allRecords;
}

document.getElementById('extractBtn').addEventListener('click', async () => {
  const btn = document.getElementById('extractBtn');
  const status = document.getElementById('status');

  btn.disabled = true;
  status.className = 'status info';
  status.textContent = 'Extrayendo datos de la tabla...';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab.url || !tab.url.includes('abc.gob.ar')) {
      status.className = 'status error';
      status.textContent = 'Error: Navegá a misaplicaciones3.abc.gob.ar primero';
      btn.disabled = false;
      return;
    }

    const newRecords = await extractFromTab(tab.id);

    if (newRecords.length === 0) {
      status.className = 'status error';
      status.textContent = 'No se encontraron registros en la tabla';
      btn.disabled = false;
      return;
    }

    const existingRecords = await loadRecords();

    const recordMap = new Map();
    for (const r of existingRecords) {
      recordMap.set(r.id_oficial, r);
    }

    let addedCount = 0;
    for (const r of newRecords) {
      if (!recordMap.has(r.id_oficial)) {
        recordMap.set(r.id_oficial, r);
        addedCount++;
      }
    }

    const allRecords = Array.from(recordMap.values());
    await saveRecords(allRecords);

    document.getElementById('counter').textContent = allRecords.length;

    await triggerDownload(allRecords, 'json');

    status.className = 'status success';
    status.textContent = `✓ ${newRecords.length} registros detectados, ${addedCount} nuevos — Total: ${allRecords.length}`;
  } catch (err) {
    status.className = 'status error';
    status.textContent = 'Error: ' + err.message;
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('clearBtn').addEventListener('click', async () => {
  await chrome.storage.local.remove(STORAGE_KEY);
  document.getElementById('counter').textContent = '0';
  const status = document.getElementById('status');
  status.className = 'status info';
  status.textContent = 'Registros acumulados eliminados';
});

updateCounter();
