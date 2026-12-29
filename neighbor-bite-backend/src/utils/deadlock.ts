const MAX_TRIES = 3;

function isDeadlock(error: unknown) {
  return (error as { parent?: { code?: string } } | null)?.parent?.code === "ER_LOCK_DEADLOCK";
}

/** Runs a transaction again when MySQL cancelled it to break a deadlock (nothing was saved). */
export async function retryOnDeadlock<T>(run: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries++) {
    try {
      return await run();
    } catch (error) {
      if (tries >= MAX_TRIES || !isDeadlock(error)) throw error;
    }
  }
}
