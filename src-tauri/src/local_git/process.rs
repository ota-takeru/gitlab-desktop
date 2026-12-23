//! A git command together with everything it starts. On Windows `git.exe` on
//! PATH is often a launcher that starts the git doing the work, and git starts
//! filters and hooks, so stopping the first process alone leaves the rest
//! running. The command and its descendants therefore share a job object.
use std::process::ExitStatus;
use tokio::process::{Child, Command};

pub(super) struct GitProcess {
    pub(super) child: Child,
    /// None when Windows refused a job: then only the command itself is stopped.
    #[cfg(windows)]
    job: Option<job::Job>,
}

impl GitProcess {
    #[cfg(windows)]
    pub(super) fn spawn(command: &mut Command) -> std::io::Result<Self> {
        // CREATE_NO_WINDOW: reading the clone must not open a console window.
        const NO_WINDOW: u32 = 0x0800_0000;
        // The command starts suspended, so it cannot start anything before it is in the job.
        const SUSPENDED: u32 = 0x4;
        let job = job::Job::new().ok();
        command.creation_flags(NO_WINDOW | if job.is_some() { SUSPENDED } else { 0 });
        let mut child = command.spawn()?;
        let Some(job) = job else {
            return Ok(Self { child, job: None });
        };
        let process = child
            .raw_handle()
            .ok_or_else(|| std::io::Error::other("the command has already ended"))?;
        let assigned = job.assign(process).is_ok();
        if let Err(error) = job::resume(process) {
            let _ = child.start_kill();
            return Err(error);
        }
        Ok(Self {
            child,
            job: assigned.then_some(job),
        })
    }

    #[cfg(not(windows))]
    pub(super) fn spawn(command: &mut Command) -> std::io::Result<Self> {
        Ok(Self {
            child: command.spawn()?,
        })
    }

    /// Stops the command and what it started. Dropping it before `wait` ends does the same.
    pub(super) fn stop(&mut self) {
        #[cfg(windows)]
        drop(self.job.take());
        let _ = self.child.start_kill();
    }

    /// Waits for the command to end by itself. What it leaves running on
    /// purpose, such as git's file-system monitor, then stays.
    pub(super) async fn wait(&mut self) -> std::io::Result<ExitStatus> {
        let status = self.child.wait().await?;
        #[cfg(windows)]
        if let Some(job) = self.job.take() {
            job.release();
        }
        Ok(status)
    }
}

#[cfg(windows)]
mod job {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    /// Closing the only handle to the job, also when the app ends, stops every process in it.
    pub(super) struct Job(OwnedHandle);

    impl Job {
        pub(super) fn new() -> windows::core::Result<Self> {
            // SAFETY: a job without a name or security attributes; the returned handle is owned here only.
            let job = unsafe {
                let handle = CreateJobObjectW(None, None)?;
                Self(OwnedHandle::from_raw_handle(handle.0))
            };
            job.limit(JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE)?;
            Ok(job)
        }

        pub(super) fn assign(&self, process: RawHandle) -> windows::core::Result<()> {
            // SAFETY: both handles are open: the job's is owned, and the caller holds the process.
            unsafe { AssignProcessToJobObject(self.handle(), HANDLE(process)) }
        }

        /// Closes the job without stopping what is left in it.
        pub(super) fn release(self) {
            let _ = self.limit(Default::default());
        }

        fn handle(&self) -> HANDLE {
            HANDLE(self.0.as_raw_handle())
        }

        fn limit(
            &self,
            flags: windows::Win32::System::JobObjects::JOB_OBJECT_LIMIT,
        ) -> windows::core::Result<()> {
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = flags;
            // SAFETY: the pointer and size name the structure this information class takes.
            unsafe {
                SetInformationJobObject(
                    self.handle(),
                    JobObjectExtendedLimitInformation,
                    (&raw const limits).cast(),
                    size_of_val(&limits) as u32,
                )
            }
        }
    }

    /// Lets a process that was started suspended run.
    pub(super) fn resume(process: RawHandle) -> std::io::Result<()> {
        // The documented ResumeThread needs the first thread's handle, which the
        // standard library does not give out on the stable toolchain.
        #[link(name = "ntdll", kind = "raw-dylib")]
        extern "system" {
            fn NtResumeProcess(process: RawHandle) -> i32;
        }
        // SAFETY: the caller holds the process handle open.
        let status = unsafe { NtResumeProcess(process) };
        if status < 0 {
            return Err(std::io::Error::other("the command could not be resumed"));
        }
        Ok(())
    }
}
