// AgreedLink legal documents, version 1.0 — FIRST DRAFTS.
// These are proposed first drafts, NOT a legal opinion and NOT confirmation
// of compliance. Before public launch they must be reviewed by a qualified
// Ghanaian lawyer and privacy professional.
// Placeholders are marked [VERIFIED ...] and must be replaced with verified
// facts before publication. Nothing here invents a legal entity name, a
// registration number, a physical address, a Data Protection Commission
// registration number, a privacy officer, a certification or an approval.
// CONFLICT TO RESOLVE (see report): the drafts below are governed by Ghana
// law, as the legal brief asked, but the live product's first market is
// Nigeria with naira pricing. Do not change this silently — a lawyer must
// confirm the governing law and the Nigeria/Ghana position before launch.

export const LEGAL_VERSION = '1.0';
export const LEGAL_LAST_UPDATED = '16 December 2026';

export const LEGAL_DRAFT_WARNING =
  'First draft — Version 1.0. This document has not been reviewed by a lawyer. Bracketed items such as [VERIFIED LEGAL ENTITY NAME] are placeholders that must be verified before publication. Do not treat this as legal advice or as proof that AgreedLink is compliant, registered, certified or approved.';

export type LegalSection = { heading: string; body: string[] };
export type LegalDocument = { type: 'terms' | 'privacy' | 'cookies'; title: string; sections: LegalSection[] };

const PLACEHOLDER_NOTE =
  '[VERIFIED LEGAL ENTITY NAME] — placeholder. Replace with the verified legal name of the operating company before publication. Do not publish a guessed name.';

export const TERMS: LegalDocument = {
  type: 'terms',
  title: 'AgreedLink Terms of Service',
  sections: [
    {
      heading: '1. Introduction',
      body: [
        'Welcome to AgreedLink.',
        'AgreedLink is a digital platform created by JNectar to help freelancers, independent professionals and small businesses document service agreements, communicate approved terms, manage changes and maintain records of work-related and financial commitments.',
        'By accessing or using AgreedLink, you agree to these Terms of Service and our Privacy Policy. If you do not agree to these terms, do not create an account or use the services.',
        'AgreedLink may update these terms as the platform develops. Material changes will be communicated through the platform or another appropriate notification method.'
      ]
    },
    {
      heading: '2. Eligibility and Accounts',
      body: [
        'You must be legally capable of entering into the relevant agreement and have authority to act for any business or organization you represent.',
        'You must provide accurate information when creating an account. You are responsible for: maintaining the confidentiality of your login credentials; protecting access to your account; ensuring information submitted through your account is accurate; notifying us if you believe your account has been accessed without authorization; and ensuring that people acting for your organization have appropriate authority.',
        'You must not impersonate another person or organization.',
        'AgreedLink may restrict or suspend access where there is a reasonable security, fraud, legal or platform-integrity concern.'
      ]
    },
    {
      heading: '3. Description of the Service',
      body: [
        'AgreedLink provides digital tools that may include: agreement creation and management; agreement sharing; customer approval and rejection; electronic acceptance records; agreement version history; change requests; project and milestone tracking; deliverable and evidence records; payment obligations and financial records; customer communication and support; and other features introduced from time to time.',
        'Features may differ depending on the user\u2019s plan, region, account permissions and the current state of the platform. AgreedLink will describe available features through its website and application.',
        'Some features described on the website may still be being built or tested. AgreedLink does not promise that a feature described as in development is already available on your account.'
      ]
    },
    {
      heading: '4. AgreedLink Is Not a Law Firm',
      body: [
        'AgreedLink is a technology platform. It is not a law firm and does not provide legal representation.',
        'AI-generated content, agreement templates, explanations and suggestions are general assistance. They are not a substitute for professional legal advice.',
        'Users are responsible for reviewing their agreements and obtaining independent legal advice where appropriate.',
        'AgreedLink does not guarantee that an agreement, clause, electronic acceptance or document will be legally enforceable in every jurisdiction or circumstance.'
      ]
    },
    {
      heading: '5. Responsibilities of Agreement Parties',
      body: [
        'AgreedLink provides tools for parties to document their own commercial arrangements. The parties are responsible for: providing accurate agreement information; describing the work and deliverables clearly; agreeing on prices and payment terms; setting realistic deadlines; defining their responsibilities; reviewing proposed changes; obtaining the necessary approvals; and performing their contractual obligations.',
        'AgreedLink does not become a party to an agreement merely because the agreement is created or stored on the platform. The parties remain responsible for their own commercial relationship.'
      ]
    },
    {
      heading: '6. Electronic Acceptance and Agreement Records',
      body: [
        'AgreedLink may provide electronic acceptance mechanisms. These may record: the agreement version presented; the decision made; the name entered by the person responding; the date and time; and relevant technical and audit information.',
        'Users must not submit acceptance on behalf of another person without proper authority.',
        'A typed name, checkbox or button click must not automatically be represented as a legally qualified digital signature. The legal effect of an electronic acceptance depends on applicable law, the method used, the circumstances and the agreement between the parties.',
        'AgreedLink does not guarantee legal validity merely because a record exists on the platform.'
      ]
    },
    {
      heading: '7. Agreement Versions and Changes',
      body: [
        'AgreedLink may preserve previous agreement versions and activity records. A proposed change does not automatically become an approved contractual amendment.',
        'Where the platform supports change management: the proposing party submits the requested change; the other party reviews it; the parties may discuss or revise it; required parties approve or reject the proposal; and an approved change may be recorded as a new agreement version.',
        'Users are responsible for reviewing the complete proposed changes before approval. Previous versions and historical records may be retained for recordkeeping, security and dispute-resolution purposes.'
      ]
    },
    {
      heading: '8. Work, Deliverables and Evidence',
      body: [
        'AgreedLink may provide project, milestone and deliverable tracking tools. The platform records information submitted by users, including files, links, comments, submissions, approvals and related activity.',
        'AgreedLink does not independently verify the quality, originality, accuracy or completeness of every submitted deliverable.',
        'A record of repository activity, file submission or milestone progress does not automatically establish satisfactory completion of contractual work. Clients and service providers are responsible for reviewing deliverables and deciding whether they meet their agreed requirements.'
      ]
    },
    {
      heading: '9. Payments and Deposits',
      body: [
        'AgreedLink may provide tools to document payment terms, deposits, milestone obligations, outstanding balances and transaction records.',
        'AgreedLink is not a bank, escrow service or payment processor. Unless an expressly disclosed and authorized payment arrangement is introduced, AgreedLink does not independently receive, hold or safeguard customer funds.',
        'Where payment processing is offered through a third-party provider: the provider\u2019s applicable terms and privacy policy may also apply; payment processing is subject to the provider\u2019s conditions; users must provide accurate transaction information; payment status may depend on provider confirmation; and refunds, reversals and chargebacks may be subject to provider rules and applicable law.',
        'A user-entered payment record is not necessarily proof that funds were transferred. AgreedLink must distinguish between reported, pending and provider-confirmed payments.',
        'Subscription payments for AgreedLink plans are in naira: Trial ₦0 (3 agreements in total, ever), Pro ₦14,000 per month, Premium ₦36,000 per month, or ₦2,500 per agreement, paid by card through Paystack. A plan activates only after the payment is confirmed.'
      ]
    },
    {
      heading: '10. User Content and Documents',
      body: [
        'Users retain their rights in content they lawfully own or are authorized to submit.',
        'By submitting content to AgreedLink, you grant the platform a limited, non-exclusive permission to host, store, process, display and transmit that content as necessary to provide the requested service. This permission is not a transfer of ownership.',
        'You are responsible for ensuring that your submitted content does not: infringe another person\u2019s intellectual property; violate confidentiality obligations; contain unlawful material; breach applicable privacy laws; or misrepresent another person\u2019s identity or authority. Do not upload information that you do not have permission to share.'
      ]
    },
    {
      heading: '11. Acceptable Use',
      body: [
        'You must not: use AgreedLink for unlawful activities; submit false or misleading agreements; impersonate another person; attempt unauthorized access to another user\u2019s account; interfere with platform security; upload malicious files or harmful code; abuse customer approval links; manipulate payment or acceptance records; circumvent reasonable platform restrictions; or use the platform to harass or defraud others.',
        'AgreedLink may investigate suspected misuse and take proportionate action.'
      ]
    },
    {
      heading: '12. Subscription Plans and Fees',
      body: [
        'AgreedLink may offer paid subscriptions, usage-based services or other pricing arrangements. Current prices, limits, billing periods and included features will be described on the Pricing page or at the point of purchase.',
        'Where a subscription is introduced: the applicable price will be disclosed before purchase; the billing period will be explained; applicable renewal and cancellation terms will be disclosed; and taxes and payment-provider charges will be disclosed where applicable. Changes to prices will be communicated appropriately.',
        'A subscription cancellation does not automatically delete existing agreements or historical records. Access to certain features may change when a plan expires or is cancelled, subject to applicable terms and data-retention requirements.'
      ]
    },
    {
      heading: '13. Third-Party Services',
      body: [
        'AgreedLink may rely on third-party services for: hosting; authentication; database infrastructure; file storage; email delivery; AI processing; payment processing; and external integrations.',
        'Third-party services may have their own terms, availability limitations and privacy policies. AgreedLink is not responsible for independent third-party services beyond the responsibilities imposed by applicable law.'
      ]
    },
    {
      heading: '14. Availability and Service Changes',
      body: [
        'We aim to provide a reliable service, but uninterrupted availability cannot be guaranteed. Maintenance, security incidents, infrastructure failures, network issues and third-party outages may temporarily affect access.',
        'AgreedLink may improve, modify, suspend or discontinue features, subject to applicable legal obligations and reasonable notice where appropriate.'
      ]
    },
    {
      heading: '15. Suspension and Account Termination',
      body: [
        'You may stop using AgreedLink and request account closure through the available account settings or support channel.',
        'AgreedLink may restrict or suspend an account where reasonably necessary to address: security risks; fraud or suspected misuse; violations of these terms; legal requirements; or risks to other users or platform integrity. Where appropriate, users will receive notice and an opportunity to resolve the issue.',
        'Some records may be retained after account closure where necessary for legal obligations, security, dispute records, accounting or legitimate recordkeeping purposes.'
      ]
    },
    {
      heading: '16. Disputes Between Users',
      body: [
        'AgreedLink provides recordkeeping and communication tools. It is not automatically a mediator, arbitrator, court or legal representative for the parties.',
        'Users should first attempt to resolve disagreements directly or through an agreed independent process. Platform records may assist users in reviewing the history of an agreement, but AgreedLink does not guarantee that such records will resolve a dispute or determine who is legally correct.'
      ]
    },
    {
      heading: '17. Disclaimers and Limitation of Liability',
      body: [
        'To the extent permitted by applicable law, AgreedLink is provided on an as-available basis. We do not guarantee: that every agreement will be enforceable; that every user will perform their obligations; that every customer will pay; that every deliverable will meet expectations; that all submitted information is accurate; or that third-party services will remain available.',
        'Nothing in these terms excludes or limits liability where such exclusion or limitation is prohibited by law. Any other permitted limitation of liability must be reviewed and finalized by qualified legal counsel before publication.'
      ]
    },
    {
      heading: '18. Indemnity',
      body: [
        'To the extent permitted by applicable law, users may be responsible for losses, claims or expenses arising from their unlawful use of AgreedLink, infringement of third-party rights or material breach of these terms.',
        'This provision does not remove rights that cannot legally be excluded.'
      ]
    },
    {
      heading: '19. Changes to These Terms',
      body: [
        'We may update these Terms of Service when necessary. The current version and its effective date will be displayed on the Terms page.',
        'Where changes materially affect user rights or obligations, we will provide appropriate notice and request renewed acceptance where required. Previous versions will remain identifiable in our document history.'
      ]
    },
    {
      heading: '20. Governing Law',
      body: [
        'These Terms are intended to be governed by the laws of the Republic of Ghana, subject to mandatory laws and consumer protections that apply in other jurisdictions.',
        'Any dispute concerning these terms will be handled by the courts or other dispute-resolution mechanisms with appropriate jurisdiction, subject to applicable law.',
        'The final governing-law and jurisdiction wording must be approved by Ghanaian legal counsel. NOTE: the live product\u2019s first market is Nigeria with naira pricing — this Ghana-law position must be confirmed by a lawyer before public launch; do not treat it as settled.'
      ]
    },
    {
      heading: '21. Contact',
      body: [
        'For questions concerning these Terms of Service:',
        PLACEHOLDER_NOTE,
        'Platform: AgreedLink',
        'Website: [VERIFIED WEBSITE] — placeholder. Replace with the verified website before publication.',
        'Email: [VERIFIED SUPPORT EMAIL] — placeholder. No support email is confirmed. Do not publish a guessed address.',
        'Address: [VERIFIED BUSINESS ADDRESS] — placeholder. Replace with the verified business address before publication.',
        'Do not publish unverified contact details.'
      ]
    }
  ]
};

export const PRIVACY: LegalDocument = {
  type: 'privacy',
  title: 'AgreedLink Privacy Policy',
  sections: [
    {
      heading: '1. Introduction',
      body: [
        'Your privacy matters to us.',
        'This Privacy Policy explains how AgreedLink collects, uses, stores, shares and protects personal information when you visit our website, create an account, use our services or communicate with our support team.',
        'AgreedLink is designed to help individuals and businesses document agreements and manage their working relationships. This policy applies to personal information processed through the AgreedLink website, application, support services and related features.'
      ]
    },
    {
      heading: '2. Who Is Responsible for Your Information?',
      body: [
        'Data controller: [VERIFIED LEGAL ENTITY OR RESPONSIBLE DATA CONTROLLER NAME] — placeholder. Replace with the verified name before publication.',
        'Trading or product name: AgreedLink',
        'Business address: [VERIFIED ADDRESS] — placeholder.',
        'Privacy contact: [VERIFIED PRIVACY EMAIL] — placeholder. No privacy email is confirmed. Do not publish a guessed address.',
        'The responsible entity and contact information must be verified before publication.'
      ]
    },
    {
      heading: '3. Information We Collect',
      body: [
        'Account information: full name, email address, password authentication information handled through the authentication provider, profile photograph where uploaded, account preferences, time zone, and default currency.',
        'Business information: business or professional name, business type, industry, business contact information, and business website where provided.',
        'Agreement information: agreement titles, descriptions, parties, scope of work, deliverables, prices and payment terms, deadlines, responsibilities, terms and conditions, approval and rejection decisions, and agreement versions and activity history.',
        'Project information where available: project details, milestones, work submissions, deliverables, comments, change requests, approval records, and supporting files and links.',
        'Payment information where used: payment obligations, deposit amounts, payment records, transaction references, payment status, and provider confirmation information. AgreedLink should not collect or store full payment card credentials unless an explicitly authorized payment arrangement requires it.',
        'Technical information: IP address, browser type, device information, operating system, log information, session information, security events, access timestamps, and cookie and similar technology information.',
        'Support information: your name, email address, inquiry category, message content, support ticket information, and relevant conversation records.',
        'AI chatbot information: if you use the AgreedLink AI support assistant, we may process your messages and relevant conversation context to generate responses and provide support. Do not submit passwords, payment credentials or unnecessary sensitive personal information through the chatbot. Only the information needed to answer a support inquiry should be shared with an AI service provider.'
      ]
    },
    {
      heading: '4. How We Collect Information',
      body: [
        'Information may be collected: directly from you when you register; when you create or manage an agreement; when another party shares an agreement with you; when you approve or reject an agreement; when you submit work or request changes; when you submit payment records; when you contact customer support; automatically through platform usage and technical logs; and through authorized third-party integrations.',
        'If another user enters your information into an agreement, AgreedLink may process that information to provide the requested service and maintain the relevant agreement record.'
      ]
    },
    {
      heading: '5. Why We Use Your Information',
      body: [
        'We use personal information to: create and maintain user accounts; provide agreement-management services; share agreements with intended recipients; record approval and rejection decisions; maintain agreement versions and history; support project and milestone tracking; manage change requests; record payment obligations and transaction information; send service notifications; respond to support inquiries; maintain platform security; detect abuse and fraudulent activity; improve platform functionality; and meet applicable legal and regulatory obligations.',
        'We will not use personal information for unrelated purposes without an appropriate legal basis.'
      ]
    },
    {
      heading: '6. Legal Basis for Processing',
      body: [
        'Depending on the circumstances, we may process personal information where necessary: to provide a service or perform a contract; to comply with legal obligations; to protect legitimate interests, where permitted; with your consent, where consent is required; and to protect the rights and security of users and the platform.',
        'Where we rely on consent, you may withdraw it, subject to legal requirements and the consequences of withdrawing consent for a service that depends on that information.'
      ]
    },
    {
      heading: '7. Agreement Participants and Shared Information',
      body: [
        'AgreedLink is designed to allow parties to share agreement information with one another. If you create and share an agreement: the intended recipient may view the agreement information you share; the recipient may see the relevant business and contact details; the recipient may submit an approval, rejection or clarification; and agreement history may record relevant actions by both parties.',
        'You are responsible for ensuring that you have authority to share information about another person or business.',
        'Anyone who possesses a valid customer agreement link may be able to access the information permitted by that link. Treat shared links as confidential and use available revocation or replacement controls where provided.'
      ]
    },
    {
      heading: '8. AI and Automated Processing',
      body: [
        'AgreedLink may use AI services to assist with: customer support; agreement explanations; drafting assistance; summarizing information; and other clearly disclosed features.',
        'AI-generated content may be incomplete or inaccurate. AI does not replace professional legal advice.',
        'We do not intend to use AI as the sole basis for significant decisions about a person\u2019s legal rights or obligations without appropriate safeguards and a lawful basis.',
        'Where an external AI provider processes information, that provider may process relevant data under its applicable service terms and contractual arrangements. We will minimize information sent to AI providers and avoid sending confidential agreement contents unless necessary for the requested feature and appropriately protected.'
      ]
    },
    {
      heading: '9. Who We Share Information With',
      body: [
        'We may share information with authorized service providers that help us operate AgreedLink, including providers of: cloud hosting; authentication; database services; file storage; email delivery; AI processing; payment processing; security and monitoring; and technical integrations.',
        'We may also disclose information where required by law, necessary to protect users or the platform, or authorized by the relevant person.',
        'We do not sell personal information as a business model.',
        'Do not claim that a provider is integrated unless that integration is actually active. Maintain an up-to-date internal list of service providers and their data-processing roles.'
      ]
    },
    {
      heading: '10. International Data Transfers',
      body: [
        'Some service providers may process or store information outside Ghana. Where personal information is transferred internationally, we will take appropriate steps to ensure that the transfer and processing meet applicable data-protection requirements.',
        'The platform should maintain a record of hosting locations and relevant third-party processing arrangements.'
      ]
    },
    {
      heading: '11. Data Security',
      body: [
        'We use appropriate technical and organizational safeguards designed to protect personal information. These may include: authentication controls; access permissions; encryption in transit; appropriate encryption at rest; database access controls; Row Level Security; secure file storage; audit logging; backups; security monitoring; and access-token protection.',
        'No online system can guarantee absolute security. Users should protect their account credentials and avoid sharing confidential information through insecure channels.'
      ]
    },
    {
      heading: '12. Data Retention',
      body: [
        'We retain personal information only for as long as reasonably necessary for the purposes described in this policy, subject to applicable legal requirements.',
        'Retention periods may differ for: account information; agreement records; acceptance records; payment records; support inquiries; security logs; and legal and dispute records.',
        'Closing an account does not necessarily result in immediate deletion of every record. Some agreement and transaction records may need to be retained for legitimate recordkeeping, legal, security or dispute-resolution purposes. Where information is no longer required, it should be securely deleted or anonymized where appropriate.'
      ]
    },
    {
      heading: '13. Your Privacy Rights',
      body: [
        'Subject to applicable law, you may have rights to: be informed about how your information is used; request access to personal information; request correction of inaccurate information; request deletion where applicable; object to certain processing; withdraw consent where processing relies on consent; request information about relevant disclosures; and raise concerns or submit complaints to the appropriate authority.',
        'To exercise your rights, contact: [VERIFIED PRIVACY EMAIL] — placeholder. No privacy email is confirmed.',
        'We may need to verify your identity before acting on certain requests. Some information may be retained where required by law or where a valid legal exception applies.'
      ]
    },
    {
      heading: '14. Cookies and Similar Technologies',
      body: [
        'AgreedLink may use cookies or similar technologies for: authentication; session management; security; user preferences; website functionality; and analytics, where implemented.',
        'Where required, non-essential cookies must only be activated after the user makes the appropriate choice. See the Cookie Policy for controls to accept all cookies, reject non-essential cookies, or manage cookie preferences. Do not treat continued browsing as automatic consent to optional tracking.'
      ]
    },
    {
      heading: '15. Children\u2019s Privacy',
      body: [
        'AgreedLink is intended for adults conducting professional, commercial or business-related activities. The platform is not designed for children. Do not knowingly collect personal information from children in violation of applicable law.'
      ]
    },
    {
      heading: '16. Third-Party Links',
      body: [
        'AgreedLink may contain links to external websites and services. Those services operate under their own privacy policies and terms. We are not responsible for the privacy practices of independent third-party websites.'
      ]
    },
    {
      heading: '17. Changes to This Privacy Policy',
      body: [
        'We may update this Privacy Policy when our services, data practices or legal requirements change. The latest version and effective date will be displayed on this page.',
        'Material changes will be communicated appropriately. Where legally required, renewed consent or acknowledgment will be requested.'
      ]
    },
    {
      heading: '18. Contact and Complaints',
      body: [
        'For privacy questions, requests or concerns: Data controller: [VERIFIED LEGAL ENTITY] — placeholder. Email: [VERIFIED PRIVACY EMAIL] — placeholder. Address: [VERIFIED BUSINESS ADDRESS] — placeholder.',
        'You may also contact Ghana\u2019s Data Protection Commission through its official website: https://dpc.gov.gh/',
        'This policy is intended to be read together with our Terms of Service.'
      ]
    }
  ]
};

export const COOKIES: LegalDocument = {
  type: 'cookies',
  title: 'AgreedLink Cookie Policy',
  sections: [
    {
      heading: '1. What Are Cookies?',
      body: [
        'Cookies and similar technologies are small pieces of information stored on your device when you use AgreedLink. They help the platform work, remember your choices, and stay secure.'
      ]
    },
    {
      heading: '2. Cookies We Use',
      body: [
        'Essential cookies: necessary for the platform to operate — authentication, secure sessions, and security. These cannot be switched off.',
        'Preference cookies: remember settings such as language or user preferences.',
        'Analytics cookies: help us understand how visitors use the website, where implemented. Only describe analytics cookies that the actual application uses.',
        'Marketing cookies: used for marketing or advertising measurement, where implemented. Only describe marketing cookies that the actual application uses. Do not claim that AgreedLink uses advertising or analytics cookies if they are not installed.'
      ]
    },
    {
      heading: '3. Your Choices',
      body: [
        'You can accept all cookies, reject non-essential cookies, or manage your cookie preferences using the controls on this page.',
        'Non-essential cookies are only activated after you make the appropriate choice. Continued browsing is not treated as consent to optional tracking.'
      ]
    },
    {
      heading: '4. Managing Cookies in Your Browser',
      body: [
        'You can also delete or block cookies in your browser settings. Blocking essential cookies may stop parts of AgreedLink from working, such as staying logged in.'
      ]
    },
    {
      heading: '5. Changes to This Policy',
      body: [
        'We may update this Cookie Policy when our services or data practices change. The latest version and effective date will be displayed on this page.'
      ]
    },
    {
      heading: '6. Contact',
      body: [
        'For questions about cookies, contact: [VERIFIED PRIVACY EMAIL] — placeholder. No privacy email is confirmed. You can also message us on WhatsApp: +234 802 986 4569.'
      ]
    }
  ]
};

export const LEGAL_DOCUMENTS: LegalDocument[] = [TERMS, PRIVACY, COOKIES];

export function getLegalDocument(type: 'terms' | 'privacy' | 'cookies'): LegalDocument {
  return LEGAL_DOCUMENTS.find((d) => d.type === type) ?? TERMS;
}

/** True when the text still contains an unverified placeholder. */
export function hasPlaceholders(content: string): boolean {
  return /\[VERIFIED[^\]]*\]/.test(content);
}

export function documentText(doc: LegalDocument): string {
  return doc.sections.map((s) => `${s.heading}\n${s.body.join('\n')}`).join('\n\n');
}
