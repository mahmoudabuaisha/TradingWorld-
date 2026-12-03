# 03 — Data Providers (DATA-01 · DATA-03)

## المبدأ
بيانات مرخصة للاستخدام التجاري، مع إظهار **المصدر، وقت الحدث، وقت الاستلام، وحالة التدفق** دائمًا. لا scraping مخالف. لا نفترض أن مصدرًا واحدًا يغطي كل الأسواق: التوجيه **حسب فئة الأصل**، وكل ما لم يُوجَّه أو لم يُهيَّأ مفتاحه يُخدَم من `demo` ويُبلَّغ عنه كتحذير في `/health` ولوحة الإدارة — لا يُعرض سعر اصطناعي بصمت على أنه حقيقي.

## الواجهة الموحدة
```ts
interface MarketDataProvider {
  id: "demo" | "binance" | "twelvedata" | "polygon" | "oanda" | "forexcom" | "capitalcom";
  supports(instrument): boolean;
  getCandles(instrument, timeframe, limit, to?): Promise<Candle[]>;
  subscribe(instrument, timeframe, onUpdate): () => void;   // candle + closed + receivedAt + eventTime
  status(): ProviderStatus;                                 // state · transport · licensed · plan · budget · lastEventTime
  price?: "mid" | "bid" | "ask";                            // الوسطاء فقط: جانب السعر الذي تُرسم به الشموع
  lastSeen?(symbol): { receivedAt, eventTime } | undefined; // لحالة التدفق لكل أداة
}
```
`Instrument Master` (`packages/shared/src/instruments.ts`) يربط كل رمز داخلي برمزه عند كل مزود (`providerSymbols`: `XAU/USD` عند Twelve Data، `C:XAUUSD` عند Polygon، `BTCUSDT` عند Binance).

## التوجيه (Routing)
```
MARKET_DATA_ROUTES=forex=twelvedata,metal=twelvedata,index=twelvedata,commodity=twelvedata,crypto=twelvedata
```
- الفئات: `forex metal crypto index stock commodity`. المزودون: `demo binance twelvedata polygon oanda forexcom capitalcom`.
- `ProviderRegistry.for(instrument)` يرجع المزود الموجَّه إن كان مهيأً ويحمل رمز الأداة، وإلا `demo`.
- `MARKET_DATA_PROVIDER` (المفتاح القديم) يعمل فقط عندما يكون `MARKET_DATA_ROUTES` فارغًا، ويوجّه كل الفئات إلى مزود واحد.
- أخطاء الصياغة والمفاتيح الناقصة لا توقف الـAPI؛ تظهر في `ProviderRegistry.warnings` → `/health.warnings` → لوحة الإدارة.

## طبقة الدعم المشتركة (`apps/api/src/providers/support`)
| الملف | الدور |
|---|---|
| `rateBudget.ts` | ميزانية نافذة منزلقة (credits/requests لكل دقيقة). الطلب ينتظر فتحة بدل أن يُرفض بـ429؛ الاستهلاك يُعرض في الإدارة |
| `cached.ts` | **مخزن شموع في الذاكرة** لكل (رمز، فريم): جلب كامل مرة واحدة، ثم تحديث الذيل (3 شموع) عند انقضاء `clamp(tf/4, 15s, 300s)`؛ تحديثات البث تُدمج فتصبح السلسلة المبثوثة بلا تكلفة REST. النصف الذاكري من DATA-02؛ مخزن Timescale يحل محله خلف نفس الواجهة |
| `tickAggregator.ts` | بناء شموع الفريم من تكّات السعر أو من شموع فريم أدنى؛ عند تبدّل الدلو تُبثّ الشمعة المكتملة (`closed: true`) ثم الجديدة |
| `socket.ts` | WebSocket بإعادة اتصال أسية (1s → 30s)، heartbeat اختياري، وإعادة الاشتراك/التوثيق بعد كل اتصال |
| `status.ts` | تحويل ساعة المزود (آخر استلام، آخر خطأ، النقل) إلى حالة موحدة |

## حالات التدفق (Feed states)
| الحالة | المعنى | متى |
|---|---|---|
| `LIVE` | بث مباشر ضمن الكمون المتوقع | WS وآخر رسالة خلال 60s |
| `DELAYED` | البيانات تتدفق لكن بالاستطلاع أو بتأخير الخطة | polling وآخر نجاح خلال `max(3×poll, 60s)` — يُعرض التأخير |
| `STALE` | السوق مفتوح ولم يصل شيء داخل النافذة | تجاوز النافذة أعلاه |
| `CLOSED` | **السوق مغلق** لهذه الأداة؛ آخر شمعة نهائية لا متوقفة | من تقويم السوق (`marketState`) |
| `OFFLINE` | لا مصدر مهيأ نجح (مفتاح ناقص، آخر طلب فشل) | خطأ بعد آخر نجاح أو لا طلبات بعد |

`demo` يُعرض دائمًا كـ`DEMO · SYNTHETIC` (ليس LIVE بلون النجاح) لأنه ليس أسعارًا حقيقية.

**تقويم السوق** (`packages/shared/src/marketHours.ts`): كريبتو 24/7؛ فوركس/معادن/سلع من الأحد 17:00 إلى الجمعة 17:00 بتوقيت نيويورك (DST عبر Intl)؛ مؤشرات/أسهم الجلسة النظامية 09:30–16:00 بتوقيت البورصة. العطل الرسمية غير مُنمذجة (تُضاف مع DATA-02).

## المزودون
### demo (مُنفَّذ)
سلسلة 1m اصطناعية حتمية (60k شمعة ≈ 42 يومًا) لكل رمز، تُجمَّع لأي فريم، مع محاكاة tick كل ثانية. **ليست أسعارًا حقيقية**؛ `licensed: false`.

### Binance (مُنفَّذ — كريبتو، غير مرخص للتوزيع التجاري)
REST `/api/v3/klines` + WS `@kline_<tf>` بلا مفتاح. `licensed: false` في الحالة. شروط الاستخدام تقيّد إعادة التوزيع التجاري → للتطوير فقط؛ في الإنتاج وجّه الكريبتو إلى المزود المرخص (`crypto=twelvedata`).

### Twelve Data (مُنفَّذ — REST + ميزانية + WebSocket/polling)
- التغطية: Forex، معادن (XAU/USD, XAG/USD)، مؤشرات (NDX, SPX)، WTI/USD، أسهم، كريبتو (BTC/USD, ETH/USD).
- REST `time_series` (`timezone=UTC`, `outputsize ≤ 5000`)؛ الفريمات غير الأصلية تُشتق: `3m` من `1m`، `12h` من `4h`.
- الميزانية: `TWELVEDATA_CREDITS_PER_MINUTE` (Basic 8 · Grow 55 · Pro 610 · Ultra 1500 تقريبًا — **تحقق من صفحة الأسعار قبل التوقيع**).
- البث: `wss://ws.twelvedata.com/v1/quotes/price` (`TWELVEDATA_WS=true` على الخطط التي تشمله): اشتراك واحد لكل رمز مع heartbeat كل 10s، والتكّات تُطوى في الفريم المطلوب. بدونه: استطلاع كل `TWELVEDATA_POLL_SECONDS`.
- الأخطاء: الـAPI يرجع 200 مع `{status:"error", code:429}` عند نفاد الرصيد — يُلتقط ويُعرض في الحالة كـ`OFFLINE` مع الرسالة.
- تنبيه: المؤشرات (NDX/SPX) وبعض الأسواق مقيدة بالخطة — تأكد من تغطية رموزك في الخطة الموقّعة.

### Polygon.io (مُنفَّذ — REST + ميزانية + WebSocket/polling)
- التغطية: US Stocks، Indices (`I:NDX`, `I:SPX`)، Forex (`C:EURUSD`)، Crypto (`X:BTCUSD`). لا سلع (USOIL بلا رمز هنا).
- REST `/v2/aggs/ticker/{t}/range/{mult}/{span}/{from}/{to}` بنطاق تقويمي يراعي الإغلاقات (×4.5 للمؤشرات/الأسهم داخل اليوم).
- البث: قناة لكل عنقود (`forex`/`crypto`/`indices`/`stocks`) مع توثيق ثم اشتراك `CA.C:EUR-USD` / `XA.X:BTC-USD` / `AM.I:NDX`؛ تجميعات الدقيقة تُطوى في الفريم.
- الميزانية: `POLYGON_REQUESTS_PER_MINUTE` (المجاني 5؛ المدفوع غير محدود — ضع 300).

## الوسطاء كمصادر للشارت (DATA-03)
الهدف: أن يطابق الشارت عندنا شارت الوسيط نفسه، وأن يُرى الفارق بين الوسطاء رقمًا لا انطباعًا. المتداول يقارن منصتنا بما يراه عند وسيطه (أو على TradingView برمز `OANDA:XAUUSD`)؛ أي اختلاف في الشموع يغيّر القمم والقيعان والفجوات، فيغيّر التحليل.

**القاعدة: شموع الوسيط هي شموعه.** لا نبني شمعة وسيط من تكّاتنا:
- التاريخ والشمعة الجارية يُقرآن من نقطة الشموع عند الوسيط، **بمحاذاته هو**: يوم OANDA يبدأ 17:00 نيويورك (`dailyAlignment=17`, `alignmentTimezone=America/New_York`) والأسبوع من الأحد، لا 00:00 UTC.
- بث الأسعار يحرّك الشمعة الجارية فقط بين قراءتين؛ كل 30 ثانية تُعاد قراءتها من الوسيط، وعند انتهاء الشمعة تؤخذ النسخة النهائية منه (تصل للواجهة كتصحيح للشمعة المغلقة).
- بعد توقف (عطلة نهاية الأسبوع، الاستراحة اليومية) وعلى الفريمات التقويمية لا نفتح شمعة من عندنا: نسأل الوسيط متى بدأت.
- جانب السعر `mid` افتراضيًا (`*_PRICE=mid|bid|ask`): منصات الوسطاء ترسم Bid عادة، والفرق عن mid نصف السبريد. اضبطه على الشارت الذي تقارن به بعد أول تشغيل حقيقي.
- كل وسيط يحتفظ بسلسلته في المخزن (`XAUUSD@oanda`) فلا تختلط شموع مصدرين، ووظيفة التعبئة لا تشتق فريمات عليا لأصل يخدمه وسيط (محاذاته غير محاذاتنا): تُجلب أصلية منه.

| الوسيط | الشموع | البث | الفريمات المشتقة | الإعدادات |
|---|---|---|---|---|
| **OANDA** (v20) | `GET /v3/instruments/{i}/candles` حتى 5000 | HTTP stream للأسعار (`/pricing/stream`)، نبضة كل 5s، مراقب 20s | `3m` من `1m` | `OANDA_API_TOKEN` · `OANDA_ENV=practice\|live` · `OANDA_ACCOUNT_ID` (يُكتشف إن تُرك) |
| **Capital.com** | `GET /api/v1/prices/{epic}` حتى 1000 بنوافذ تاريخ | WebSocket (`marketData.subscribe`)، ping كل 5 دقائق، جلسة تُجدَّد قبل 10 دقائق | `3m` `2h` `12h` `1M` | `CAPITALCOM_API_KEY` · `CAPITALCOM_IDENTIFIER` · `CAPITALCOM_PASSWORD` (كلمة سر المفتاح) · `CAPITALCOM_ENV=demo\|live` |
| **FOREX.com** (StoneX) | `GET /market/{id}/barhistory` و`barhistorybefore` حتى 3900 | استطلاع كل `FOREXCOM_POLL_SECONDS` (3s): بثه Lightstreamer وغير منفَّذ | `12h` `1M` | `FOREXCOM_USERNAME` · `FOREXCOM_PASSWORD` · `FOREXCOM_APP_KEY` (يُطلب من دعمهم) |
| **FXCM** | غير متاح | — | — | FXCM أوقفت REST API (2023). الباقي ForexConnect/Java/FIX: يحتاج خدمة جسر مستقلة، مرحلة لاحقة. يظهر في الواجهة «لاحقًا» مع السبب |

رموز الأصول عند كل وسيط في `Instrument Master` (`XAU_USD` · `XAU/USD` · `GOLD`). المؤشرات والنفط عند OANDA وCapital.com عقود CFD للوسيط، لا المؤشر النقدي.

**اختيار المصدر لكل شارت.** `MARKET_DATA_ROUTES=metal=oanda,forex=oanda` يحدد المصدر الافتراضي؛ وكل وسيط مهيأ يبقى متاحًا بنقرة:
- `GET /sources?symbol=XAUUSD&timeframe=15m[&reference=capitalcom]`: المصادر، حالة كل واحد، آخر سعر، وفارق الإغلاق عن المرجع على الشموع المكتملة المشتركة (آخر فارق، المتوسط المطلق، الأقصى، النسبة، عدد الشموع). المقارنة على فريم ≤ 1h حيث يقطع الجميع الشموع بنفس الحدود.
- `source=` على `/candles` و`/analysis` و`/ai/chat` واشتراك الـWS. المصدر المثبّت يُخدَم منه أو يُرفَض (`409 SOURCE_UNAVAILABLE`)؛ **لا بديل صامت**.
- التحليل على مصدر مثبّت غير الافتراضي للعرض فقط: سجل المناطق والنتائج والتنبيهات تتبع المصدر الافتراضي، حتى لا تُحسب المنطقة مرتين.
- الواجهة: شريط «مصدر السعر» فوق الشارت (`SourceBar`)؛ الاختيار يُحفظ لكل رمز في المتصفح.

**التفعيل على الخادم** (الأسرار تُكتب على الخادم فقط):
```bash
deploy/sources.sh            # يسأل عن الوسيط وبياناته (مخفية)، يتحقق منها عند الوسيط، يحفظ، ويعيد تشغيل الـAPI
deploy/sources.sh --status   # أي الوسطاء مهيأ وهل يجيب الآن
deploy/sources.sh --remove oanda
deploy/tw exec api node apps/api/dist/tools/feed-check.js XAUUSD 15m 30 oanda   # REST + 30 ثانية بث
```
لا يُحفظ شيء إن رفض الوسيط البيانات. من أين تؤخذ: OANDA من صفحة الحساب «Manage API Access» (حساب practice يكفي)؛ Capital.com من Settings → API integrations (يلزم تفعيل 2FA، وكلمة السر هي التي تختارها للمفتاح)؛ FOREX.com بطلب AppKey من الدعم.

**الترخيص.** بيانات حساب شخصي أو تجريبي عند وسيط مرخصة لاستعمال صاحبه. عرضها لعموم المستخدمين يحتاج موافقة الوسيط (أو خطة بيانات تجارية)؛ إلى أن توجد يبقى `*_LICENSED=false` وتظهر الحالة «غير مرخص» في لوحة الإدارة. هذه مهمة صاحب المشروع قبل الفتح للعموم.

**ما لم يُتحقق منه بعد.** مواقع الوسطاء غير قابلة للوصول من بيئة التطوير: الموائمات مبنية على مكتبات العملاء المنشورة ومختبرة على خوادم محاكية بنفس شكل الحمولات (17 اختبارًا + تشغيل كامل على HTTP وWS). أول تشغيل بمفاتيح حقيقية على الخادم هو التحقق الأخير: `deploy/sources.sh` يفشل بوضوح إن اختلف شيء.

### Databento / dxFeed / CQG / Rithmic (مرحلة متقدمة)
Futures وTick وOrder Flow/Footprint. مؤسسي، مئات إلى آلاف الدولارات شهريًا.

### الأخبار والتقويم (P2)
Trading Economics / Financial Modeling Prep / Finnhub. المطلوب: التاريخ/الوقت/الدولة/العملة/الأهمية/السابق/المتوقع/الفعلي + المصدر.

## تقدير الاستهلاك (credits/min) — Twelve Data
| السيناريو | الحساب | ≈ credits/min |
|---|---|---|
| شارت واحد 5m مع التحليل (polling) | الفريم الأساسي كل 75s + 15m كل 225s + 1h/4h/1d كل 300s | 1.9 |
| الشارت نفسه مع WS | البث يغني عن REST للفريم الأساسي | 1.1 |
| ورقة الأسواق (10 رموز، 15m + 4 HTF) | كل 300s | 10 |
| 20 مستخدمًا متزامنًا على رموز مختلفة | 20 × 1.9 | 38 |
المخزن يجعل الاستهلاك دالّة في **عدد الرموز المميزة** لا عدد المستخدمين: مئة مستخدم على نفس 10 رموز = استهلاك 10 رموز. Grow (55/min) يكفي الـMVP؛ Pro لمستخدمين ورموز أكثر أو للبث.

## قائمة التحقق قبل توقيع العقد (مهمة صاحب المشروع)
1. **التغطية**: XAU/USD، XAG/USD، EUR/USD، GBP/USD، USD/JPY، NDX، SPX، WTI/USD، BTC/USD، ETH/USD متاحة في الخطة (المؤشرات والسلع غالبًا في مستويات أعلى).
2. **الزمن الحقيقي أم المتأخر** لكل فئة، ومدة التأخير إن وجد؛ **WebSocket** مشمول؟ كم اتصال وكم رمزًا؟
3. **الحدود**: credits/min واليومي مقابل التقدير أعلاه مع هامش 20%.
4. **الترخيص**: عرض الأسعار والتحليل المشتق لمستخدمين نهائيين (B2C) ولقطات المجتمع = حقوق **عرض/إعادة توزيع**؛ بيانات البورصات (CME/NASDAQ) قد تحمل رسومًا إضافية.
5. **العمق التاريخي**: ≥ 5000 شمعة لكل فريم للمختبر؛ سنتان من 1m مفضلة.
6. **SLA**: نسبة التوفر، صفحة الحالة، سياسة التصحيحات، الدعم.
7. **الإنهاء والتسعير**: مدة الإشعار، تغيّر السعر، ما يحدث للبيانات المخزنة بعد الإنهاء.
8. **الأمان**: تدوير المفتاح، قائمة IP مسموحة، لا PII يُرسل للمزود.

## الانتقال للإنتاج (runbook)
```bash
# 1) المفاتيح في Secrets وليس في .env المرفوع
MARKET_DATA_ROUTES=forex=twelvedata,metal=twelvedata,index=twelvedata,commodity=twelvedata,crypto=twelvedata
TWELVEDATA_API_KEY=… TWELVEDATA_PLAN=grow TWELVEDATA_CREDITS_PER_MINUTE=44   # 80% من 55

# 2) فحص المسار من طرف إلى طرف (REST + 30 ثانية بث/استطلاع)
pnpm --filter @tradingworld/api build
pnpm --filter @tradingworld/api feed:check XAUUSD 5m 30

# 3) بعد التشغيل: /health.warnings فارغة، /feeds كل الأدوات LIVE/DELAYED (أو CLOSED خارج الدوام)،
#    لوحة الإدارة تعرض الميزانية؛ راقب يومًا كاملًا ثم اضبط credits/min.
# 4) عند تفعيل البث في الخطة: TWELVEDATA_WS=true ثم أعد feed:check.
```

## المخزن الدائم والتعبئة التاريخية (DATA-02)
المخزن الذاكري من DATA-01 أصبح واجهة `CandleStore` بتطبيقين: `MemoryCandleStore` (الافتراضي بلا قاعدة بيانات) و`TimescaleCandleStore` (PostgreSQL/TimescaleDB، `CANDLE_STORE=auto|memory|timescale`). الجداول `market.candles` و`market.backfills` مملوكة للـSQL لا لـPrisma (`packages/db/prisma/sql/0001_timescale.sql`): الـAPI ينشئ الجداول العادية إن غابت، والملف يضيف طبقة Timescale (hypertable بقطع 7 أيام، ضغط بعد 30 يومًا).

**قراءة المزود عبر المخزن** (`CachedProvider`): السلسلة تُجلب كاملة مرة واحدة، وبعدها يُجلب فقط ما حدث منذ آخر شمعة مخزنة (لا «3 شموع» ثابتة: بعد انقطاع لساعات يُجلب ما يغطيه حتى 5000 شمعة، وما بعده يتولاه إصلاح الفجوات). تحديثات البث تُكتب في المخزن (المكتملة فورًا، الجارية كل 5 ثوانٍ)، فإعادة التشغيل تستأنف من حيث توقف البث.

**وظيفة الصيانة** (`BackfillService`، تفعيل صريح `BACKFILL_ENABLED=true`):
| الخطوة | ماذا تفعل | التكلفة |
|---|---|---|
| backfill | صفحات إلى الخلف بمؤشر `to` حتى `BACKFILL_BARS` من الفريم الأساسي (`1m`) | طلب لكل 5000 شمعة |
| catch-up | كل ما بعد آخر شمعة مخزنة (بعد توقف الخادم) | طلب لكل 5000 شمعة ناقصة |
| gaps | `findGaps` يجد الدلاء الناقصة داخل السلسلة متجاهلًا ساعات الإغلاق، ويجلب كل فجوة بطلب واحد (≤ 20 لكل دورة) | طلب لكل فجوة |
| aggregate | اشتقاق كل فريم أعلى من الفريم الأساسي بنفس دلاء المحرك (`aggregate`/`bucketStart`): كامل بعد التعبئة، وكل 60 ثانية للدلو الحالي والسابق فقط | صفر طلبات |
الدورة الكاملة كل `BACKFILL_INTERVAL_MINUTES`. كل طلب يمر عبر `to` فيتجاوز الكاش ويخضع لميزانية المزود. الصفوف المشتقة تُوسم `provider = aggregate:1m` و**لا تكتب فوق صف أصلي من مزود أبدًا**؛ الصف الأصلي يكتب فوق المشتق دائمًا. الدلو الذي يبدأ قبل بداية التاريخ المخزن ناقص فلا يُكتب (يوم من 1m يحتاج يومًا كاملًا)؛ الفريمات التي لا يغطيها التاريخ (1w/1M مع 14 يومًا) تُجلب أصلية من المزود عند الطلب.

**الأثر على الميزانية**: مع `1m` مخزنًا، سلاسل HTF للتحليل تُقرأ من المخزن بلا طلبات؛ المزود يُسأل عن الفريم الأساسي فقط (استطلاع/بث) وعن الفريمات العميقة (1d/1w/1M) عند أول طلب.

**الأدوات**: `pnpm --filter @tradingworld/api backfill [SYMBOL|all] [BARS] [--cycle]`، ولوحة الإدارة (تغطية كل سلسلة، آخر الدورات، زر تشغيل دورة)، و`GET/POST /admin/backfill`. الاختبارات تعمل على Postgres حقيقي عندما يُضبط `TEST_DATABASE_URL` (في CI خدمة postgres:16)، وإلا على المخزن الذاكري فقط.

**حدود معروفة**: العطل الرسمية غير مُنمذجة في تقويم السوق فقد تُفحص كفجوات (الجلب يعود فارغًا بلا ضرر)؛ إعادة التعبئة داخل نطاق مضغوط في Timescale تحتاج فك الضغط أولًا (تعليق في SQL).

## الحدود والتعامل مع الأخطاء
- إعادة اتصال WS أسية مع إعادة الاشتراك/التوثيق (`support/socket.ts`).
- الميزانية تمنع 429 استباقيًا؛ وإن حدث يُعرض ولا يُعاد الطلب بعنف.
- اكتشاف الفجوات وإعادة الملء التاريخي إلى Timescale: مُنفَّذ (القسم أعلاه).
- Timestamp بالثواني UTC؛ التوقيت الصيفي يُعالج عند طبقة العرض وتقويم السوق فقط.

## اختلاف الأسعار بين المصادر
لا سعر مركزي للذهب والفوركس الفوري: كل وسيط يسعّر من مزودي سيولته. الفرق ينتج عن السيولة، السبريد، جانب السعر (Bid/Ask/Mid)، ومحاذاة الشموع اليومية. لذلك لا «نصحح» سعر وسيط بآخر: نعرض شموع الوسيط المختار كما هي، ونعرض الفارق بين المصادر في شريط المصدر (`/sources`). فارق طبيعي للذهب بين وسيطين: سنتات إلى عشرات السنتات؛ ما فوق ذلك باستمرار يعني اختلاف جانب السعر أو مصدرًا متأخرًا.

## الملفات
`apps/api/src/providers/{registry,twelvedata,polygon,binance,demo,oanda,capitalcom,forexcom}.ts` · `providers/support/*` (`broker.ts`: ما يشترك فيه الوسطاء) · `apps/api/src/services/sources.ts` · `apps/web/src/components/chart/SourceBar.tsx` · `deploy/sources.sh` · `apps/api/src/store/{candleStore,timescale,gaps}.ts` · `apps/api/src/services/backfill.ts` · `apps/api/src/tools/{feed-check,backfill}.ts` · `packages/shared/src/{feeds,marketHours,instruments}.ts` · اختبارات `apps/api/src/__tests__/{providers,store,brokers}.test.ts` (20 + 16 + 17) — بدون شبكة: fetch وWebSocket مزيفان بحمولات حقيقية الشكل.
