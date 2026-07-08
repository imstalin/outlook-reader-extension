export interface Person {
  name: string;
  email: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  size: string;
  extension: string;
  rawLabel?: string;
}

export interface EmailMessage {
  id: string;
  index: number;
  sender: Person;
  to: Person[];
  cc: Person[];
  sentAt: string | null;
  bodyText: string;
  bodyHtml?: string;
  attachments: AttachmentMeta[];
  isLatest: boolean;
}

export interface EmailThread {
  threadId: string;
  subject: string;
  outlookUrl: string;
  capturedAt: string;
  messages: EmailMessage[];
  latestMessage: EmailMessage;
  source?: { host: string; url: string };
  warnings?: string[];
}

/** Legacy single-message shape for backward compat in storage. */
export interface CapturedEmail {
  messageId: string;
  subject: string;
  senderName: string;
  senderEmail: string;
  recipients: Person[];
  cc: Person[];
  receivedDate: string;
  bodyText: string;
  bodyHtml?: string;
  attachments: AttachmentMeta[];
  capturedAt: string;
  source?: { host: string; url: string };
}
