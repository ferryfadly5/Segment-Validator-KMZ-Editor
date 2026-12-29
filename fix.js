// Muat SETELAH script utama di index.html
(() => {
  let lines = [], deleted = [];
  const base = { renderAll, loadDemoData, applyPointEdit, deleteSelectedPoint };
  const TYPES = ['TIANG', 'JB', 'FAT', 'ODC', 'HH'];
  const near = (a, b) => Math.abs(a - b) < 0.00002;

  renderAll = (fit = false) => {
    assets.forEach(a => {
      // titik digeser: vertex rute di posisi lama ikut pindah
      if (a._pos) lines.forEach(l => l.forEach((c, i) => {
        if (near(c[0], a._pos[0]) && near(c[1], a._pos[1])) l[i] = [a.lat, a.lng];
      }));
      a._pos = [a.lat, a.lng];
    });
    const real = assets;
    // escape isi KML sebelum masuk innerHTML (cegah XSS)
    assets = real.map(a => ({ ...a, name: escapeXml(a.name), note: escapeXml(a.note || '') }));
    try { base.renderAll(fit); } finally { assets = real; }
    if (lines.length) routeLayer = L.polyline(lines, { color: '#ef4444', weight: 3, dashArray: '6, 6' }).addTo(map);
  };

  loadDemoData = () => {
    lines = []; deleted = [];
    base.loadDemoData();
    lines = [routeCoords]; routeCoords = [];
    assets.forEach(a => a.imported = true);
    renderAll(true);
  };

  const toLatLng = s => { const [lng, lat] = s.split(',').map(Number); return [lat, lng]; };
  const valid = ([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng);
  const text = (el, tag) => el.getElementsByTagName(tag)[0]?.textContent.trim() || '';

  parseKML = kml => {
    const xml = new DOMParser().parseFromString(kml, 'text/xml');
    if (xml.getElementsByTagName('parsererror').length) throw new Error('KML rusak / tidak valid.');
    assets = []; lines = []; deleted = []; routeCoords = [];
    for (const pm of xml.getElementsByTagName('Placemark')) {
      const extra = {};
      for (const d of pm.getElementsByTagName('Data')) extra[d.getAttribute('name')] = text(d, 'value');
      const name = text(pm, 'name') || 'Tanpa Nama';
      for (const p of pm.getElementsByTagName('Point')) {
        const c = toLatLng(text(p, 'coordinates'));
        if (valid(c)) assets.push({
          name, imported: true,
          type: TYPES.includes(extra.type) ? extra.type : detectType(name),
          lat: +c[0].toFixed(6), lng: +c[1].toFixed(6),
          revised: extra.revised === 'true',
          note: extra.note ?? text(pm, 'description')
        });
      }
      for (const l of pm.getElementsByTagName('LineString')) {
        const pts = text(l, 'coordinates').split(/\s+/).map(toLatLng).filter(valid);
        if (pts.length > 1) lines.push(pts);
      }
    }
    if (!assets.length) alert('Tidak ada titik (Point) di file ini.');
    renderAll(true);
  };

  applyPointEdit = () => {
    const lat = parseFloat(document.getElementById('editLat').value);
    const lng = parseFloat(document.getElementById('editLng').value);
    if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return alert('Koordinat tidak valid.');
    base.applyPointEdit();
  };

  deleteSelectedPoint = () => {
    const a = assets[Number(document.getElementById('editIndex').value)];
    base.deleteSelectedPoint();
    if (a?.imported && !assets.includes(a)) deleted.push(a);
  };

  buildKMLString = () => {
    const seg = escapeXml(document.getElementById('segmentId').value || 'ATP-Segment');
    const data = (k, v) => `<Data name="${k}"><value>${escapeXml(v)}</value></Data>`;
    const points = assets.map(a => `<Placemark><name>${escapeXml(a.name)}</name>
<description>${escapeXml(a.note || '')}</description>
<ExtendedData>${data('type', a.type)}${data('revised', a.revised)}${data('note', a.note || '')}</ExtendedData>
<Point><coordinates>${a.lng},${a.lat},0</coordinates></Point></Placemark>`).join('\n');
    const routes = lines.map((l, i) => `<Placemark><name>Rute Kabel ${i + 1} - ${seg}</name>
<LineString><coordinates>${l.map(c => `${c[1]},${c[0]},0`).join(' ')}</coordinates></LineString></Placemark>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${seg} - Hasil Validasi ATP</name>
${routes}
${points}
</Document></kml>`;
  };

  exportCSV = () => {
    if (!assets.length) return alert('Tidak ada data untuk diexport.');
    const seg = document.getElementById('segmentId').value || 'ATP-Segment';
    const cell = v => {
      let s = String(v);
      if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const row = (a, status) => [seg, a.name, a.type, a.lat, a.lng, status, a.note || ''].map(cell).join(',');
    const rows = [
      'ID Segment,Nama Aset,Jenis,Latitude,Longitude,Status,Catatan',
      ...assets.map(a => row(a, a.revised ? 'Revisi' : 'Original')),
      ...deleted.map(a => row(a, 'Dihapus'))
    ];
    downloadBlob(new Blob(['\ufeff' + rows.join('\n')], { type: 'text/csv;charset=utf-8' }), `${seg}-LAPORAN-ATP.csv`);
  };

  // token disimpan di browser petugas, tidak di repo
  const setting = (key, label) => {
    let v = localStorage.getItem(key);
    if (!v) { v = (prompt(label) || '').trim(); if (v) localStorage.setItem(key, v); }
    return v;
  };

  saveValidationSummary = async () => {
    if (!assets.length) return alert('Belum ada data aset.');
    const val = id => document.getElementById(id).value.trim();
    const status = document.querySelector('input[name="validationStatus"]:checked').value;
    if (status === 'SESUAI' && (deleted.length || assets.some(a => a.revised)) &&
        !confirm('Ada titik yang direvisi/dihapus. Tetap simpan sebagai SESUAI?')) return;
    const url = GOOGLE_SCRIPT_URL.includes('GANTI_DENGAN') ? setting('atpUrl', 'URL Web App Apps Script (/exec):') : GOOGLE_SCRIPT_URL;
    const token = url && setting('atpToken', 'Token akses:');
    if (!token) return;
    const btn = document.getElementById('saveBtn');
    btn.disabled = true; btn.textContent = 'Menyimpan...';
    try {
      // tanpa header & no-cors: balasan server bisa dibaca
      const res = await fetch(url, { method: 'POST', body: JSON.stringify({
        token, segmentId: val('segmentId'), inspector: val('inspectorName'),
        status, notes: val('segmentNotes'), assets, deleted
      }) });
      const out = await res.json();
      if (out.status !== 'success') throw new Error(out.message);
      alert(`Tersimpan: ${assets.length} aset, ${deleted.length} dihapus.`);
    } catch (err) {
      if (/token/i.test(err.message)) localStorage.removeItem('atpToken');
      if (err instanceof TypeError || err instanceof SyntaxError) localStorage.removeItem('atpUrl');
      alert('Gagal menyimpan: ' + err.message);
    } finally {
      btn.disabled = false; btn.textContent = 'Simpan ke Google Sheets';
    }
  };

  satLayer.options.maxNativeZoom = osmLayer.options.maxNativeZoom = 19;
  // agar file yang sama bisa diunggah ulang
  document.getElementById('kmzInput').addEventListener('click', e => e.target.value = '');
})();

// Jenis aset: TIANG, JB, FAT (pengganti ODP), ODC, HH
(() => {
  const TYPE = {
    TIANG: { label: 'TIANG', pin: 'T', color: '#2563eb', prefix: 'T' },
    JB: { label: 'JB (Joint Box)', pin: 'JB', color: '#ea580c', prefix: 'JB' },
    FAT: { label: 'FAT', pin: 'FAT', color: '#16a34a', prefix: 'FAT' },
    ODC: { label: 'ODC', pin: 'ODC', color: '#9333ea', prefix: 'ODC' },
    HH: { label: 'HH (Handhole)', pin: 'HH', color: '#475569', prefix: 'HH' }
  };
  const $ = id => document.getElementById(id);

  detectType = (name = '') => {
    const n = name.toUpperCase();
    if (n.includes('ODC')) return 'ODC';
    if (/FAT|ODP/.test(n)) return 'FAT';
    if (/HAND ?HOLE|(^|[^A-Z])HH([^A-Z]|$)/.test(n)) return 'HH';
    if (/JB|JOINT|CLOSURE/.test(n)) return 'JB';
    return 'TIANG';
  };

  createIcon = (type, revised) => L.divIcon({
    className: '',
    html: `<div class="custom-pin ${revised ? 'pin-revised' : ''}" style="background:${TYPE[type].color}">${TYPE[type].pin}</div>`,
    iconSize: [28, 28], iconAnchor: [14, 14]
  });

  for (const id of ['newPointType', 'editType']) {
    $(id).innerHTML = Object.entries(TYPE).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join('');
  }

  // kartu ringkasan: ODP jadi FAT, tambah ODC dan HH
  const fatCard = $('stat-odp').parentElement;
  fatCard.firstElementChild.textContent = 'Total FAT';
  fatCard.parentElement.classList.replace('md:grid-cols-4', 'md:grid-cols-3');
  let last = fatCard;
  for (const k of ['ODC', 'HH']) {
    const card = fatCard.cloneNode(true);
    card.children[0].textContent = `Total ${k}`;
    card.children[1].id = `stat-${k}`;
    card.children[1].style.color = TYPE[k].color;
    last.after(card);
    last = card;
  }

  // legenda peta
  const legend = $('mapStatusBadge').previousElementSibling;
  legend.classList.add('flex-wrap');
  legend.innerHTML = Object.entries(TYPE).map(([k, t]) =>
    `<span class="flex items-center gap-1"><span class="w-3 h-3 rounded-full inline-block" style="background:${t.color}"></span>${k}</span>`
  ).join('') + '<span class="flex items-center gap-1"><span class="w-3 h-3 rounded-full border-2 border-yellow-400 inline-block"></span>Direvisi</span>';

  // teks halaman yang masih menyebut ODP
  const sub = document.querySelector('header p');
  sub.textContent = sub.textContent.replace('JB / ODP', 'JB / FAT / ODC / HH');
  const help = $('editToolsPanel').children[1];
  help.innerHTML = help.innerHTML.replace('Tiang/JB/ODP', 'Tiang/JB/FAT/ODC/HH');

  const render = renderAll;
  renderAll = (fit = false) => {
    render(fit);
    const count = k => assets.filter(a => a.type === k).length;
    $('stat-odp').textContent = count('FAT');
    $('stat-ODC').textContent = count('ODC');
    $('stat-HH').textContent = count('HH');
    if (assets.length) [...$('assetTableBody').rows].forEach((row, i) => {
      const badge = row.cells[2].firstElementChild;
      badge.style.cssText = `background:${TYPE[assets[i].type].color};color:#fff`;
    });
  };

  // ganti handler lama agar penamaan titik baru benar
  map.off('click');
  map.on('click', e => {
    if (!isEditMode || !isAddPointMode) return;
    const type = $('newPointType').value;
    const { prefix } = TYPE[type];
    let n = 1, name;
    do { name = `${prefix}-${String(n++).padStart(2, '0')}`; } while (assets.some(a => a.name === name));
    assets.push({
      name, type,
      lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.lng.toFixed(6),
      revised: true, note: 'Titik baru ditambahkan saat validasi ATP'
    });
    toggleAddPointMode(false);
    renderAll();
    openPointEditor(assets.length - 1);
  });

  const demo = loadDemoData;
  loadDemoData = () => {
    demo();
    const fat = assets.find(a => a.type === 'ODP');
    Object.assign(fat, { type: 'FAT', name: 'FAT-01', note: 'FAT 8 Port' });
    assets.push(
      { name: 'ODC-01', type: 'ODC', lat: 3.5949, lng: 98.6705, revised: false, note: 'ODC', imported: true },
      { name: 'HH-01', type: 'HH', lat: 3.5952, lng: 98.6714, revised: false, note: 'Handhole', imported: true }
    );
    renderAll(true);
  };
})();
