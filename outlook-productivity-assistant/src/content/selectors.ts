export const SELECTORS = {
  READING_PANE: [
    'div[role="region"][aria-label*="Reading"]',
    'div[role="region"][aria-label*="reading"]',
    'div[role="main"] div[aria-label*="Message body"]',
    'div[role="main"]',
  ],
  SUBJECT: [
    'div[data-app-section="ConversationContainer"] [role="heading"]',
    'div[id*="ConversationReadingPaneContainer"] [role="heading"]',
    'div[role="heading"][aria-level="2"]',
    'span[id*="subjectLine"]',
    'h1[role="heading"]',
  ],
  MESSAGE_ITEM: [
    'div[role="listitem"][data-convid]',
    'div[role="listitem"][aria-expanded]',
    'div[data-convid][role="listitem"]',
    'div[role="article"]',
  ],
  OPEN_MESSAGE_ITEM: [
    'div[role="listitem"][aria-expanded="true"]',
    'div[data-convid][aria-expanded="true"]',
    'div[role="article"]',
    'div[data-app-section="MessageBody"]',
  ],
  SENDER_NAME: [
    'span[automationid="SenderPersonaName"]',
    'div[id*="ItemHeaderSender"] span[role="button"]',
    'button[aria-label*="From"] span',
  ],
  SENDER_EMAIL_HINT: [
    'span[automationid="SenderSmtpAddress"]',
    'span[id*="SenderSmtpAddress"]',
    'span[title*="@"]',
    'a[href^="mailto:"]',
  ],
  RECIPIENTS_CONTAINER: [
    'div[id*="ItemHeaderTo"]',
    'div[aria-label*="To recipients"]',
    'div[aria-label="To"]',
  ],
  CC_CONTAINER: [
    'div[id*="ItemHeaderCc"]',
    'div[aria-label*="Cc recipients"]',
    'div[aria-label="Cc"]',
  ],
  RECIPIENT_PERSONA: [
    'button[aria-label][role="button"]',
    'div[role="button"][aria-label]',
    'span[automationid="RecipientWellPersonaName"]',
  ],
  DATE: [
    'span[automationid="ItemHeaderTimeStamp"]',
    'span[id*="ItemHeaderTimeStamp"]',
    'span[data-testid="SentReceivedSavedTime"]',
    'div[id*="ItemHeader"] span[title*=":"]',
  ],
  BODY: [
    'div[aria-label="Message body"]',
    'div[aria-label*="Message body"]',
    'div[id*="UniqueMessageBody"]',
    'div[role="document"]',
    'div[class*="allowTextSelection"]',
  ],
  ATTACHMENT_ITEM: [
    'div[data-attachment-id]',
    'div[aria-label*="Attachment"]',
    'div[class*="attachmentWell"] div[role="listitem"]',
    'div[role="listitem"][aria-label*="."]',
  ],
  REPLY_COMPOSER: [
    'div[aria-label="Message body"][contenteditable="true"]',
    'div[aria-label*="Message body"][contenteditable="true"]',
    'div[role="textbox"][aria-label*="Message body"]',
    'div[data-app-section="ComposeBody"] div[contenteditable="true"]',
    'div.draftEditorRoot div[contenteditable="true"]',
  ],
} as const;
