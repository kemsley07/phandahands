/* PhandaHands settings. Every value marked [EDIT] can be changed here. */
window.PH_CONFIG = {
  siteUrl: "https://phandahands.co.za",            // [EDIT]
  whatsapp: "27000000000",                          // [EDIT] business WhatsApp number, international format, no + or spaces
  whatsappDisplay: "+27 00 000 0000",               // [EDIT] how the number is shown on the site
  email: "phandahands@gmail.com",                   // [EDIT]
  web3formsKey: "a451431f-c97b-4603-a2ef-1fab5898a443",                // [EDIT] Web3Forms access key (create it for phandahands@gmail.com at web3forms.com). Form emails go to that address.
  confirmHours: 2,                                  // [EDIT] how fast you reply to booking requests (hours)

  // Pricing works like SweepSouth: PhandaHands sets one flat price. Workers do not set their own rates.
  // Price of a visit = base + perHour x hours (see each service below), plus a weekend extra on Sat/Sun.
  pricing: {
    serviceFee: 35,                                  // [EDIT] once-off bookings only. Weekly / every-2-weeks bookings pay no service fee.
    weekend: { Sat: 20, Sun: 25 },                   // [EDIT] extra per visit on weekends
    weeklyDiscounts: [{ minDays: 3, pct: 15 }, { minDays: 5, pct: 25 }], // [EDIT] weekly bookings: 3-4 days a week 15% off, 5+ days 25% off
    workerPayPct: 70,                                // [EDIT] share of the booking price paid to the worker. Transport sponsorship is paid to them in full on top.
    minHours: 3,                                     // [EDIT] shortest booking
    maxHours: 10                                     // [EDIT] longest single visit
  },
  fees: { directHireRelease: 350 },                  // [EDIT] once-off direct hire release fee
  plus: { monthly: 99, minRating: 4.5 },            // [EDIT] PhandaHands Plus: one month for R99 (PLUS_FEE in wrangler.jsonc charges it). Members unlock 5-star workers (rated minRating or more, PLUS_MIN_RATING) free and can show only them.
  featured: { monthly: 49 },                         // [EDIT] Featured worker listing
  referral: { customerDiscount: 30, workerCredit: 50 }, // [EDIT] referral rewards
  loyaltyEvery: 5,                                   // [EDIT] every Nth service fee is free
  transport: { perDay: 50 },                        // [EDIT] optional transport sponsorship, per working day, paid in full to the worker
  hoursPerDay: 8,                                    // [EDIT]

  durations: [                                       // [EDIT] used on the business quote form
    { id: "half", label: "Half day (4 hrs)", hours: 4, days: 1 },
    { id: "full", label: "Full day (8 hrs)", hours: 8, days: 1 },
    { id: "week", label: "5-day week (8 hrs a day)", hours: 8, days: 5 }
  ],

  homeSizes: [                                       // [EDIT] cleaning only: suggested hours by home size
    { id: "small", label: "Small home: 1-2 bedrooms", hours: 4 },
    { id: "medium", label: "Medium home: 3-4 bedrooms", hours: 5.5 },
    { id: "large", label: "Large home: 5+ bedrooms", hours: 7 }
  ],
  extras: [                                          // [EDIT] cleaning only: extra tasks, each adds hours
    { id: "fridge", label: "Inside fridge", hours: 0.5 },
    { id: "oven", label: "Inside oven", hours: 0.5 },
    { id: "cabinets", label: "Inside cabinets", hours: 0.5 },
    { id: "windows", label: "Interior windows", hours: 0.5 },
    { id: "walls", label: "Interior walls", hours: 0.5 },
    { id: "plants", label: "Water plants", hours: 0 },
    { id: "ironing", label: "Ironing", hours: 1 },
    { id: "laundry", label: "Laundry", hours: 1 },
    { id: "flatlet", label: "Small flatlet", hours: 1.5 }
  ],

  services: [                                        // [EDIT] id, label, price: [base R, R per hour], default hours
    { id: "cleaning", label: "Home cleaning", price: [150, 44], hours: 4, home: true },
    { id: "office", label: "Office cleaning", price: [150, 44], hours: 4 },
    { id: "gardening", label: "Gardening", price: [150, 44], hours: 4 },
    { id: "labour", label: "General labour", price: [150, 44], hours: 8 },
    { id: "moving", label: "Moving help", price: [150, 50], hours: 4 },
    { id: "painting", label: "Painting", price: [180, 55], hours: 8 },
    { id: "handyman", label: "Handyperson and repairs", price: [200, 60], hours: 4 },
    { id: "promoter", label: "Promoter", price: [150, 50], hours: 8, businessOnly: true }, // businessOnly: business quote form only
    // Long-term placements through /care.html (fees in "care" below). Extra checks: police clearance, and first aid for nannies.
    { id: "housekeeper", label: "Full-time housekeeper", care: true },
    { id: "nanny", label: "Nanny", care: true, carer: true },
    // Trades: once-off quote jobs through /quote.html. The tradesperson charges a call-out fee, sees the job, then quotes.
    { id: "plumbing", label: "Plumber", trade: true },
    { id: "electrical", label: "Electrician", trade: true },
    { id: "carpentry", label: "Carpenter and cupboards", trade: true },
    { id: "building", label: "Builder and renovations", trade: true },
    { id: "tiling", label: "Tiler", trade: true },
    { id: "roofing", label: "Roofer and waterproofing", trade: true },
    { id: "appliance", label: "Appliance repairs", trade: true }
  ],

  // Long-term placements: housekeepers and nannies (works like SweepSouth Placements). Elderly care is left out.
  // Step 1: the family pays the initiation fee to start. Step 2, once they choose a candidate:
  //   private placement: a once-off placement fee per role, then the family employs the candidate directly (off PhandaHands), or
  //   subscription: R99 a month, the family sets a daily rate (at least the minimum), 100% of it goes to the candidate, paid through PhandaHands.
  care: {
    initiationFee: 399,                              // [EDIT] non-refundable, starts the search and vetting
    placementFees: { housekeeper: 1249, nanny: 2249 }, // [EDIT] private placement fee per role
    subscriptionMonthly: 99,                         // [EDIT] subscription fee per month
    minDailyRate: { housekeeper: 300, nanny: 400 },  // [EDIT] lowest daily rate a family can set on subscription
    replacementDays: 90,                             // [EDIT] private placement: one free replacement round if the candidate leaves within this many days
    replacementInterviews: 5,                        // [EDIT] interviews in that replacement round
    replacementNoticeDays: 7,                        // [EDIT] family must ask within this many days of the candidate leaving
    nonCircumventionMonths: 12,                      // [EDIT] hiring an introduced candidate privately within this time costs the placement fee
    arrangements: ["Live-out, full time (Mon-Fri)", "Live-in", "Part time (some days a week)", "After school only", "Nights or weekends"] // [EDIT]
  },

  // Once-off quote jobs for bigger work: burst pipe, new cupboards, a leaking roof.
  // PhandaHands adds feePct % to the tradesperson's call-out fee and to their final quote. The client pays it on top; the tradesperson gets their full amounts.
  quotes: {
    feePct: 2,                                       // [EDIT]
    urgency: [                                       // [EDIT]
      { id: "emergency", label: "Emergency: today if possible" },
      { id: "week", label: "This week" },
      { id: "month", label: "In the next month" },
      { id: "flexible", label: "Flexible, just getting quotes" }
    ]
  },

  regions: [                                         // [EDIT] launch areas
    { name: "Durban", suburbs: ["Umhlanga", "Durban North", "Morningside", "Berea", "Glenwood", "Westville", "Pinetown", "Hillcrest", "Kloof", "Ballito", "Amanzimtoti"] },
    { name: "Pietermaritzburg", suburbs: ["PMB Central", "Scottsville", "Hilton", "Montrose", "Wembley", "Lincoln Meade", "Howick"] },
    { name: "South Coast", suburbs: ["Scottburgh", "Pennington", "Hibberdene", "Port Shepstone", "Shelly Beach", "Margate", "Ramsgate"] }
  ],

  languages: ["English", "isiZulu", "isiXhosa", "Afrikaans", "Sesotho"], // [EDIT]

  areaPages: [                                       // [EDIT] suburb x service landing pages
    { slug: "cleaners-umhlanga", label: "Cleaners in Umhlanga" },
    { slug: "cleaners-durban-north", label: "Cleaners in Durban North" },
    { slug: "cleaners-westville", label: "Cleaners in Westville" },
    { slug: "cleaners-ballito", label: "Cleaners in Ballito" },
    { slug: "cleaners-pietermaritzburg", label: "Cleaners in Pietermaritzburg" },
    { slug: "cleaners-hilton", label: "Cleaners in Hilton" },
    { slug: "painters-durban-north", label: "Painters in Durban North" },
    { slug: "painters-pietermaritzburg", label: "Painters in Pietermaritzburg" },
    { slug: "gardeners-hillcrest", label: "Gardeners in Hillcrest" },
    { slug: "gardeners-pietermaritzburg", label: "Gardeners in Pietermaritzburg" },
    { slug: "handyman-umhlanga", label: "Handyperson in Umhlanga" },
    { slug: "handyman-margate", label: "Handyperson in Margate" }
  ],

  // Contact unlock: clients pay this once per worker to see the worker's name and phone number. The amount actually charged
  // is UNLOCK_FEE in wrangler.jsonc (keep both the same). careWorkers: false keeps nannies and housekeepers on placements.
  unlock: { fee: 50, careWorkers: false },          // [EDIT]

  payment: {
    provider: "Ozow",                                // payments go through Ozow (instant EFT). Keys are set in Cloudflare, see README.
    payPage: "/pay.html"
  }
};
