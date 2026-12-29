# ATP Segment Validator & KMZ Editor

## Struktur
    index.html          halaman utama (file HTML Anda)
    fix.js              perbaikan
    apps-script/Code.gs backend Google Sheets
    .gitignore

## 1. Siapkan index.html
1. Simpan HTML lama sebagai `index.html`.
2. Tepat sebelum `</body>` (setelah `</script>` terakhir) tambahkan:
   `<script src="fix.js"></script>`

## 2. Backend
1. Buka Apps Script dari Google Sheet, ganti kode dengan `apps-script/Code.gs`.
2. Project Settings > Script Properties: `API_TOKEN` = kata sandi acak yang panjang.
3. Deploy > Manage deployments > Edit > Version: New version (URL tetap).
   Execute as: Me. Who has access: Anyone.

## 3. GitHub
    git init
    git add .
    git commit -m "Migrasi ATP Validator"
    git branch -M main
    git remote add origin https://github.com/USERNAME/atp-validator.git
    git push -u origin main

Lalu Settings > Pages > Deploy from a branch > `main` / `(root)`.
GitHub Pages di akun gratis hanya untuk repo publik.

## Pemakaian
Tulis URL `/exec` di `GOOGLE_SCRIPT_URL` pada index.html. Token diisi saat pertama menyimpan.
