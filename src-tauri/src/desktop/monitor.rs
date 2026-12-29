//! The monitor's sampling thread. While some window watches, it reads every
//! machine on the overview once a second and emits one `monitor-samples`
//! batch to every window: a window says so when it shows readings and again
//! when it stops (closed, hidden or minimized).
//!
//! A card on the desktop watches slowly: with only such watchers every machine
//! is read twice a minute, on one lasting connection. One window that shows
//! Monitor makes it once a second for all.
//!
//! With no watchers it reads, once a minute, only the machines somebody
//! waits for (`wanted`): those with alerts on and a job of the user's still
//! running, and those of a request for free cards. One that is both is read
//! once. The other sources are paused (remote sessions close). With none of
//! those either, it sleeps until a watcher arrives. When jobs are found to
//! have ended, those of machines with alerts on go out as `jobs-ended`; the
//! main window turns them into notifications and, also when there is none to
//! tell of, reads the jobs again. The end of a request for free cards goes
//! out as `card-request-over`.

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::Duration;

use chrono::Local;
use rusqlite::Connection;
use tauri::{AppHandle, Emitter, Manager, Runtime};

use crate::config::AppState;
use crate::domain::free_cards::CardWatch;
use crate::entity::job::JobRecord;
use crate::entity::monitor::{MachineInfo, MachineSample, MonitorTarget};
use crate::errors::AppResult;
use crate::providers::monitor::base::MonitorSource;
use crate::providers::monitor::factory;
use crate::service::machines;

pub const SAMPLES_EVENT: &str = "monitor-samples";
pub const JOBS_ENDED: &str = "jobs-ended";
pub const CARD_REQUEST_OVER: &str = "card-request-over";
const INTERVAL: Duration = Duration::from_secs(1);
/// With no watchers: seconds between a machine's readings, and how often
/// the thread looks whether one has come.
const SLOW: u64 = 60;
/// With only cards watching: seconds between a machine's readings.
const GLANCE: u64 = 30;
const LOOK: Duration = Duration::from_secs(5);

/// How closely a window watches.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Pace {
    Glance, // a card on the desktop
    Live,   // the Monitor page
}

type Watchers = HashMap<String, Pace>; // by the window's label
type Sources = Vec<(MonitorTarget, Box<dyn MonitorSource>)>;

pub struct Monitor {
    sources: Mutex<Sources>,
    watchers: Mutex<Watchers>,
    wake: Condvar,
    latest: Mutex<Vec<MachineSample>>,
}

impl Monitor {
    /// A window starts or, with None, stops showing readings.
    pub fn watch(&self, window: &str, pace: Option<Pace>) {
        let mut watchers = self.watchers.lock().unwrap();
        if let Some(pace) = pace {
            watchers.insert(window.to_string(), pace);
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

    /// Tries the machines that do not answer now, not at their next turn.
    pub fn retry(&self) {
        for (_, source) in self.sources.lock().unwrap().iter_mut() {
            source.retry();
        }
    }

    /// The last batch, so a window that just opened has something to show.
    pub fn latest(&self) -> Vec<MachineSample> {
        self.latest.lock().unwrap().clone()
    }

    /// That of the window that watches closest.
    fn pace(&self) -> Option<Pace> {
        closest(&self.watchers.lock().unwrap())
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

    /// Sleep for `time`, or until a window watches closer than `now`.
    fn wait_a_while(&self, time: Duration, now: Option<Pace>) {
        let watchers = self.watchers.lock().unwrap();
        drop(
            self.wake
                .wait_timeout_while(watchers, time, |w| closest(w) <= now)
                .unwrap(),
        );
    }

    /// One look at the machines, at the pace of who watches; None when there
    /// is nobody to read for. `wanted`: those to read while nobody watches.
    fn look(
        &self,
        pace: Option<Pace>,
        wanted: impl FnOnce() -> HashSet<MonitorTarget>,
    ) -> Option<Vec<MachineSample>> {
        match pace {
            Some(Pace::Live) => Some(self.sample(1, |_| true)),
            Some(Pace::Glance) => Some(self.sample(GLANCE, |_| true)),
            None => {
                let wanted = wanted();
                (!wanted.is_empty()).then(|| self.sample(SLOW, |target| wanted.contains(target)))
            }
        }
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

fn closest(watchers: &Watchers) -> Option<Pace> {
    watchers.values().max().copied()
}

/// The machines to read while no window shows them.
fn wanted(db: &Connection) -> AppResult<HashSet<MonitorTarget>> {
    let mut machines: HashSet<_> = machines::alerts::busy(db)?.into_iter().collect();
    machines.extend(machines::card_request::servers(db)?);
    Ok(machines)
}

/// Takes the batch's new readings into the job records. Some when jobs have
/// ended: those to tell the user of. `read` holds each machine's last reading
/// taken in: a source gives the same one until the next arrives.
fn follow_jobs(
    state: &AppState,
    batch: &[MachineSample],
    read: &mut HashMap<MonitorTarget, u64>,
) -> AppResult<Option<Vec<JobRecord>>> {
    let db = state.db();
    let alerts = machines::alerts::list(&db)?;
    let my_names = machines::me::list(&db)?;
    let mut told = None;
    for MachineSample { target, sample } in batch {
        if read.insert(target.clone(), sample.at_ms) == Some(sample.at_ms) {
            continue;
        }
        let tells = alerts.contains(target);
        let ended = machines::jobs::follow(&db, target, sample, &my_names, tells)?;
        if !ended.is_empty() {
            let told = told.get_or_insert_with(Vec::new);
            told.extend(ended.into_iter().filter(|_| tells));
        }
    }
    Ok(told)
}

/// Looks for the cards of the request in new readings, and says so when it is
/// over.
fn follow_request<R: Runtime>(app: &AppHandle<R>, cards: &mut CardWatch, batch: &[MachineSample]) {
    let now = Local::now().timestamp_millis();
    let state = app.state::<AppState>();
    let over = machines::card_request::follow(&state.db(), cards, batch, now);
    match over {
        Ok(Some(request)) => {
            let _ = app.emit(CARD_REQUEST_OVER, &request);
        }
        Ok(None) => {}
        Err(e) => log::warn!("could not look for free cards: {e}"),
    }
}

pub fn start<R: Runtime>(app: &AppHandle<R>, machines: Vec<MonitorTarget>) {
    let monitor = Arc::new(Monitor {
        sources: Mutex::new(Vec::new()),
        watchers: Mutex::default(),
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
            let mut cards = CardWatch::default();
            // A request that ran out while EnvForIO was closed: no server is
            // to be read for it.
            follow_request(&app, &mut cards, &[]);
            loop {
                let pace = monitor.pace();
                let wanted = || wanted(&app.state::<AppState>().db()).unwrap_or_default();
                let Some(batch) = monitor.look(pace, wanted) else {
                    monitor.wait_for_watchers();
                    continue;
                };
                if pace.is_some() {
                    if let Err(e) = app.emit(SAMPLES_EVENT, &batch) {
                        log::warn!("could not send monitor samples: {e}");
                    }
                    monitor.latest.lock().unwrap().clone_from(&batch);
                }
                match follow_jobs(&app.state::<AppState>(), &batch, &mut read) {
                    Ok(Some(told)) => {
                        let _ = app.emit(JOBS_ENDED, &told);
                    }
                    Ok(None) => {}
                    Err(e) => log::warn!("could not follow jobs: {e}"),
                }
                follow_request(&app, &mut cards, &batch);
                match monitor.pace() {
                    Some(Pace::Live) => thread::sleep(INTERVAL),
                    pace => monitor.wait_a_while(LOOK, pace),
                }
            }
        })
        .expect("spawn the monitor thread");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_in_memory;
    use crate::entity::card_request::CardWish;
    use crate::entity::monitor::Sample;

    /// Writes down what is asked of it.
    struct Fake(Arc<Mutex<Vec<String>>>);

    impl MonitorSource for Fake {
        fn info(&mut self) -> MachineInfo {
            MachineInfo::default()
        }
        fn sample(&mut self) -> Option<Sample> {
            self.0.lock().unwrap().push("read".into());
            Some(Sample::default())
        }
        fn every(&mut self, seconds: u64) {
            self.0.lock().unwrap().push(format!("every {seconds}"));
        }
        fn pause(&mut self) {
            self.0.lock().unwrap().push("closed".into());
        }
    }

    /// A monitor of these hosts, and what each is asked.
    fn faked(hosts: &[MonitorTarget; 2]) -> (Monitor, [Arc<Mutex<Vec<String>>>; 2]) {
        let logs = hosts.clone().map(|_| Arc::new(Mutex::new(Vec::new())));
        let mut sources: Sources = Vec::new();
        for (host, log) in hosts.iter().zip(&logs) {
            sources.push((host.clone(), Box::new(Fake(log.clone()))));
        }
        let monitor = Monitor {
            sources: Mutex::new(sources),
            watchers: Mutex::default(),
            wake: Condvar::new(),
            latest: Mutex::new(Vec::new()),
        };
        (monitor, logs)
    }

    #[test]
    fn a_card_alone_reads_twice_a_minute_and_the_page_once_a_second() {
        let ssh = |host: &str| MonitorTarget::Ssh { host: host.into() };
        let (monitor, logs) = faked(&[ssh("asked"), ssh("other")]);
        let look = || {
            let wanted = || HashSet::from([ssh("asked")]);
            assert!(monitor.look(monitor.pace(), wanted).is_some());
            logs.each_ref()
                .map(|log| std::mem::take(&mut *log.lock().unwrap()))
        };
        let glance = [vec!["every 30", "read"], vec!["every 30", "read"]];
        let live = [vec!["every 1", "read"], vec!["every 1", "read"]];

        monitor.watch("card-gpus", Some(Pace::Glance));
        assert_eq!(look(), glance);
        monitor.watch("main", Some(Pace::Live));
        assert_eq!(look(), live);
        monitor.watch("duo-card", Some(Pace::Glance));
        assert_eq!(look(), live);
        // The page is left or its window hidden: the cards go on.
        monitor.watch("main", None);
        assert_eq!(look(), glance);
        monitor.watch("card-gpus", None);
        assert_eq!(look(), glance);

        // Nothing shows them: as without cards.
        monitor.watch("duo-card", None);
        assert_eq!(look(), [vec!["every 60", "read"], vec!["closed"]]);
        assert!(monitor.look(monitor.pace(), HashSet::new).is_none());
    }

    #[test]
    fn the_page_does_not_wait_for_a_slow_look_to_end() {
        let (monitor, _) = faked(&[MonitorTarget::Local, MonitorTarget::Local]);
        let monitor = Arc::new(monitor);
        monitor.watch("card-gpus", Some(Pace::Glance));
        let page = monitor.clone();
        let opens = thread::spawn(move || page.watch("main", Some(Pace::Live)));
        let start = std::time::Instant::now();
        monitor.wait_a_while(Duration::from_secs(20), Some(Pace::Glance));
        assert!(start.elapsed() < Duration::from_secs(10));
        opens.join().unwrap();
        // Another card changes nothing.
        monitor.watch("duo-card", Some(Pace::Glance));
        let start = std::time::Instant::now();
        monitor.wait_a_while(Duration::from_millis(50), Some(Pace::Live));
        assert!(start.elapsed() >= Duration::from_millis(50));
    }

    #[test]
    fn unwatched_it_reads_only_the_servers_of_the_request_and_then_lets_go() {
        let db = open_in_memory();
        let ssh = |host: &str| MonitorTarget::Ssh { host: host.into() };
        let hosts = [ssh("asked"), ssh("other")];
        for host in &hosts {
            machines::add(&db, host).unwrap();
        }
        let (monitor, logs) = faked(&hosts);
        let pass = || {
            let wanted = wanted(&db).unwrap();
            monitor.sample(SLOW, |target| wanted.contains(target));
            logs.each_ref()
                .map(|log| std::mem::take(&mut *log.lock().unwrap()))
        };

        let wish = CardWish {
            count: 2,
            memory_gb: None,
            servers: vec![ssh("asked")],
        };
        // With alerts on as well, it is still read once.
        machines::alerts::set(&db, &ssh("asked"), true).unwrap();
        db.execute(
            "INSERT INTO jobs (machine_kind, machine_name, pid, name, gpus, started_at,
                               last_seen_at)
             VALUES ('ssh', 'asked', 1, 'a.py', '0', 0, 0)",
            [],
        )
        .unwrap();
        machines::card_request::ask(&db, wish, None, 0).unwrap();
        assert_eq!(pass(), [vec!["every 60", "read"], vec!["closed"]]);

        db.execute("DELETE FROM jobs", []).unwrap();
        assert_eq!(pass(), [vec!["every 60", "read"], vec!["closed"]]);
        machines::card_request::end(&db).unwrap();
        assert_eq!(pass(), [vec!["closed"], vec!["closed"]]);
    }
}
