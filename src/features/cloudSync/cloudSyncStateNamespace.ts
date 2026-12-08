export interface CloudSyncEndpointStateStore {
  getCloudSyncState(key: string): Promise<string | null>
  setCloudSyncState(key: string, value: string): Promise<void>
  deleteCloudSyncState(key: string): Promise<void>
}

/** Scope sync cursors and resumable upload checkpoints to one service origin. */
export function createCloudSyncStateNamespace(
  state: CloudSyncEndpointStateStore,
  namespace: string | null | undefined,
): CloudSyncEndpointStateStore {
  if (!namespace) return state
  const prefix = `cloud-sync-endpoint-v1:${encodeURIComponent(namespace)}:`
  return {
    getCloudSyncState: (key) => state.getCloudSyncState(`${prefix}${key}`),
    setCloudSyncState: (key, value) => state.setCloudSyncState(`${prefix}${key}`, value),
    deleteCloudSyncState: (key) => state.deleteCloudSyncState(`${prefix}${key}`),
  }
}
