import type { StepLook } from '../projectSteps'

// 学习环节的线条图标，颜色跟着外面的文字颜色走
export function StepIcon({ step, className }: { step: StepLook; className: string }) {
  return (
    <svg viewBox="0 0 28 28" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {step.icon}
    </svg>
  )
}
