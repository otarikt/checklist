# Yapılacaklar: Ekip Kontrol Listesi

Sen, ortağın ve çalışanlarının günlük, haftalık ve aylık işleri tik atarak takip ettiği ortak bir web uygulaması.

## Nasıl çalışır?

| Görev türü | Listede ne zaman görünür? | Tik atılınca | Yapılmazsa |
|---|---|---|---|
| **Her gün (sabit)** | Her gün | O gün işaretli kalır, ertesi gün yeniden tik'siz gelir | Ertesi gün "Dün yapılmadı" uyarısı |
| **Belirli bir gün** | Sadece o gün | İşaretli kalır | Yapılana ya da silinene kadar uyarıda kalır |
| **Belirli bir hafta** | O haftanın her günü (Pzt–Paz) | Tik atılan gün işaretli kalır, **ertesi günden itibaren kalkar** | Sonraki hafta "Önceki dönemden kalanlar" bölümünde uyarı, yapılana kadar kalır |
| **Her hafta** | Her hafta yeniden | Aynı şekilde, ertesi gün kalkar | Sonraki hafta "Geçen hafta yapılmadı" uyarısı |
| **Belirli bir ay / Her ay** | Ayın her günü | Ertesi gün kalkar | Sonraki ay uyarı |

- Liste herkes için ortaktır. Kim tik attıysa adı ve saati görevin yanında yazar.
- Uyarıdaki bir görev geç de olsa yapılırsa tik atılır ve "Geç yapıldı" etiketi alır.
- Biri tik atınca diğerlerinin ekranı da canlı olarak güncellenir.
- Oklarla geçmiş günlere bakılabilir. Tik sadece bugünün listesine atılır.
- Görev ekleme, düzenleme ve silme yetkisi herkeste. Silinen görevin geçmiş kayıtları korunur.

---

## Kurulum (yaklaşık 15 dakika, ücretsiz)

### 1. Supabase (veritabanı ve kullanıcı girişi)

1. https://supabase.com adresinden ücretsiz hesap aç ve **New project** oluştur. Bölge olarak *Central EU (Frankfurt)* seçebilirsin.
2. Soldaki menüden **SQL Editor → New query**'yi aç. [`supabase/schema.sql`](supabase/schema.sql) dosyasının tamamını yapıştırıp **Run**'a bas.
3. **Authentication → Sign In / Providers → Email** ayarında **Confirm email** seçeneğini kapat. Böylece kayıt olan kişi e-posta onayı beklemeden hemen girebilir.
4. **Project Settings → API** (ya da **API Keys**) sayfasından iki değeri kopyala:
   - **Project URL**
   - **anon / publishable** anahtar (`service_role` ya da `secret` anahtarını **asla** kullanma)
5. [`config.js`](config.js) dosyasını aç ve bu iki değeri yapıştır:
   ```js
   export const CONFIG = {
     SUPABASE_URL: 'https://xxxx.supabase.co',
     SUPABASE_ANON_KEY: 'eyJ...',
   };
   ```

### 2. Yayına alma (herkesin girebileceği link)

En kolay yol **Netlify Drop**:
1. https://app.netlify.com/drop adresini aç (ücretsiz hesap gerekir).
2. `Checklist` klasörünü sayfaya sürükleyip bırak.
3. Sana `https://xxx.netlify.app` gibi bir link verir. Bu linki ortağına ve çalışanlarına gönder.
4. Site adını **Site configuration → Change site name** bölümünden değiştirebilirsin.

> Daha sonra `config.js` ya da başka bir dosyayı değiştirirsen klasörü Netlify'da **Deploys** sekmesine tekrar sürükle.

Alternatif: Vercel ya da GitHub Pages da olur. Uygulama düz HTML/JS olduğu için derleme adımı yok.

### 3. Hesapları açma

1. Herkes linke girip **Kayıt ol**'a basar ve adını, e-postasını ve şifresini yazar.
2. Herkes kayıt olduktan sonra yabancıların kayıt olmasını engelle: Supabase'de **Authentication → Sign In / Providers** sayfasında **Allow new users to sign up** seçeneğini kapat.
   Yeni biri katılacağı zaman bu ayarı geçici olarak aç ya da **Authentication → Users → Add user** ile hesabı sen oluştur.

### 4. Telefona uygulama gibi ekleme

- **iPhone (Safari):** Paylaş butonu → **Ana Ekrana Ekle**
- **Android (Chrome):** ⋮ menüsü → **Ana ekrana ekle**

---

## Sürekli çalışma

- Site **GitHub Pages**'te (https://otarikt.github.io/checklist/), veritabanı **Supabase**'te (Frankfurt) duruyor. İkisi de bulutta ve ücretsiz; bilgisayarının açık olması gerekmez.
- Supabase ücretsiz planı 7 gün hiç kullanılmayan projeyi duraklatır. Bunu önlemek için [`.github/workflows/keepalive.yml`](.github/workflows/keepalive.yml) her gün veritabanına küçük bir istek atar.
- GitHub, depoda 60 gün hiç değişiklik olmazsa zamanlanmış işleri kapatabilir. Öyle olursa GitHub'dan e-posta gelir; depo sayfasında **Actions → Supabase uyanık tut → Enable workflow** ile tekrar aç. Ekip uygulamayı her gün kullandığı sürece proje zaten uyumaz.
- Proje bir şekilde duraklarsa supabase.com/dashboard'da projeye girip **Restore**'a basman yeterli; veriler silinmez.

## Yerelde deneme (demo modu)

`config.js` boşken uygulama **demo modunda** açılır. Veriler sadece o tarayıcıda saklanır, şifre sorulmaz ve "Örnek görevler ekle" butonu çıkar.

```bash
node dev-server.mjs
```
Sonra tarayıcıda http://localhost:5173 adresini aç.

Mantık testleri:
```bash
npm test
```

## Dosyalar

- `index.html`, `style.css`, `app.js`: arayüz
- `logic.js`: hangi görevin hangi gün görüneceği ve uyarı kuralları (`tests/logic.test.js` ile test edilir)
- `store-supabase.js`: Supabase bağlantısı
- `store-demo.js`: demo modu (tarayıcıda saklama)
- `supabase/schema.sql`: veritabanı tabloları ve güvenlik kuralları
- `config.js`: Supabase ayarları
