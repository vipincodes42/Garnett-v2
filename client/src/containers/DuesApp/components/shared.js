// @flow

import React from 'react';

export const PAYMENT_METHODS = [
  { value: 'venmo', label: 'Venmo' },
  { value: 'zelle', label: 'Zelle' },
  { value: 'cash', label: 'Cash' },
  { value: 'check', label: 'Check' },
  { value: 'other', label: 'Other' }
];

export const MEMBER_GROUPS = [
  { value: 'active', label: 'Actives' },
  { value: 'pipm', label: 'PI / PM' },
  { value: 'alumni', label: 'Alumni' }
];

const STATUS_LABELS = {
  paid: 'Paid',
  partial: 'Partly paid',
  unpaid: 'Unpaid',
  overdue: 'Overdue',
  waived: 'Waived'
};

export function StatusChip({ status }: { status: string }) {
  return (
    <span className={`dues-status dues-status-${status}`}>
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function formatDueDate(date: string): string {
  // Parse as a local date so it doesn't shift a day in Pacific time
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric'
  });
}

export function methodLabel(method: string): string {
  const match = PAYMENT_METHODS.find((m) => m.value === method);
  return match ? match.label : method;
}

export function centsToDollars(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function Loading() {
  return <p className="dues-empty">Loading…</p>;
}
