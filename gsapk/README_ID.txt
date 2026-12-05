GARUDA STRIKE ANDROID - PROYEK RINGAN
====================================

Target: Android 6.0+ (termasuk Android 10), WebView + server COOP Wi-Fi lokal.
Build dilakukan di GitHub Actions (cloud), agar HP dengan ruang kosong sedikit tidak perlu memasang Android Studio/Gradle/SDK.

ISI
- app/src/main/assets/index.html : game HTML asli.
- MainActivity.java : fullscreen WebView, mengisi URL host localhost dan menampilkan IP LAN.
- LanHostService.java : WebSocket server Android pada 0.0.0.0:8787.
- .github/workflows/build-apk.yml : build APK otomatis di cloud.

CARA BUILD DARI HP
1. Buka github.com di browser, login atau buat akun.
2. Buat repository baru bernama GarudaStrikeAndroid. Pilih Public atau Private.
3. Upload seluruh isi folder proyek ini ke repository (termasuk folder .github; gunakan tampilan Desktop di browser bila perlu).
4. Buka tab Actions, aktifkan Actions jika diminta.
5. Jalankan workflow "Build Garuda Strike APK" dengan tombol Run workflow, atau push ke branch main.
6. Setelah selesai, buka workflow run terbaru, bagian Artifacts, unduh Garuda-Strike-debug-apk.zip.
7. Ekstrak ZIP dan instal app-debug.apk. Izinkan instalasi dari sumber browser/file manager bila Android meminta.

CARA COOP WI-FI
- Jalankan aplikasi di HP host. Layanan LAN aktif otomatis dan berjalan di port 8787.
- Di HP host, buat room dari menu COOP. URL lokal otomatis diarahkan ke ws://127.0.0.1:8787.
- HP pemain lain harus tersambung ke Wi-Fi yang sama. Pada halaman COOP mereka isi alamat ws://IP-HP-HOST:8787 (IP ditampilkan di teks bantuan pada HP host), lalu masukkan kode room.
- Kode room bukan pengganti alamat IP. Belum ada pencarian host otomatis/mDNS.

MULTIPLAYER ONLINE
- Perlu server Node.js terpisah dari folder server-online pada paket awal, dipasang pada VPS/hosting dan menggunakan WSS.
- Isikan alamat wss://domain-server pada kolom server di mode Online.

BATASAN / CATATAN PENTING
- HTML game memakai Three.js dari CDN cdnjs. Karena file CDN tidak tersedia untuk dibundel pada saat proyek ini disiapkan, pemuatan game memerlukan internet saat WebView mengambil Three.js. Setelah berhasil dimuat, cache WebView mungkin membantu, tetapi jangan menganggap mode offline sudah terjamin. Untuk COOP tanpa internet, Three.js harus disertakan lokal di assets dan tag script HTML diarahkan ke file lokal.
- Server Android adalah implementasi Java dari protokol room dasar. Belum diuji di perangkat Android fisik; build sukses tidak menjamin semua perilaku jaringan/game sempurna.
- Server relay posisi/tembakan/hit/ready dan mode room. Damage, skor, anti-cheat, dan objektif belum authoritative.
- APK debug bukan rilis Play Store.
- Simpan salinan proyek di cloud. Jangan menghapus repository sebelum APK diunduh.

Kebutuhan cloud build: GitHub Actions, Java 17, Gradle 8.9, Android Gradle Plugin 8.7.3, dependency Java-WebSocket.
