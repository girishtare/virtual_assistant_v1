export function GmailIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} xmlns="http://www.w3.org/2000/svg">
      <rect width="24" height="24" rx="6" fill="#EA4335" />
      <path
        d="M4.5 7.8V16.5a1 1 0 0 0 1 1H6.7V10.4L12 14.2l5.3-3.8V17.5H18.5a1 1 0 0 0 1-1V7.8a1.15 1.15 0 0 0-1.83-.93L12 11.1 6.33 6.87A1.15 1.15 0 0 0 4.5 7.8Z"
        fill="#fff"
      />
    </svg>
  )
}

export function OutlookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} xmlns="http://www.w3.org/2000/svg">
      <rect width="24" height="24" rx="6" fill="#0A63C9" />
      <circle cx="12" cy="12" r="5" fill="none" stroke="#fff" strokeWidth="2.4" />
    </svg>
  )
}
