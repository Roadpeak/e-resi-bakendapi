/**
 * The advisor's ready-made answers (the "data room"), used when it answers
 * without AI. Admins add and edit answers in Admin → Advisor → Answers; these
 * are added once by key and can be put back. Figures match guide.ts and were
 * checked in December 2026.
 */
export interface BuiltInAnswer { key: string; question: string; keywords: string[]; answer: string }

export const BUILT_IN_ANSWERS: BuiltInAnswer[] = [
  {
    key: 'buying-steps', question: 'What are the steps to buy property in Kenya?',
    keywords: ['how to buy', 'buying process', 'steps', 'purchase process', 'buy a house', 'buy an apartment', 'kununua nyumba'],
    answer: `Buying a home in Kenya usually goes like this:

1. **Budget** for the price plus roughly 6–10% for stamp duty, legal fees and registration. If you need a mortgage, get a lender's pre-approval first.
2. **Shortlist and view.** On e-resi, take the 3D tour, then book a viewing from the listing.
3. **Check before paying:** an official land search, the seller's ID and KRA PIN, rates and rent clearances, and approvals for new buildings. Use your own advocate (lawyer).
4. **Sign the sale agreement** and pay the deposit (often around 10%), ideally held by an advocate.
5. **Complete:** pay the balance or the bank pays; you get the title, transfer and clearances.
6. **Pay stamp duty and register** the transfer at the Lands Registry (Ardhisasa for Nairobi).`,
  },
  {
    key: 'due-diligence', question: 'What should I check before buying property or land?',
    keywords: ['due diligence', 'before buying', 'check', 'verify', 'search', 'official search', 'title deed', 'fake title', 'scam', 'fraud', 'ardhisasa', 'land search'],
    answer: `Before you pay anything:

- **Official search** at the Lands Registry or on Ardhisasa: shows the real owner and any loans or cautions on the property.
- **Seller's identity:** ID and KRA PIN; for a company, a CR12 showing its directors.
- **Land rates clearance** (county) and **land rent clearance** (Ministry of Lands, for leaseholds).
- **Consents:** Land Control Board consent for agricultural land.
- **Approvals** for new buildings: county approval, NEMA and NCA registration.
- **Visit the site**, and for land have a surveyor confirm the beacons.
- **Pay only** to an advocate's client account or the seller's verified company account, never to an agent's personal account.

Always use your own advocate, not one chosen by the seller.`,
  },
  {
    key: 'stamp-duty', question: 'How much is stamp duty in Kenya?',
    keywords: ['stamp duty', 'stamp', 'transfer tax', 'tax when buying', 'duty'],
    answer: `Stamp duty is paid by the buyer on the property's value (as of late 2026):

- **4%** within a municipality or city, such as Nairobi or Mombasa.
- **2%** outside municipalities (rural land).
- **First-time buyers** of homes under the government's Affordable Housing scheme are exempt.

Example: a KES 10M apartment in Nairobi attracts about KES 400,000 in stamp duty. Your advocate or KRA can confirm the exact figure after the government valuation.`,
  },
  {
    key: 'extra-costs', question: 'What does buying a home cost on top of the price?',
    keywords: ['extra costs', 'additional costs', 'on top of the price', 'closing costs', 'legal fees', 'lawyer fees', 'advocate fees', 'fees', 'hidden costs', 'how much more'],
    answer: `On top of the price, budget roughly **6–10%**:

- **Stamp duty:** 4% in towns and cities, 2% in rural areas.
- **Legal fees:** set by the advocates' scale, often about 1–2% plus VAT. Ask for a written quote.
- **Valuation, search and registration fees:** smaller amounts.
- **With a mortgage:** the bank's arrangement and valuation fees, and insurance.
- **Moving in:** service charge deposit, utilities and furnishing.

Figures as of late 2026; confirm them with your advocate.`,
  },
  {
    key: 'capital-gains', question: 'How much is capital gains tax when selling property?',
    keywords: ['capital gains', 'cgt', 'selling property tax', 'tax when selling', 'sell my house'],
    answer: `When you sell, **capital gains tax is 15% of the net gain** (the sale price minus what you paid and allowed costs). It has been 15% since January 2023 and is paid by the seller when the transfer is registered.

Some transfers are exempt, such as certain transfers between spouses or on inheritance. Check your case with KRA or a tax adviser.`,
  },
  {
    key: 'rental-tax', question: 'How is rental income taxed in Kenya?',
    keywords: ['rental income tax', 'rental tax', 'landlord tax', 'mri', 'monthly rental income', 'tax on rent', 'erits'],
    answer: `For landlords living in Kenya with residential property (as of late 2026):

- **7.5% of the gross rent**, with no deductions, filed monthly on iTax.
- Applies to yearly residential rent between **KES 288,000 and KES 15 million**; below KES 288,000 a year is exempt.
- Landlords living abroad are taxed differently (30% withholding). Commercial rent goes through normal income tax.

KRA published draft new rental income rules in 2026, so check kra.go.ke for the latest.`,
  },
  {
    key: 'mortgage-basics', question: 'How do mortgages work in Kenya?',
    keywords: ['mortgage', 'home loan', 'house loan', 'loan', 'finance', 'financing', 'bank loan', 'mkopo', 'borrow'],
    answer: `A mortgage lets a bank, SACCO or mortgage lender pay most of the price while you repay monthly, usually over up to 20–25 years. The lender holds a charge on the title until you finish paying.

- **Deposit:** often 10–20%; some lenders finance more for qualifying buyers.
- **Rates (late 2026):** the Central Bank Rate is 8.75%; the average mortgage rate was about 13.5% in 2025, with banks ranging from about 9% to over 20%. Many are variable.
- **Cheaper fixed-rate loans** for qualifying buyers come through KMRC-backed banks and SACCOs (see "KMRC loans").
- **What you'll need:** ID, KRA PIN, payslips or 6–12 months of bank statements, the sale agreement and title documents.
- **Tax relief:** interest on one home is deductible up to KES 360,000 a year.

Compare at least three lenders by their full cost, on the Kenya Bankers Association cost-of-credit portal.`,
  },
  {
    key: 'mortgage-monthly', question: 'How much would my monthly mortgage payment be?',
    keywords: ['monthly payment', 'pay monthly', 'per month', 'monthly', 'repayment', 'repayments', 'how much per month', 'afford', 'affordability', 'can i afford', 'mortgage calculator', 'installment', 'loan of'],
    answer: `As a rough guide, for a **KES 5 million** loan over 20 years:

- At **13%**: about **KES 58,600** a month.
- At **9.5%** (a KMRC-backed rate): about **KES 46,600** a month.

Each extra KES 1M borrowed adds roughly a fifth to those amounts. Many lenders keep repayments to about a third to a half of your net income. The lender's written quote is what counts.`,
  },
  {
    key: 'kmrc', question: 'What are KMRC affordable mortgages?',
    keywords: ['kmrc', 'kenya mortgage refinance', 'affordable mortgage', 'fixed rate mortgage', 'cheap mortgage', 'single digit'],
    answer: `The **Kenya Mortgage Refinance Company (KMRC)** funds banks and SACCOs so they can offer fixed, single-digit mortgage rates (lenders have advertised about 9.5–9.9%).

As of 2025–2026 reports: monthly income up to about **KES 200,000**, loans up to about **KES 10.5 million** for homes worth up to about **KES 15 million**, over up to 25 years. You apply through a participating bank or SACCO, not KMRC itself. Confirm the current limits with the lender.`,
  },
  {
    key: 'boma-yangu', question: 'How does the Affordable Housing Programme (Boma Yangu) work?',
    keywords: ['boma yangu', 'affordable housing', 'government housing', 'ahp', 'tenant purchase', 'housing levy'],
    answer: `Under the **Affordable Housing Programme**:

1. Register free on **bomayangu.go.ke** (with your eCitizen account) or dial ***832#**.
2. Choose a unit and save towards its deposit. Reports in 2026 say the deposit fell from 10% to 5%, but some official pages still say 10%, so check the portal.
3. Buy with a mortgage or **tenant purchase** (paying in instalments).

Allocation isn't automatic. Never pay anyone who promises you a special allocation.`,
  },
  {
    key: 'foreigners', question: 'Can foreigners buy property in Kenya?',
    keywords: ['foreigner', 'foreign', 'non citizen', 'expat', 'international buyer', 'not kenyan', 'leasehold 99', 'article 65'],
    answer: `Yes, with limits. Under the Constitution (Article 65), non-citizens, and companies with any foreign shareholder, can hold land only on **leasehold of up to 99 years**; a longer lease is treated as 99 years. Agricultural land is generally not open to non-citizens.

Foreigners commonly buy apartments and houses on leasehold. Check how many years are left on the lease, and use a Kenyan advocate.`,
  },
  {
    key: 'diaspora', question: 'How can I buy property in Kenya from abroad?',
    keywords: ['diaspora', 'from abroad', 'living abroad', 'overseas', 'remotely', 'outside kenya', 'power of attorney'],
    answer: `Kenyans abroad keep full rights as citizens. To buy safely from abroad:

- Use your **own advocate** in Kenya, and a properly drawn **power of attorney** if someone must sign for you.
- Look around first with e-resi's 3D and video tours, then ask for a live video viewing.
- Do the official search and checks before paying.
- **Never send money** to relatives' or agents' personal accounts for a purchase; pay into an advocate's client account or the developer's verified company account.`,
  },
  {
    key: 'off-plan', question: 'Is it safe to buy off-plan property?',
    keywords: ['off plan', 'off-plan', 'offplan', 'under construction', 'buying before completion', 'developer delay', 'escrow'],
    answer: `Off-plan homes are usually cheaper and you pay in stages, but there are risks: delays, design changes, or a stalled project. Kenya has no specific off-plan law or mandatory escrow, so protection depends on your contract.

- Check the developer's **finished projects** and approvals (county, NEMA, NCA), and who owns the land.
- Ask for **payments linked to construction stages**, ideally into a project or escrow account.
- Get a clear **completion date, delay penalties and a refund clause** in the agreement.
- On e-resi, follow **construction updates** on the development's page.`,
  },
  {
    key: 'sectional-title', question: 'What is a sectional title?',
    keywords: ['sectional title', 'sectional properties act', 'apartment title', 'title for apartment', 'lease conversion', 'mother title'],
    answer: `Under the **Sectional Properties Act 2020**, each apartment can have its own title (a "sectional unit"). Older apartments were sold on long leases that were meant to be converted by 28 December 2022, but conversion has been slow and many buildings haven't finished.

When buying an apartment, ask whether the building has a **registered sectional plan** and whether your unit will get **its own sectional title**. If you paid stamp duty on the original lease, you don't pay it again on conversion.`,
  },
  {
    key: 'freehold-leasehold', question: 'What is the difference between freehold and leasehold?',
    keywords: ['freehold', 'leasehold', 'title types', 'land rent', 'lease term'],
    answer: `- **Freehold:** you own the land outright, with no time limit.
- **Leasehold:** you own it for a set term (for example 99 years). Public leases pay a yearly land rent to the government.

Apartments are usually leasehold or sectional titles. Always check how many years are left on a lease before buying.`,
  },
  {
    key: 'renting', question: 'What should I know before renting a house?',
    keywords: ['renting', 'rent a house', 'tenant', 'deposit for rent', 'tenancy', 'lease agreement', 'landlord', 'kukodisha', 'nyumba ya kukodi'],
    answer: `Before you rent:

- **Deposit:** usually one to two months' rent, sometimes plus water and power deposits. Rent is paid monthly in advance.
- **Get a written tenancy agreement** covering rent increases, notice, repairs, service charge and how the deposit is returned.
- **View it first**, and pay only to the landlord's or agent's verified account. Ask for receipts.

On e-resi every rental shows the monthly rent upfront, and you can message the agent or book a viewing from the listing.`,
  },
  {
    key: 'investing', question: 'Is property a good investment in Kenya?',
    keywords: ['invest', 'investment', 'investor', 'returns', 'roi', 'yield', 'buy to let', 'rental yield', 'best investment', 'profit'],
    answer: `Common ways people invest in Kenyan property:

- **Buy-to-let apartments** for rental income.
- **Off-plan** for possible growth by completion.
- **Land** for long-term growth (no income meanwhile).
- **REITs** for smaller amounts through the stock exchange.

Weigh tenant demand in the area, service charge, empty months, the 7.5% rental income tax, maintenance and how easily you could sell. Areas near new roads, railways and big employers have tended to attract demand, but past growth doesn't guarantee future returns. This is general information, so speak to a licensed financial adviser about your situation.`,
  },
  {
    key: 'sez', question: 'What are Special Economic Zones in Kenya?',
    keywords: ['special economic zone', 'sez', 'tatu city', 'konza', 'dongo kundu', 'naivasha sez', 'economic zones'],
    answer: `**Special Economic Zones** are areas with tax incentives for licensed businesses, run by the Special Economic Zones Authority. About 36–38 have been gazetted. State-owned ones include **Naivasha**, **Dongo Kundu** (Mombasa) and **Konza Technopolis**; private ones include **Tatu City** (Kiambu) and Vipingo.

The incentives (lower corporate tax, VAT and duty exemptions) are for businesses in the zone, not home buyers. For buyers they matter because jobs and new infrastructure can raise housing demand nearby.`,
  },
  {
    key: 'where-to-live', question: 'What are the best places to live in Nairobi?',
    keywords: ['best areas', 'best place to live', 'where to live', 'good neighbourhood', 'which area', 'best neighbourhood', 'safe area', 'family area', 'best place to buy'],
    answer: `It depends on what you want:

- **Lively, central, good for renting out:** Westlands, Kilimani.
- **Quieter, family-friendly:** Kileleshwa, Lavington, Parklands.
- **Upmarket and leafy:** Riverside, Runda, Muthaiga, Spring Valley.
- **Space and large plots:** Karen, Langata.
- **More affordable, longer commute:** Ruaka, Ruiru, Syokimau, Kitengela, Ongata Rongai.
- **Planned city:** Tatu City in Ruiru.

Tell me an area and a budget and I'll show you what's on e-resi there, or see the area guides at /neighbourhoods.`,
  },
  {
    key: 'dos-donts', question: 'What are the dos and don\'ts when buying property?',
    keywords: ['dos and donts', 'tips', 'advice', 'mistakes', 'avoid', 'warning', 'red flags'],
    answer: `**Do**
- Use your own advocate and do the official search yourself.
- Visit the property, the area, and for off-plan the developer's finished projects.
- Get everything in writing and keep every receipt.
- Compare at least three mortgage offers by their full cost.

**Don't**
- Pay cash, pay into personal accounts, or pay before the checks are done.
- Trust a title photo on WhatsApp as proof of ownership.
- Rely on verbal promises about completion, title deeds or returns.
- Buy land without a surveyor confirming the beacons.`,
  },
  {
    key: 'service-charge', question: 'What is a service charge?',
    keywords: ['service charge', 'management fee', 'management company', 'maintenance fee', 'hoa'],
    answer: `A **service charge** is what apartment owners pay (monthly or quarterly) for the building's shared costs: security, cleaning, lifts, gardens, the pool and repairs. It's run by a management company or residents' association.

Before buying, ask how much it is, what it covers, whether there are arrears, and how the building is managed.`,
  },
  {
    key: 'eresi-what', question: 'What is e-resi and what can I do here?',
    keywords: ['what is e-resi', 'eresi', 'about e-resi', 'how does e-resi work', 'features', 'how to use'],
    answer: `e-resi is a Kenyan property platform where you can:

- **Browse** homes for sale (/properties) and to rent (/rent), with filters and a map.
- **Look around** with 3D, VR and video tours, and watch **reels** of homes.
- **Save** homes and get told when something changes.
- **Ask and book:** send an enquiry, chat, or book a viewing from any listing.
- **Find agents** (/agents) and **developers** (/developers); verified ones have a blue check.
- **Read area guides** (/neighbourhoods).`,
  },
  {
    key: 'eresi-viewing', question: 'How do I book a viewing on e-resi?',
    keywords: ['book a viewing', 'viewing', 'visit', 'site visit', 'see the house', 'appointment', 'tour'],
    answer: `Open the listing and press **Book a viewing**, then pick a time that suits you. You can also take the 3D or video tour first, send an enquiry, or chat with the team or agent from the same page. You'll see your viewings in your account.`,
  },
  {
    key: 'eresi-list', question: 'How do I list my property on e-resi?',
    keywords: ['list my property', 'list property', 'sell my house', 'advertise', 'post a listing', 'add listing', 'agent sign up', 'developer sign up', 'join e-resi', 'pricing'],
    answer: `- **Agents:** start at /for-agents to create your profile, get verified and list homes and rentals.
- **Developers:** start at /for-developers to list developments with tours, units and payment plans.
- **Prices** are at /pricing.

Each listing gets its own page with photos, tours, reels, enquiries, chat and viewing bookings. For help, use the help chat or /contact.`,
  },
  {
    key: 'eresi-verified', question: 'What does the blue check mean on e-resi?',
    keywords: ['verified', 'blue check', 'blue tick', 'trust', 'is this agent real', 'legit', 'genuine'],
    answer: `The **blue check** means e-resi has checked that agent or developer's documents (company registration or ID). It's a good sign, but still do your own checks before paying: an official land search, and payments only through an advocate or a verified company account.`,
  },
  {
    key: 'eresi-agent-contact', question: 'How do I contact an agent on e-resi?',
    keywords: ['contact agent', 'agent phone', 'call agent', 'agent number', 'whatsapp agent', 'reach agent'],
    answer: `Open the agent's profile or one of their listings. You can send an enquiry or chat right away. To see their phone or WhatsApp number, leave your own number first so they can reach you too.`,
  },
  {
    key: 'eresi-services', question: 'Does e-resi offer photography and 3D tours?',
    keywords: ['photography', 'photos', 'drone', 'video', '3d tour', 'matterport', 'virtual tour', 'services', 'production'],
    answer: `Yes. See **/services** for photography, video, drone, 3D and VR tours and more. You ask for a quote, the team prices it, and you pay by M-Pesa or card. Agents and developers can also request them from their dashboard.`,
  },
  {
    key: 'tours-explained', question: 'How do 3D, cinematic and VR tours work?',
    keywords: ['3d tour', 'vr tour', 'virtual reality', 'cinematic', 'virtual tour', '360', 'walkthrough', 'how do tours work', 'headset', 'digital twin'],
    answer: `e-resi has three kinds of tour, and many listings have more than one:

- **Cinematic tour:** a filmed walk through the home or development, like a short film. Press play and watch.
- **3D tour:** a model of the space you move through yourself, room by room, on a phone or computer. Tap where you want to go, or switch to the floor-plan view.
- **VR tour:** the same space at full scale in a VR headset, or in 360° on your phone by turning it around you.

Off-plan homes can show a 3D or film version of the finished unit before it is built. You can also book a **live guided tour**: the agent or developer walks you through on a video call and answers questions as you go.`,
  },
  {
    key: 'production-request', question: 'How do I order photos, film, drone or a 3D tour?',
    keywords: ['production', 'order photos', 'photographer', 'videographer', 'drone shoot', 'book a shoot', 'request tour', '3d scan', 'cgi', 'render', 'film my property', 'services quote'],
    answer: `Order production from **/services**, or from **Services** in your agent or developer dashboard:

1. Pick what you need: photography, film, drone, 3D scanning, VR capture or CGI.
2. Tell us about the property and when the site can be visited.
3. The team sends a **quote first**. Once you accept it and pay the invoice (M-Pesa or card), the shoot is scheduled.
4. The finished media goes straight onto your listing, and good work is showcased on e-resi.

You keep ownership of your brand and property; e-resi may show the media on the platform.`,
  },
  {
    key: 'sell-faster', question: 'How can I sell or let my listings faster on e-resi?',
    keywords: ['sell faster', 'sell more', 'more leads', 'more enquiries', 'more views', 'discoverable', 'visibility', 'get found', 'marketing tips', 'grow sales', 'boost', 'nobody is enquiring', 'no leads'],
    answer: `What moves listings fastest on e-resi:

1. **Post reels and tag the listing.** Reels are where most buyers browse; a tagged reel sends them straight to the home.
2. **Add a tour.** Cinematic, 3D or VR tours let diaspora and busy buyers decide without travelling.
3. **Complete every detail:** unit types with prices, floor plans, a clear area description, amenities and the completion date. Filters only find what you fill in.
4. **Great photos first.** A strong hero image and 15+ bright photos; order a shoot from /services if needed.
5. **Get verified** so your blue check shows; buyers trust it.
6. **Reply fast.** Answer chats and enquiries within the hour, and offer live guided tours.
7. **Share your own link.** Developers: assign agents, each gets a personal tracked link. Agents: share your website and listing links on WhatsApp and social media.
8. **Post construction updates** on off-plan projects; progress builds confidence.

Your dashboard shows views, leads and enquiries per listing, so you can see what works.`,
  },
  {
    key: 'agent-links', question: 'How do developer and agent partnerships work?',
    keywords: ['partner', 'partnership', 'assign agent', 'agent link', 'ref link', 'referral link', 'many agents', 'multiple agents', 'track agents', 'agent performance'],
    answer: `A developer can assign **several agents to one listing**. As soon as an agent is assigned, e-resi makes a **personal link** to the listing for them.

- Buyers who arrive through an agent's link reach **that agent**: their chats, calls and enquiries go to them, and the listing shows them as the contact.
- The developer sees each agent's **visits, leads and enquiries** side by side, so they know who is really selling.
- Commission and terms are agreed between the developer and the agent; e-resi takes no commission.`,
  },
  {
    key: 'reels-how', question: 'How do reels work on e-resi?',
    keywords: ['reels', 'reel', 'short video', 'post a reel', 'tag listing', 'video feed', 'tiktok'],
    answer: `Reels are short property videos in a feed at **/reels**.

- **Buyers and tenants** scroll them and narrow the feed with filters (sale or rent, area, price, bedrooms). Each reel is tagged with its listing, so one tap opens the home to enquire, book a viewing or reserve.
- **Agents and developers** post reels from their dashboard and tag the listing they show. People can like and comment, and you are told when they do.`,
  },
  {
    key: 'agent-website', question: 'Can agents get their own website?',
    keywords: ['agent website', 'my website', 'own website', 'domain', 'custom domain', 'template', 'personal site', 'website for agents'],
    answer: `Yes. Every agent can publish a **website of their own** from the dashboard:

- Pick a **template** (some premium ones are a one-time unlock).
- Use a free **e-resi address** or connect **your own domain**.
- Your e-resi **listings and reels appear on it automatically**, together with your story, services and contacts.
- Share it with clients; enquiries from it come to you.

Each development can also have a website of its own.`,
  },
  {
    key: 'terms-summary', question: 'What are e-resi’s terms in short?',
    keywords: ['terms', 'terms of service', 'terms and conditions', 'rules', 'agreement', 'commission', 'liability', 'reservation', 'is e-resi an agent'],
    answer: `The terms in short (full text at **/terms**):

- e-resi provides the tools; it is **not a party** to any sale or lease and is not an estate agent. Payments for units, deposits and rent go **directly between you and the seller or landlord**, never through e-resi.
- **No commission** is taken on sales or lettings. Optional paid features (listing fees, agent fees, premium templates, domains, production) show their price before you commit.
- Developers and agents are **verified** before they are listed, and must keep listings accurate.
- **Reserving** a unit holds it for the period shown; it is not a contract of sale.
- The Property Advisor gives **general information**, not legal or financial advice.
- Kenyan law applies.`,
  },
  {
    key: 'privacy-summary', question: 'How does e-resi use my data?',
    keywords: ['privacy', 'my data', 'personal data', 'data protection', 'who sees my number', 'delete my data', 'gdpr', 'dpa', 'cookies'],
    answer: `In short (full policy at **/privacy**), under Kenya's Data Protection Act:

- Your details go to a developer, agent or owner **only when you contact them** (enquiry, viewing, chat, reservation, or leaving your number to see theirs).
- Page visits are counted to show listings their interest; **individual records are seen only by e-resi admins**, and data is **never sold** or used for advertising.
- Passwords are hashed; card numbers are never stored (payments run through Paystack and Safaricom).
- Advisor questions are processed by Anthropic, which does not train on them. Don't share ID or bank numbers in chat.
- You can ask to see, correct or delete your data at any time.`,
  },
  {
    key: 'renting-on-eresi', question: 'How do I rent a home through e-resi?',
    keywords: ['how to rent', 'renting process', 'find a rental', 'rent a house', 'rent an apartment', 'tenant', 'viewing rental', 'deposit rent'],
    answer: `To rent through e-resi:

1. Browse **/rent** or ask me, e.g. "2-bedroom in Kileleshwa under 120K".
2. Watch the tour, then **book a viewing** or chat with the agent or landlord from the listing.
3. Agree terms with them directly: rent, deposit (often one to two months), lease length and who pays service charge.
4. Read the lease before paying, pay only to the landlord's or agency's official account, and keep receipts.

Tell me where you work and what matters to you, and I can suggest the best areas first.`,
  },
  {
    key: 'smart-journey', question: 'Can you help me choose where to live?',
    keywords: ['where should i live', 'where to live', 'best area', 'which area', 'help me choose', 'relocating', 'moving to nairobi', 'close to work', 'recommend an area'],
    answer: `Yes. Tell me **where you'll work or study**, your **budget**, whether you'll **buy or rent**, and what matters most (security, short commute, schools, quiet, social life, roads and lighting, amenities). I'll score the neighbourhoods for you, show the live homes that fit in each, and suggest the best agent or developer to help there.

For example: "I start a job in Westlands, budget KES 120K a month, I want somewhere safe and quiet."`,
  },
];
