//! The machine EnvForIO runs on, read with `sysinfo` (CPU, memory, drives)
//! and NVML (NVIDIA cards). Network traffic and the whole process list are
//! not read; only the GPUs' programs are looked
//! up, for their user and run time.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use sysinfo::{
    CpuRefreshKind, DiskRefreshKind, Disks, MemoryRefreshKind, Pid, ProcessRefreshKind,
    ProcessesToUpdate, System, UpdateKind, Users,
};

use super::base::MonitorSource;
use super::nvidia::Nvidia;
use crate::domain::monitor::per_second;
use crate::entity::monitor::{
    CpuSample, DiskIoSample, Drive, GpuSample, MachineInfo, MemorySample, Sample,
};

pub struct LocalSource {
    system: System,
    disks: Disks,
    nvidia: Option<Nvidia>,
    users: Option<Users>,
    last: Instant,
    every: u64, // seconds between readings
    latest: Option<Sample>,
}

impl LocalSource {
    pub fn new() -> Self {
        let mut system = System::new().expect("sysinfo supports this OS");
        system.refresh_cpu_all();
        Self {
            system,
            disks: Disks::new_with_refreshed_list()
                .unwrap_or_else(|_| Disks::new().expect("sysinfo supports this OS")),
            nvidia: Nvidia::open(),
            users: None, // read the first time a GPU program shows up
            last: Instant::now(),
            every: 1,
            latest: None,
        }
    }

    fn drives(&self) -> Vec<Drive> {
        self.disks
            .iter()
            .filter(|d| d.total_space() > 0)
            .map(|d| Drive {
                name: d.name().to_string_lossy().into_owned(),
                mount: d.mount_point().to_string_lossy().into_owned(),
                total: d.total_space(),
                available: d.available_space(),
                removable: d.is_removable(),
            })
            .collect()
    }

    /// Fills in each GPU program's user and run time.
    fn describe(&mut self, gpus: &mut [GpuSample]) {
        let pids: Vec<Pid> = gpus
            .iter()
            .flat_map(|g| &g.processes)
            .map(|p| Pid::from_u32(p.pid))
            .collect();
        if pids.is_empty() {
            return;
        }
        self.system.refresh_processes_specifics(
            ProcessesToUpdate::Some(&pids),
            true,
            ProcessRefreshKind::nothing().with_user(UpdateKind::OnlyIfNotSet),
        );
        let users = self.users.get_or_insert_with(|| {
            Users::new_with_refreshed_list()
                .unwrap_or_else(|_| Users::new().expect("sysinfo supports this OS"))
        });
        for p in gpus.iter_mut().flat_map(|g| &mut g.processes) {
            let Some(proc) = self.system.process(Pid::from_u32(p.pid)) else {
                continue;
            };
            // Windows does not tell of its own programs: 0 would be since 1970.
            p.running_secs = (proc.start_time() > 0).then(|| proc.run_time());
            p.user = proc
                .user_id()
                .and_then(|id| users.get_user_by_id(id))
                .map(|u| u.name().to_string())
                .unwrap_or_default();
        }
    }
}

impl MonitorSource for LocalSource {
    fn info(&mut self) -> MachineInfo {
        self.system.refresh_memory();
        MachineInfo {
            host_name: System::host_name().unwrap_or_default(),
            os: System::long_os_version().unwrap_or_default(),
            cpu_brand: self
                .system
                .cpus()
                .first()
                .map(|c| c.brand().trim().to_string())
                .unwrap_or_default(),
            logical_cores: self.system.cpus().len() as u32,
            physical_cores: System::physical_core_count().ok().map(|n| n as u32),
            memory_total: self.system.total_memory(),
            gpus: self.nvidia.as_ref().map(Nvidia::info).unwrap_or_default(),
        }
    }

    fn sample(&mut self) -> Option<Sample> {
        let elapsed = self.last.elapsed();
        if self.every > 1 && self.latest.is_some() && elapsed < Duration::from_secs(self.every) {
            return self.latest.clone();
        }
        self.last = Instant::now();
        let (mut gpus, programs_unknown) =
            self.nvidia.as_ref().map(Nvidia::sample).unwrap_or_default();
        self.describe(&mut gpus);

        let s = &mut self.system;
        s.refresh_cpu_specifics(CpuRefreshKind::nothing().with_usage().with_frequency());
        s.refresh_memory_specifics(MemoryRefreshKind::everything());
        self.disks.refresh_specifics(
            true,
            DiskRefreshKind::nothing().with_storage().with_io_usage(),
        );

        let cpus = s.cpus();
        let frequency_mhz = if cpus.is_empty() {
            0
        } else {
            cpus.iter().map(|c| c.frequency()).sum::<u64>() / cpus.len() as u64
        };
        let (read, written) = self.disks.iter().fold((0, 0), |(r, w), d| {
            let u = d.usage();
            (r + u.read_bytes, w + u.written_bytes)
        });

        self.latest = Some(Sample {
            at_ms: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or_default(),
            cpu: CpuSample {
                usage: s.global_cpu_usage(),
                cores: cpus.iter().map(|c| c.usage()).collect(),
                frequency_mhz,
            },
            memory: MemorySample {
                used: s.used_memory(),
                total: s.total_memory(),
                swap_used: s.used_swap(),
                swap_total: s.total_swap(),
            },
            gpus,
            disk: DiskIoSample {
                read: per_second(read, elapsed),
                written: per_second(written, elapsed),
            },
            drives: self.drives(),
            programs_unknown,
            error: None,
        });
        self.latest.clone()
    }

    fn every(&mut self, seconds: u64) {
        self.every = seconds;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn read_slowly_it_gives_the_same_reading_until_the_next_is_due() {
        let mut source = LocalSource::new();
        source.every(30);
        let first = source.sample();
        std::thread::sleep(Duration::from_millis(5));
        assert_eq!(source.sample(), first);
        source.every(1);
        assert_ne!(source.sample().unwrap().at_ms, first.unwrap().at_ms);
    }

    /// Reads this machine; ignored by default because CI machines differ.
    #[test]
    #[ignore]
    fn reads_this_machine() {
        let mut source = LocalSource::new();
        let info = source.info();
        assert!(info.logical_cores > 0 && info.memory_total > 0);
        std::thread::sleep(std::time::Duration::from_millis(300));
        let sample = source.sample().expect("the local source always reads");
        assert_eq!(sample.cpu.cores.len(), info.logical_cores as usize);
        println!("{sample:#?}");
    }
}
