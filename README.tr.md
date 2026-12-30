<div align="center">

<img src="docs/icon.png" width="96" height="96" alt="WebRTC Remote Desktop" />

# WebRTC Remote Desktop

**Ekranın doğrudan karşı tarafa aksın. El sıkışma için bir Socket.IO relay'i; gerisi JPEG kareleri, 24 kHz PCM ses ve girdi olayları olarak WebRTC veri kanallarında — yolda medya sunucusu yok.**

[![Lisans: MIT](https://img.shields.io/github/license/muhammertasci11/webrtc-remote-desktop-signaling?style=flat-square&label=license)](LICENSE)
![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-3c873a?style=flat-square&logo=nodedotjs&logoColor=white)
![Socket.IO 4.8](https://img.shields.io/badge/Socket.IO-4.8-010101?style=flat-square&logo=socketdotio&logoColor=white)
![Express 4.22](https://img.shields.io/badge/Express-4.22-000000?style=flat-square&logo=express&logoColor=white)
![Derleme adımı yok](https://img.shields.io/badge/istemci-derleme%20ad%C4%B1m%C4%B1%20yok-8bb8ff?style=flat-square)
![Veri kanalları](https://img.shields.io/badge/kanallar-video%20%C2%B7%20ses%20%C2%B7%20girdi-f6b73c?style=flat-square)

[Dokümantasyon](https://muhammertasci11.github.io/webrtc-remote-desktop-signaling/) &nbsp;·&nbsp; [Kaynak](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling) &nbsp;·&nbsp; [Sorunlar](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling/issues) &nbsp;·&nbsp; [Güvenlik](SECURITY.md)

[English](README.md) &nbsp;·&nbsp; **Türkçe**

</div>

<p align="center">
  <img src="docs/shots/demo.gif" width="880" alt="Animasyonlu demo: viewer oturum kodu ve PIN ile bağlanır, 1280×720 canlı yayın hareketli işaretçi ve girdi olaylarıyla gelir, host durunca kopma katmanı görünür." />
</p>

<p align="center"><sub>Yerel sunucudan kaydedildi: bağlantı ekranı, <code>video</code> kanalından gelen canlı kareler, girdi olayları ve host durunca beliren kopma katmanı. Host, kişisel masaüstü görünmesin diye yerleşik demo kaynağını (<code>/host?source=demo</code>) kullandı.</sub></p>

Tarayıcı host'u `getDisplayMedia` ile bir ekranı, pencereyi ya da sekmeyi yakalar, her kareyi JPEG'e çevirir ve bir WebRTC veri kanalına yazar. Viewer aynı siteden oturum kodu ve PIN ile katılır, kareleri bir `<img>` içine çözer, PCM sesi Web Audio ile çalar ve fare, tekerlek, dokunma ve klavye olaylarını üçüncü bir veri kanalından geri gönderebilir. SDP offer'ını, answer'ı ve trickle ICE adaylarını Node.js, Express ve Socket.IO taşır — başka hiçbir şeyi değil. Kareler ve ses sunucuya hiç uğramaz.

Arayüz Türkçedir. Dokümantasyon sitesi İngilizce ve Türkçedir. Tek bir süreç iki sayfayı da sunar; projede paketleyici, çatı, veritabanı ya da medya sunucusu yoktur.

> **Resmî bağlantılar**
>
> - Dokümantasyon ve ekran görüntüleri: [muhammertasci11.github.io/webrtc-remote-desktop-signaling](https://muhammertasci11.github.io/webrtc-remote-desktop-signaling/)
> - Kaynak: [github.com/muhammertasci11/webrtc-remote-desktop-signaling](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling)
> - **Bu depo için yayında bir relay yoktur.** GitHub Pages sitesi statik dokümantasyondur; Socket.IO bağlantısı kabul etmez. Yerelde `npm start` ile çalıştır ya da Node servisini kendin yayınla ([`render.yaml`](render.yaml) hazır).

## Neden WebRTC Remote Desktop

- **Relay yalnızca oturuma imza atar.** `register_host`, `join_session`, bir SDP offer, bir answer ve ICE adayları. Kullanıcının gerçekten gördüğü ve duyduğu her şey `RTCPeerConnection` veri kanallarında eşler arası gider.
- **Sadece viewer değil, gerçek bir host.** `/host`, tarayıcıdan `getDisplayMedia` ile ekran akışı ister, 1280 px genişliğe sınırlar, 12 FPS zamanlayıcısıyla her seferinde tek JPEG'i 0.62 kalitede kodlar, 256 KB üzerindeki kareleri düşürür ve `bufferedAmount` 1 MB'ı geçince gönderimi duraklatır.
- **İsteğe bağlı ses, düzgün yapılmış.** Yakalanan kaynakta ses izi varsa bir `AudioWorklet` onu yakalar, örnekler doğrusal olarak 24 000 Hz mono Int16'ya resample edilir ve sırasız `audio` kanalından gönderilir; viewer her parçayı 24 kHz'lik bir `AudioContext` üzerinde arka arkaya zamanlar.
- **Host'a geri dönen girdi.** Viewer'dan gelen fare, tekerlek, dokunma ve klavye olayları görüntü kutusundan host çözünürlüğüne ölçeklenir ve host sayfasında günlüğe yazılır; önizlemede işaretçi noktası görünür. Kanal henüz görüşülürken olaylar Socket.IO üzerindeki `remote_input` yedeğine düşer.
- **Son adımda dürüsttür.** Tarayıcı host'u işletim sistemine girdi enjekte edemez. Olaylar günlüğe yazılır ve çizilir; hem host sayfası hem bu README bunu açıkça söyler. İşletim sistemi denetimi bu depoda olmayan bir masaüstü ajanı gerektirir.
- **Gerçek bağlantılar için kurulmuş bir viewer.** `?session=&pin=` ile form doldurma ve adres çubuğunu temizleme, sadece izleme kipi, tam ekran, canlı FPS ve çözünürlük, klavye devri için kısayol (F6), yeniden bağlanmalı sayfa içi kopma katmanı ve yatay taşmasız mobil düzen.
- **Ucuz olan yerlerde sıkılaştırıldı.** Aynı oturum ID'si ikinci kez reddedilir, PIN'ler günlüğe yazılmaz, 60 saniye içinde beş hatalı PIN oturumu 30 saniye kilitler ve oturum kaydı 500 girişle sınırlıdır.
- **Üç bağımlılık, sıfır derleme adımı.** `express`, `socket.io` ve `cors`. İstemci `public/` altından sunulan düz HTML, CSS ve JavaScript'tir.

## Hızlı başlangıç

1. **Kur ve başlat** — Node.js 18 veya üzeri:

   ```bash
   git clone https://github.com/muhammertasci11/webrtc-remote-desktop-signaling.git
   cd webrtc-remote-desktop-signaling
   npm install
   npm start          # http://localhost:3000
   ```

2. **Host sayfasını aç:** `http://localhost:3000/host`. Oturum kodu (`PC-` ve dört karakter) ile altı haneli PIN hazır gelir; koruyabilir ya da **Yeni kod** / **Yeni PIN** ile yenileyebilirsin. Ekran seçmeden üretilmiş bir test deseni yayınlamak için adrese `?source=demo` ekle.
3. **Paylaşımı başlat** — **Ekranı seç ve yayına başla** düğmesine bas ve tarayıcının penceresinden bir ekran, pencere ya da sekme seç. Sağdaki önizleme güncellenmeye başlar; bir viewer bağlanınca durum etiketi **Canlı yayın** olur.
4. **Viewer ile katıl:** başka bir tarayıcıda ya da aynı ağdaki başka bir cihazda `http://localhost:3000/` adresini aç, oturum ID ve PIN'i gir (ya da doğrudan `/?session=PC-XXXX&pin=123456` adresini aç), istersen **Sadece görüntüle** kutusunu işaretle ve **Bağlan**'a bas.
5. **Girdi yolunu dene** — yayının üzerinde hareket et, tıkla, kaydır ve yaz. Host'un **Viewer girdileri** paneli her olayı yazar, işaretçi noktası viewer'ı izler.

> `getDisplayMedia` yalnızca güvenli bağlamda çalışır: `http://localhost` sorunsuzdur, ama başka bir makinedeki host için HTTPS gerekir. Yerel bir deneme için aynı tarayıcıda iki sekme yeterli olabilir.

## Çalıştırma

| Nerede | Ne verir |
|---|---|
| **Yerel sunucu** (`npm start`) | Viewer `/` adresinde, tarayıcı host'u `/host` adresinde, sağlık JSON'u `/healthz` adresinde — ekran görüntülerindeki her şey |
| **Demo kaynağı** (`/host?source=demo`) | 1280×720 bir canvas test deseni ve sessiz bir ses izi; ekran yakalama olmadan aynı hattan yayınlanır |
| **Yayında relay** | Yok. Bu deponun herkese açık bir kurulumu yoktur; [dokümantasyon sitesi](https://muhammertasci11.github.io/webrtc-remote-desktop-signaling/) statiktir ve bunu sayfada da söyler |
| **Dokümantasyon sitesi** | GitHub Pages'teki giriş sayfası: topoloji diyagramı, protokol tablosu, ekran görüntüleri, demo GIF'i, yayınlama notları |

```mermaid
flowchart LR
    V["Viewer<br/>/ · tarayıcı"] -- "join_session {id, pin}" --> R["Relay<br/>Express + Socket.IO<br/>bellekte Map"]
    R -- "client_connected" --> H["Host<br/>/host · tarayıcı"]
    V -- "offer · ICE" --> R
    R -- "offer · ICE" --> H
    H -- "answer · ICE" --> R
    R -- "answer · ICE" --> V
    H == "video: JPEG kareler<br/>audio: PCM 24 kHz" ==> V
    V == "input: JSON olaylar" ==> H
```

## Nasıl çalışır

- **Kayıt** — host sayfası `crypto.getRandomValues` ile oturum ID ve PIN seçer, `getDisplayMedia` çağırır, yakalanan görüntüyü en fazla 1280 px genişliğe (çift sayı boyutlarla) indirir ve kodlanan çözünürlükle `register_host` gönderir. Relay ID'yi (`^[A-Z0-9._-]{2,32}$`) ve PIN'i (4–64 karakter) doğrular, başka bir soketin sahip olduğu ID'yi reddeder, gelen çözünürlüğü 1–7680 × 1–4320 aralığına kırpar (varsayılan 1920×1080) ve kayıt defterini 500 oturumla sınırlar.
- **Katılım** — viewer `join_session` gönderir. Başarılı olursa relay soketi oturumun tek viewer'ı olarak bağlar, host çözünürlüğünü yanıtlar ve host'a `client_connected` yollar. İkinci bir viewer ilkinin yerine geçer ve dışarıda kalan sokete `replaced` gider.
- **Offer ve answer** — offer'ı her zaman viewer üretir. Eş bağlantıyı tek bir STUN sunucusuyla (`stun.l.google.com:19302`) kurar, `video`, `audio` ve `input` veri kanallarını açar ve `webrtc_offer` gönderir. Host bunu uzak tanım olarak yazar, `webrtc_answer` ile yanıtlar; iki taraf da `webrtc_ice_candidate` mesajlarını trickle eder. Uzak tanımdan önce gelen adaylar kuyruklanır ve tanım yazıldıktan sonra uygulanır.
- **Yayın** — host'un yakalama döngüsü geçerli video karesini yaklaşık 83 ms'de bir 1280 px genişliğindeki tuvale çizer, `canvas.toBlob('image/jpeg', 0.62)` ile kodlar; kare 256 KB'tan büyükse ya da `videoDc.bufferedAmount` 1 MB'ı geçmişse kareyi atlar, değilse ArrayBuffer'ı gönderir. Viewer nesne URL'sini `#remote-screen` içine koyar ve kareleri bir saniyelik pencerede sayar.
- **Ses** — yakalanan akışta ses izi varsa bir `AudioWorklet` (`pcm-tap`) her 128 örneklik Float32 render kuantumunu sayfaya gönderir; host bunu doğrusal olarak 24 000 Hz mono Int16'ya resample eder (cihaz 24 kHz altındaysa akışı atlar) ve `audio` kanalına yazar, tampon 512 KB'ı geçince duraklar. Viewer 24 kHz'lik bir `AudioContext` oluşturur ve her `AudioBufferSourceNode`'u bir öncekinin bitişine zamanlar.
- **Girdi** — viewer görüntü üzerinde `mousemove`, `mousedown`, `mouseup`, `contextmenu`'ye izin veren `scroll` ve dokunma olaylarını, pencere üzerinde `keydown` / `keyup` olaylarını dinler; koordinatlar görüntünün sınır kutusundan host çözünürlüğüne eşlenir. Olaylar `input` kanalı açıksa oradan, değilse soket üzerindeki `remote_input` üzerinden gider. Host son altı olayı günlüğe yazar ve önizlemedeki işaretçi noktasını taşır.
- **Kapanış** — host yayını durdurunca eş bağlantı ve tüm kanallar kapanır; relay oturumu siler ve viewer'a `host_disconnected` yollar, viewer sayfa içi kopma katmanını gösterir. Viewer ayrılınca `client_disconnected` gider ve host eş bağlantısını sıfırlar; böylece sonraki viewer temiz başlar.
- **Yeniden bağlanma** — **Yeniden bağlan** oturum ID'sini korur, PIN'i temizler, PIN alanına odaklanır ve soket işleyicilerini yeniden kaydeder; host yayına döndüğü anda viewer tekrar katılabilir.

## Özellikler

| Özellik | Ne yapar |
|---|---|
| **Tarayıcı host sayfası** | `/host`: üretilen kod ve PIN, kopyalama düğmeleri, canlı önizleme tuvali, FPS / kare / ses sayaçları, durdurma düğmesi, girdi günlüğü |
| **Demo kaynağı** | `/host?source=demo` sessiz bir ses iziyle üretilmiş 1280×720 test deseni yayınlar — ekran görüntüleri ve GIF'in kayıt yolu |
| **Tarayıcı viewer** | `/`: oturum ID + PIN formu, sadece izleme anahtarı, doğrulama, hata bandı, tam ekran, canlı istatistikler, yeniden bağlanmalı kopma katmanı |
| **Üç veri kanalı** | `video` (sıralı, ikili JPEG), `audio` (sırasız, ikili PCM), `input` (sıralı, JSON) |
| **Geri basınçlı video** | Aynı anda tek kodlama, 12 FPS zamanlayıcı, 256 KB kare sınırı, 1 MB tampon üstünde duraklama |
| **24 kHz mono ses** | AudioWorklet tap, doğrusal resample, Web Audio'da arka arkaya zamanlama, kaynak 24 kHz altındaysa atlama |
| **Girdi olayları** | `mousemove`, `mousedown`, `mouseup`, `scroll`, dokunmadan tıklama, `keydown`, `keyup`; kanal açılana dek soket yedeği |
| **Viewer denetimleri** | Sadece izleme kipi, tam ekran, **Bağlantıyı kes**, F6 klavye odağını kesme düğmesine verir |
| **Oturum sıkılaştırması** | Oturum ID deseni, PIN uzunluğu, kopya ID reddi, 5 hata / 60 s sonrası 30 s kilit, 500 oturum sınırı, PIN'ler günlüğe yazılmaz |
| **URL ile doldurma** | `/?session=CODE&pin=123456` formu doldurur, ardından `history.replaceState` iki parametreyi de adres çubuğundan siler |
| **Operasyon** | `GET /healthz` `{ status, sessions, uptime }` döner; Render için `render.yaml` Blueprint'i; `ALLOWED_ORIGIN` ve `PORT` ortam değişkenleri |
| **Erişilebilir işaretleme** | Atla bağlantıları, `aria-live` durum bölgeleri, `role="alert"` hatalar, odak yönetimi, etiketli denetimler, azaltılmış hareket CSS'i |

## Ekran görüntüleri

| Viewer — canlı oturum | Host — canlı oturum |
|:--:|:--:|
| ![Viewer canlı](docs/shots/viewer-live.png) | ![Host canlı](docs/shots/host-live.png) |

| Viewer — bağlantı | Host — kurulum |
|:--:|:--:|
| ![Viewer bağlantı](docs/shots/viewer-connect.png) | ![Host kurulum](docs/shots/host-setup.png) |

| Viewer — kopma katmanı | Host — viewer bekleniyor |
|:--:|:--:|
| ![Viewer kopma katmanı](docs/shots/viewer-lost.png) | ![Host beklemede](docs/shots/host-waiting.png) |

| Viewer — doğrulama hatası | Viewer — mobil canlı (390×844) |
|:--:|:--:|
| ![Viewer hata](docs/shots/viewer-error.png) | ![Viewer mobil canlı](docs/shots/viewer-live-mobile.png) |

<sub>3210 portundaki yerel sunucudan Playwright Chromium ile alındı. Host demo kaynağını çalıştırıyordu. Masaüstü görüntüleri 1280 px genişliğindedir; mobil görüntüler 390×844 (2×) yakalandı ve 520 px genişlikte <code>docs/shots/viewer-mobile.png</code> ile <code>viewer-live-mobile.png</code> olarak saklandı. Arayüz Türkçedir.</sub>

## Mimari

| Dosya | Sorumluluğu |
|---|---|
| `server.js` | Express uygulaması, Socket.IO sunucusu, oturum kaydı, sinyal aktarımları, `/host` ve `/healthz` rotaları, doğrulama ve kilit |
| `public/index.html` | Viewer sayfası: bağlantı kartı, viewer kabuğu, kopma katmanı |
| `public/viewer.js` | Viewer mantığı: katılım, eş bağlantı, veri kanalları, kare çizimi, ses çalma, girdi yakalama, yeniden bağlanma |
| `public/host.html` | Host sayfası: kurulum formu, canlı kod kutuları, önizleme tuvali, girdi günlüğü |
| `public/host.js` | Host mantığı: yakalama, demo kaynağı, JPEG döngüsü, ses hattı, eş işleme, girdi günlüğü ve işaretçi katmanı |
| `public/style.css` | Ortak tasarım belirteçleri, viewer ve host düzenleri, duyarlı kurallar, azaltılmış hareket |
| `render.yaml` | Render Blueprint: `npm ci`, `node server.js`, `/healthz` sağlık denetimi |
| `docs/` | GitHub Pages için statik dokümantasyon sitesi (giriş sayfası, OG görseli, ikon, ekran görüntüleri, GIF) |

**HTTP rotaları**

| Rota | Amacı |
|---|---|
| `GET /` | Viewer sayfası (`public/index.html`) |
| `GET /host` | Tarayıcı host sayfası (`public/host.html`) |
| `GET /healthz` | JSON sağlık: `status`, `sessions`, `uptime` |
| `GET /socket.io/socket.io.js` | Sunucunun kendisinin sunduğu Socket.IO istemcisi |

**Socket.IO olayları**

| Olay | Yön | Amacı |
|---|---|---|
| `register_host` | host → relay | Oturum ID, PIN ve çözünürlüğü kaydeder; başka soketten gelen kopya ID'yi reddeder, 500 oturum sınırını uygular |
| `join_session` | viewer → relay | PIN'i ve kilidi denetler, viewer'ı tek istemci olarak bağlar, host'a haber verir |
| `client_connected` | relay → host | Bir viewer bekliyor; host önceki eşi sıfırlar ve offer bekler |
| `client_disconnected` | relay → host | Viewer ayrıldı; host eş bağlantısını kapatır |
| `host_disconnected` | relay → viewer | Host soketi düştü ve oturum silindi |
| `replaced` | relay → viewer | İkinci bir viewer katıldı ya da host canlı oturumun üzerine yeniden kaydoldu |
| `webrtc_offer` | viewer → host | Viewer'ın eş bağlantısından SDP offer |
| `webrtc_answer` | host → viewer | Host'un eş bağlantısından SDP answer |
| `webrtc_ice_candidate` | iki yönde | Trickle ICE adayları; uzak tanım yazılana dek kuyruklanır |
| `remote_input` | viewer → relay → host | `input` veri kanalı henüz açık değilken girdi yedeği |

`register_host` ve `join_session` Socket.IO acknowledgement kullanır: `{ success: true, ... }` ya da `{ success: false, message }`; `message` Türkçedir ve sayfa olduğu gibi gösterir. Sinyal olayları yalnızca aynı oturumun güncel host soketi ile güncel viewer soketi arasında iletilir.

## Veri kanalları ve sınırlar

| Kanal | Etiket | Sıralama | Yük |
|---|---|---|---|
| Video | `video` | Sıralı, güvenilir | Başlıksız JPEG `ArrayBuffer` |
| Ses | `audio` | Sırasız | Mono Int16 PCM, 24 000 Hz |
| Girdi | `input` | Sıralı | JSON olay nesneleri |

| Sınır | Değer | Yeri |
|---|---|---|
| Yakalama genişliği | En fazla 1280 px, çift boyutlar | `public/host.js` içinde `MAX_CAPTURE_WIDTH` |
| Kare hızı | 12 FPS zamanlayıcı (yerelde ~12–13 FPS ölçüldü) | `TARGET_FPS` |
| JPEG kalitesi | 0.62 | `JPEG_QUALITY` |
| Kare boyutu sınırı | 256 KB — büyük kareler düşürülür | `MAX_FRAME_BYTES` |
| Video geri basıncı | 1 MB tampon üstünde gönderim duraklar | `MAX_BUFFERED_BYTES` |
| Ses | 24 000 Hz mono Int16; kaynak 24 kHz altındaysa atlanır; 512 KB tampon üstünde duraklar | `AUDIO_SAMPLE_RATE` |
| Medya yolu | Yalnızca STUN — `stun.l.google.com:19302`, TURN yok | `STUN_SERVERS` |
| Socket.IO tamponu | 10 MB `maxHttpBufferSize`, 10 s ping aralığı, 30 s ping zaman aşımı | `server.js` |
| Oturumlar | Bellekteki `Map` içinde 500 | `MAX_SESSIONS` |
| PIN | 4–64 karakter, günlüğe yazılmaz | `MIN_PIN_LENGTH` / `MAX_PIN_LENGTH` |
| Kilit | 60 s içinde 5 hatalı PIN → 30 s kilit | `MAX_JOIN_FAILURES` |

Girdi kanalı şu nesneleri taşır: `{ type: 'mousemove', x, y }`, `{ type: 'mousedown' | 'mouseup', x, y, button }`, `{ type: 'scroll', deltaY }` (`1` yukarı, `-1` aşağı) ve `{ type: 'keydown' | 'keyup', key, code }`. Yayın üzerindeki dokunma olayları `mousemove` + sol `mousedown` / `mouseup` çiftine çevrilir.

## Yayınlama ve kaynaktan çalıştırma

Node.js 18 veya üzeri gerekir. Derlenen bir şey yoktur; `npm ci` yalnızca `express`, `socket.io` ve `cors` kurar.

```bash
git clone https://github.com/muhammertasci11/webrtc-remote-desktop-signaling.git
cd webrtc-remote-desktop-signaling
npm ci
PORT=3000 npm start
```

| Değişken | Varsayılan | Etkisi |
|---|---|---|
| `PORT` | `3000` | HTTP ve Socket.IO portu |
| `ALLOWED_ORIGIN` | `*` | HTTP ve Socket.IO için CORS kaynağı; relay'i dışarı açmadan önce istemciyi yükleyen tam kaynağa ayarla |

[`render.yaml`](render.yaml) tek bir Render web servisi tanımlar (`npm ci`, `node server.js`, `/healthz` sağlık denetimi, `ALLOWED_ORIGIN=*`). `node server.js` çalıştıran ve WebSocket yükseltmelerini açık tutan her barındırıcı Socket.IO'yu taşıyabilir; yalnızca düz HTTP vekilliği yapan platform taşıyamaz. İki şey deponun dışındadır:

- **HTTPS.** Tarayıcılar `getDisplayMedia` özelliğini yalnızca güvenli bağlamda açar; bu yüzden herkese açık host HTTPS ile sunulmalıdır (Render ve çoğu PaaS TLS'i senin yerine sonlandırır).
- **TURN.** Paketle gelen bir TURN sunucusu yoktur. Doğrudan medya erişilebilir UDP'ye ihtiyaç duyar; simetrik NAT'lar ve UDP engelleyen güvenlik duvarları `STUN_SERVERS` benzeri `iceServers` yapılandırmasıyla kendi TURN sunucunu gerektirebilir.

Dokümantasyon sitesini kendin yayınlamak için depoyu push et ve GitHub Pages'i `master` dalında `docs/` klasöründen yayınlayacak şekilde ayarla; `docs/.nojekyll` Jekyll'i devre dışı tutar.

## Güvenlik ve sınırlar

Relay kompakt bir referans uygulamasıdır, sağlamlaştırılmış bir uzaktan destek ürünü değildir. Kısaca:

- **Yalnızca PIN ile erişim denetimi.** Hesap, TLS sonlandırma, IP başına hız sınırı yok. `ALLOWED_ORIGIN` varsayılanı `*`.
- **Kilit bellekte.** 60 saniyede beş hatalı PIN o oturumu 30 saniye kilitler; yeniden başlatma tüm sayaçları sıfırlar.
- **Host sayfasından işletim sistemi denetimi yok.** Viewer girdisi günlüğe yazılır ve çizilir; işletim sistemine hiçbir şey enjekte edilmez.
- **Oturum başına tek viewer.** Yeni katılım öncekinin yerine geçer (`replaced`). Host canlı oturumun üzerine yeniden kaydolursa viewer yine ayrılır.
- **Yalnızca STUN.** TURN olmadan bazı ağ çiftleri bağlanamaz.
- **Kalıcılık yok.** Oturumlar tek süreçteki `Map` içinde yaşar; sunucuyu yeniden başlatmak hepsini düşürür.

Tam model, bilinen sınırlar listesi ve özel bildirim kanalı [SECURITY.md](SECURITY.md) içindedir.

## SSS

**Şu anda açabileceğim canlı bir demo var mı?** Hayır. Bu depo için yayında relay yok; GitHub Pages sitesi statik dokümantasyondur. Yerelde `npm start` iki sayfayı da bir dakikadan kısa sürede ayağa kaldırır; `/host?source=demo` gerçek bir ekran paylaşmadan test deseni yayınlar.

**İki makineye ihtiyacım var mı?** Hayır. `http://localhost:3000` üzerinde aynı tarayıcının iki sekmesi çalışır. Cihazlar arası denemek için viewer makineni ağdan görebilmelidir (yalnızca düz HTTP üzerinden LAN adresiyle ekran yakalama *yetmez* — host sayfası `localhost` ya da HTTPS üzerinde kalmalıdır).

**Host sayfası neden girdi enjekte edilmediğini söylüyor?** Çünkü bir tarayıcı sekmesi işletim sisteminin işaretçisini taşıyamaz ya da tuş vuruşu gönderemez. Viewer'ın olayları host'a ulaşır, günlükte ve önizlemede işaretçi olarak görünür. İşletim sistemini otomatikleştirmek yerel bir ajan gerektirir; bu, bilerek bu deponun kapsamı dışında bırakılmıştır.

**Ses nasıl yakalanıyor?** Yalnızca tarayıcı seçilen kaynak için bir ses izi sunduğunda (sekme sesi ya da işletim sistemi ve tarayıcı destekliyorsa sistem sesi). AudioWorklet onu yakalar, 24 kHz mono'ya resample eder ve cihaz hızı 24 kHz altındaysa akışı atlar. Sessiz ya da olmayan iz, `audio` parçası olmadığı anlamına gelir.

**Bağlantı kopunca ne olur?** Viewer kare almayı bırakır ve kopma katmanını gösterir. **Yeniden bağlan** oturum kodunu korur, PIN'i temizler ve PIN alanına odaklanır; host yayına döndüğü anda tekrar katılabilirsin. Host tarafında düşen soket **Sunucu bağlantısı koptu** durumunu gösterir ve host hâlâ yayındaysa Socket.IO yeniden bağlandığında oturumu yeniden kaydeder.

**Hangi tarayıcılar?** Host ve viewer için güncel Chromium tabanlı tarayıcılar ve Firefox; Safari test edilmedi. Viewer kareleri `createObjectURL` + `<img>` ile, sesi 24 kHz Web Audio bağlamıyla tutar; sade ES5 tarzı JavaScript kullanır ve derleme adımı yoktur. Host için `getDisplayMedia`, `canvas.toBlob` ve `AudioWorklet` gerekir.

**TURN sunucusuna yönlendirebilir miyim?** Kod düzenlemeden olmaz: ICE yapılandırması `public/host.js` ve `public/viewer.js` içinde tek bir `STUN_SERVERS` sabitidir.

**Birden fazla viewer izleyebilir mi?** Hayır. Oturum tek bir `clientSocketId` saklar; yeni katılım eski viewer'ın yerine geçer ve ona `replaced` gönderilir.

**Demo GIF'i masaüstünü nasıl göstermiyor?** `localhost` üzerinde headless Chromium'da `/host?source=demo` ile kaydedildi. Demo kaynağı, normal kod yolundan yakalanan bir canvas animasyonudur.

## Yol haritası

Yayın takvimi yok. Bilinen eksikler, kabaca önem sırasıyla:

- **Masaüstü host ajanı** (tarayıcı dışında) — uçtan uca uzaktan kontrol için girdi enjekte edebilen bir ajan.
- **Ortam değişkeniyle TURN / ICE yapılandırması** — sabit STUN listesi yerine.
- **IP başına hız sınırı ve kalıcı kilit** — relay'in önünde.
- **WebSocket aktarımı yedeği belgeleri** — yalnızca polling vekilliği yapan PaaS platformları için.
- **Viewer taraflı kalite denetimleri** — daha düşük kare hızı istemek ya da sesi koruyup videoyu duraklatmak.
- **CI'da isteğe bağlı görsel regresyon testi** — giriş sayfası ve viewer için.

Fikirler ve hata bildirimleri [Issues](https://github.com/muhammertasci11/webrtc-remote-desktop-signaling/issues) üzerinden izlenir.

## Katkıda bulunma

Pull request'ler ve hata bildirimleri memnuniyetle karşılanır; Türkçe ve İngilizce ikisi de olur. Her pull request'i tek bir konuya odakla, nasıl test ettiğini anlat, arayüz değişikliğinde ekran görüntüsü ekle. `server.js` içindeki relay protokolü ile `public/viewer.js` / `public/host.js` içindeki olay adları ortak sözleşmedir — iki tarafı birlikte değiştir ve pull request'te belirt. Kurulum, üslup ve pull request kontrol listesi için [CONTRIBUTING.md](CONTRIBUTING.md) dosyasına bak.

## Diller

Bu dokümanlar iki dilde gelir.

[English](README.md) &nbsp;·&nbsp; **Türkçe**

## Yazar

**[Muhammer Taşçı](https://muhammertasci11.github.io/)** — Mekatronik mühendisliği öğrencisi, yazılım ve otomasyon geliştiricisi.

## Lisans

MIT — bkz. [LICENSE](LICENSE).
