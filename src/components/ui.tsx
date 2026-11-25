import type { ButtonHTMLAttributes, ReactNode } from 'react';

/* Small Notion-style building blocks shared across pages. */

export type TagColor = 'gray' | 'brown' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'red';

const TAG: Record<TagColor, string> = {
  gray: 'bg-n-gray-bg text-n-gray',
  brown: 'bg-n-brown-bg text-n-brown',
  orange: 'bg-n-orange-bg text-n-orange',
  yellow: 'bg-n-yellow-bg text-n-yellow',
  green: 'bg-n-green-bg text-n-green',
  blue: 'bg-n-blue-bg text-n-blue',
  purple: 'bg-n-purple-bg text-n-purple',
  pink: 'bg-n-pink-bg text-n-pink',
  red: 'bg-n-red-bg text-n-red',
};

export const tagBg = (c: TagColor) => TAG[c].split(' ')[0];
export const tagText = (c: TagColor) => TAG[c].split(' ')[1];

export function Tag({ color = 'gray', children, className = '' }: { color?: TagColor; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[4px] px-2 py-0.5 text-[15px] font-medium leading-6 ${TAG[color]} ${className}`}>
      {children}
    </span>
  );
}

export function PageHeader({ icon, title, subtitle }: { icon: string; title: ReactNode; subtitle?: ReactNode }) {
  return (
    <header>
      <div className="mb-3 text-[64px] leading-none" aria-hidden="true">
        {icon}
      </div>
      <h1 className="elderly-title break-words text-ink">{title}</h1>
      {subtitle && <p className="mt-1.5 elderly-text text-ink-2">{subtitle}</p>}
    </header>
  );
}

export function Properties({ children }: { children: ReactNode }) {
  return <dl className="mt-5 space-y-0.5">{children}</dl>;
}

export function Property({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-10 grid-cols-[9.5rem_1fr] items-center gap-2 rounded-md">
      <dt className="flex items-center gap-2 text-[16px] text-ink-2">
        <span className="flex w-5 justify-center text-ink-3">{icon}</span>
        {label}
      </dt>
      <dd className="min-w-0 text-[17px] text-ink">{children}</dd>
    </div>
  );
}

export function Callout({
  icon,
  color = 'gray',
  children,
  className = '',
  onClick,
}: {
  icon: ReactNode;
  color?: TagColor;
  children: ReactNode;
  className?: string;
  /** Makes the whole callout a button. */
  onClick?: () => void;
}) {
  const Root = onClick ? 'button' : 'div';
  const Body = onClick ? 'span' : 'div';
  return (
    <Root
      onClick={onClick}
      className={`flex w-full gap-3 rounded-md p-4 text-left ${tagBg(color)} ${onClick ? 'transition hover:brightness-[0.97]' : ''} ${className}`}
    >
      <span className="shrink-0 text-[22px] leading-7" aria-hidden="true">
        {icon}
      </span>
      <Body className="block min-w-0 flex-1 text-[17px] leading-7 text-ink">{children}</Body>
    </Root>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 mt-9 flex items-end justify-between gap-3">
      <h2 className="text-[22px] font-semibold tracking-tight text-ink">{children}</h2>
      {action}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const BTN: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:bg-accent-hover',
  secondary: 'border border-line bg-white text-ink hover:bg-hover',
  ghost: 'text-ink-2 hover:bg-hover hover:text-ink',
  danger: 'bg-danger text-white hover:brightness-95',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizes = { sm: 'h-9 px-3 text-[15px]', md: 'h-12 px-4 text-[17px]', lg: 'h-14 px-5 text-[18px]' };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${sizes[size]} ${BTN[variant]} ${className}`}
    />
  );
}

/** Notion-style text input / select styling. */
export const fieldClass =
  'w-full rounded-md border border-line bg-white px-3 h-12 text-[17px] text-ink outline-none transition placeholder:text-ink-3 focus:border-accent focus:ring-2 focus:ring-accent/20';

export const labelClass = 'mb-1.5 block text-[15px] font-medium text-ink-2';
