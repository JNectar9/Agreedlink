import Link from 'next/link';
import { randomUUID } from 'node:crypto';
import { requireSession } from '@/lib/data';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { paystackCurrencyOptions, paystackCurrencyOrDefault } from '@/lib/money';
import { CurrencyField } from '@/components/CurrencyField';
import { getTemplate, type TemplateValues } from '@/lib/templates';
import { toTemplateValues } from '@/lib/saved-templates';
import { isUuid } from '@/lib/subscriptions';
import { createAgreementAction } from '../../actions';

export const metadata = { title: 'New agreement' };
export const dynamic = 'force-dynamic';

export default async function NewAgreementPage({ searchParams }: { searchParams: { error?: string; template?: string; saved?: string } }) {
  const { supabase, profile } = await requireSession();
  // A ready-made starter (?template=) or one of the customer's own saved templates (?saved=). Reading a saved
  // template is limited to its owner by row-level security.
  let tpl: { name: string; values: TemplateValues } | undefined = getTemplate(searchParams.template);
  if (!tpl && isUuid(searchParams.saved)) {
    const { data } = await supabase.from('saved_templates').select('name, fields').eq('id', searchParams.saved).maybeSingle();
    if (data) tpl = { name: String(data.name), values: toTemplateValues(data.fields) };
  }
  const v = tpl?.values ?? {};
  const field = 'space-y-4';
  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl sm:text-3xl">New agreement</h1>
      <p className="mt-1 text-muted">Record what you and your customer agreed. You will get a link to send them.</p>
      {tpl ? <p className="mt-3 rounded-xl bg-brand-soft p-3 text-sm text-navy">Template: <strong>{tpl.name}</strong>. Edit anything before you create the agreement.</p> : null}
      <div className="mt-4"><Notice error={searchParams.error} /></div>

      <form action={createAgreementAction} className="space-y-6">
        <input type="hidden" name="idempotency_key" value={randomUUID()} />

        <fieldset className="card space-y-4">
          <legend className="sr-only">Project details</legend>
          <h2 className="text-lg">Project details</h2>
          <div><label htmlFor="project_name" className="label">Project name</label><input id="project_name" name="project_name" required minLength={2} maxLength={120} className="input" /></div>
          <div><label htmlFor="client_name" className="label">Client name</label><input id="client_name" name="client_name" required maxLength={120} className="input" /></div>
          <div><label htmlFor="client_email" className="label">Client email (optional)</label><input id="client_email" name="client_email" type="email" maxLength={254} className="input" /><p className="hint">Stored for your reference. AgreedLink does not email your client.</p></div>
          <div><label htmlFor="description" className="label">Project description</label><textarea id="description" name="description" required maxLength={4000} rows={4} defaultValue={v.description} className="input" /></div>
          <div><label htmlFor="deliverables" className="label">Deliverables</label><textarea id="deliverables" name="deliverables" required maxLength={4000} rows={4} defaultValue={v.deliverables} className="input" placeholder="For example: logo in 3 file formats, brand colour sheet" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label htmlFor="start_date" className="label">Start date (optional)</label><input id="start_date" name="start_date" type="date" className="input" /></div>
            <div><label htmlFor="delivery_date" className="label">Delivery date</label><input id="delivery_date" name="delivery_date" type="date" required className="input" /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <CurrencyField id="currency" name="currency" label="Currency" defaultValue={paystackCurrencyOrDefault(profile.default_currency)} currencies={paystackCurrencyOptions()} hint="Only currencies Paystack accepts — deposits are paid by card." />
            <div><label htmlFor="amount" className="label">Total project price</label><input id="amount" name="amount" inputMode="decimal" required placeholder="1500.00" className="input" /><p className="hint">Digits and one decimal point, for example 1,500.00</p></div>
          </div>
        </fieldset>

        <fieldset className={`card ${field}`}>
          <legend className="sr-only">Scope and revisions</legend>
          <h2 className="text-lg">Scope and revisions</h2>
          <div><label htmlFor="included_revisions" className="label">Included revisions</label><input id="included_revisions" name="included_revisions" type="number" min={0} max={50} defaultValue={v.included_revisions ?? 2} required className="input" /></div>
          <div><label htmlFor="revision_definition" className="label">What counts as a revision</label><textarea id="revision_definition" name="revision_definition" maxLength={1000} rows={2} defaultValue={v.revision_definition} className="input" /></div>
          <div><label htmlFor="excluded_work" className="label">Work that is not included</label><textarea id="excluded_work" name="excluded_work" maxLength={2000} rows={2} defaultValue={v.excluded_work} className="input" /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="additional_work_pricing" className="label">Extra work is priced</label>
              <select id="additional_work_pricing" name="additional_work_pricing" defaultValue={v.additional_work_pricing ?? 'quote_first'} className="input">
                <option value="quote_first">Quoted before it begins</option>
                <option value="hourly">Hourly</option>
                <option value="fixed_per_item">Fixed price per item</option>
              </select>
            </div>
            <div><label htmlFor="additional_work_price" className="label">Extra work price</label><input id="additional_work_price" name="additional_work_price" inputMode="decimal" className="input" /><p className="hint">Needed only for hourly or per-item pricing.</p></div>
          </div>
          <div>
            <label htmlFor="payment_terms_text" className="label">Payment terms (information only)</label>
            <textarea id="payment_terms_text" name="payment_terms_text" maxLength={2000} rows={3} defaultValue={v.payment_terms_text} className="input" />
            <p className="hint">AgreedLink records this text. Deposits and balances are collected by card through Paystack.</p>
          </div>
        </fieldset>

        <fieldset className={`card ${field}`}>
          <legend className="sr-only">Payment and cancellation terms</legend>
          <h2 className="text-lg">Payment &amp; cancellation terms</h2>
          <p className="text-sm text-muted">These terms are part of the agreement from the start, and the customer approves them with the rest. A later disagreement refers back to them.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="deposit_percent" className="label">Deposit</label>
              <select id="deposit_percent" name="deposit_percent" defaultValue="50" className="input">
                <option value="30">30% of the total</option>
                <option value="50">50% of the total</option>
                <option value="70">70% of the total</option>
                <option value="100">100% of the total — paid in full upfront</option>
              </select>
              <p className="hint">The deposit is paid by card when the customer approves. The balance is the rest.</p>
            </div>
            <div>
              <label htmlFor="balance_due_trigger" className="label">Balance due</label>
              <select id="balance_due_trigger" name="balance_due_trigger" defaultValue="on_completion" className="input">
                <option value="on_completion">On completion</option>
                <option value="on_delivery">On delivery</option>
                <option value="on_date">On a set date</option>
              </select>
            </div>
          </div>
          <div><label htmlFor="balance_due_date" className="label">Balance due date (only for “on a set date”)</label><input id="balance_due_date" name="balance_due_date" type="date" className="input" /></div>
          <div>
            <label htmlFor="cancellation_terms" className="label">If the agreement is cancelled</label>
            <select id="cancellation_terms" name="cancellation_terms" defaultValue="fair_settlement" className="input">
              <option value="fair_settlement">Fair settlement (recommended) — both sides agree a fair refund</option>
              <option value="full_refund_before_work">Full refund before work starts</option>
              <option value="deposit_covers_work">Deposit covers work and materials</option>
              <option value="custom">Write my own terms</option>
            </select>
            <p className="hint">Before work starts the deposit is refunded in full automatically. Once work has started, the refund is agreed as a settlement.</p>
          </div>
          <div><label htmlFor="cancellation_terms_text" className="label">Your own cancellation terms (only for “write my own terms”)</label><textarea id="cancellation_terms_text" name="cancellation_terms_text" maxLength={2000} rows={3} className="input" /></div>
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <SubmitButton>Create agreement</SubmitButton>
          <Link href="/dashboard" className="btn-secondary">Cancel</Link>
        </div>
      </form>
    </div>
  );
}
