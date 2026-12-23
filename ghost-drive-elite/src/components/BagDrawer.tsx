import React, { useState } from 'react';
import { Minus, Plus, Trash2, X } from 'lucide-react';
import { BagItem } from '../types';
import { formatCurrencyEur, sanitizeText } from '../utils/cryptoAndValidation';

interface BagDrawerProps {
  open: boolean;
  items: BagItem[];
  isSignedIn: boolean;
  onClose: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onRequireAuth: () => void;
  onPlaceOrder: (deliveryNote: string) => Promise<void>;
}

export function BagDrawer({
  open,
  items,
  isSignedIn,
  onClose,
  onUpdateQty,
  onRemove,
  onRequireAuth,
  onPlaceOrder,
}: BagDrawerProps) {
  const [deliveryNote, setDeliveryNote] = useState('Odbiór dyskretny przez concierge / kurier opancerzony');
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  if (!open) return null;

  const totalEur = items.reduce((s, i) => s + i.priceEur * i.quantity, 0);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireAuth();
      return;
    }
    if (items.length === 0) return;
    setSubmitting(true);
    try {
      await onPlaceOrder(sanitizeText(deliveryNote, 300) || 'Dostawa concierge VIP');
      setConfirmed(true);
      setTimeout(() => {
        setConfirmed(false);
        onClose();
      }, 1800);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex justify-end" role="dialog" aria-modal="true">
      <div className="w-full max-w-md bg-[#13161B] border-l border-white/10 h-full flex flex-col">
        <div className="px-6 py-5 border-b border-white/[0.08] flex items-center justify-between">
          <div>
            <p className="text-xs text-[#C6A86B]">Zamówienie Concierge</p>
            <h2 className="font-serif-display text-2xl text-[#F4F1EA]">
              Koszyk VIP ({items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#9B9CA3] hover:text-[#F4F1EA] p-1 cursor-pointer"
            aria-label="Zamknij koszyk"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {confirmed ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-xs text-[#34D399]">Potwierdzono w Firestore</p>
              <p className="font-serif-display text-2xl text-[#F4F1EA]">
                Zlecenie zostało przyjęte
              </p>
              <p className="text-xs text-[#9B9CA3]">
                Opiekun Ghost Drive skontaktuje się w celu realizacji dyskretnej dostawy.
              </p>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="font-serif-display text-xl text-[#F4F1EA]">Koszyk jest pusty</p>
              <p className="text-xs text-[#9B9CA3]">
                Dodaj akcesoria pokładowe VIP lub dobra kolekcjonerskie z Marketplace.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="border border-white/[0.08] bg-[#0E1014] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#C6A86B]">{item.categoryLabel}</p>
                    <p className="text-sm font-medium text-[#F4F1EA]">{item.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    className="text-[#6F727A] hover:text-[#F87171] p-1 cursor-pointer"
                    aria-label="Usuń pozycję"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center border border-white/10 bg-[#0A0B0D]">
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, -1)}
                      className="p-1.5 text-[#9B9CA3] hover:text-[#F4F1EA] cursor-pointer"
                      aria-label="Zmniejsz ilość"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="px-3 font-mono text-xs tabular-nums">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateQty(item.id, 1)}
                      className="p-1.5 text-[#9B9CA3] hover:text-[#F4F1EA] cursor-pointer"
                      aria-label="Zwiększ ilość"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                  <span className="font-mono text-sm text-[#F4F1EA] tabular-nums">
                    {formatCurrencyEur(item.priceEur * item.quantity)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && !confirmed && (
          <form onSubmit={handleCheckout} className="p-6 border-t border-white/[0.08] space-y-4">
            <label className="space-y-1.5 block">
              <span className="text-xs text-[#9B9CA3]">Instrukcja odbioru / dostawy</span>
              <input
                type="text"
                required
                maxLength={300}
                value={deliveryNote}
                onChange={(e) => setDeliveryNote(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0B0D] border border-white/10 text-xs text-[#F4F1EA]"
              />
            </label>
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-[#9B9CA3]">Łączna wartość</span>
              <span className="font-mono text-2xl text-[#C6A86B] tabular-nums">
                {formatCurrencyEur(totalEur)}
              </span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 text-sm font-semibold bg-[#C6A86B] text-[#0A0B0D] hover:bg-[#D8BF8A] disabled:opacity-40 cursor-pointer"
            >
              {submitting
                ? 'Zapisywanie zamówienia...'
                : isSignedIn
                  ? 'Złóż zamówienie VIP'
                  : 'Zaloguj i złóż zamówienie'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
