# EnvForIO's monitor loop, run by `sh -s` on an SSH host or in a WSL
# distribution: prints the machine's counters every $EVERY seconds (1 unless
# set before it) until the connection closes. Reads /proc and runs df and nvidia-smi; writes nothing.
# The format is described in src-tauri/src/domain/linux_monitor/mod.rs.
export LC_ALL=C
PATH="$PATH:/usr/local/bin:/usr/bin:/bin:/usr/lib/wsl/lib"

echo @info
cat /proc/sys/kernel/hostname
uname -sr
grep -m1 'model name' /proc/cpuinfo | cut -d: -f2
grep -c '^processor' /proc/cpuinfo
GPU=$(command -v nvidia-smi)
ME=$(id -u)
OWNERS=/var/lib/lab-gpustat-cache

while :; do
  echo @sample
  echo @stat
  grep '^cpu' /proc/stat
  echo @mem
  grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo
  echo @disk
  cat /proc/diskstats
  echo @df
  df -kPT 2>/dev/null | tail -n +2
  if [ -n "$GPU" ]; then
    echo @gpu
    "$GPU" --query-gpu=index,name,utilization.gpu,memory.used,memory.total,temperature.gpu,power.draw,power.limit,fan.speed,clocks.gr,uuid --format=csv,noheader,nounits 2>/dev/null
    FAILED=
    APPS=$("$GPU" --query-compute-apps=gpu_uuid,pid,used_memory --format=csv,noheader,nounits 2>/dev/null) || FAILED=1
    echo @apps
    echo "$APPS"
    if [ -n "$FAILED" ]; then
      echo @apps_failed
    fi
    PIDS=$(echo "$APPS" | cut -d, -f2 | tr -d ' ' | grep -E '^[0-9]+$' | paste -sd, -)
    if [ -n "$PIDS" ]; then
      echo @ps
      ps -o pid=,user:32=,etimes= -p "$PIDS" 2>/dev/null
      # This account's own programs, with what started them, so that the
      # workers of one run can be told to belong together.
      MINE=$(ps -ww -o pid=,ppid=,uid=,args= -p "$PIDS" 2>/dev/null | awk -v me="$ME" '$3 == me')
      if [ -n "$MINE" ]; then
        echo @mine
        echo "$MINE"
        echo @parents
        ps -o pid=,comm= -p "$(echo "$MINE" | awk '{ print $2 }' | paste -sd, -)" 2>/dev/null
      fi
    fi
    # Lab servers that hide other users' processes (/proc hidepid) often
    # keep root's gpustat output for the login banner; it names the owners.
    if [ -r "$OWNERS" ]; then
      echo @owners
      cat "$OWNERS"
    fi
  fi
  echo @end
  sleep "${EVERY:-1}"
done
