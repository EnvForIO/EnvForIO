//! What time it is, for the notes. A test can set it (`set`), so that hours of
//! typing, saving and writing at the same moment take no time.

#[cfg(test)]
use std::path::Path;
use std::time::{Duration, Instant, SystemTime};

pub fn now() -> Instant {
    #[cfg(test)]
    if let Some(clock) = set::get() {
        return clock.now();
    }
    Instant::now()
}

/// The same as files have it.
pub fn time() -> SystemTime {
    #[cfg(test)]
    if let Some(clock) = set::get() {
        return clock.time();
    }
    SystemTime::now()
}

/// None for a time to come.
pub fn age(at: SystemTime) -> Option<Duration> {
    time().duration_since(at).ok()
}

pub fn sleep(length: Duration) {
    #[cfg(test)]
    if let Some(clock) = set::get() {
        return clock.sleep(length);
    }
    std::thread::sleep(length);
}

/// We have just written this file.
#[cfg(test)]
pub fn wrote(path: &Path) {
    if let Some(clock) = set::get() {
        clock.wrote(path);
    }
}

/// The clock of a test, on its own thread.
#[cfg(test)]
pub mod set {
    use std::cell::RefCell;
    use std::path::Path;
    use std::rc::Rc;
    use std::time::{Duration, Instant, SystemTime};

    pub trait Clock {
        fn now(&self) -> Instant;
        fn time(&self) -> SystemTime;
        fn sleep(&self, length: Duration);
        fn wrote(&self, path: &Path);
    }

    thread_local! {
        static CLOCK: RefCell<Option<Rc<dyn Clock>>> = const { RefCell::new(None) };
    }

    pub fn get() -> Option<Rc<dyn Clock>> {
        CLOCK.with_borrow(Clone::clone)
    }

    pub fn set(clock: Option<Rc<dyn Clock>>) {
        CLOCK.set(clock);
    }
}
