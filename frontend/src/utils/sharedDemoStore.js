const STORAGE_KEY = 'autonomous-demo-database-v2';
const CHANNEL_NAME = 'autonomous-demo-events-v2';
const LOCK_NAME = 'autonomous-demo-write-lock-v2';

export function createSharedDemoStore() {
  const listeners = new Set();

  const channel =
    typeof BroadcastChannel !== 'undefined'
      ? new BroadcastChannel(CHANNEL_NAME)
      : null;

  let lastRevision = -1;

  function read() {
    const raw = localStorage.getItem(
      STORAGE_KEY
    );

    if (!raw) return null;

    const record = JSON.parse(raw);

    if (
      !record ||
      typeof record.revision !== 'number' ||
      !record.state
    ) {
      throw new Error(
        'Invalid shared demo database.'
      );
    }

    return record;
  }

  function notify(record) {
    if (
      !record ||
      record.revision <= lastRevision
    ) {
      return;
    }

    lastRevision = record.revision;

    for (const listener of listeners) {
      try {
        listener(
          structuredClone(record.state)
        );
      } catch (error) {
        console.error(
          'Shared demo listener failed:',
          error
        );
      }
    }
  }

  function write(state) {
    const previous = read();

    const record = {
      revision:
        (previous?.revision || 0) + 1,
      updatedAt: new Date().toISOString(),
      state: structuredClone(state),
    };

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(record)
    );

    lastRevision = record.revision;

    channel?.postMessage({
      type: 'database.updated',
      revision: record.revision,
    });

    return record;
  }

  function synchronize() {
    try {
      notify(read());
    } catch (error) {
      console.error(
        'Demo synchronization failed:',
        error
      );
    }
  }

  function handleStorage(event) {
    if (event.key === STORAGE_KEY) {
      synchronize();
    }
  }

  function handleMessage(event) {
    if (
      event.data?.type === 'database.updated'
    ) {
      synchronize();
    }
  }

  window.addEventListener(
    'storage',
    handleStorage
  );

  channel?.addEventListener(
    'message',
    handleMessage
  );

  function subscribe(listener) {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }

  async function runExclusive(operation) {
    if (!navigator.locks?.request) {
      throw new Error(
        'Shared demo mode requires Web Locks support. Use Chrome on localhost or HTTPS.'
      );
    }

    return navigator.locks.request(
      LOCK_NAME,
      { mode: 'exclusive' },
      async () => {
        return operation(read()?.state || null);
      }
    );
  }

  function dispose() {
    window.removeEventListener(
      'storage',
      handleStorage
    );

    channel?.removeEventListener(
      'message',
      handleMessage
    );

    channel?.close();

    listeners.clear();
  }

  return {
    read,
    write,
    subscribe,
    runExclusive,
    dispose,
  };
}