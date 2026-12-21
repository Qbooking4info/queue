'use client'
import { ButtonHTMLAttributes, forwardRef } from 'react'
import { clsx } from 'clsx'
import { useTheme } from '@/contexts/ThemeContext'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'outline' | 'ghost' | 'danger' | 'success' | 'info'
  size?: 'sm' | 'md' | 'lg'
  loading?: boolean
}

// Had zero consumers when found -- every dashboard page hand-rolled its own <button>
// with its own Tailwind classes instead. It was also broken: 'bg-green-500'/
// 'text-red-400' are static Tailwind utility classes, which can't react to the
// clinical/forest toggle the rest of the dashboard runs on (that's exactly why every
// other themed dashboard component -- Badge.tsx included -- reads colors off
// useTheme() into an inline style instead of a static class). Tailwind classes stay
// for the theme-independent structural bits (padding scale, radius, transition,
// spinner, disabled state); color now comes from the live theme.
const SIZE_STYLE: Record<'sm' | 'md' | 'lg', React.CSSProperties> = {
  sm: { height: 32, padding: '0 12px', fontSize: 12 },
  md: { height: 40, padding: '0 16px', fontSize: 14 },
  lg: { height: 48, padding: '0 22px', fontSize: 15 },
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, className, children, disabled, style, ...props }, ref) => {
    const { theme: C } = useTheme()
    const base = 'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 disabled:cursor-not-allowed'
    const sizes = {
      sm: 'px-3 py-1.5 text-xs',
      md: 'px-4 py-2.5 text-sm',
      lg: 'px-6 py-3.5 text-base',
    }
    // The label on a filled accent is NOT always white. The dark theme's accent
    // (#2DD4BF) is bright enough that white on it measures 1.70:1, so dark uses
    // the accent's own near-black (9.09:1) and light uses white (5.48:1).
    // --on-accent is where that pair now lives: a dozen files had each
    // hand-written the same theme check, which is a dozen chances to get it
    // backwards.
    const onPrimary = 'var(--on-accent)'
    const variantStyle: React.CSSProperties = {
      primary: { background: C.accent, color: onPrimary },
      outline: { background: 'transparent', border: `1px solid ${C.border}`, color: C.textSub },
      ghost:   { background: 'transparent', color: C.textMuted },
      danger:  { background: C.redLight, color: C.red, border: `1px solid ${C.redLight}` },
      // Same "Approve"/positive-action tint mobile's Button gained -- built from the
      // theme's own accent (green in forest, blue in clinical), not a universal green,
      // matching what StatusButton/FrontDeskActions/SettingsForm already hand-rolled.
      // Text is accentDark, not accent: on accentLight the brand accent measured 3.78:1,
      // below the AA floor. accentDark is an existing token and clears it at 6.44:1,
      // so the fix costs no new colour and leaves the brand accent untouched.
      success: { background: C.accentLight, color: C.accentDark, border: `1px solid ${C.accentBorder}` },
      info:    { background: C.infoBg, color: C.info, border: `1px solid ${C.infoBorder}` },
    }[variant]
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={clsx(base, sizes[size], className)}
        // Sizing inline as well: the Tailwind padding/radius utilities above aren't
        // always generated for the dashboard, which left buttons squashed to their text.
        style={{ ...SIZE_STYLE[size], borderRadius: 12, border: 'none', fontFamily: 'inherit', fontWeight: 700, cursor: 'pointer',
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap',
          ...variantStyle, ...style }}
        {...props}
      >
        {loading && <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'
