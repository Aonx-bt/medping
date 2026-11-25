import { useState } from 'react';
import type { Patient } from '../types';
import { CheckIcon, PlusIcon, TrashIcon, XIcon } from './Icons';

interface Props {
  patients: Patient[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
  onDelete: (id: string) => void;
}

const AVATAR_COLORS = [
  'from-blue-500 to-indigo-600',
  'from-emerald-500 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-violet-500 to-purple-600',
];

export default function ProfilePicker({ patients, activeId, onSelect, onAdd, onDelete }: Props) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setName('');
    setAdding(false);
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-bold uppercase tracking-widest text-blue-600">Caregiver</p>
        <h1 className="elderly-title text-slate-900">Who are we caring for?</h1>
        <p className="mt-2 elderly-text text-slate-500 !font-medium">Choose a patient to see today's medicines.</p>
      </div>

      <ul className="space-y-4">
        {patients.map((p, i) => {
          const pending = p.medicines.length;
          return (
            <li key={p.id} className="group relative">
              <button
                onClick={() => onSelect(p.id)}
                className={`flex w-full items-center gap-4 rounded-[32px] bg-white p-5 text-left shadow-sm ring-1 transition hover:shadow-md active:scale-[0.99] ${
                  p.id === activeId ? 'ring-2 ring-blue-500' : 'ring-slate-200'
                }`}
              >
                <span
                  className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-gradient-to-br text-2xl font-black text-white ${
                    AVATAR_COLORS[i % AVATAR_COLORS.length]
                  }`}
                >
                  {p.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 pr-10">
                  <span className="block truncate text-xl font-black text-slate-900">{p.name}</span>
                  <span className="block text-base font-semibold text-slate-500">
                    {pending} active {pending === 1 ? 'medicine' : 'medicines'}
                  </span>
                </span>
              </button>
              <button
                onClick={() => {
                  if (window.confirm(`Delete ${p.name} and all of their medicines? This cannot be undone.`)) onDelete(p.id);
                }}
                aria-label={`Delete ${p.name}`}
                className="absolute right-4 top-1/2 -translate-y-1/2 rounded-2xl p-3 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 focus:opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              >
                <TrashIcon size={22} />
              </button>
            </li>
          );
        })}

        <li>
          {adding ? (
            <form
              onSubmit={submit}
              className="animate-slide-up rounded-[32px] border-2 border-dashed border-blue-300 bg-blue-50/60 p-5"
            >
              <label htmlFor="new-patient" className="mb-2 block text-base font-bold text-slate-700">
                Patient's name
              </label>
              <input
                id="new-patient"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Mary Smith"
                maxLength={60}
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-4 text-lg font-semibold outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              />
              <div className="mt-4 flex gap-3">
                <button
                  type="submit"
                  disabled={!name.trim()}
                  className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-blue-600 py-4 text-lg font-black text-white transition hover:bg-blue-700 disabled:opacity-40"
                >
                  <CheckIcon size={20} /> Add patient
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setName('');
                  }}
                  aria-label="Cancel"
                  className="rounded-2xl bg-white px-5 text-slate-500 ring-1 ring-slate-200 hover:bg-slate-100"
                >
                  <XIcon size={22} />
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="flex w-full items-center gap-4 rounded-[32px] border-2 border-dashed border-slate-300 p-5 text-left text-slate-500 transition hover:border-blue-400 hover:bg-white hover:text-blue-600"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-slate-100">
                <PlusIcon size={28} />
              </span>
              <span className="text-xl font-black">Add New Patient</span>
            </button>
          )}
        </li>
      </ul>
    </div>
  );
}
