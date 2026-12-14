/* PhandaHands settings. Every value marked [EDIT] can be changed here. */
window.PH_CONFIG = {
  siteUrl: "https://phandahands.co.za",            // [EDIT]
  whatsapp: "27000000000",                          // [EDIT] business WhatsApp number, international format, no + or spaces
  whatsappDisplay: "+27 00 000 0000",               // [EDIT] how the number is shown on the site
  email: "phandahands@gmail.com",                   // [EDIT]
  web3formsKey: "a451431f-c97b-4603-a2ef-1fab5898a443",                // [EDIT] Web3Forms access key (create it for phandahands@gmail.com at web3forms.com). Form emails go to that address.
  confirmHours: 2,                                  // [EDIT] how fast you reply to booking requests (hours)

  fees: {
    halfDay: 39,          // [EDIT] booking fee, 4 hours
    fullDay: 49,          // [EDIT] booking fee, 8 hours
    week: 149,            // [EDIT] booking fee, 5-day week
    recurring: 29,        // [EDIT] booking fee per visit on weekly / every-2-weeks bookings
    businessPct: 10,      // [EDIT] business booking fee, % of job value
    businessMin: 99,      // [EDIT] minimum business booking fee
    directHireRelease: 350 // [EDIT] once-off direct hire release fee
  },
  plus: { monthly: 99, includedBookings: 4 },        // [EDIT] PhandaHands Plus
  featured: { monthly: 49 },                         // [EDIT] Featured worker listing
  referral: { customerDiscount: 30, workerCredit: 50 }, // [EDIT] referral rewards
  loyaltyEvery: 5,                                   // [EDIT] every Nth booking fee is free
  transport: { perDay: 50 },                        // [EDIT] optional transport sponsorship, per working day, paid in full to the worker
  minHours: 4,                                       // [EDIT] minimum booking length
  hoursPerDay: 8,                                    // [EDIT]

  durations: [                                       // [EDIT]
    { id: "half", label: "Half day (4 hrs)", hours: 4, fee: "halfDay" },
    { id: "full", label: "Full day (8 hrs)", hours: 8, fee: "fullDay" },
    { id: "week", label: "5-day week (8 hrs a day)", hours: 40, fee: "week" }
  ],

  services: [                                        // [EDIT] id, label, suggested hourly rate range (R)
    { id: "cleaning", label: "Home cleaning", rate: [40, 55] },
    { id: "office", label: "Office cleaning", rate: [40, 55] },
    { id: "gardening", label: "Gardening", rate: [40, 55] },
    { id: "labour", label: "General labour", rate: [40, 55] },
    { id: "moving", label: "Moving help", rate: [40, 55] },
    { id: "painting", label: "Painting", rate: [55, 75] },
    { id: "handyman", label: "Handyman", rate: [60, 90] },
    { id: "promoter", label: "Promoter", rate: [50, 70], businessOnly: true } // businessOnly: offered on the business form, not household bookings
  ],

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
    { slug: "handyman-umhlanga", label: "Handyman in Umhlanga" },
    { slug: "handyman-margate", label: "Handyman in Margate" }
  ],

  payment: {
    provider: "Ozow",                                // payments go through Ozow (instant EFT). Keys are set in Cloudflare, see README.
    payPage: "/pay.html"
  }
};
