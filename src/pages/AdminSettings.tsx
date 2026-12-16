import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Cloud, RefreshCw } from 'lucide-react';
import AdminSidebar from '@/components/pos/AdminSidebar';

interface SyncStatus {
  mode: string;
  cloudWritesEnabled: boolean;
  backgroundSyncEnabled: boolean;
  pendingChanges: number;
  lastSyncedAtUtc: string | null;
  hasFailures: boolean;
  localOrders: number;
  cloudOrders: number | null;
}

interface ChargeSettings {
  taxEnabled: boolean;
  taxPercent: number;
  serviceEnabled: boolean;
  servicePercent: number;
}

const AdminSettings = () => {
  const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000';
  const queryClient = useQueryClient();

  const { data: settings } = useQuery<ChargeSettings>({
    queryKey: ['charges'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/charges`);
      if (!res.ok) throw new Error('Failed to load charges');
      return res.json();
    },
  });

  const { data: syncStatus, refetch: refetchSync, isFetching: isSyncFetching } = useQuery<SyncStatus>({
    queryKey: ['sync-status'],
    queryFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/sync/status`);
      if (!res.ok) throw new Error('Failed to load sync status');
      return res.json();
    },
  });

  const backfillMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/sync/backfill`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Backfill failed');
      return data as { syncedCount: number; skippedCount: number; totalLocal: number; totalCloud: number };
    },
    onSuccess: (data) => {
      toast.success(`${data.syncedCount} old orders synced to Cloud! (Cloud total: ${data.totalCloud})`);
      refetchSync();
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Failed to sync old orders');
    },
  });

  const [local, setLocal] = useState<ChargeSettings | null>(null);

  const current = local ?? settings ?? {
    taxEnabled: true,
    taxPercent: 5,
    serviceEnabled: true,
    servicePercent: 2,
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${API_BASE_URL}/api/charges`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(current),
      });
      if (!res.ok) throw new Error('Failed to update charges');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['charges'] });
    },
  });

  const setField = (patch: Partial<ChargeSettings>) => {
    setLocal(prev => ({ ...(prev ?? current), ...patch }));
  };

  return (
    <AdminSidebar>
      <div className="p-8 space-y-8">
        <div>
          <h1 className="text-2xl font-bold mb-1">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Configure tax and service charges applied to orders
          </p>
        </div>

        <div className="max-w-xl bg-card rounded-2xl border p-6 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Tax</p>
                <p className="text-xs text-muted-foreground">
                  Enable or disable tax and set percentage
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={current.taxEnabled}
                  onChange={e => setField({ taxEnabled: e.target.checked })}
                />
                <span>Enable</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                className="w-24 h-10 rounded-md border px-3 text-sm bg-background"
                value={current.taxPercent}
                onChange={e => setField({ taxPercent: Number(e.target.value) })}
                min={0}
              />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-medium">Service charge</p>
                <p className="text-xs text-muted-foreground">
                  Enable or disable service charge and set percentage
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={current.serviceEnabled}
                  onChange={e => setField({ serviceEnabled: e.target.checked })}
                />
                <span>Enable</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                className="w-24 h-10 rounded-md border px-3 text-sm bg-background"
                value={current.servicePercent}
                onChange={e => setField({ servicePercent: Number(e.target.value) })}
                min={0}
              />
              <span className="text-sm text-muted-foreground">%</span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLocal(null)}
              className="h-10 px-4 rounded-md border text-sm"
            >
              Reset
            </button>
            <button
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              className="h-10 px-5 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>

        {/* Cloud Sync & Backfill */}
        <div className="bg-card rounded-2xl border p-6 space-y-5 mt-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Cloud className="w-5 h-5 text-primary" />
              <div>
                <h2 className="font-semibold text-lg">Cloud Sync &amp; Backfill</h2>
                <p className="text-xs text-muted-foreground">
                  Local aur Cloud orders ka status dekhein aur purane missing orders sync karein
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-primary/10 text-primary">
              Mode: {syncStatus?.mode ?? '...'}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border p-3 bg-muted/30">
              <p className="text-xs text-muted-foreground">Local Orders</p>
              <p className="text-xl font-bold mt-0.5">{syncStatus?.localOrders ?? '-'}</p>
            </div>
            <div className="rounded-xl border p-3 bg-muted/30">
              <p className="text-xs text-muted-foreground">Cloud Orders</p>
              <p className="text-xl font-bold mt-0.5">{syncStatus?.cloudOrders ?? '-'}</p>
            </div>
            <div className="rounded-xl border p-3 bg-muted/30">
              <p className="text-xs text-muted-foreground">Pending Outbox</p>
              <p className="text-xl font-bold mt-0.5">{syncStatus?.pendingChanges ?? 0}</p>
            </div>
            <div className="rounded-xl border p-3 bg-muted/30">
              <p className="text-xs text-muted-foreground">Last Synced</p>
              <p className="text-xs font-medium mt-1.5">
                {syncStatus?.lastSyncedAtUtc
                  ? new Date(syncStatus.lastSyncedAtUtc).toLocaleString()
                  : 'Not yet'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => refetchSync()}
              disabled={isSyncFetching}
              className="h-10 px-4 rounded-md border text-sm font-medium flex items-center gap-2 hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncFetching ? 'animate-spin' : ''}`} />
              Refresh Status
            </button>
            <button
              type="button"
              onClick={() => backfillMutation.mutate()}
              disabled={backfillMutation.isPending || !syncStatus?.backgroundSyncEnabled}
              className="h-10 px-5 rounded-md bg-primary text-primary-foreground text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
            >
              <Cloud className="w-4 h-4" />
              {backfillMutation.isPending ? 'Syncing...' : 'Sync Old Orders to Cloud'}
            </button>
          </div>
        </div>
      </div>
    </AdminSidebar>
  );
};

export default AdminSettings;

