// 原创的扁平小图形（纯装饰）。颜色都来自点缀色令牌。
import type { ReactElement } from 'react'

export type ShapeKind =
  | 'braces'
  | 'brackets'
  | 'question'
  | 'check'
  | 'nodes'
  | 'folder'
  | 'magnifier'
  | 'sparkle'
  | 'dot'
  | 'ring'
  | 'squiggle'

const C = {
  blue: 'var(--color-pop-blue)',
  yellow: 'var(--color-pop-yellow)',
  coral: 'var(--color-pop-coral)',
  green: 'var(--color-pop-green)',
  purple: 'var(--color-pop-purple)',
  pink: 'var(--color-pop-pink)',
  ink: 'var(--color-ink)',
}

export const SHAPES: Record<ShapeKind, ReactElement> = {
  braces: (
    <svg viewBox="0 0 48 48">
      <rect x="2" y="2" width="44" height="44" rx="14" fill={C.blue} />
      <path d="M19 14c-4 0-4 3-4 6s-1 4-3 4c2 0 3 1 3 4s0 6 4 6M29 14c4 0 4 3 4 6s1 4 3 4c-2 0-3 1-3 4s0 6-4 6" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  brackets: (
    <svg viewBox="0 0 48 48">
      <rect x="2" y="2" width="44" height="44" rx="22" fill={C.coral} />
      <path d="M18 17l-7 7 7 7M30 17l7 7-7 7M26 14l-4 20" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  question: (
    <svg viewBox="0 0 48 48">
      <path d="M8 6h32a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6H22l-9 8v-8H8a6 6 0 0 1-6-6V12a6 6 0 0 1 6-6z" fill={C.yellow} />
      <path d="M19 16.5a5 5 0 1 1 6.5 4.8c-1 .3-1.5 1.1-1.5 2.1v1.4" fill="none" stroke={C.ink} strokeWidth="3" strokeLinecap="round" />
      <circle cx="24" cy="30" r="1.9" fill={C.ink} />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="22" fill={C.green} />
      <path d="M14 24.5l7 7 13-14" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  nodes: (
    <svg viewBox="0 0 48 48">
      <path d="M12 12L24 36M36 12L24 36M12 12h24" fill="none" stroke={C.blue} strokeWidth="3" strokeLinecap="round" />
      <circle cx="12" cy="12" r="7" fill={C.blue} />
      <circle cx="36" cy="12" r="7" fill={C.coral} />
      <circle cx="24" cy="36" r="8" fill={C.yellow} />
    </svg>
  ),
  folder: (
    <svg viewBox="0 0 48 48">
      <path d="M4 14a5 5 0 0 1 5-5h9l5 5h16a5 5 0 0 1 5 5v17a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z" fill={C.yellow} />
      <path d="M4 20h40" stroke="#fff" strokeOpacity="0.7" strokeWidth="3" />
    </svg>
  ),
  magnifier: (
    <svg viewBox="0 0 48 48">
      <circle cx="20" cy="20" r="12" fill="#fff" stroke={C.coral} strokeWidth="6" />
      <path d="M29 29l11 11" stroke={C.coral} strokeWidth="7" strokeLinecap="round" />
    </svg>
  ),
  sparkle: (
    <svg viewBox="0 0 48 48">
      <path d="M24 2c2 12 10 20 22 22-12 2-20 10-22 22-2-12-10-20-22-22C14 22 22 14 24 2z" fill={C.green} />
    </svg>
  ),
  dot: (
    <svg viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="22" fill={C.blue} />
    </svg>
  ),
  ring: (
    <svg viewBox="0 0 48 48">
      <circle cx="24" cy="24" r="16" fill="none" stroke={C.purple} strokeWidth="11" />
    </svg>
  ),
  squiggle: (
    <svg viewBox="0 0 48 48">
      <path d="M5 30c5-14 9-14 13 0s8 14 12 0 8-14 13 0" fill="none" stroke={C.pink} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
}
