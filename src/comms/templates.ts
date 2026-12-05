/**
 * Ready-made emails for the admin email tool. Added once (by key) the first
 * time templates are listed; the team can edit them, or add their own.
 * {{firstName}}, {{name}}, {{company}} and {{email}} are filled in per person.
 */
export interface BuiltInTemplate {
  key: string; name: string; purpose: string; kind: 'MARKETING' | 'NOTICE';
  subject: string; preheader: string; heading: string; body: string; ctaLabel?: string; ctaUrl?: string;
}

export const PURPOSES = ['Welcome', 'Verification', 'Announcement', 'Listings', 'Invitation', 'Re-engagement', 'Offer', 'Event', 'Service notice', 'Other'] as const;

export const BUILT_IN: BuiltInTemplate[] = [
  {
    key: 'welcome', name: 'Welcome to e-resi', purpose: 'Welcome', kind: 'MARKETING',
    subject: 'Welcome to e-resi, {{firstName}}', preheader: 'Here’s how to make the most of it.',
    heading: 'Welcome, {{firstName}}',
    body: 'We’re glad you’re here. e-resi lets you walk through homes before you visit them, in film, 3D and VR.\n\nA few things to try first:\n- Save the homes you like, and we’ll tell you when something changes\n- Book a viewing, in person or on a video call\n- Chat with the developer or agent straight from the listing',
    ctaLabel: 'Start exploring', ctaUrl: 'https://e-resi.com/properties',
  },
  {
    key: 'finish-verification', name: 'Finish your verification', purpose: 'Verification', kind: 'NOTICE',
    subject: '{{firstName}}, one step left before you can list', preheader: 'Send your papers and we’ll check them within a working day.',
    heading: 'You’re nearly there',
    body: 'Hi {{firstName}},\n\nYour account is set up, but we still need to check your papers before your listings can go live. It takes a few minutes, and we usually reply within a working day.',
    ctaLabel: 'Finish verification', ctaUrl: 'https://e-resi.com/login',
  },
  {
    key: 'feature-launch', name: 'New feature', purpose: 'Announcement', kind: 'MARKETING',
    subject: 'New on e-resi: [feature name]', preheader: 'Something we think you’ll like.',
    heading: 'Something new for you',
    body: 'Hi {{firstName}},\n\nWe’ve just launched **[feature name]**. [One sentence on what it does and why it helps.]\n\n- [What you can do with it]\n- [Another thing]\n- [One more]',
    ctaLabel: 'Try it now', ctaUrl: 'https://e-resi.com',
  },
  {
    key: 'new-listings', name: 'New homes this week', purpose: 'Listings', kind: 'MARKETING',
    subject: 'New homes on e-resi this week', preheader: 'Fresh developments and rentals, with tours.',
    heading: 'Fresh this week',
    body: 'Hi {{firstName}},\n\nHere’s what just arrived on e-resi:\n- **[Development name]**, [area], from [price]\n- **[Development name]**, [area], from [price]\n- **[Rental name]**, [area], [rent] a month\n\nEvery one has photos, and many have tours you can walk through from your phone.',
    ctaLabel: 'See the new homes', ctaUrl: 'https://e-resi.com/properties',
  },
  {
    key: 'invite-developer', name: 'Invite a developer to list', purpose: 'Invitation', kind: 'MARKETING',
    subject: 'Show {{company}} to buyers before it’s built', preheader: 'Tours, your own website and every buyer in one place.',
    heading: 'Sell off-plan, with buyers who’ve already walked through',
    body: 'Hi {{firstName}},\n\nWe’d love to have {{company}} on e-resi. Buyers here walk through developments in 3D and VR, chat with you directly and reserve homes, even from abroad.\n\n- Your own website for each development\n- Every enquiry and viewing in one place\n- No share of any sale: buyers pay you directly',
    ctaLabel: 'List your development', ctaUrl: 'https://e-resi.com/list-development',
  },
  {
    key: 'invite-agent', name: 'Invite an agent to join', purpose: 'Invitation', kind: 'MARKETING',
    subject: '{{firstName}}, your own property website is waiting', preheader: 'Join free and bring your clients.',
    heading: 'Come and sell with us',
    body: 'Hi {{firstName}},\n\nAgents on e-resi get their own website, reels that lead to their listings, and every client from their link marked as theirs.\n\nJoining is free.',
    ctaLabel: 'Join as an agent', ctaUrl: 'https://e-resi.com/for-agents',
  },
  {
    key: 'we-miss-you', name: 'We haven’t seen you in a while', purpose: 'Re-engagement', kind: 'MARKETING',
    subject: 'A lot has changed since your last visit', preheader: 'New homes, new tours, same easy search.',
    heading: 'It’s been a while, {{firstName}}',
    body: 'Since you last looked, new developments and rentals have arrived, and many now have tours you can walk through from your sofa.\n\nYour saved homes are still there.',
    ctaLabel: 'Take a look', ctaUrl: 'https://e-resi.com/properties',
  },
  {
    key: 'offer', name: 'Special offer', purpose: 'Offer', kind: 'MARKETING',
    subject: '[Offer] for {{company}}, until [date]', preheader: 'A limited offer for e-resi partners.',
    heading: '[Offer headline]',
    body: 'Hi {{firstName}},\n\nUntil **[date]**, [what the offer is, in one sentence].\n\n[How to claim it, in one sentence.]',
    ctaLabel: 'Claim the offer', ctaUrl: 'https://e-resi.com/pricing',
  },
  {
    key: 'event', name: 'Event or webinar invite', purpose: 'Event', kind: 'MARKETING',
    subject: 'You’re invited: [event name], [date]', preheader: 'Save your seat.',
    heading: 'Join us on [date]',
    body: 'Hi {{firstName}},\n\nWe’re hosting **[event name]** on [date] at [time], [place or online].\n\n- [What they’ll learn or see]\n- [Who is speaking]\n\nSeats are limited.',
    ctaLabel: 'Save my seat', ctaUrl: 'https://e-resi.com',
  },
  {
    key: 'terms-update', name: 'Terms or privacy update', purpose: 'Service notice', kind: 'NOTICE',
    subject: 'We’ve updated our [terms / privacy policy]', preheader: 'What changed, in plain words.',
    heading: 'An update to our [terms / privacy policy]',
    body: 'Hi {{firstName}},\n\nWe’ve updated our [terms / privacy policy], effective [date]. The main changes:\n- [Change one]\n- [Change two]\n\nYou don’t need to do anything. If you keep using e-resi after [date], the new version applies.',
    ctaLabel: 'Read the update', ctaUrl: 'https://e-resi.com/terms',
  },
  {
    key: 'maintenance', name: 'Planned maintenance', purpose: 'Service notice', kind: 'NOTICE',
    subject: 'e-resi will be briefly offline on [date]', preheader: 'Planned work, [start] to [end].',
    heading: 'A short break on [date]',
    body: 'Hi {{firstName}},\n\nWe’ll be improving e-resi on **[date] from [start] to [end] EAT**. The site may be unavailable during that time.\n\nNothing you’ve saved will be affected.',
  },
];
