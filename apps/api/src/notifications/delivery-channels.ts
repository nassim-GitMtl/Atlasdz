export type NotificationChannels = Readonly<Record<string, () => Promise<unknown>>>;

/** Try every channel; retries skip channels whose success has been stored durably. */
export async function deliverNotificationChannels(
  channels: NotificationChannels,
  completed: Readonly<Record<string, boolean>>,
  recordSuccess: (channel: string) => Promise<void>,
): Promise<void> {
  const results = await Promise.allSettled(
    Object.entries(channels).map(async ([channel, deliver]) => {
      if (completed[channel]) return;
      await deliver();
      await recordSuccess(channel);
    }),
  );
  if (results.some((result) => result.status === 'rejected'))
    throw new Error('NOTIFICATION_CHANNEL_FAILED');
}
