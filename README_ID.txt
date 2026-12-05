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

CARA MULTIPLAYER LAN
- Jalankan aplikasi pada HP host; layanan WebSocket LAN aktif otomatis di port 8787.
- Di lobi, pilih MULTIPLAYER lalu BUAT ROOM. Host memilih Free For All atau Team Deathmatch.
- Pemain lain harus berada di Wi-Fi yang sama. Masukkan ws://IP-HP-HOST:8787 dan kode room yang dibagikan host, lalu pilih GABUNG ROOM dan SIAP.
- Host dapat memulai pertandingan setelah minimal satu pemain lain bergabung dan semua pemain siap. Room mendukung maksimal 8 pemain.
- Kode room bukan pengganti alamat IP. Belum ada pencarian host otomatis/mDNS.

MULTIPLAYER ONLINE
- WebSocket server Android yang disertakan hanya untuk LAN; tidak menerima koneksi dari internet publik.
- Untuk online, siapkan server WebSocket eksternal yang kompatibel dengan protokol room Garuda Strike, deploy di VPS/hosting, dan gunakan WSS.
- Masukkan alamat wss://domain-server pada kolom alamat server. Proyek ini belum menyertakan server online.

BATASAN / CATATAN PENTING
- HTML game memakai Three.js dari CDN cdnjs. Karena file CDN tidak tersedia untuk dibundel pada saat proyek ini disiapkan, pemuatan game memerlukan internet saat WebView mengambil Three.js. Setelah berhasil dimuat, cache WebView mungkin membantu, tetapi jangan menganggap mode offline sudah terjamin. Untuk multiplayer LAN tanpa internet, Three.js harus disertakan lokal di assets dan tag script HTML diarahkan ke file lokal.
- Server Android adalah implementasi Java dari protokol room dasar. Belum diuji di perangkat Android fisik; build sukses tidak menjamin semua perilaku jaringan/game sempurna.
- Multiplayer saat ini mendukung Free For All dan Team Deathmatch; mode lain tetap tersedia di permainan solo melawan bot.
- Server merelay posisi, tembakan, hit, status siap, dan room. Damage, skor, serta anti-cheat belum server-authoritative; gunakan server tepercaya saja.
- APK debug bukan rilis Play Store.
- Simpan salinan proyek di cloud. Jangan menghapus repository sebelum APK diunduh.

Kebutuhan cloud build: GitHub Actions, Java 17, Gradle 8.9, Android Gradle Plugin 8.7.3, dependency Java-WebSocket.
