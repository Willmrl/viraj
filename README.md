# VİRAJ — İki Ada

VİRAJ, tarayıcıda çalışan üç boyutlu bir sürüş oyunu. Dağ Adası ve Mercan Adası’nda 12 güzergâh boyunca yaklaşık 14,65 km yol keşfedebilirsin.

Başlangıçta düz gidersen Avrasya Tüneli’nden Mercan Adası’na çıkarsın. Sağdaki sahil yolunu takip edersen kuzeydeki 15 Temmuz Şehitler Köprüsü’ne, sola dönersen güneydeki Fatih Sultan Mehmet Köprüsü’ne ulaşırsın. İstanbul’dan esinlenen bu üç geçişin her birinde iki gidiş ve iki dönüş şeridi var.

**H** tuşuyla açılan bölge haritasında turkuaz çizgi tüneli, kırmızı çizgiler köprüleri gösterir. Mercan Adası’nda Fener Bulvarı’nı batıya doğru izleyerek deniz fenerine yaklaşabilir veya Kartal Sırtı’na tırmanabilirsin.

![Seyir Yolu'ndan göle doğru iniş](Viraj.jpg)

**[Tarayıcıda oyna](https://willmrl.github.io/viraj/)**

## Bilgisayarda oyna

Depoyu ZIP olarak indir, arşivi bir klasöre çıkar ve `index.html` dosyasını WebGL destekli bir tarayıcıda aç. Dokular ve oyun motoru pakete dahil. Yerel sunucu veya internet bağlantısı gerekmez.

| Tuş | İşlev |
| --- | --- |
| W / S veya ↑ / ↓ | Gaz, fren ve geri vites |
| A / D veya ← / → | Direksiyon |
| Boşluk | El freni |
| C | Üç kamera arasında geçiş |
| H | Bölge haritası |
| G | Yüksek Grafik Modu’nu aç veya kapat |
| R | En yakın yola dön |
| M | Motor sesini aç veya kapat |
| Esc / P | Duraklat veya devam et |

Dokunmatik ekranda sürüş düğmelerini kullanabilir ve mini haritaya dokunarak tüm bölgeyi görebilirsin.

## Yüksek Grafik Modu

**G** tuşuna bas veya duraklatma menüsündeki **Yüksek Grafik Modu** anahtarına dokun. Sürüş konumun değişmez. İlk açılışta standart mod kullanılır. Tarayıcı yerel depolamaya izin veriyorsa oyun son seçimini hatırlar.

Yüksek modda köprülerin kuleleri, askı kabloları ve korkulukları daha ayrıntılıdır. Su yüzeyi kıyıları ve köprüleri yansıtır. Tünelde ışıklar araç ve yol yüzeyine yansır. Otomobil, standart sedanın tekerleklerini ve sürüş fiziğini kullanan bir GT gövdeye geçer.

Bu mod daha fazla grafik belleği ve işlem gücü kullanır. İlk geçişte modeller ve gölgelendiriciler hazırlanırken kısa bir duraklama olabilir. Akıcılık azalırsa aynı anahtarla standart moda dönebilirsin.

![Yüksek Grafik Modu açıkken 15 Temmuz Şehitler Köprüsü](docs/kopru.jpg)

![Avrasya Tüneli içindeki aydınlatmalar ve GT gövde](docs/tunel.jpg)

## Kaynaklar

Oyun Three.js kullanır. [Three.js lisansı](LICENSE) ve [doku kaynakları](TEXTURES.txt) depoda yer alıyor.

Araç modeli [Net Forge Asset Library Files 0.2.0](https://www.npmjs.com/package/@netforge/asset-library-files/v/0.2.0) paketindeki `lowpoly/sedan_sports.glb` dosyasından uyarlandı ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)). Geometri `sedan.js` içinde yerel olarak saklanıyor. Dört tekerlek aynı lastik ve jant geometrisini paylaşıyor.
