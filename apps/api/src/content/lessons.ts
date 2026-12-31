type Bi = [string, string];
type Q = [q: Bi, options: Bi[], answer: number, why: Bi];
/** Lesson drafts for the "from zero" path, economics pages, guide topics and sharia outlines. */
export interface Draft {
  slug: string;
  kind: "lesson" | "economy" | "guide" | "sharia";
  title: Bi;
  summary: Bi;
  body: Bi;
  topic: string;
  minutes: number;
  example?: Bi;
  exercise?: Bi;
  questions?: Q[];
  related?: string[];
}
const L = (
  slug: string,
  topic: string,
  title: Bi,
  summary: Bi,
  body: Bi,
  example: Bi,
  exercise: Bi,
  questions: Q[],
  minutes = 8,
): Draft => ({ slug, kind: "lesson", topic, title, summary, body, example, exercise, questions, minutes });

export const DRAFTS: Draft[] = [
  L(
    "markets",
    "markets",
    ["ما هي الأسواق؟", "What are the markets?"],
    ["أنواع الأصول ومن يتداولها ولماذا يتحرك السعر.", "The kinds of assets, who trades them and why price moves."],
    [
      "السوق مكان يلتقي فيه من يريد الشراء بمن يريد البيع. يتحرك السعر عندما تزيد رغبة طرف على الآخر عند السعر الحالي.\n\n## أنواع الأصول\n- **العملات**: تُسعّر أزواجًا، مثل اليورو مقابل الدولار.\n- **المعادن**: كالذهب والفضة.\n- **المؤشرات**: سلة أسهم تقاس برقم واحد.\n- **السلع**: كالنفط.\n- **الأسهم**: حصة ملكية في شركة.\n- **العملات الرقمية**: تتداول طوال الأسبوع.\n\n## الملكية والتعرض\nقد تملك الأصل نفسه، أو تدخل في عقد يتبع سعره دون أن تملكه. الفرق مهم في التكاليف والحقوق والمخاطر.",
      "A market is where people who want to buy meet people who want to sell. Price moves when one side wants it more at the current price.\n\n## Kinds of assets\n- **Currencies**: priced in pairs, such as the euro against the dollar.\n- **Metals**: such as gold and silver.\n- **Indices**: a basket of shares measured by one number.\n- **Commodities**: such as oil.\n- **Shares**: a piece of ownership in a company.\n- **Cryptocurrencies**: trade all week.\n\n## Ownership and exposure\nYou may own the asset itself, or enter a contract that follows its price without owning it. The difference matters for costs, rights and risk.",
    ],
    [
      "شراء أونصة ذهب ملكية. عقد على سعر الذهب تعرّض دون ملكية.",
      "Buying an ounce of gold is ownership. A contract on the gold price is exposure without ownership.",
    ],
    ["افتح نظرة الأسواق وصنّف خمسة أصول حسب نوعها.", "Open the market overview and sort five assets by kind."],
    [
      [
        ["ما الذي يحرك السعر؟", "What moves price?"],
        [
          ["اختلال بين رغبة الشراء والبيع", "An imbalance between buying and selling"],
          ["ساعة معينة من اليوم فقط", "Only the hour of the day"],
          ["قرار الوسيط", "The broker's decision"],
        ],
        0,
        ["السعر يتحرك حتى يتوازن الطرفان.", "Price moves until the two sides balance."],
      ],
      [
        ["عقد يتبع سعر الذهب يعني أنك تملك الذهب؟", "Does a contract that follows gold mean you own gold?"],
        [
          ["نعم", "Yes"],
          ["لا، هو تعرّض لسعره", "No, it is exposure to its price"],
        ],
        1,
        ["العقد يعطي تعرّضًا للسعر، لا ملكية للأصل.", "The contract gives exposure to the price, not ownership."],
      ],
    ],
  ),
  L(
    "bid-ask",
    "basics",
    ["الشراء والبيع والسبريد", "Bid, ask and spread"],
    ["لماذا تبدأ كل صفقة بخسارة صغيرة.", "Why every trade starts with a small loss."],
    [
      "لكل أصل سعران: **Ask** تشتري عليه، و**Bid** تبيع عليه. الفرق بينهما هو **السبريد**.\n\nعند الشراء تدخل على السعر الأعلى، ولو أغلقت فورًا لخرجت على الأدنى. لذلك تبدأ الصفقة بخسارة تساوي السبريد.\n\nيتسع السبريد وقت الأخبار وعند قلة السيولة. ادخل التكلفة في حسابك قبل الصفقة لا بعدها.",
      "Every asset has two prices: the **ask** you buy at and the **bid** you sell at. The difference is the **spread**.\n\nWhen you buy you enter at the higher one, and if you closed at once you would leave at the lower. So a trade starts with a loss equal to the spread.\n\nThe spread widens around news and in thin markets. Count the cost before the trade, not after.",
    ],
    [
      "ذهب 2400.10 / 2400.40 بحجم 0.10 لوت (10 أونصات): السبريد 0.30 × 10 = 3 دولارات.",
      "Gold 2400.10 / 2400.40 at 0.10 lot (10 ounces): the spread is 0.30 × 10 = 3 dollars.",
    ],
    ["احسب تكلفة سبريد 0.40 على 0.05 لوت ذهب.", "Work out the cost of a 0.40 spread on 0.05 lot of gold."],
    [
      [
        ["على أي سعر تشتري؟", "Which price do you buy at?"],
        [
          ["Bid", "Bid"],
          ["Ask", "Ask"],
        ],
        1,
        ["الشراء على Ask وهو الأعلى.", "You buy at the ask, the higher one."],
      ],
      [
        ["متى يتسع السبريد غالبًا؟", "When does the spread usually widen?"],
        [
          ["وقت الأخبار القوية", "Around strong news"],
          ["في منتصف جلسة نشطة", "In the middle of a busy session"],
        ],
        0,
        ["تقل الأوامر المتاحة فيتباعد السعران.", "Fewer orders are available, so the two prices move apart."],
      ],
    ],
    6,
  ),
  L(
    "lot-pip",
    "basics",
    ["اللوت والنقطة", "Lots and pips"],
    ["كيف تتحول حركة السعر إلى مال.", "How a price move becomes money."],
    [
      "**النقطة** وحدة الحركة، و**اللوت** وحدة الحجم. قيمة النقطة ليست رقمًا ثابتًا: تعتمد على حجم العقد وعملة التسعير وعملة حسابك.\n\nالصيغة: حجم العقد × حجم النقطة × الحجم باللوت، ثم التحويل إلى عملة حسابك.\n\nلا تحفظ أرقامًا جاهزة. استخدم الحاسبة، وراجع مواصفات الأداة عند وسيطك.",
      "A **pip** is the unit of movement and a **lot** the unit of size. The value of a pip is not one fixed number: it depends on the contract size, the quote currency and your account currency.\n\nThe formula: contract size × pip size × lots, then converted to your account currency.\n\nDo not memorise ready numbers. Use the calculator and check your broker's terms for the instrument.",
    ],
    ["EURUSD: ‏100,000 × 0.0001 × 0.10 = دولار واحد للنقطة.", "EURUSD: 100,000 × 0.0001 × 0.10 = one dollar per pip."],
    [
      "احسب قيمة نقطة الذهب (0.1) على 0.20 لوت ثم تحقق بالحاسبة.",
      "Work out a gold pip (0.1) at 0.20 lot, then check it with the calculator.",
    ],
    [
      [
        ["هل قيمة النقطة واحدة لكل الأدوات؟", "Is a pip worth the same on every instrument?"],
        [
          ["نعم", "Yes"],
          ["لا", "No"],
        ],
        1,
        ["تختلف بحجم العقد والعملة.", "It differs with the contract size and currency."],
      ],
    ],
    7,
  ),
  L(
    "leverage",
    "risk",
    ["الرافعة والهامش", "Leverage and margin"],
    ["ما الذي تغيّره الرافعة وما الذي لا تغيّره.", "What leverage changes and what it does not."],
    [
      "**الهامش** مبلغ يُحجز لإبقاء المركز مفتوحًا. **الرافعة** نسبة حجم المركز إلى الهامش.\n\nالرافعة لا تحدد خسارتك. الذي يحددها هو الحجم والمسافة إلى الوقف. الخطر أن الرافعة العالية تسمح بحجم أكبر مما ينبغي.\n\nاحسب الحجم من المخاطرة أولًا، ثم تأكد أن الهامش يكفي.",
      "**Margin** is an amount set aside to keep the position open. **Leverage** is the ratio of the position to the margin.\n\nLeverage does not set your loss. The size and the distance to the stop do. The danger is that high leverage allows a larger size than it should.\n\nCompute the size from the risk first, then check the margin is enough.",
    ],
    [
      "مركز 10,000 برافعة 1:100 يحجز 100، وبرافعة 1:20 يحجز 500. الخسارة عند الوقف واحدة.",
      "A 10,000 position reserves 100 at 1:100 and 500 at 1:20. The loss at the stop is the same.",
    ],
    [
      "غيّر الرافعة في حاسبة الحجم ولاحظ ما يتغير وما يبقى.",
      "Change the leverage in the size calculator and note what changes and what stays.",
    ],
    [
      [
        ["ما الذي يحدد الخسارة عند الوقف؟", "What sets the loss at the stop?"],
        [
          ["الرافعة", "Leverage"],
          ["الحجم والمسافة إلى الوقف", "Size and distance to the stop"],
        ],
        1,
        ["الرافعة تغير الهامش المحجوز فقط.", "Leverage only changes the margin set aside."],
      ],
    ],
  ),
  L(
    "orders",
    "basics",
    ["أنواع الأوامر", "Order types"],
    ["سوق ومحدد وإيقاف، ومتى يُستعمل كل منها.", "Market, limit and stop, and when each is used."],
    [
      "- **أمر سوق**: ينفذ الآن بالسعر المتاح.\n- **أمر محدد Limit**: شراء تحت السعر أو بيع فوقه.\n- **أمر إيقاف Stop**: شراء فوق السعر أو بيع تحته، عند الاختراق.\n\nوقف الخسارة أمر إيقاف. عند الفجوات قد ينفذ بسعر أسوأ من المكتوب.",
      "- **Market order**: fills now at the available price.\n- **Limit order**: buy below the price or sell above it.\n- **Stop order**: buy above the price or sell below it, on a break.\n\nA stop loss is a stop order. In a gap it can fill at a worse price than written.",
    ],
    ["السعر 2400: شراء محدد عند 2390، شراء إيقاف عند 2410.", "Price 2400: a buy limit at 2390, a buy stop at 2410."],
    ["ضع في حساب تجريبي أمرًا معلقًا من كل نوع.", "Place one pending order of each kind in a demo account."],
    [
      [
        ["السعر 100 وتريد الشراء عند 95:", "Price is 100 and you want to buy at 95:"],
        [
          ["Limit", "Limit"],
          ["Stop", "Stop"],
        ],
        0,
        ["الشراء بسعر أفضل من الحالي أمر محدد.", "Buying at a better price than now is a limit order."],
      ],
    ],
    6,
  ),
  L(
    "candles",
    "chart",
    ["قراءة الشمعة والفريم", "Reading candles and timeframes"],
    ["ماذا تقول الشمعة وماذا لا تقول.", "What a candle says and what it does not."],
    [
      "الشمعة أربعة أسعار: افتتاح وأعلى وأدنى وإغلاق. الجسم بين الافتتاح والإغلاق، والذيل ما وصله السعر ثم رجع عنه.\n\nالشمعة الجارية لم تكتمل، فلا تبنِ عليها حكمًا قبل إغلاقها.\n\nالفريم الأكبر يعطي السياق. ابدأ منه ثم انزل للتفصيل.",
      "A candle is four prices: open, high, low and close. The body lies between open and close; a wick is where price went and came back from.\n\nThe forming candle is not finished, so do not judge by it before it closes.\n\nThe larger timeframe gives context. Start there, then go down for detail.",
    ],
    [
      "شمعة بذيل سفلي طويل وإغلاق قرب الأعلى: السعر نزل ثم اشتراه السوق.",
      "A long lower wick with a close near the high: price fell and was bought.",
    ],
    ["افتح الذهب على 4h ثم 15m وصف ما تراه في كل منهما.", "Open gold on 4h then 15m and describe what you see in each."],
    [
      [
        ["ما الذيل؟", "What is a wick?"],
        [
          ["سعر وصل إليه السوق ثم رجع", "A price the market reached and left"],
          ["حجم التداول", "Volume"],
        ],
        0,
        ["الذيل بين طرف الجسم وأعلى أو أدنى سعر.", "It lies between the body and the high or low."],
      ],
    ],
  ),
  L(
    "risk",
    "risk",
    ["المخاطرة أولًا", "Risk comes first"],
    ["كيف تحدد الحجم قبل التفكير بالربح.", "How to set the size before thinking of profit."],
    [
      "قرر أولًا كم تقبل أن تخسر، ثم أين تبطل الفكرة، ثم احسب الحجم.\n\n**الحجم = مبلغ المخاطرة ÷ (مسافة الوقف × قيمة الحركة للوت).**\n\nقرّب الحجم للأسفل دائمًا. ضع حدًا يوميًا للخسارة، فالقرارات تسوء بعد الخسائر المتتالية.\n\nالوقف لا يضمن الخسارة القصوى عند الفجوات.",
      "Decide how much you accept to lose, then where the idea is wrong, then compute the size.\n\n**Size = risk amount ÷ (stop distance × value of the move per lot).**\n\nAlways round the size down. Set a daily loss limit: decisions get worse after losses in a row.\n\nA stop does not guarantee the largest loss in a gap.",
    ],
    [
      "رصيد 10,000 ومخاطرة 1% = 100. وقف 10 دولارات على الذهب = 0.10 لوت.",
      "A 10,000 balance at 1% = 100. A 10-dollar stop on gold = 0.10 lot.",
    ],
    [
      "احسب ثلاث صفقات بوقف مختلف ومخاطرة واحدة، ولاحظ كيف يتغير الحجم.",
      "Size three trades with different stops and the same risk, and see how the size changes.",
    ],
    [
      [
        ["خسرت 20%: كم تحتاج لتعود؟", "You lost 20%: what gets you back?"],
        [
          ["20%", "20%"],
          ["25%", "25%"],
          ["30%", "30%"],
        ],
        1,
        ["من 80 إلى 100 زيادة 25%.", "From 80 to 100 is a 25% rise."],
      ],
      [
        ["كيف يُقرّب الحجم؟", "How is size rounded?"],
        [
          ["للأعلى", "Up"],
          ["للأسفل", "Down"],
        ],
        1,
        ["التقريب للأعلى يرفع المخاطرة فوق ما قررت.", "Rounding up takes the risk above what you decided."],
      ],
    ],
    10,
  ),
  L(
    "structure",
    "structure",
    ["قراءة هيكل السوق", "Reading market structure"],
    ["القمم والقيعان والاتجاه والكسر.", "Highs, lows, trend and breaks."],
    [
      "الاتجاه الصاعد قمم وقيعان أعلى، والهابط قمم وقيعان أدنى. ما عدا ذلك تذبذب.\n\n**BOS** كسر في اتجاه الحركة. **CHoCH** أول كسر عكسها. اشترط إغلاق الشمعة، فالذيل وحده قد يكون سحب سيولة.\n\nتختلف المدارس في التعريفات. اختر تعريفًا واحدًا والتزم به.",
      "An uptrend is higher highs and higher lows, a downtrend the opposite. Anything else is a range.\n\n**BOS** is a break in the direction of the move. **CHoCH** is the first break against it. Ask for a candle close: a wick alone may be a sweep.\n\nSchools differ on definitions. Choose one and keep to it.",
    ],
    [
      "قيعان 100 ثم 105 ثم 103 بإغلاق: أول قاع أدنى، والاتجاه الصاعد محل شك.",
      "Lows at 100, 105, then a close at 103: the first lower low, and the uptrend is in doubt.",
    ],
    ["ارسم آخر أربع قمم وقيعان على الذهب 1h.", "Mark the last four highs and lows on gold 1h."],
    [
      [
        ["ذيل تجاوز القمة ثم أغلق تحتها:", "A wick passed the high and closed below it:"],
        [
          ["BOS", "BOS"],
          ["سحب سيولة محتمل", "A possible sweep"],
        ],
        1,
        ["الكسر يحتاج إغلاقًا.", "A break needs a close."],
      ],
    ],
    10,
  ),
  L(
    "plan",
    "discipline",
    ["خطة اليوم وقرار عدم التداول", "The day plan and the decision not to trade"],
    ["كيف يكون الانتظار قرارًا.", "How waiting becomes a decision."],
    [
      "قبل الجلسة اكتب: الأصل، الفريم، الاتجاه المبدئي، المستويات، الأخبار.\n\nثم سيناريو صاعد وآخر هابط، وشرط إلغاء كل منهما.\n\nلا تتداول إذا غاب شرط أساسي، أو كان خبر قوي قريبًا، أو كانت الحركة غير واضحة. وضع قاعدة توقف: خسارة يومية قصوى أو عدد خسائر متتالية.",
      "Before the session write: the asset, the timeframe, the first bias, the levels, the news.\n\nThen a bullish and a bearish scenario, and what cancels each.\n\nDo not trade if a main condition is missing, strong news is near, or the move is unclear. Set a stop rule: a largest daily loss or a number of losses in a row.",
    ],
    [
      "«إن أغلق 15m فوق 2410 أبحث عن شراء. إن أغلق تحت 2395 ألغي الفكرة.»",
      "“If 15m closes above 2410 I look for a buy. If it closes below 2395 the idea is off.”",
    ],
    ["املأ خطة اليوم في ورقة اليوم وأغلقها مساءً.", "Fill in the day plan on the daily sheet and close it in the evening."],
    [
      [
        ["شرط التأكيد لم يتحقق:", "The confirmation did not appear:"],
        [
          ["أدخل بحجم أصغر", "Enter smaller"],
          ["أنتظر", "Wait"],
        ],
        1,
        ["غياب الشرط يعني أن الفكرة لم تبدأ.", "A missing condition means the idea has not started."],
      ],
    ],
  ),
  L(
    "journal",
    "discipline",
    ["السجل والاختبار", "The journal and testing"],
    ["كيف تعرف إن كانت طريقتك تعمل.", "How to know whether your method works."],
    [
      "سجل كل صفقة: السبب قبل الدخول، والالتزام بعد الخروج.\n\nافصل جودة القرار عن النتيجة: خسارة ملتزمة أفضل من ربح عشوائي.\n\nقبل المال اختبر القواعد على الماضي دون معلومات من المستقبل وبتكاليف واقعية، ثم في حساب تجريبي. أقل من 20 صفقة لا يكفي للحكم.",
      "Record every trade: the reason before entry, the discipline after exit.\n\nKeep the quality of the decision apart from its result: a disciplined loss beats a random win.\n\nBefore money, test the rules on the past with no information from the future and with real costs, then on a demo account. Fewer than 20 trades is too few to judge.",
    ],
    ["نجاح 40% بربح 2R وخسارة 1R: التوقع ‎+0.2R لكل صفقة.", "40% winners at 2R and losses of 1R: an expectancy of +0.2R per trade."],
    ["شغّل اختبارًا واحدًا بتكاليف وبدونها وقارن.", "Run one test with costs and one without, and compare."],
    [
      [
        ["نجاح 40%، ربح 2R، خسارة 1R:", "40% winners, 2R wins, 1R losses:"],
        [
          ["طريقة خاسرة", "A losing method"],
          ["توقع موجب", "A positive expectancy"],
        ],
        1,
        ["0.4×2 − 0.6×1 = ‎+0.2R.", "0.4×2 − 0.6×1 = +0.2R."],
      ],
    ],
    9,
  ),
  {
    slug: "inflation",
    kind: "economy",
    topic: "economy",
    minutes: 6,
    title: ["التضخم والقوة الشرائية", "Inflation and purchasing power"],
    summary: [
      "ما الذي يقيسه مؤشر الأسعار، ولماذا تراقبه البنوك المركزية.",
      "What the price index measures and why central banks watch it.",
    ],
    body: [
      "التضخم ارتفاع عام في الأسعار، فتشتري النقود أقل. يقاس بسلة سلع وخدمات (CPI).\n\n**علاقات محتملة**: تضخم أعلى من المتوقع قد يرفع توقعات الفائدة، فيقوى الدولار وتضغط الفائدة على الذهب. لكن الذهب قد يرتفع أيضًا كملاذ. العلاقة ليست ثابتة.\n\nالمهم غالبًا الفرق بين الرقم الفعلي والمتوقع، لا الرقم وحده.",
      "Inflation is a general rise in prices, so money buys less. It is measured with a basket of goods and services (CPI).\n\n**Possible links**: inflation above forecast may raise rate expectations, which can lift the dollar and weigh on gold. Gold may also rise as a haven. The link is not fixed.\n\nWhat often matters is the actual figure against the forecast, not the figure alone.",
    ],
    example: ["سلة كلفتها 100 صارت 103: التضخم 3%.", "A basket that cost 100 now costs 103: 3% inflation."],
    exercise: [
      "افتح التقويم وابحث عن آخر قراءة CPI: ما الفعلي وما المتوقع؟",
      "Open the calendar and find the last CPI: what was the actual, what was the forecast?",
    ],
    related: ["CPI", "FOMC"],
  },
  {
    slug: "rates",
    kind: "economy",
    topic: "economy",
    minutes: 6,
    title: ["الفائدة والبنوك المركزية", "Interest rates and central banks"],
    summary: ["كيف ينتقل قرار الفائدة إلى العملات والمعادن.", "How a rate decision reaches currencies and metals."],
    body: [
      "البنك المركزي يحدد سعر فائدة أساسيًا يؤثر في كلفة الاقتراض وعائد الادخار.\n\nفائدة أعلى تجذب أموالًا نحو العملة أحيانًا، وتقلل جاذبية أصول لا تعطي عائدًا كالذهب. لكن السوق يسعّر التوقعات قبل القرار، فقد يتحرك عكس البديهي.",
      "A central bank sets a base rate that affects the cost of borrowing and the return on saving.\n\nA higher rate sometimes draws money to the currency and makes assets without yield, such as gold, less attractive. But markets price expectations before the decision, so the move can go the other way.",
    ],
    example: ["رفع متوقع بالكامل قد لا يحرك السعر.", "A fully expected rise may not move price at all."],
    exercise: ["اكتب سيناريوهين لقرار فائدة قادم.", "Write two scenarios for a coming rate decision."],
    related: ["FOMC"],
  },
  {
    slug: "jobs",
    kind: "economy",
    topic: "economy",
    minutes: 5,
    title: ["البطالة والوظائف", "Employment"],
    summary: ["ما الذي يقوله تقرير الوظائف عن الاقتصاد.", "What the jobs report says about the economy."],
    body: [
      "تقارير الوظائف تقيس قوة سوق العمل. وظائف أكثر تعني دخلًا وإنفاقًا أكبر، وربما ضغطًا على الأسعار.\n\nالتقرير يصدر مع مراجعة لأرقام سابقة، وقد تكون المراجعة أهم من الرقم الجديد.",
      "Jobs reports measure the strength of the labour market. More jobs mean more income and spending, and perhaps pressure on prices.\n\nThe report comes with revisions of earlier figures, and a revision can matter more than the new number.",
    ],
    example: [
      "رقم أعلى من المتوقع مع خفض الشهر السابق: إشارتان متعارضتان.",
      "A figure above forecast with last month cut: two signals that disagree.",
    ],
    exercise: ["ما الفرق بين الفعلي والمراجع في آخر تقرير؟", "In the last report, how do the actual and the revised figures differ?"],
    related: ["NFP"],
  },
  {
    slug: "supply-demand",
    kind: "economy",
    topic: "economy",
    minutes: 5,
    title: ["العرض والطلب", "Supply and demand"],
    summary: ["القانون الذي يقف خلف كل حركة سعر.", "The rule behind every price move."],
    body: [
      "إذا زاد الطلب والعرض ثابت ارتفع السعر حتى يتوازنا، والعكس. في الأسواق المالية العرض والطلب أوامر بيع وشراء عند كل مستوى.",
      "If demand rises while supply stays the same, price rises until they balance, and the reverse. In financial markets, supply and demand are sell and buy orders at each level.",
    ],
    example: ["نقص إنتاج النفط مع طلب ثابت يرفع سعره.", "Less oil produced with the same demand lifts its price."],
    exercise: ["أعطِ مثالًا من حياتك اليومية.", "Give an example from daily life."],
  },
  ...(
    [
      [
        "g-markets",
        "الأسواق والوسطاء",
        "Markets and brokers",
        "من يقف بينك وبين السوق، وما الذي تفحصه في أي وسيط: الترخيص، التكاليف، فصل الأموال.",
        "Who stands between you and the market, and what to check in any broker: licence, costs, segregated funds.",
        "markets",
      ],
      [
        "g-products",
        "المنتجات المالية",
        "Financial products",
        "الفرق بين امتلاك الأصل والعقود والخيارات والصناديق، وما يعنيه كل منها للمخاطرة.",
        "Owning an asset against contracts, options and funds, and what each means for risk.",
        "markets",
      ],
      [
        "g-technical",
        "التحليل الفني",
        "Technical analysis",
        "قراءة السعر نفسه: هيكل، مستويات، نماذج، ومؤشرات. ما تقيسه وما لا تقيسه.",
        "Reading price itself: structure, levels, patterns and indicators. What they measure and what they do not.",
        "analysis",
      ],
      [
        "g-fundamental",
        "التحليل الأساسي",
        "Fundamental analysis",
        "الاقتصاد والأخبار والسياسة النقدية، ولماذا قد يخالف السعر الخبر.",
        "The economy, news and monetary policy, and why price may go against the news.",
        "analysis",
      ],
      [
        "g-risk",
        "إدارة المخاطر",
        "Risk management",
        "الحجم، الوقف، الحد اليومي، والتراجع. الموضوع الذي يسبق كل ما عداه.",
        "Size, stop, daily limit and drawdown. The subject that comes before all others.",
        "risk",
      ],
      [
        "g-sessions",
        "الجلسات والوقت",
        "Sessions and time",
        "متى يكون السوق نشطًا، وكيف يغيّر التوقيت الصيفي المواعيد.",
        "When the market is active, and how summer time moves the hours.",
        "time",
      ],
      [
        "g-strategy",
        "بناء استراتيجية واختبارها",
        "Building and testing a strategy",
        "من فكرة إلى قواعد قابلة للقياس إلى اختبار خارج العينة.",
        "From an idea to measurable rules to an out-of-sample test.",
        "lab",
      ],
      [
        "g-mind",
        "الانضباط والنفسية",
        "Discipline and mindset",
        "كيف تؤثر الخسائر المتتالية والتعب في القرار، وما الذي يحميك.",
        "How losses in a row and tiredness affect decisions, and what protects you.",
        "mind",
      ],
    ] as const
  ).map(([slug, ar, en, sar, sen, topic]): Draft => ({
    slug,
    kind: "guide",
    topic,
    minutes: 5,
    title: [ar, en],
    summary: [sar, sen],
    body: [
      `${sar}\n\n## ابدأ من هنا\nافتح الدروس المرتبطة في «ابدأ من الصفر»، ثم طبّق في المختبر أو الحساب التجريبي.`,
      `${sen}\n\n## Start here\nOpen the related lessons in “From zero”, then practise in the lab or on a demo account.`,
    ],
  })),
  ...(
    [
      [
        "s-riba",
        "الربا ورسوم التبييت",
        "Riba and overnight fees",
        "ما هو رسم التبييت، ومتى يظهر في العقد، والأسئلة التي تُعرض على المختص.",
      ],
      ["s-qabd", "القبض والملكية", "Possession and ownership", "الفرق بين تملك الأصل والتعرض لسعره، وما يُسأل عنه في كل عقد."],
      ["s-leverage", "الرافعة المالية", "Leverage", "كيف تعمل الرافعة في العقود المختلفة، ونقاط البحث فيها."],
      ["s-gharar", "الغرر والمشتقات", "Uncertainty and derivatives", "مفهوم الغرر وعلاقته بخصائص العقود المشتقة."],
      ["s-metals", "الذهب والفضة", "Gold and silver", "خصوصية تبادل المعدنين في الفقه، والأسئلة المرتبطة بالتداول الإلكتروني."],
    ] as const
  ).map(([slug, ar, en, sar]): Draft => ({
    slug,
    kind: "sharia",
    topic: "sharia",
    minutes: 0,
    title: [ar, en],
    summary: [sar, ""],
    body: ["", ""],
  })),
];
