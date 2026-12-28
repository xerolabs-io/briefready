import type { ContractDeliverable, PaymentMilestone } from '@/db/schema';

export function renderTypedSignaturePng(name: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#111827';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 44px Georgia, "Times New Roman", serif';
  ctx.fillText(name.trim().slice(0, 36), 16, 66);
  return canvas.toDataURL('image/png');
}

export function buildDefaultDeliverablesFromBrief(
  items: ReadonlyArray<{
    id: string;
    category: string;
    label: string;
    value: string;
    status: string;
  }>,
  projectTitle: string,
): ContractDeliverable[] {
  const candidates = items.filter(
    (item) =>
      item.status === 'confirmed' &&
      (item.category === 'deliverable' ||
        item.category === 'tech_stack' ||
        item.category === 'milestone'),
  );

  if (candidates.length > 0) {
    return candidates.slice(0, 10).map((item, idx) => ({
      id: `del-${idx + 1}-${item.id.slice(0, 6)}`,
      title: item.value?.trim()
        ? `${item.label}: ${item.value.trim()}`
        : item.label,
      included: true,
    }));
  }

  return [
    {
      id: 'del-1',
      title: `Core implementation & staging preview for ${projectTitle}`,
      included: true,
    },
    {
      id: 'del-2',
      title: 'Production handoff & verified acceptance walkthrough',
      included: true,
    },
  ];
}

export function buildDefaultMilestonesFromProject(params: {
  budgetText?: string | null;
  deadlineText?: string | null;
}): PaymentMilestone[] {
  const rawBudget = (params.budgetText ?? '').trim();
  const numericMatch = rawBudget.replace(/,/g, '').match(/\$?\s*(\d+(?:\.\d+)?)/);
  const currencyPrefix = rawBudget.includes('€')
    ? '€'
    : rawBudget.includes('£')
      ? '£'
      : rawBudget.includes('₹')
        ? '₹'
        : '$';
  const amountNum = numericMatch ? Number(numericMatch[1]) : Number.NaN;

  const deadlineNote =
    params.deadlineText && !/to be confirmed/i.test(params.deadlineText)
      ? `Target ${params.deadlineText.trim()}`
      : 'Upon final scope handoff';

  if (Number.isFinite(amountNum) && amountNum > 0) {
    const firstHalf = Math.round((amountNum * 0.5) * 100) / 100;
    const secondHalf = Math.round((amountNum - firstHalf) * 100) / 100;
    const fmt = (val: number) =>
      Number.isInteger(val)
        ? `${currencyPrefix}${val.toLocaleString('en-US')}`
        : `${currencyPrefix}${val.toFixed(2)}`;

    return [
      {
        id: 'ms-1',
        title: 'Kickoff Deposit (50%)',
        dueTrigger: 'Due upon signing & locking this scope contract',
        amountLabel: fmt(firstHalf),
      },
      {
        id: 'ms-2',
        title: 'Final Delivery & Acceptance (50%)',
        dueTrigger: deadlineNote,
        amountLabel: fmt(secondHalf),
      },
    ];
  }

  return [
    {
      id: 'ms-1',
      title: 'Kickoff Deposit (50%)',
      dueTrigger: 'Due upon contract sign-off to reserve build capacity',
      amountLabel: '50% of agreed quote',
    },
    {
      id: 'ms-2',
      title: 'Final Acceptance & Launch (50%)',
      dueTrigger: deadlineNote,
      amountLabel: '50% upon handoff',
    },
  ];
}
