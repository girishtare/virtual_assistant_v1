import { getRefreshToken } from "./tokenStore.js"
import { drain } from "./httpUtil.js"

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET
const MS_CLIENT_ID = process.env.MICROSOFT_CLIENT_ID
const MS_CLIENT_SECRET = process.env.MICROSOFT_CLIENT_SECRET
const MS_SCOPE = "offline_access Mail.Read"

async function getGoogleAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken("google")
  if (!refreshToken || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) return null

  try {
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        grant_type: "refresh_token",
      }),
    })
    if (!res.ok) {
      await drain(res)
      return null
    }
    const data = (await res.json()) as { access_token?: string }
    return data.access_token ?? null
  } catch {
    return null
  }
}

async function getMicrosoftAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken("microsoft")
  console.error("[DEBUG ms guard]", {
    hasRefreshToken: !!refreshToken,
    hasClientId: !!MS_CLIENT_ID,
    hasClientSecret: !!MS_CLIENT_SECRET,
  })
  if (!refreshToken || !MS_CLIENT_ID || !MS_CLIENT_SECRET) return null

  try {
    const res = await fetch("https://login.microsoftonline.com/consumers/oauth2/v2.0/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: MS_CLIENT_ID,
        client_secret: MS_CLIENT_SECRET,
        grant_type: "refresh_token",
        scope: MS_SCOPE,
      }),
    })
    if (!res.ok) {
      console.error("[DEBUG ms token] non-ok status:", res.status, await res.text().catch(() => ""))
      return null
    }
    const data = (await res.json()) as { access_token?: string }
    return data.access_token ?? null
  } catch (err) {
    console.error("[DEBUG ms token] threw:", err)
    return null
  }
}

export interface GmailMessageSummary {
  id: string
  from: string
  subject: string
  snippet: string
  link: string
}

interface GmailHeader {
  name: string
  value: string
}

function extractSenderName(from: string): string {
  const match = from.match(/^"?([^"<]+)"?\s*<.*>$/)
  return match ? match[1].trim() : from
}

const GMAIL_DETAIL_CONCURRENCY = 15

async function fetchGmailMessageDetail(
  id: string,
  accessToken: string,
): Promise<GmailMessageSummary | null> {
  try {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
    if (!res.ok) {
      await drain(res)
      return null
    }
    const data = (await res.json()) as {
      id: string
      snippet?: string
      payload?: { headers?: GmailHeader[] }
    }
    const headers = data.payload?.headers ?? []
    const from = headers.find((h) => h.name === "From")?.value ?? "Unknown sender"
    const subject = headers.find((h) => h.name === "Subject")?.value ?? "(no subject)"
    return {
      id: data.id,
      from: extractSenderName(from),
      subject,
      snippet: data.snippet ?? "",
      link: `https://mail.google.com/mail/u/0/#inbox/${data.id}`,
    }
  } catch {
    // A single failed detail fetch (network blip, connection reset under load)
    // shouldn't take down the whole list — just omit that message.
    return null
  }
}

// Practical cap on a small dashboard list, not an API limitation — Gmail's
// search itself already filters to unread only via `q=is:unread`.
export async function getUnreadGmailMessages(maxResults = 100): Promise<GmailMessageSummary[] | null> {
  const accessToken = await getGoogleAccessToken()
  if (!accessToken) return null

  try {
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent("is:unread")}&labelIds=INBOX`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
    if (!listRes.ok) {
      await drain(listRes)
      return null
    }
    const listData = (await listRes.json()) as { messages?: { id: string }[] }
    const ids = listData.messages?.map((m) => m.id) ?? []

    // Fetch message details in bounded batches — firing 50-100+ requests at
    // once risks connection resets and can crash the whole request.
    const messages: GmailMessageSummary[] = []
    for (let i = 0; i < ids.length; i += GMAIL_DETAIL_CONCURRENCY) {
      const batch = ids.slice(i, i + GMAIL_DETAIL_CONCURRENCY)
      const results = await Promise.all(batch.map((id) => fetchGmailMessageDetail(id, accessToken)))
      messages.push(...results.filter((m): m is GmailMessageSummary => m !== null))
    }

    return messages
  } catch {
    return null
  }
}

export async function getGmailUnreadCount(): Promise<number | null> {
  const accessToken = await getGoogleAccessToken()
  if (!accessToken) return null

  try {
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX", {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) {
      await drain(res)
      return null
    }
    const data = (await res.json()) as { messagesUnread?: number }
    return data.messagesUnread ?? 0
  } catch {
    return null
  }
}

export interface OutlookMessageSummary {
  id: string
  from: string
  subject: string
  preview: string
  link: string
}

// Practical cap on a small dashboard list, not an API limitation — filtered
// to unread only via `$filter=isRead eq false`.
export async function getUnreadOutlookMessages(top = 100): Promise<OutlookMessageSummary[] | null> {
  const accessToken = await getMicrosoftAccessToken()
  if (!accessToken) return null

  try {
    const res = await fetch(
      `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=${top}&$filter=${encodeURIComponent("isRead eq false")}&$select=subject,from,bodyPreview,webLink&$orderby=receivedDateTime desc`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    )
    if (!res.ok) {
      await drain(res)
      return null
    }

    const data = (await res.json()) as {
      value?: {
        id: string
        subject?: string
        from?: { emailAddress?: { name?: string } }
        bodyPreview?: string
        webLink?: string
      }[]
    }

    return (data.value ?? []).map((m) => ({
      id: m.id,
      from: m.from?.emailAddress?.name ?? "Unknown sender",
      subject: m.subject ?? "(no subject)",
      preview: m.bodyPreview ?? "",
      link: m.webLink ?? "https://outlook.live.com/mail/0/inbox",
    }))
  } catch {
    return null
  }
}

export async function getOutlookUnreadCount(): Promise<number | null> {
  const accessToken = await getMicrosoftAccessToken()
  if (!accessToken) return null

  try {
    const res = await fetch("https://graph.microsoft.com/v1.0/me/mailFolders/inbox", {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    if (!res.ok) {
      await drain(res)
      return null
    }
    const data = (await res.json()) as { unreadItemCount?: number }
    return data.unreadItemCount ?? 0
  } catch {
    return null
  }
}

export function isGoogleConnected(): boolean {
  return Boolean(getRefreshToken("google"))
}

export function isMicrosoftConnected(): boolean {
  return Boolean(getRefreshToken("microsoft"))
}
