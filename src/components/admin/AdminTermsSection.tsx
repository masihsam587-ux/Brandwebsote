import { useState, type Dispatch, type SetStateAction } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { adminService } from '../../api';
import { queryClient } from '../../api/queryClient';
import type { TermsPolicyDocument } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import { adminTermsSchema } from '../../utils/validation';
import { CAProcessButton } from '../CALoader';

interface AdminTermsSectionProps {
  adminToken: string;
  termsDoc: TermsPolicyDocument;
  setTermsDoc: Dispatch<SetStateAction<TermsPolicyDocument>>;
  onBusyChange: (busyLabel: string | null) => void;
}

export function AdminTermsSection({
  adminToken,
  termsDoc,
  setTermsDoc,
  onBusyChange,
}: AdminTermsSectionProps) {
  const { showToast } = useToast();
  const [savingTerms, setSavingTerms] = useState(false);

  const handleSaveTermsPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingTerms) return;
    const parsedTerms = adminTermsSchema.safeParse({
      effectiveLabel: termsDoc.effectiveLabel,
      title: termsDoc.title,
      sections: termsDoc.sections,
      footerNote: termsDoc.footerNote,
    });
    if (!parsedTerms.success) {
      showToast(parsedTerms.error.issues[0]?.message || 'Check policy fields.', 'error');
      return;
    }
    setSavingTerms(true);
    onBusyChange('Saving Terms & Policy...');
    try {
      const saved = await adminService.saveTermsPolicy(adminToken, {
        effectiveLabel: parsedTerms.data.effectiveLabel,
        title: parsedTerms.data.title,
        sections: parsedTerms.data.sections,
        footerNote: parsedTerms.data.footerNote,
      });
      setTermsDoc(saved);
      queryClient.invalidateQueries({ queryKey: ['terms'] });
      showToast('Terms & Policy updated live on /terms.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update Terms & Policy', 'error');
    } finally {
      setSavingTerms(false);
      onBusyChange(null);
    }
  };

  return (
    <form onSubmit={handleSaveTermsPolicy} className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--ca-text)]">
            Store Terms &amp; Installment Policy
          </h3>
          <p className="text-xs text-[var(--ca-text-muted)]">
            Updates publish immediately to the public /terms page.
          </p>
        </div>
        <CAProcessButton
          type="submit"
          loading={savingTerms}
          className="rounded-xl bg-[var(--ca-text)] px-4 py-2 text-xs font-semibold text-[var(--ca-bg)]"
        >
          <Check className="h-3.5 w-3.5" />
          Save Terms &amp; Policy
        </CAProcessButton>
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-5 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-medium text-[var(--ca-text-muted)]">
            Header Eyebrow / Effective Label
          </label>
          <input
            type="text"
            required
            value={termsDoc.effectiveLabel}
            onChange={(e) =>
              setTermsDoc((prev) => ({ ...prev, effectiveLabel: e.target.value }))
            }
            className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3.5 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[var(--ca-text-muted)]">Page Title</label>
          <input
            type="text"
            required
            value={termsDoc.title}
            onChange={(e) => setTermsDoc((prev) => ({ ...prev, title: e.target.value }))}
            className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3.5 py-2 text-sm"
          />
        </div>
      </div>

      <div className="space-y-3">
        {termsDoc.sections.map((sec, idx) => (
          <div
            key={sec.id}
            className="space-y-2.5 rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                required
                value={sec.heading}
                onChange={(e) => {
                  const next = [...termsDoc.sections];
                  next[idx] = { ...sec, heading: e.target.value };
                  setTermsDoc((prev) => ({ ...prev, sections: next }));
                }}
                placeholder="Section Heading"
                className="min-w-0 flex-1 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-sm font-semibold"
              />
              {termsDoc.sections.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setTermsDoc((prev) => ({
                      ...prev,
                      sections: prev.sections.filter((s) => s.id !== sec.id),
                    }))
                  }
                  aria-label={`Remove ${sec.heading}`}
                  className="rounded-xl border border-red-500/20 p-2 text-red-600 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <textarea
              rows={3}
              required
              value={sec.body}
              onChange={(e) => {
                const next = [...termsDoc.sections];
                next[idx] = { ...sec, body: e.target.value };
                setTermsDoc((prev) => ({ ...prev, sections: next }));
              }}
              placeholder="Policy paragraph text..."
              className="w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs leading-relaxed"
            />
          </div>
        ))}

        <button
          type="button"
          onClick={() =>
            setTermsDoc((prev) => ({
              ...prev,
              sections: [
                ...prev.sections,
                {
                  id: `sec-${Date.now().toString(36)}`,
                  heading: `${prev.sections.length + 1}. New Policy Section`,
                  body: '',
                },
              ],
            }))
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] px-3.5 py-2 text-xs font-medium hover:bg-[var(--ca-surface-subtle)]"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Policy Section
        </button>
      </div>

      <div className="rounded-2xl border border-[var(--ca-border)] bg-[var(--ca-surface-solid)] p-4">
        <label className="block text-xs font-medium text-[var(--ca-text-muted)]">
          Footer Contact Note
        </label>
        <input
          type="text"
          value={termsDoc.footerNote}
          onChange={(e) => setTermsDoc((prev) => ({ ...prev, footerNote: e.target.value }))}
          className="mt-1 w-full rounded-xl border border-[var(--ca-border)] bg-[var(--ca-bg)] px-3 py-2 text-xs"
        />
      </div>
    </form>
  );
}
