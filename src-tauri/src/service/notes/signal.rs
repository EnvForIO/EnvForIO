//! Wakes a thread that waits for something to do. Unlike a bare `Condvar`,
//! a signal given just before the waiting starts is not lost.

use std::sync::{Condvar, Mutex, PoisonError};
use std::time::Duration;

#[derive(Default)]
pub struct Signal {
    is_given: Mutex<bool>,
    changed: Condvar,
}

impl Signal {
    pub fn give(&self) {
        *self.is_given.lock().unwrap_or_else(PoisonError::into_inner) = true;
        self.changed.notify_all();
    }

    /// Returns when it is given, or was since the last time, or after `most`.
    pub fn wait(&self, most: Duration) {
        let is_given = self.is_given.lock().unwrap_or_else(PoisonError::into_inner);
        let waited = self
            .changed
            .wait_timeout_while(is_given, most, |given| !*given);
        *waited.unwrap_or_else(PoisonError::into_inner).0 = false;
    }
}
