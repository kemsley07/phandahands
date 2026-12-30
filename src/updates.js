/*
 * "Last update" banner on /admin.html. Add a new entry at the TOP each time the site changes.
 * The banner shows the newest entry, with the date and time Cloudflare deployed the site (falls back to "date" below).
 */
export const UPDATES = [
  {
    date: "2026-12-30",
    title: "R50 contact unlock, chat, team admin tools and worker photos",
    summary: [
      "Clients browse and search workers, then pay R50 (Paystack) to unlock a worker's name and number.",
      "Chat in the client and worker dashboards, plus a chat with the PhandaHands team (Messages tab here).",
      "Client dashboard tabs: Unlocked Contacts, Review Worker, Hired Full Time, Messages.",
      "Admin: second admin via the Team card, a notepad for each admin, this banner, Booking site users card.",
      "Admin: Money in and Bookings completed cards, and Message all registered workers (Messages tab).",
      "Worker sign-up asks for a profile photo, and consent to share their number with paying clients."
    ]
  },
  {
    date: "2026-12-21",
    title: "Nannies, housekeepers and quote jobs",
    summary: ["Placement requests, trade quote jobs, individual or business sign-up."]
  },
  {
    date: "2026-12-20",
    title: "Sign-in, ID and CV uploads, admin dashboard",
    summary: ["Email and Google sign-in, private ID and CV uploads, the first version of this dashboard."]
  }
];
