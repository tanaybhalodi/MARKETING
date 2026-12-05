export async function register() {
  // The WhatsApp send queue runs inside the server process unless an external cron drives it (QUEUE_MODE=cron).
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.QUEUE_MODE !== "cron") {
    const { startQueueLoop } = await import("./lib/whatsapp/queue");
    startQueueLoop();
  }
}
