# EnvForIO's monitor loop, run by `sh -s` on an SSH host or in a WSL
# distribution: prints the machine's counters every $EVERY seconds (1 unless
# set before it) until the connection closes. Reads /proc and runs df, nvidia-smi
# and, once for each new GPU program of this account, git; writes nothing.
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

# What Git says of the folder a program runs in: its top folder, the commit,
# the branch, and how many tracked files are not committed (the number only).
# This runs beside the loop, so that a slow disk cannot hold up the readings.
# Its answer is one short printf, which a pipe never splits.
GIT=
if command -v git >/dev/null 2>&1 && command -v timeout >/dev/null 2>&1; then
  GIT=1
fi
NEWLINE='
'
ask() {
  timeout 5 git --no-optional-locks -c core.fsmonitor=false -C "$DIR" "$@" 2>/dev/null
}
# For `status` only. To compare a file it runs the repository's own filters (Git
# LFS, nbstripout), and those may write into .git. So LFS is switched off, and
# from Git 2.41 on every filter, as attributes are read from an empty tree.
NO_LFS='-c filter.lfs.clean= -c filter.lfs.process= -c filter.lfs.required=false'
EMPTY=4b825dc642cb6eb9a060e54bf8d69288fbee4904
tell_code() {
  LAST=
  for PID in "$@"; do
    DIR=$(timeout 5 readlink "/proc/$PID/cwd" 2>/dev/null) || continue
    # The workers of one run share a folder: ask once.
    if [ "$DIR" != "$LAST" ]; then
      LAST=$DIR
      TOP=
      COMMIT=$(ask rev-parse --verify HEAD) || continue
      BRANCH=$(ask symbolic-ref --short -q HEAD)
      CHANGED=-
      if LIST=$(export GIT_ATTR_SOURCE=$EMPTY; ask $NO_LFS status --porcelain --untracked-files=no --ignore-submodules); then
        CHANGED=0
        if [ -n "$LIST" ]; then
          CHANGED=$(printf '%s\n' "$LIST" | wc -l)
        fi
      fi
      TOP=$(ask rev-parse --show-toplevel)
      case "$TOP" in *"$NEWLINE"*) TOP= ;; esac
      if [ "${#TOP}" -gt 1000 ]; then
        TOP=
      fi
    fi
    if [ -n "$TOP" ]; then
      printf '\001code\t%s\t%s\t%s\t%s\t%s\002' "$PID" "$COMMIT" "$CHANGED" "$BRANCH" "$TOP"
    fi
  done
}
ASKED=' '
ASKING=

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
    MINE=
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
    # Each new program once; never two questions at a time.
    if [ -n "$GIT" ] && [ -z "$FAILED" ] && ! kill -0 "$ASKING" 2>/dev/null; then
      NOW=' '
      NEW=
      for PID in $(echo "$MINE" | awk '{ print $1 }'); do
        case "$NOW" in *" $PID "*) continue ;; esac
        NOW="$NOW$PID "
        case "$ASKED" in *" $PID "*) ;; *) NEW="$NEW $PID" ;; esac
      done
      ASKED=$NOW
      if [ -n "$NEW" ]; then
        tell_code $NEW &
        ASKING=$!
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
