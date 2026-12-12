/**
 * Runs `work`, then `cleanup` whether it resolved or threw, as try/finally does.
 * Components call this instead of writing try/finally: React Compiler does not
 * compile a component with try/finally anywhere in it, its handlers included,
 * and an uncompiled component renders every child again each time it renders.
 */
export async function withCleanup<T>(work: () => Promise<T>, cleanup: () => void): Promise<T> {
  try {
    return await work()
  } finally {
    cleanup()
  }
}
