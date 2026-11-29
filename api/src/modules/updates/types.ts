export type UpdatesSource = { state: "ok" | "off" | "failed"; why: string | null };
export type UpdatesRead = { source: UpdatesSource; checkedAt: string | null; total: number | null; security: number | null; reboot: boolean | null; stale: boolean };
export type Updates = { read(): Promise<UpdatesRead> };
