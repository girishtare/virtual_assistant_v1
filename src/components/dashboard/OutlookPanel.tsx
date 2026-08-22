import { useOutlookMessages } from "@/hooks/useOutlookMessages"
import { OutlookIcon } from "@/components/dashboard/BrandIcons"
import { Mail } from "lucide-react"

function connectOutlook() {
  window.open("/api/auth/microsoft", "_blank", "width=520,height=680")
}

export function OutlookPanel() {
  const { connected, messages, unread } = useOutlookMessages()

  return (
    <div className="bg-background border-border fixed bottom-4 left-4 flex h-[calc((100vh-6.5rem)/2)] min-h-[220px] w-[calc(25%-2rem)] min-w-[260px] flex-col overflow-hidden rounded-2xl border shadow-2xl">
      <div className="border-border flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-2">
          <OutlookIcon className="h-8 w-8" />
          <span className="text-foreground text-sm font-semibold">Outlook</span>
        </div>
        {connected && unread !== null && (
          <span className="text-muted-foreground text-xs font-semibold">{unread} unread</span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {!connected ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Mail className="text-muted-foreground h-6 w-6" />
            <span className="text-muted-foreground text-sm">Not connected</span>
            <button
              type="button"
              onClick={connectOutlook}
              className="bg-primary text-primary-foreground rounded-md px-3 py-1 text-xs font-medium"
            >
              Connect
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full items-center justify-center">
            <span className="text-muted-foreground text-xs">No unread messages</span>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((m) => (
              <div key={m.id} className="border-border border-b pb-2 last:border-0 last:pb-0">
                <p className="text-foreground truncate text-xs font-semibold">{m.from}</p>
                <a
                  href={m.link}
                  target="_blank"
                  rel="noreferrer"
                  className="text-foreground block truncate text-xs hover:underline"
                >
                  {m.subject}
                </a>
                <p className="text-muted-foreground truncate text-[11px]">{m.preview}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
