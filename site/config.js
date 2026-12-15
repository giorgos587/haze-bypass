/* Storefront configuration.
   Every line of visitor-facing text here is transcribed from the operator's
   own Discord posts (Gucci Solutions / HAZE, 11-05-2026 and 12-03-2026).
   Nothing is written for the page.

   An empty value is UNSET: the block it belongs to is hidden on the page and
   a one-line warning is written to the browser console instead. Nothing that
   mentions this file is ever printed where a visitor can read it. */

window.STORE_CONFIG = {
  // --- identity ---------------------------------------------------------
  product: "HAZE BYPASS",
  vendor: "HAZE BYPASS",

  // Hero line. From the About post.
  tagline: "A private project focused on reliability, performance and security.",

  // --- hero headline ----------------------------------------------------
  // Two lines, the second carrying a highlighted tail. Leave `lead` empty
  // and the old single-word hero comes back.
  headline: {
    lead: "Your bypass,",
    rest: "built and set up",
    accent: "by hand."
  },

  // --- trust strip ------------------------------------------------------
  // Four cells under the hero. An empty list hides the strip.
  // Write only what is true: a number you cannot back up is a lie printed
  // in 24px, and the first buyer who counts will catch it.
  trust: [
    { value: "Setup", label: "included with every plan" },
    { value: "Direct", label: "delivery over chat" },
    { value: "Private", label: "access, not open to all" },
    { value: "Updates", label: "for the lifetime plans" }
  ],

  // --- promo tiles ------------------------------------------------------
  // Three short cards under the strip. An empty list hides the row.
  tiles: [
    { title: "Christmas drop", text: "Holiday pricing while the countdown runs.", tag: "SEASON" },
    { title: "Setup on call", text: "Pick an hour at checkout and I walk you through it.", tag: "SETUP" },
    { title: "Private build", text: "Limited slots, stronger bypass, more options.", tag: "PRIVATE" }
  ],

  // --- games and Haze Coins ---------------------------------------------
  // Coins are counters inside this site: they are won and spent here and
  // nothing turns them back into euros. The server decides every balance;
  // these lines only say how the section reads.
  coins: {
    // What a coin is called where the word is printed. The balance itself
    // never shows it: the strip prints the number alone, in the lettering
    // of the artwork.
    name: "Haze Coins",
    short: "HC",

    // Written above and under the balance on the strip. Both start empty
    // on purpose: write your own line and it appears, leave it and the
    // strip stays the number and nothing else.
    label: "",
    note: "",

    // The picture beside the balance. Empty hides the strip.
    art: "media/coins-art.webp"
  },

  games: {
    enabled: true,
    title: "HAZE CASINO",
    lead: "Played with Haze Coins. Every board is committed before the first pick and the seed is shown when the round ends.",

    // The category row above the cards. The first one is selected.
    categories: [
      { id: "all", label: "All" },
      { id: "originals", label: "Originals" }
    ],

    // What a mines tile shows once it is opened. Empty falls back to the
    // plain marks the board drew before.
    tiles: {
      safe: "media/tile-safe.webp",
      mine: "media/tile-mine.png"
    },

    list: [
      {
        id: "mines",
        name: "Mines",
        category: "originals",
        tag: "ORIGINAL",
        art: "media/mines-art.webp",
        lead: "Open tiles, keep clear of the mines, cash out whenever you like."
      },
      {
        id: "slots",
        name: "Fruits",
        category: "originals",
        tag: "FRUITS",
        art: "media/fruits-art.webp",
        lead: "Three reels, one line. Three of a kind pays and nothing else does."
      },
      {
        id: "crash",
        name: "Jet",
        category: "originals",
        tag: "LIVE",
        art: "",
        lead: "It doubles every ten seconds and busts without warning. Take it before it goes."
      },
      {
        id: "chicken",
        name: "Chicken",
        category: "originals",
        tag: "ROAD",
        art: "",
        lead: "Cross one lane at a time. Every lane pays more than the last, and one of them ends it."
      },
      {
        id: "ice",
        name: "Ice fishing",
        category: "originals",
        tag: "ICE",
        art: "",
        lead: "Twelve holes in the ice. Every fish multiplies the line; the pike takes it."
      },
      {
        id: "tower",
        name: "Dragon tower",
        category: "originals",
        tag: "CLIMB",
        art: "",
        lead: "Nine floors, one tile each. Eggs carry you up, skulls end the climb."
      },
      {
        id: "blackjack",
        name: "Blackjack",
        category: "originals",
        tag: "CARDS",
        art: "",
        lead: "Six decks, dealer stands on all 17s, blackjack pays 3:2."
      },
      {
        id: "flip",
        name: "Coin flip",
        category: "originals",
        tag: "COIN",
        art: "",
        lead: "Heads or tails, one call, one answer."
      }
    ]
  },
  // --- shop strip -------------------------------------------------------
  // The band above the plans. The cheapest price and the biggest cut are
  // computed from the plans themselves, so they can never drift from what
  // the cards actually say. These two are yours; empty hides the cell.
  shopStrip: {
    delivery: "On call",
    support: "Discord"
  },

  // --- recent purchase notice -------------------------------------------
  // Shows real orders only, read from the server, never a name.
  // false switches it off entirely.
  recent: true,

  // [unset] game name in the top strip. Empty hides that item.
  target: "",

  // [unset] build string. Empty hides that item.
  targetBuild: "",

  // --- brand art --------------------------------------------------------
  // Files live in site/assets/. Empty falls back to text, never to a
  // broken image.
  brand: {
    mark: "",                         // assets/mark.webp — H mark in the header
    wordmark: "",                     // assets/logo.png — lockup in the hero
    heroBackdrop: "assets/hero.jpg"   // smoke plate behind the hero
  },

  // --- links ------------------------------------------------------------
  discord: "https://discord.gg/cUXrqYmNb3",

  // [unset] direct ticket or DM URL. Empty falls back to the invite above.
  support: "",

  // --- status -----------------------------------------------------------
  // "undetected", "updating", "down", or "" to hide the item entirely.
  status: "",

  // [unset] date the status line was last touched, written how you want it read.
  statusUpdated: "",

  // --- holiday layer ----------------------------------------------------
  // enabled:false returns the page to its plain state in one edit.
  holiday: {
    enabled: true,
    snow: true,
    snowDensity: 44,

    // Στολίδια. Το καθένα σβήνει μόνο του με false.
    lights: true,          // γιρλάντα με λαμπάκια κάτω από το header
    drift: true,           // χιόνι καθισμένο στο κάτω μέρος του hero
    frost: true,           // παγωνιά στις γωνίες της σελίδας
    baubles: true,         // μπάλες κρεμασμένες από το header
    caps: true,            // χιόνι καθισμένο πάνω στις κάρτες
    tree: true,            // δεντράκι στη γωνία του hero

    countdownTo: "2026-12-25T00:00:00",
    countdownLabel: "until Christmas",

    // [unset] headline empty hides the whole band.
    promo: {
      headline: "",
      note: "",
      code: ""
    }
  },

  // --- pricing ----------------------------------------------------------
  // priceBefore is the struck-through old price. Empty unless a plan is
  // actually discounted right now.
  currency: "€",

  planGroups: [
    {
      id: "public",
      label: "Public",
      plans: [
        {
          id: "public-lifetime",
          key: "lifetime",            // must match a plan in server/config.js
          name: "Lifetime",
          price: "40",
          priceBefore: "",            // set it and the card shows the cut
          note: "one-time",
          badge: "MOST TAKEN",        // ribbon on the art panel, empty hides it
          art: "media/haze-banner.png", // empty draws the plan name instead
          dealEnds: "",               // "2026-12-25T23:59:00" runs a countdown
          features: ["All future updates", "Setup included"]
        },
        {
          id: "public-month",
          key: "month",               // must match a plan in server/config.js
          name: "1 Month",
          price: "20",
          priceBefore: "",
          note: "30 days full access",
          badge: "",
          art: "media/haze-banner.png",
          dealEnds: "",
          features: ["Setup included"]
        }
      ]
    },
    {
      id: "private",
      label: "Private",
      blurb: "Lifetime only. Limited slots.",
      plans: [
        {
          id: "private-lifetime",
          key: "private",             // must match a plan in server/config.js
          name: "Lifetime",
          price: "60",
          priceBefore: "",
          note: "one-time",
          badge: "LIMITED SLOTS",
          art: "media/haze-banner-wide.png",
          dealEnds: "",
          features: [
            "All future updates",
            "More unique options",
            "Stronger bypass",
            "Setup included"
          ]
        }
      ]
    }
  ],

  // --- about ------------------------------------------------------------
  // Verbatim from the About post.
  about: {
    title: "About",
    body: [
      "HAZE BYPASS is a private project focused on delivering a high-quality experience with reliability, performance, and security as our main priorities.",
      "Built through dedication and continuous development, HAZE BYPASS has grown exclusively through trust, reputation.",
      "Access is not granted to everyone. Entry is based on reputation and trust within the community.",
      "This strict approach allows HAZE BYPASS to maintain a clean, professional environment while reducing leaks, abuse, and unnecessary issues."
    ]
  },

  // --- admin entry ------------------------------------------------------
  // The button top right of the header that opens your panel.
  //
  // It appears only for a signed-in Discord account whose id is listed in
  // ADMIN_DISCORD_IDS on the server, and the server refuses the panel's
  // data to anyone else — so this is a real door now, not a hidden one.
  admin: {
    enabled: true,
    label: "Admin",
    url: "admin.html"
  },

  // --- booking ----------------------------------------------------------
  // The setup window a buyer picks before paying. Nothing is reserved by
  // the page: it builds a line for them to send you, and you confirm it.
  booking: {
    enabled: true,
    title: "Setup times",

    // The clock every time on this page is written in. Change this and the
    // "today" calculation follows it — the page does not use the visitor's
    // own clock to decide which slots have passed.
    timezone: "Europe/Athens",
    timezoneLabel: "Athens time",

    // Monday to Friday. start and end are the EARLIEST and the LATEST
    // start time. An end lower than the start means it runs past midnight.
    weekday: { start: "14:00", end: "01:00" },

    // Saturday and Sunday.
    weekend: { start: "12:00", end: "02:00" },

    // Which days count as weekend. 0 = Sunday, 6 = Saturday.
    weekendDays: [0, 6],

    // Minutes between one slot and the next.
    slotMinutes: 60,

    // How many days forward the date list runs, today included.
    daysAhead: 14,

    // A slot closer than this to right now is not offered.
    leadMinutes: 60,

    // Printed under the picker. This is the honest part: say it plainly.
    note: "Picking a time here does not reserve it. Send the line below and it is confirmed once I reply."
  },

  // --- vouches ----------------------------------------------------------
  // EMPTY ON PURPOSE. Paste real vouches from your Discord, one object each.
  // Nothing here was written for you: a made-up review is a fabricated
  // record, and the first buyer who asks for the message will find nothing.
  //
  // While the list is empty the whole section and its menu link are removed
  // from the page — no empty frame, no placeholder.
  //
  // Shape, every field optional except text:
  //   {
  //     text: "ran it all weekend, zero issues",   // their words, as posted
  //     name: "user#0000",                         // or a display name
  //     plan: "Lifetime",                          // which plan they bought
  //     date: "11-20-2026",                        // when they posted it
  //     link: ""                                   // message link, if public
  //   }
  vouchesTitle: "Vouches",
  vouches: [],

  // --- payment ----------------------------------------------------------
  // Verbatim from the Payment Methods post.
  payments: {
    headline: "Fast, simple, no hassle.",
    accepted: [
      { name: "PayPal", note: "instant, buyer-side familiar" },
      { name: "Paysafecard", note: "no account needed, pay with a code" }
    ],
    steps: [
      "DM me the plan you want",
      "Pick your method",
      "Pay, get set up, start running"
    ]
  },

  // --- terms ------------------------------------------------------------
  // Verbatim from the Terms of Service post.
  tosIntro: "By purchasing or using our products, you agree to the following:",
  tos: [
    ["No Refunds", "All sales are final. No refunds or chargebacks under any circumstances."],
    ["Payments", "Follow payment instructions carefully. Incorrect payments are the buyer's responsibility."],
    ["License", "One license = one user. Sharing, reselling, transferring, or distributing licenses is strictly prohibited."],
    ["Security", "Reverse engineering, cracking, modifying, bypassing protections, or exposing/leaking our software or injection methods is strictly forbidden and will result in a permanent blacklist."],
    ["Detection Risk", "We are not responsible for game bans, account restrictions, HWID bans, crashes, or any other consequences resulting from the use of our software. No refunds will be issued for detections or bans."],
    ["Fraud", "We reserve the right to deny service, cancel orders, or withhold products if fraudulent or suspicious activity is detected."],
    ["Conduct", "Respect staff. Spam, excessive messaging, or mass pinging may result in removal from our services."],
    ["Service", "We may update, modify, suspend, or discontinue any product or service at any time without prior notice."],
    ["Disclaimer", "Our software is provided \"AS IS\" with no guarantees or warranties. Users are responsible for complying with all applicable laws and third-party Terms of Service."]
  ],
  tosOutro: "By purchasing or using our products, you acknowledge and agree to these Terms of Service. Violating any of these terms may result in immediate termination of your license without refund.",

  // --- media ------------------------------------------------------------
  // Files under site/media/. A file that is not there is skipped silently;
  // if none of them load, the whole section is removed from the page.
  gallery: [
    { src: "media/menu.png", caption: "" },
    { src: "media/ingame.png", caption: "" },
    { src: "media/setup.png", caption: "" }
  ]
};
