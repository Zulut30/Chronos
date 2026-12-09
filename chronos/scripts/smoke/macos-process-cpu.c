#include <libproc.h>
#include <mach/mach_time.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>

int main(int argc, char **argv) {
  mach_timebase_info_data_t clock;
  if (mach_timebase_info(&clock) != KERN_SUCCESS) return 1;
  for (int i = 1; i < argc; i++) {
    struct rusage_info_v1 usage;
    pid_t pid = (pid_t)strtol(argv[i], NULL, 10);
    if (pid <= 0 || proc_pid_rusage(pid, RUSAGE_INFO_V1, (rusage_info_t *)&usage) != 0) {
      perror("proc_pid_rusage");
      return 1;
    }
    // Darwin transfers a reaped child's cumulative counters to its parent.
    uint64_t ticks = usage.ri_user_time + usage.ri_system_time +
                     usage.ri_child_user_time + usage.ri_child_system_time;
    printf("%d %.9f\n", pid, (double)ticks * clock.numer / clock.denom / 1e9);
  }
  return 0;
}
