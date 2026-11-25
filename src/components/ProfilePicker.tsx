import { useState } from 'react';
import type { Patient } from '../types';
import { PlusIcon, TrashIcon } from './Icons';
import { Button, PageHeader, Tag, fieldClass, tagBg, tagText, type TagColor } from './ui';

interface Props {
  patients: Patient[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: (name: string) => void;
  onDelete: (id: string) => void;
}

const AVATAR: TagColor[] = ['pink', 'blue', 'green', 'orange', 'purple'];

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
    <div>
      <PageHeader icon="👥" title="Patients" subtitle="Who are we caring for today?" />

      <ul className="mt-7 border-t border-line">
        {patients.map((p, i) => {
          const color = AVATAR[i % AVATAR.length];
          return (
            <li key={p.id} className="group flex items-center border-b border-line">
              <button
                onClick={() => onSelect(p.id)}
                className="flex min-w-0 flex-1 items-center gap-3.5 rounded-md px-2 py-3.5 text-left transition-colors hover:bg-hover"
              >
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[20px] font-semibold ${tagBg(color)} ${tagText(color)}`}>
                  {p.name.charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[19px] font-semibold text-ink">{p.name}</span>
                  <span className="block text-[15px] text-ink-2">
                    {p.medicines.length} {p.medicines.length === 1 ? 'medicine' : 'medicines'}
                  </span>
                </span>
                {p.id === activeId && <Tag color="blue">Open</Tag>}
              </button>
              <button
                onClick={() => {
                  if (window.confirm(`Delete ${p.name} and all of their medicines? This cannot be undone.`)) onDelete(p.id);
                }}
                aria-label={`Delete ${p.name}`}
                className="ml-1 rounded-md p-3 text-ink-3 transition hover:bg-n-red-bg hover:text-n-red focus:opacity-100 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
              >
                <TrashIcon size={20} />
              </button>
            </li>
          );
        })}

        <li className="border-b border-line">
          {adding ? (
            <form onSubmit={submit} className="animate-slide-up space-y-3 px-2 py-4">
              <label htmlFor="new-patient" className="sr-only">
                Patient's name
              </label>
              <input
                id="new-patient"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Patient's name, e.g. Kamala"
                maxLength={60}
                className={fieldClass}
              />
              <div className="flex gap-2">
                <Button type="submit" disabled={!name.trim()} className="flex-1">
                  Add patient
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setAdding(false);
                    setName('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setAdding(true)}
              className="flex w-full items-center gap-3.5 rounded-md px-2 py-3.5 text-[18px] text-ink-3 transition-colors hover:bg-hover hover:text-ink-2"
            >
              <span className="flex h-11 w-11 items-center justify-center">
                <PlusIcon size={22} />
              </span>
              New patient
            </button>
          )}
        </li>
      </ul>
    </div>
  );
}
