// AgreedLink Assistant knowledge base (server + client share this file).
// HONESTY RULE — this is the rule the chatbot must never break:
// approval + deposit in one link, the live revision counter, the
// WhatsApp-native change flow and verified proof (OTP/timestamp/hash) are
// being built/tested, NOT live. Never tell a customer they are live.
// A balance-payment checkout does not exist yet either.
// Prices are naira only: Trial ₦0 (3 agreements total, ever), Pro ₦14,000/mo,
// Premium ₦36,000/mo, ₦2,500 per agreement, Paystack card only.

export type KnowledgeEntry = { id: string; keywords: string[]; answer: string };

export const ASSISTANT_OPENING =
  "Hello! Welcome to AgreedLink. I'm your AI support assistant. How can I help you today?";

export const QUICK_QUESTIONS = [
  'What is AgreedLink?',
  'How do I create an agreement?',
  'How does customer approval work?',
  'How can I collect a deposit?',
  'How do I request a change?',
  'How much does it cost?',
  'How do I create an account?'
] as const;

export const KNOWLEDGE: KnowledgeEntry[] = [
  {
    id: 'what',
    keywords: ['what is agreedlink', 'what is this', 'about agreedlink', 'who is agreedlink for'],
    answer:
      'AgreedLink helps freelancers and small businesses put work in writing, send one link, get client approval recorded with a name and time, and keep the price and deadline in one place.'
  },
  {
    id: 'create',
    keywords: ['create an agreement', 'create agreement', 'new agreement', 'start an agreement'],
    answer:
      'From your dashboard, choose Create agreement. Add the work, deliverables, price, deposit terms, responsibilities and deadline, then save. Share the link with your client — your client needs no account.'
  },
  {
    id: 'approval',
    keywords: ['approval', 'approve', 'customer approve', 'client approve', 'how does approval'],
    answer:
      'Share the agreement link. Your client reviews the work, price and deadline, then approves, asks for a change, or declines. The decision and time are saved in the agreement history.'
  },
  {
    id: 'deposit',
    keywords: ['deposit', 'collect a deposit', 'pay deposit', '50%'],
    answer:
      'State the deposit clearly in the agreement, for example 50% before work starts. Approve + 50% deposit payment in one link is being built and tested, so I can\'t promise it\'s live on your account yet. For the latest status, message us on WhatsApp: +234 802 986 4569.'
  },
  {
    id: 'change',
    keywords: ['change', 'request a change', 'revision', 'extra work', 'update price'],
    answer:
      'Open the agreement, describe the extra work, and add any new cost or deadline. The other side approves or rejects it, and approved changes are kept in the version history. The priced revision counter is being tested — ask support if you need it today.'
  },
  {
    id: 'pricing',
    keywords: ['price', 'cost', 'how much', 'plan', 'subscription', 'pro', 'premium', 'trial'],
    answer:
      'Trial is ₦0 for your first 3 agreements in total, ever. After that, ₦2,500 per agreement, Pro ₦14,000 per month, or Premium ₦36,000 per month. Card payments go through Paystack and are charged in naira. International cards pay the same naira amount and the cardholder\'s bank converts it.'
  },
  {
    id: 'account',
    keywords: ['create an account', 'sign up', 'register', 'account'],
    answer:
      'Choose Get Started. Enter your full name, email and password, accept the Terms of Service and Privacy Policy, then complete the short onboarding: your role, business and currency.'
  },
  {
    id: 'login',
    keywords: ['log in', 'login', 'password', 'forgot', 'reset password', 'can\'t log in'],
    answer:
      'Use Log in with your email and password. If you forgot your password, choose "Forgot your password?" on the log-in page and we will send a reset link to your email.'
  },
  {
    id: 'balance',
    keywords: ['balance', 'outstanding', 'remaining payment', 'pay balance'],
    answer:
      'A balance-payment checkout is not available yet — confirm balance payments with your client directly for now.'
  },
  {
    id: 'cancel',
    keywords: ['cancel', 'delete agreement'],
    answer:
      'You can cancel an agreement from its page before the work is completed. The agreement stays in your history. If a deposit was paid outside AgreedLink, agree any refund directly with your client.'
  },
  {
    id: 'legal',
    keywords: ['legal', 'enforceable', 'signature', 'lawyer', 'legally'],
    answer:
      'AgreedLink is not a law firm and does not give legal advice. It records the name your customer typed and the time of the decision, but it does not verify identity, and an approval may not be legally enforceable everywhere. For legal advice, speak to a qualified lawyer.'
  },
  {
    id: 'contact',
    keywords: ['contact', 'support', 'human', 'talk to', 'help', 'whatsapp', 'email'],
    answer:
      'Message us on WhatsApp: +234 802 986 4569. You can also send a message through the contact form and you will get a reference number.'
  }
];

export const ASSISTANT_FALLBACK =
  "I don't have a certain answer for that yet, and I don't want to guess. I can connect you to human support on WhatsApp (+234 802 986 4569), or create a support ticket — tap “Talk to a human” below.";

export function findKnowledgeAnswer(message: string): string | null {
  const text = message.toLowerCase();
  let best: KnowledgeEntry | null = null;
  let bestScore = 0;
  for (const entry of KNOWLEDGE) {
    let score = 0;
    for (const keyword of entry.keywords) {
      if (text.includes(keyword)) score += keyword.split(' ').length + 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return bestScore > 0 && best ? best.answer : null;
}
