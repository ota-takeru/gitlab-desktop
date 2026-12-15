use super::AppError;
use std::future::Future;
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;
use tokio::sync::{watch, OnceCell};

/// Only overlapping reads in this live session can share a check. No cached
/// answer survives the group, even if a later page asks for the same revision.
#[derive(Default)]
pub(crate) struct DiffChecks(Mutex<Weak<Batch>>);

struct Batch {
    project: String,
    iid: String,
    sha: String,
    before: OnceCell<Result<(), AppError>>,
    after: OnceCell<Result<(), AppError>>,
    readers: watch::Sender<()>,
}

impl DiffChecks {
    fn join(&self, project: &str, iid: &str, sha: &str) -> (Arc<Batch>, watch::Receiver<()>) {
        let mut slot = self.0.lock().unwrap();
        if let Some(batch) = slot.upgrade() {
            if batch.project == project && batch.iid == iid && batch.sha == sha {
                // Register before testing the admission cutoff, so the last
                // reader cannot start the final check ahead of this page.
                let reader = batch.readers.subscribe();
                if !batch.before.initialized() {
                    return (batch, reader);
                }
            }
        }
        let (readers, reader) = watch::channel(());
        let batch = Arc::new(Batch {
            project: project.into(),
            iid: iid.into(),
            sha: sha.into(),
            before: OnceCell::new(),
            after: OnceCell::new(),
            readers,
        });
        *slot = Arc::downgrade(&batch);
        (batch, reader)
    }

    pub(super) async fn read<T, F: Future<Output = Result<(), AppError>>>(
        &self,
        project: &str,
        iid: &str,
        sha: &str,
        check: impl Fn() -> F,
        page: impl Future<Output = Result<T, AppError>>,
    ) -> Result<T, AppError> {
        let (batch, reader) = self.join(project, iid, sha);
        let (_, data) = tokio::try_join!(
            async { batch.before.get_or_init(&check).await.clone() },
            page
        )?;
        // A cancelled or failed page also drops its receiver. A slow page
        // must not hold up the rest of the screen for a network timeout.
        drop(reader);
        if tokio::time::timeout(Duration::from_millis(20), batch.readers.closed())
            .await
            .is_ok()
        {
            batch.after.get_or_init(check).await.clone()?;
        } else {
            check().await?;
        }
        Ok(data)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    #[tokio::test]
    async fn overlapping_pages_share_checks_and_reject_a_push_after_either_read() {
        let checks = DiffChecks::default();
        let calls = Cell::new(0);
        let pages = Cell::new(0);
        let check = || async {
            calls.set(calls.get() + 1);
            tokio::task::yield_now().await;
            if calls.get() == 2 {
                assert_eq!(pages.get(), 3);
                return Err(super::super::stale_merge_request());
            }
            Ok(())
        };
        let read = || {
            checks.read("42", "9", "abc", check, async {
                tokio::task::yield_now().await;
                pages.set(pages.get() + 1);
                Ok(())
            })
        };
        let (a, b, c) = tokio::join!(read(), read(), read());
        for result in [a, b, c] {
            assert_eq!(result.unwrap_err().code, "INVALID_INPUT");
        }
        assert_eq!(calls.get(), 2);
        read().await.unwrap();
        assert_eq!(calls.get(), 4);
    }

    #[tokio::test]
    async fn a_different_revision_or_a_late_page_cannot_join() {
        let checks = DiffChecks::default();
        let (first, _reader) = checks.join("1", "2", "a");
        let (other, _reader) = checks.join("1", "2", "b");
        assert!(!Arc::ptr_eq(&first, &other));
        other.before.set(Ok(())).unwrap();
        let (late, _reader) = checks.join("1", "2", "b");
        assert!(!Arc::ptr_eq(&other, &late));
    }

    #[tokio::test]
    async fn a_slow_reader_gets_its_own_confirmation() {
        let checks = DiffChecks::default();
        let calls = Cell::new(0);
        let check = || async {
            calls.set(calls.get() + 1);
            tokio::task::yield_now().await;
            Ok(())
        };
        let (send, receive) = tokio::sync::oneshot::channel();
        let fast = async {
            checks
                .read("1", "2", "a", check, async { Ok(()) })
                .await
                .unwrap();
            send.send(()).unwrap();
        };
        let slow = checks.read("1", "2", "a", check, async {
            receive.await.unwrap();
            Ok(())
        });
        let (_, result) = tokio::join!(fast, slow);
        result.unwrap();
        assert_eq!(calls.get(), 3);
    }
}
