"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { settleCampaign, UNCERTAIN } from "@/lib/campaigns";
import { db } from "@/lib/db";

/** Manual sending: the user tells us what happened in their WhatsApp. */
export async function markRecipient(recipientId: string, status: "PENDING" | "OPENED" | "COMPLETED" | "SKIPPED") {
  await requireUser();
  z.enum(["PENDING", "OPENED", "COMPLETED", "SKIPPED"]).parse(status);
  const r = await db.campaignRecipient.findUniqueOrThrow({ where: { id: recipientId }, include: { campaign: { select: { method: true } } } });
  if (r.campaign.method !== "MANUAL") throw new Error("Only manual messages can be marked by hand.");
  if (status === "OPENED" && r.status === "COMPLETED") return; // reopening a sent chat keeps it sent
  await db.campaignRecipient.update({ where: { id: recipientId }, data: { status } });
  await settleCampaign(r.campaignId);
  refresh();
}

/** Stops an API campaign: messages not yet handed to WhatsApp are skipped. */
export async function stopCampaign(campaignId: string) {
  await requireUser();
  await db.$transaction([
    db.campaign.update({ where: { id: campaignId }, data: { status: "CANCELLED", completedAt: new Date() } }),
    db.campaignRecipient.updateMany({ where: { campaignId, status: { in: ["QUEUED", "PENDING", "OPENED"] } }, data: { status: "SKIPPED", error: "Stopped before sending" } }),
  ]);
  refresh();
}

/** Puts failed API messages back in the queue, except ones that may already have reached the dealer. */
export async function retryFailed(campaignId: string) {
  await requireUser();
  const { count } = await db.campaignRecipient.updateMany({
    where: { campaignId, status: "FAILED", NOT: { error: { startsWith: UNCERTAIN } } },
    data: { status: "QUEUED", attempts: 0, nextAttemptAt: null, error: null },
  });
  if (count) await db.campaign.update({ where: { id: campaignId }, data: { status: "SENDING", completedAt: null } });
  refresh();
  return count;
}
