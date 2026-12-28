//! The monitor's sampling thread. While some window watches, it reads every
//! machine on the overview once a second and emits one `monitor-samples`
//! batch to every window: a window says so when it shows readings and again
//! when it stops (closed, hidden or minimized).
//!
//! With no watchers it reads, once a minute, only the machines with alerts
//! on and a job of the user's still running; the other sources are paused
//! (remote sessions close). With none of those either, it sleeps until a
//! watcher arrives. Jobs found to have ended go out as `jobs-ended`; the
//! main window turns them into notifications.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::config::AppState;
use crate::entity::job::JobRecord;
use crate::entity::monitor::{MachineInfo, MachineSample, MonitorTarget};
use crate::errors::AppResult;
use crate::providers::monitor::base::MonitorSource;
use crate::providers::monitor::factory;
use crate::service::machines;

pub const SAMPLES_EVENT: &str = "monitor-samples";
pub const JOBS_ENDED: &str = "jobs-ended";
const INTERVAL: Duration = Duration::from_secs(1);
/// With no watchers: seconds between a machine's readings, and how often
/// the thread looks whether one has come.
const SLOW: u64 = 60;
const LOOK: Duration = Duration::from_secs(5);

type Sources = Vec<(MonitorTarget, Box<dyn MonitorSource>)>;

pub struct Monitor {
    sources: Mutex<Sources>,
    watchers: Mutex<HashSet<String>>,
    wake: Condvar,
    latest: Mutex<Vec<MachineSample>>,
}

impl Monitor {
    /// A window starts (`on`) or stops showing readings.
    pub fn watch(&self, window: &str, on: bool) {
        let mut watchers = self.watchers.lock().unwrap();
        if on {
            watchers.insert(window.to_string());
            self.wake.notify_all();
        } else {
            watchers.remove(window);
        }
    }

    /// Read these machines from now on, in this order. Sources already open
    /// are kept (no reconnect); dropped ones close their sessions.
    pub fn set_machines(&self, machines: Vec<MonitorTarget>) {
        let mut sources = self.sources.lock().unwrap();
        let mut old = std::mem::take(&mut *sources);
        for target in machines {
            let source = match old.iter().position(|(t, _)| *t == target) {
                Some(i) => old.remove(i).1,
                None => factory::open(&target),
            };
            sources.push((target, source));
        }
        self.latest
            .lock()
            .unwrap()
            .retain(|m| sources.iter().any(|(t, _)| *t == m.target));
    }

    pub fn info(&self, target: &MonitorTarget) -> Option<MachineInfo> {
        let mut sources = self.sources.lock().unwrap();
        sources
            .iter_mut()
            .find(|(t, _)| t == target)
            .map(|(_, s)| s.info())
    }

    /// The last batch, so a window that just opened has something to show.
    pub fn latest(&self) -> Vec<MachineSample> {
        self.latest.lock().unwrap().clone()
    }

    fn is_watched(&self) -> bool {
        !self.watchers.lock().unwrap().is_empty()
    }

    fn wait_for_watchers(&self) {
        let watchers = self.watchers.lock().unwrap();
        if watchers.is_empty() {
            for (_, source) in self.sources.lock().unwrap().iter_mut() {
                source.pause();
            }
        }
        drop(self.wake.wait_while(watchers, |w| w.is_empty()).unwrap());
    }

    /// Sleep for `time`, or until a window starts watching.
    fn wait_a_while(&self, time: Duration) {
        let watchers = self.watchers.lock().unwrap();
        drop(
            self.wake
                .wait_timeout_while(watchers, time, |w| w.is_empty())
                .unwrap(),
        );
    }

    /// Reads the machines `wanted` picks, `seconds` apart; pauses the rest.
    fn sample(&self, seconds: u64, wanted: impl Fn(&MonitorTarget) -> bool) -> Vec<MachineSample> {
        let mut sources = self.sources.lock().unwrap();
        let mut batch = Vec::new();
        for (target, source) in sources.iter_mut() {
            if !wanted(target) {
                source.pause();
                continue;
            }
            source.every(seconds);
            batch.extend(source.sample().map(|sample| MachineSample {
                target: target.clone(),
                sample,
            }));
        }
        batch
    }
}

/// Takes the batch's new readings of machines with alerts on into the job
/// records. `read` holds each machine's last reading taken in: a source
/// gives the same one until the next arrives.
fn follow_jobs(
    state: &AppState,
    batch: &[MachineSample],
    read: &mut HashMap<MonitorTarget, u64>,
) -> AppResult<Vec<JobRecord>> {
    let db = state.db();
    let alerts = machines::alerts::list(&db)?;
    let my_names = machines::me::list(&db)?;
    let mut ended = Vec::new();
    for MachineSample { target, sample } in batch {
        if alerts.contains(target)
            && read.insert(target.clone(), sample.at_ms) != Some(sample.at_ms)
        {
            ended.extend(machines::jobs::follow(&db, target, sample, &my_names)?);
        }
    }
    Ok(ended)
}

pub fn start<R: Runtime>(app: &AppHandle<R>, machines: Vec<MonitorTarget>) {
    let monitor = Arc::new(Monitor {
        sources: Mutex::new(Vec::new()),
        watchers: Mutex::new(HashSet::new()),
        wake: Condvar::new(),
        latest: Mutex::new(Vec::new()),
    });
    monitor.set_machines(machines);
    app.manage(monitor.clone());
    let app = app.clone();
    thread::Builder::new()
        .name("monitor".into())
        .spawn(move || {
            let mut read = HashMap::new();
            loop {
                let batch = if monitor.is_watched() {
                    let batch = monitor.sample(1, |_| true);
                    if let Err(e) = app.emit(SAMPLES_EVENT, &batch) {
                        log::warn!("could not send monitor samples: {e}");
                    }
                    monitor.latest.lock().unwrap().clone_from(&batch);
                    batch
                } else {
                    let busy = machines::alerts::busy(&app.state::<AppState>().db());
                    let busy = busy.unwrap_or_default();
                    if busy.is_empty() {
                        monitor.wait_for_watchers();
                        continue;
                    }
                    monitor.sample(SLOW, |target| busy.contains(target))
                };
                match follow_jobs(&app.state::<AppState>(), &batch, &mut read) {
                    Ok(ended) if !ended.is_empty() => {
                        let _ = app.emit(JOBS_ENDED, &ended);
                    }
                    Ok(_) => {}
                    Err(e) => log::warn!("could not follow jobs: {e}"),
                }
                if monitor.is_watched() {
                    thread::sleep(INTERVAL);
                } else {
                    monitor.wait_a_while(LOOK);
                }
            }
        })
        .expect("spawn the monitor thread");
}
