import { Badge, type Tone } from "./ui/misc";

const RECIPIENT: Record<string, [string, Tone, string?]> = {
  PENDING: ["Pending", "gray"],
  OPENED: ["Opened", "blue", "WhatsApp was opened for this dealer; not yet marked as sent."],
  COMPLETED: ["Marked sent", "green", "You marked this message as sent in WhatsApp."],
  SKIPPED: ["Skipped", "gray"],
  QUEUED: ["Queued", "gray"],
  SENDING: ["Sending", "blue"],
  ACCEPTED: ["Accepted", "blue", "WhatsApp accepted the message. Sent, delivered and read updates arrive through the webhook."],
  SENT: ["Sent", "blue"],
  DELIVERED: ["Delivered", "green"],
  READ: ["Read", "green"],
  FAILED: ["Failed", "red"],
};

const CAMPAIGN: Record<string, [string, Tone]> = {
  SENDING: ["In progress", "amber"],
  COMPLETED: ["Completed", "green"],
  CANCELLED: ["Stopped", "gray"],
};

export function RecipientStatus({ status }: { status: string }) {
  const [label, tone, title] = RECIPIENT[status] ?? [status, "gray"];
  return (
    <Badge tone={tone} title={title}>
      {label}
    </Badge>
  );
}

export function CampaignStatus({ status }: { status: string }) {
  const [label, tone] = CAMPAIGN[status] ?? [status, "gray"];
  return <Badge tone={tone}>{label}</Badge>;
}

export const METHOD_LABEL: Record<string, string> = { MANUAL: "Manual WhatsApp", API: "WhatsApp API" };
