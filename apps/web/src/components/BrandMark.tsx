interface BrandMarkProps {
  className?: string
}

/** Browser OCR mark: a document page bisected by an active optical scan line. */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M5 11.2V5.5A2.5 2.5 0 0 1 7.5 3H20l7 7v1.2"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 20.8v5.7A2.5 2.5 0 0 0 7.5 29h17a2.5 2.5 0 0 0 2.5-2.5v-5.7"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="9.5" y="8" width="8.5" height="2" rx="1" fill="currentColor" />
      <rect x="9.5" y="22" width="13" height="2" rx="1" fill="currentColor" />
      <rect x="2" y="14.5" width="28" height="3" rx="1.5" className="fill-sky-500 dark:fill-sky-400" />
    </svg>
  )
}
