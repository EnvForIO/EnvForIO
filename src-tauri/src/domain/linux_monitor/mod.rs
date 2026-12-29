//! Readings of a Linux machine (an SSH host or a WSL distribution) from the
//! text a small shell loop prints: `parse` turns one round of that text
//! into counters, `compute` turns two rounds into a `Sample` (CPU shares
//! and disk rates need the difference between them).
//!
//! The loop's output, one round:
//!
//! ```text
//! @sample
//! @stat      lines of /proc/stat starting with "cpu"
//! @mem       MemTotal, MemAvailable, SwapTotal, SwapFree from /proc/meminfo
//! @disk      /proc/diskstats
//! @df        df -kPT without its header
//! @gpu       nvidia-smi --query-gpu=... csv, if there is nvidia-smi
//! @apps      nvidia-smi --query-compute-apps=gpu_uuid,pid,used_memory csv
//! @apps_failed  only if that query failed: @apps is not complete
//! @ps        ps pid, user, seconds running of those PIDs
//! @mine      ps pid, parent, uid, command of those run by this account
//! @parents   ps pid, name of the programs that started them
//! @owners    gpustat output cached by root, if the server keeps one
//! @end
//! ```
//!
//! Beside the loop, once for each new program of this account's own, comes what
//! Git says of the folder it runs in. It can come in the middle of any of the
//! lines above, so it has marks of its own: see `code`.
//!
//! And once, before the loop, `@info` with the host name, kernel, CPU model
//! and thread count, one per line.

pub mod code;
pub mod compute;
mod own;
pub mod parse;
